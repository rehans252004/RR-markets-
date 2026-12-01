import { Router, type Request } from 'express';
import type { Database } from 'better-sqlite3';
import { serverConfig } from '../config';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { sanitizeText } from '../security/sanitize';
import {
  connectMt5Account,
  disconnectMt5Account,
  generateMql5BridgeSource,
  listMt5Accounts,
  requestMt5Payout,
  rotateMt5EaKey,
  syncMt5FromCloud,
  syncMt5WithEaKey,
  WORLDWIDE_MT5_SERVERS,
} from '../broker/mt5Service';

function resolveSyncEndpointUrl(req: Request): string {
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : req.protocol || 'https';
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.get('host');
  if (
    forwardedHost &&
    !forwardedHost.startsWith('localhost') &&
    !forwardedHost.startsWith('127.0.0.1')
  ) {
    return `${forwardedProto}://${forwardedHost}/api/mt5/ea-sync`;
  }
  return `${serverConfig.appUrl.replace(/\/$/, '')}/api/mt5/ea-sync`;
}

export function createMt5Router(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.get('/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
    const accounts = listMt5Accounts(db, req.user!.id);
    const syncEndpointUrl = resolveSyncEndpointUrl(req);

    res.json({
      accounts,
      serverPresets: WORLDWIDE_MT5_SERVERS,
      syncEndpointUrl,
      bridgeConfigured: Boolean(serverConfig.mt5BridgeUrl),
      tradingEnabled: serverConfig.brokerTradingEnabled,
    });
  });

  router.post('/connect', requireAuth, async (req: AuthenticatedRequest, res) => {
    const accountMode = req.body?.accountMode || 'mt5_live';
    const result = connectMt5Account(
      db,
      req.user!.id,
      {
        accountMode,
        loginId: req.body?.loginId,
        serverName: req.body?.serverName,
        brokerCompany: req.body?.brokerCompany,
        currency: req.body?.currency,
        leverage: Number(req.body?.leverage),
        initialBalance:
          req.body?.initialBalance !== undefined
            ? Number(req.body.initialBalance)
            : undefined,
        bridgeToken: req.body?.bridgeToken,
        metaApiAccountId: req.body?.metaApiAccountId,
      },
      req.ip
    );

    let syncMessage: string | undefined;
    let finalAccount = result.account;
    if (req.body?.bridgeToken || serverConfig.mt5BridgeUrl) {
      const synced = await syncMt5FromCloud(db, req.user!.id, result.account.id);
      if (synced) {
        finalAccount = synced.account;
        syncMessage = synced.message;
      }
    }

    res.status(201).json({
      account: finalAccount,
      eaBridgeKey: result.eaBridgeKey,
      syncMessage,
    });
  });

  router.post('/rotate-key/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const rotated = rotateMt5EaKey(db, req.user!.id, id, req.ip);
    if (!rotated) {
      res.status(404).json({ error: 'MT5 account not found.' });
      return;
    }
    res.json(rotated);
  });

  router.delete('/accounts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const removed = disconnectMt5Account(db, req.user!.id, id, req.ip);
    if (!removed) {
      res.status(404).json({ error: 'MT5 account not found.' });
      return;
    }
    res.json({ accounts: listMt5Accounts(db, req.user!.id) });
  });

  router.get('/ea-script/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const account = listMt5Accounts(db, req.user!.id).find((a) => a.id === id);
    if (!account) {
      res.status(404).json({ error: 'MT5 account not found.' });
      return;
    }
    const syncEndpointUrl = resolveSyncEndpointUrl(req);
    const source = generateMql5BridgeSource({
      syncEndpointUrl,
      loginId: account.loginId,
      serverName: account.serverName,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="RRMarkets_Bridge_${account.loginId.replace(/[^a-zA-Z0-9_-]/g, '')}.mq5"`
    );
    res.send(source);
  });

  router.post('/accounts/:id/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeText(req.params.id, 64);
    const result = await syncMt5FromCloud(db, req.user!.id, id);
    if (!result) {
      res.status(404).json({ error: 'MT5 account not found.' });
      return;
    }
    res.json(result);
  });

  router.post('/payout', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const mt5AccountId = sanitizeText(req.body?.mt5AccountId || '', 64);
      const amount =
        req.body?.amount !== undefined && req.body?.amount !== ''
          ? Number(req.body.amount)
          : undefined;
      const result = requestMt5Payout(
        db,
        req.user!.id,
        {
          mt5AccountId,
          amount,
          method: String(req.body?.method || 'Wise'),
          destination: String(req.body?.destination || ''),
        },
        req.ip
      );
      const payouts = db
        .prepare('SELECT * FROM prop_payouts WHERE user_id = ? ORDER BY created_at DESC')
        .all(req.user!.id) as any[];
      res.status(201).json({
        mt5Accounts: listMt5Accounts(db, req.user!.id),
        payouts: payouts.map((p) => ({
          id: p.id,
          date: p.date,
          method: p.method,
          destination: p.destination,
          amount: p.amount,
          status: p.status,
          sourceType: p.source_type || 'prop',
          txRef: p.tx_ref || null,
          reviewedAt: p.reviewed_at || null,
        })),
        payout: result.payout,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Unable to process MT5 payout.' });
    }
  });

  // External MT5 Expert Advisor webhook authenticated via X-RR-EA-Key header
  router.post('/ea-sync', (req, res) => {
    const rawKey =
      typeof req.headers['x-rr-ea-key'] === 'string'
        ? req.headers['x-rr-ea-key'].trim()
        : '';
    if (!rawKey) {
      res.status(401).json({ error: 'Missing X-RR-EA-Key header.' });
      return;
    }
    const updated = syncMt5WithEaKey(db, rawKey, req.body || {});
    if (!updated) {
      res.status(401).json({ error: 'Invalid EA Bridge Key.' });
      return;
    }
    res.json({ ok: true, account: updated });
  });

  return router;
}
