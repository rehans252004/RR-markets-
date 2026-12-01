import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import {
  buildBrokerOAuthUrl,
  connectBrokerReadOnlyPlaceholder,
  listBrokerConnections,
  previewBrokerOrder,
  revokeBrokerConnection,
  SUPPORTED_BROKERS,
} from '../broker/brokerRegistry';
import { serverConfig } from '../config';
import { marketDataService } from '../providers/marketDataService';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { clampNumber, sanitizeSymbol } from '../security/sanitize';

export function createBrokerRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.get('/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const connections = listBrokerConnections(db, req.user!.id);
    const auditLogs = db
      .prepare(
        `SELECT id, action, target_type, target_id, details, created_at
         FROM audit_logs
         WHERE user_id = ? AND target_type IN ('broker', 'paper_order')
         ORDER BY created_at DESC LIMIT 30`
      )
      .all(req.user!.id) as any[];

    res.json({
      tradingEnabled: serverConfig.brokerTradingEnabled,
      supportedBrokers: SUPPORTED_BROKERS,
      connections,
      auditLogs: auditLogs.map((a) => ({
        id: a.id,
        action: a.action,
        targetType: a.target_type,
        targetId: a.target_id,
        details: a.details,
        createdAt: a.created_at,
      })),
    });
  });

  router.post('/connect', requireAuth, (req: AuthenticatedRequest, res) => {
    const provider = String(req.body?.provider || '') as 'alpaca' | 'ibkr' | 'tradier';
    if (!['alpaca', 'ibkr', 'tradier'].includes(provider)) {
      res.status(400).json({ error: 'Unsupported broker provider.' });
      return;
    }

    const oauth = buildBrokerOAuthUrl(provider, crypto.randomBytes(16).toString('hex'));
    if (oauth.configured && oauth.url) {
      res.json({ mode: 'oauth_redirect', authorizeUrl: oauth.url });
      return;
    }

    // If OAuth client credentials are not configured on server, link a read-only sandbox adapter with encrypted placeholder token (no real trading)
    if (req.body?.authorizeReadOnlySandbox === true) {
      const connection = connectBrokerReadOnlyPlaceholder(
        db,
        req.user!.id,
        provider,
        {
          mode: 'read_only_architecture_preview',
          linkedAt: new Date().toISOString(),
        },
        req.ip
      );
      res.json({ mode: 'sandbox_readonly', connection });
      return;
    }

    res.status(412).json({
      error: oauth.reason,
      canConnectReadOnlyPreview: true,
    });
  });

  router.post('/disconnect', requireAuth, (req: AuthenticatedRequest, res) => {
    const provider = String(req.body?.provider || '');
    if (!provider) {
      res.status(400).json({ error: 'Provider is required.' });
      return;
    }
    revokeBrokerConnection(db, req.user!.id, provider, req.ip);
    res.json({ connections: listBrokerConnections(db, req.user!.id) });
  });

  router.post('/preview-order', requireAuth, async (req: AuthenticatedRequest, res) => {
    const provider = String(req.body?.provider || 'alpaca');
    const symbol = sanitizeSymbol(req.body?.symbol || 'SPY');
    const side = req.body?.side === 'SELL' ? 'SELL' : 'BUY';
    const orderType = req.body?.orderType === 'LIMIT' ? 'LIMIT' : 'MARKET';
    const quantity = clampNumber(req.body?.quantity, 0.01, 10000, 1);

    const quote = await marketDataService.getQuote(symbol);
    const price = quote?.price ?? 100;

    const preview = previewBrokerOrder({
      provider,
      symbol,
      side,
      orderType,
      quantity,
      price,
    });

    res.json({ preview });
  });

  return router;
}
