import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { serverConfig } from './src/server/config';
import { getDb } from './src/server/db';
import { marketDataService } from './src/server/providers/marketDataService';
import { alertEngine } from './src/server/alerts/alertEngine';
import { evaluatePendingLimitOrders } from './src/server/paper/paperEngine';
import { createRateLimiter } from './src/server/security/rateLimit';
import { attachOptionalAuth, type AuthenticatedRequest } from './src/server/security/auth';
import { recordServerError } from './src/server/security/audit';
import { createAuthRouter } from './src/server/routes/auth';
import { createMarketsRouter } from './src/server/routes/markets';
import { createWorkspaceRouter } from './src/server/routes/workspace';
import { createPaperRouter } from './src/server/routes/paper';
import { createPropRouter } from './src/server/routes/prop';
import { createBrokerRouter } from './src/server/routes/broker';
import { createCommunityRouter } from './src/server/routes/community';
import { createMt5Router } from './src/server/routes/mt5';
import { createAiRouter } from './src/server/routes/ai';
import { handleLiveVoiceConnection } from './src/server/ai/liveBridge';

async function bootstrap() {
  const db = getDb();
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);
  // Raw body required on Stripe webhook for HMAC signature verification
  app.use('/api/prop/stripe-webhook', express.raw({ type: 'application/json', limit: '256kb' }));
  // Allow larger JSON payloads strictly for image-to-video uploads on /api/ai
  app.use('/api/ai', express.json({ limit: '15mb' }));
  app.use(express.json({ limit: '512kb' }));

  // Security headers compatible with AI Studio iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Rate limiters
  const apiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 240,
    keyPrefix: 'api',
  });
  const authLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'auth',
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      time: new Date().toISOString(),
      providerStatus: marketDataService.getProviderStatus(),
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/markets', createMarketsRouter());
  app.use('/api/workspace', createWorkspaceRouter(db));
  app.use('/api/paper', createPaperRouter(db));
  app.use('/api/prop', createPropRouter(db));
  app.use('/api/broker', createBrokerRouter(db));
  app.use('/api/mt5', createMt5Router(db));
  app.use('/api/community', createCommunityRouter(db));
  app.use('/api/ai', createAiRouter());

  // Server-Sent Events fallback for live quotes
  const sseClients = new Set<express.Response>();
  app.get('/api/stream', attachOptionalAuth(db), (_req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    sseClients.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    res.on('close', () => {
      sseClients.delete(res);
    });
  });

  // WebSocket Server on /ws and Gemini Live Voice WebSocket on /ws/live
  const wss = new WebSocketServer({ noServer: true });
  const liveWss = new WebSocketServer({ noServer: true });
  const wsClients = new Set<{ socket: WebSocket; userId?: string; subscribedSymbols?: Set<string> }>();

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`).pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    }
    // Note: Do not destroy non-/ws sockets so Vite or other handlers stay safe
  });

  liveWss.on('connection', (ws, request) => {
    void handleLiveVoiceConnection(ws, request);
  });

  wss.on('connection', (socket) => {
    const client = { socket, userId: undefined as string | undefined, subscribedSymbols: undefined as Set<string> | undefined };
    wsClients.add(client);

    socket.send(
      JSON.stringify({
        type: 'hello',
        providerStatus: marketDataService.getProviderStatus(),
      })
    );

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          userId?: string;
          symbols?: string[];
        };
        if (msg.type === 'subscribe' && Array.isArray(msg.symbols)) {
          client.subscribedSymbols = new Set(
            msg.symbols.map((s) => String(s).toUpperCase()).slice(0, 40)
          );
        }
        if (msg.type === 'identify' && typeof msg.userId === 'string') {
          client.userId = msg.userId;
        }
        if (msg.type === 'ping') {
          socket.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // ignore invalid client frames
      }
    });

    socket.on('close', () => {
      wsClients.delete(client);
    });
  });

  // Wire MarketDataService live ticks to WebSocket, SSE, Paper Limit Orders, and Alert Engine
  marketDataService.onTick((quote) => {
    const payload = JSON.stringify({ type: 'quote:tick', quote });
    for (const client of wsClients) {
      if (client.socket.readyState !== WebSocket.OPEN) continue;
      if (
        client.subscribedSymbols &&
        client.subscribedSymbols.size > 0 &&
        !client.subscribedSymbols.has(quote.symbol)
      ) {
        continue;
      }
      client.socket.send(payload);
    }

    for (const sseRes of sseClients) {
      sseRes.write(`event: quote\ndata: ${JSON.stringify(quote)}\n\n`);
    }

    try {
      evaluatePendingLimitOrders(db, quote);
    } catch (err) {
      recordServerError('limit_order_eval', err);
    }

    alertEngine
      .evaluateQuoteTick(db, quote, (userId, notification) => {
        const notifPayload = JSON.stringify({ type: 'notification:new', notification });
        for (const client of wsClients) {
          if (
            client.socket.readyState === WebSocket.OPEN &&
            client.userId === userId
          ) {
            client.socket.send(notifPayload);
          }
        }
      })
      .catch((err) => recordServerError('alert_eval', err));
  });

  marketDataService.start();

  // Serve Vite middleware in development or static dist/ in production
  if (!serverConfig.isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(serverConfig.port, '0.0.0.0', () => {
    console.log(
      `RR Markets server running on http://0.0.0.0:${serverConfig.port} (${serverConfig.nodeEnv})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start RR Markets server:', err);
  process.exit(1);
});
