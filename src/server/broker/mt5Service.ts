import crypto from 'crypto';
import type { Database } from 'better-sqlite3';
import type {
  Mt5AccountMode,
  Mt5AccountRecord,
  Mt5Position,
  PropPayoutRecord,
} from '../../shared/types';
import { serverConfig } from '../config';
import { logAuditEvent } from '../security/audit';
import { decryptSensitivePayload, encryptSensitivePayload } from '../security/crypto';
import { clampNumber, sanitizeSymbol, sanitizeText } from '../security/sanitize';

export interface WorldwideMt5ServerPreset {
  id: string;
  serverName: string;
  brokerCompany: string;
  region: string;
  mode: Mt5AccountMode;
  description: string;
}

export const WORLDWIDE_MT5_SERVERS: WorldwideMt5ServerPreset[] = [
  {
    id: 'icmarkets_live',
    serverName: 'ICMarketsSC-Live',
    brokerCompany: 'IC Markets Raw Spread',
    region: 'GLOBAL',
    mode: 'mt5_live',
    description: 'Real live raw spread MT5 server.',
  },
  {
    id: 'exness_real',
    serverName: 'Exness-MT5Real',
    brokerCompany: 'Exness Markets',
    region: 'GLOBAL',
    mode: 'mt5_live',
    description: 'Real global multi-asset MT5 live server.',
  },
  {
    id: 'pepperstone_live',
    serverName: 'Pepperstone-MT5-Live',
    brokerCompany: 'Pepperstone Group',
    region: 'GLOBAL',
    mode: 'mt5_live',
    description: 'Real institutional MT5 live execution server.',
  },
  {
    id: 'ftmo_server',
    serverName: 'FTMO-Server',
    brokerCompany: 'FTMO Prop Trading',
    region: 'GLOBAL',
    mode: 'mt5_eval',
    description: 'Funded / prop evaluation MT5 server.',
  },
  {
    id: 'rr_prop_mt5',
    serverName: 'RRMarkets-Prop-MT5',
    brokerCompany: 'RR Markets Funded Bridge',
    region: 'GLOBAL',
    mode: 'mt5_eval',
    description: 'RR Markets funded & evaluation MT5 server.',
  },
  {
    id: 'metaquotes_demo',
    serverName: 'MetaQuotes-Demo',
    brokerCompany: 'MetaQuotes Software Corp.',
    region: 'GLOBAL',
    mode: 'mt5_demo',
    description: 'Standard worldwide MetaTrader 5 demo server.',
  },
];

function hashEaKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

function generateEaBridgeKey(): string {
  return `rrm_mt5_${crypto.randomBytes(20).toString('hex')}`;
}

function mapMt5Row(row: any): Mt5AccountRecord {
  let positions: Mt5Position[] = [];
  try {
    const parsed = JSON.parse(row.positions_json || '[]');
    if (Array.isArray(parsed)) positions = parsed;
  } catch {
    positions = [];
  }
  return {
    id: row.id,
    loginId: row.login_id,
    serverName: row.server_name,
    brokerCompany: row.broker_company,
    accountMode: row.account_mode as Mt5AccountMode,
    currency: row.currency || 'USD',
    leverage: Number(row.leverage || 100),
    balance: Number(row.balance || 0),
    equity: Number(row.equity || 0),
    marginFree: Number(row.margin_free || 0),
    status: row.status as Mt5AccountRecord['status'],
    hasEaKey: Boolean(row.ea_key_hash),
    hasBridgeToken: Boolean(row.encrypted_bridge_token),
    positions,
    lastSyncAt: row.last_sync_at || null,
    createdAt: row.created_at,
  };
}

export function listMt5Accounts(db: Database, userId: string): Mt5AccountRecord[] {
  const rows = db
    .prepare('SELECT * FROM mt5_accounts WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as any[];
  return rows.map(mapMt5Row);
}

function encodeBridgeCredentials(params: {
  bridgeToken?: string;
  metaApiAccountId?: string;
}): string | null {
  const token = params.bridgeToken?.trim() || '';
  const metaApiAccountId = params.metaApiAccountId?.trim() || '';
  if (!token && !metaApiAccountId) return null;
  if (!metaApiAccountId) return encryptSensitivePayload(token);
  return encryptSensitivePayload(JSON.stringify({ token, metaApiAccountId }));
}

function decodeBridgeCredentials(
  encrypted: string | null | undefined
): { token: string; metaApiAccountId?: string } | null {
  if (!encrypted) return null;
  const plain = decryptSensitivePayload(encrypted);
  if (!plain) return null;
  if (plain.startsWith('{')) {
    try {
      const parsed = JSON.parse(plain) as { token?: string; metaApiAccountId?: string };
      if (parsed.token) {
        return {
          token: parsed.token,
          metaApiAccountId: parsed.metaApiAccountId || undefined,
        };
      }
    } catch {
      // fall through to raw token
    }
  }
  return { token: plain };
}

export function connectMt5Account(
  db: Database,
  userId: string,
  params: {
    accountMode: Mt5AccountMode;
    loginId?: string;
    serverName?: string;
    brokerCompany?: string;
    currency?: string;
    leverage?: number;
    initialBalance?: number;
    bridgeToken?: string;
    metaApiAccountId?: string;
  },
  ip?: string
): { account: Mt5AccountRecord; eaBridgeKey: string } {
  const allowedModes: Mt5AccountMode[] = [
    'company_demo',
    'mt5_demo',
    'mt5_eval',
    'mt5_live',
  ];
  const accountMode = allowedModes.includes(params.accountMode)
    ? params.accountMode
    : 'mt5_live';

  const isCompanyDemo = accountMode === 'company_demo';
  const generatedLogin = String(88000000 + crypto.randomInt(100000, 999999));
  const loginId = isCompanyDemo
    ? generatedLogin
    : sanitizeText(params.loginId || generatedLogin, 32) || generatedLogin;

  const serverName = isCompanyDemo
    ? 'RRMarkets-Demo-Global'
    : sanitizeText(params.serverName || 'ICMarketsSC-Live', 64) || 'ICMarketsSC-Live';

  const brokerCompany = isCompanyDemo
    ? 'RR Markets Global Liquidity'
    : sanitizeText(params.brokerCompany || 'External MT5 Broker', 64) || 'External MT5 Broker';

  const currency = ['USD', 'EUR', 'GBP'].includes(String(params.currency).toUpperCase())
    ? String(params.currency).toUpperCase()
    : 'USD';

  const leverage = clampNumber(params.leverage, 10, 500, 100);
  const hasExplicitBalance =
    params.initialBalance !== undefined &&
    params.initialBalance !== null &&
    Number.isFinite(Number(params.initialBalance)) &&
    Number(params.initialBalance) > 0;
  const initialBalance = hasExplicitBalance
    ? clampNumber(params.initialBalance, 0, 100000000, 0)
    : isCompanyDemo
      ? 50000
      : 0;

  const rawEaKey = generateEaBridgeKey();
  const eaKeyHash = hashEaKey(rawEaKey);
  const encryptedToken = encodeBridgeCredentials({
    bridgeToken: params.bridgeToken,
    metaApiAccountId: params.metaApiAccountId,
  });

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const status = isCompanyDemo ? 'CONNECTED' : 'PENDING_EA';

  db.prepare(
    `INSERT INTO mt5_accounts (
      id, user_id, login_id, server_name, broker_company, account_mode,
      currency, leverage, balance, equity, margin_free, status,
      ea_key_hash, encrypted_bridge_token, positions_json, last_sync_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`
  ).run(
    id,
    userId,
    loginId,
    serverName,
    brokerCompany,
    accountMode,
    currency,
    leverage,
    initialBalance,
    initialBalance,
    initialBalance,
    status,
    eaKeyHash,
    encryptedToken,
    isCompanyDemo ? now : null,
    now
  );

  logAuditEvent(db, {
    userId,
    action: isCompanyDemo ? 'MT5_COMPANY_DEMO_PROVISIONED' : 'MT5_ACCOUNT_LINKED',
    targetType: 'broker',
    targetId: `mt5:${loginId}`,
    details: { serverName, brokerCompany, accountMode },
    ipAddress: ip,
  });

  const row = db
    .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(id, userId);

  return {
    account: mapMt5Row(row),
    eaBridgeKey: rawEaKey,
  };
}

export function rotateMt5EaKey(
  db: Database,
  userId: string,
  accountId: string,
  ip?: string
): { eaBridgeKey: string } | null {
  const existing = db
    .prepare('SELECT id, login_id FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(accountId, userId) as { id: string; login_id: string } | undefined;

  if (!existing) return null;

  const rawEaKey = generateEaBridgeKey();
  db.prepare('UPDATE mt5_accounts SET ea_key_hash = ? WHERE id = ? AND user_id = ?').run(
    hashEaKey(rawEaKey),
    accountId,
    userId
  );

  logAuditEvent(db, {
    userId,
    action: 'MT5_EA_KEY_ROTATED',
    targetType: 'broker',
    targetId: `mt5:${existing.login_id}`,
    details: { accountId },
    ipAddress: ip,
  });

  return { eaBridgeKey: rawEaKey };
}

export function disconnectMt5Account(
  db: Database,
  userId: string,
  accountId: string,
  ip?: string
): boolean {
  const existing = db
    .prepare('SELECT id, login_id FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(accountId, userId) as { id: string; login_id: string } | undefined;

  if (!existing) return false;

  db.prepare('DELETE FROM mt5_accounts WHERE id = ? AND user_id = ?').run(
    accountId,
    userId
  );

  logAuditEvent(db, {
    userId,
    action: 'MT5_ACCOUNT_REMOVED',
    targetType: 'broker',
    targetId: `mt5:${existing.login_id}`,
    details: { accountId },
    ipAddress: ip,
  });

  return true;
}

export function syncMt5WithEaKey(
  db: Database,
  rawEaKey: string,
  payload: {
    balance?: number;
    equity?: number;
    marginFree?: number;
    currency?: string;
    leverage?: number;
    brokerCompany?: string;
    positions?: unknown[];
  }
): Mt5AccountRecord | null {
  if (!rawEaKey || !rawEaKey.startsWith('rrm_mt5_')) {
    return null;
  }

  const keyHash = hashEaKey(rawEaKey);
  const existing = db
    .prepare('SELECT * FROM mt5_accounts WHERE ea_key_hash = ?')
    .get(keyHash) as any;
  if (!existing) return null;

  const balance = clampNumber(payload.balance, 0, 100000000, existing.balance);
  const equity = clampNumber(payload.equity, 0, 100000000, balance);
  const marginFree = clampNumber(payload.marginFree, 0, 100000000, equity);
  const currency =
    typeof payload.currency === 'string' && payload.currency.trim().length === 3
      ? payload.currency.trim().toUpperCase()
      : existing.currency;
  const leverage =
    payload.leverage !== undefined
      ? clampNumber(payload.leverage, 1, 1000, existing.leverage)
      : existing.leverage;
  const brokerCompany =
    typeof payload.brokerCompany === 'string' && payload.brokerCompany.trim().length > 0
      ? sanitizeText(payload.brokerCompany, 64)
      : existing.broker_company;

  const sanitizedPositions: Mt5Position[] = Array.isArray(payload.positions)
    ? payload.positions.slice(0, 50).map((p: any, idx) => ({
        ticket: sanitizeText(String(p?.ticket || `T-${idx + 1}`), 24),
        symbol: sanitizeSymbol(String(p?.symbol || 'EURUSD')),
        side: p?.side === 'SELL' ? 'SELL' : 'BUY',
        volume: clampNumber(p?.volume, 0.01, 200, 0.1),
        openPrice: clampNumber(p?.openPrice, 0.0001, 1000000, 1),
        currentPrice: clampNumber(p?.currentPrice, 0.0001, 1000000, 1),
        profit: clampNumber(p?.profit, -1000000, 1000000, 0),
      }))
    : [];

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE mt5_accounts
     SET balance = ?, equity = ?, margin_free = ?, currency = ?, leverage = ?, broker_company = ?, positions_json = ?, status = 'SYNCED', last_sync_at = ?
     WHERE id = ?`
  ).run(
    balance,
    equity,
    marginFree,
    currency,
    leverage,
    brokerCompany,
    JSON.stringify(sanitizedPositions),
    now,
    existing.id
  );

  const updated = db
    .prepare('SELECT * FROM mt5_accounts WHERE id = ?')
    .get(existing.id);
  return mapMt5Row(updated);
}

/**
 * Syncs live MT5 account info & open positions from a real MetaApi / MT5 HTTP Cloud Bridge
 * when bridge credentials or MT5_BRIDGE_URL are configured; otherwise returns latest real EA telemetry.
 */
export async function syncMt5FromCloud(
  db: Database,
  userId: string,
  accountId: string
): Promise<{ account: Mt5AccountRecord; syncedLive: boolean; message: string } | null> {
  const existing = db
    .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(accountId, userId) as any;
  if (!existing) return null;

  const creds = decodeBridgeCredentials(existing.encrypted_bridge_token);
  const customBridgeUrl = serverConfig.mt5BridgeUrl?.replace(/\/$/, '');

  if (customBridgeUrl) {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const apiKey = creds?.token || serverConfig.mt5BridgeApiKey;
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const resp = await fetch(
        `${customBridgeUrl}/accounts/${encodeURIComponent(existing.login_id)}/sync`,
        { headers, signal: AbortSignal.timeout(7000) }
      );
      if (!resp.ok) {
        return {
          account: mapMt5Row(existing),
          syncedLive: false,
          message: `MT5 bridge returned HTTP ${resp.status}.`,
        };
      }
      const data = (await resp.json()) as any;
      const balance = clampNumber(data.balance, 0, 100000000, existing.balance);
      const equity = clampNumber(data.equity, 0, 100000000, balance);
      const marginFree = clampNumber(data.freeMargin ?? data.marginFree, 0, 100000000, equity);
      const positions: Mt5Position[] = Array.isArray(data.positions)
        ? data.positions.slice(0, 50).map((p: any, idx: number) => ({
            ticket: sanitizeText(String(p?.id || p?.ticket || `T-${idx + 1}`), 24),
            symbol: sanitizeSymbol(String(p?.symbol || 'EURUSD')),
            side: String(p?.type || p?.side).toUpperCase().includes('SELL') ? 'SELL' : 'BUY',
            volume: clampNumber(p?.volume, 0.01, 200, 0.1),
            openPrice: clampNumber(p?.openPrice, 0.0001, 1000000, 1),
            currentPrice: clampNumber(p?.currentPrice, 0.0001, 1000000, 1),
            profit: clampNumber(p?.profit, -1000000, 1000000, 0),
          }))
        : [];
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE mt5_accounts
         SET balance = ?, equity = ?, margin_free = ?, positions_json = ?, status = 'SYNCED', last_sync_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(balance, equity, marginFree, JSON.stringify(positions), now, accountId, userId);

      const updated = db
        .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
        .get(accountId, userId);
      return {
        account: mapMt5Row(updated),
        syncedLive: true,
        message: 'Live MT5 telemetry synced from bridge.',
      };
    } catch (err: any) {
      return {
        account: mapMt5Row(existing),
        syncedLive: false,
        message: err?.message || 'Unable to reach MT5 bridge URL.',
      };
    }
  }

  if (creds?.token) {
    const metaAccountId = creds.metaApiAccountId || existing.login_id;
    const baseHosts = [
      'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai',
      'https://mt-client-api-v1.london.agiliumtrade.ai',
      'https://mt-client-api-v1.new-york.agiliumtrade.ai',
    ];

    for (const host of baseHosts) {
      try {
        const infoRes = await fetch(
          `${host}/users/current/accounts/${encodeURIComponent(metaAccountId)}/account-information`,
          {
            headers: { 'auth-token': creds.token, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (!infoRes.ok) continue;
        const info = (await infoRes.json()) as any;
        const posRes = await fetch(
          `${host}/users/current/accounts/${encodeURIComponent(metaAccountId)}/positions`,
          {
            headers: { 'auth-token': creds.token, Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
          }
        );
        const rawPositions = posRes.ok ? ((await posRes.json()) as any[]) : [];
        const positions: Mt5Position[] = Array.isArray(rawPositions)
          ? rawPositions.slice(0, 50).map((p: any, idx: number) => ({
              ticket: sanitizeText(String(p?.id || p?.ticket || `T-${idx + 1}`), 24),
              symbol: sanitizeSymbol(String(p?.symbol || 'EURUSD')),
              side: String(p?.type || '').toUpperCase().includes('SELL') ? 'SELL' : 'BUY',
              volume: clampNumber(p?.volume, 0.01, 200, 0.1),
              openPrice: clampNumber(p?.openPrice, 0.0001, 1000000, 1),
              currentPrice: clampNumber(p?.currentPrice, 0.0001, 1000000, 1),
              profit: clampNumber(p?.profit, -1000000, 1000000, 0),
            }))
          : [];

        const balance = clampNumber(info.balance, 0, 100000000, existing.balance);
        const equity = clampNumber(info.equity, 0, 100000000, balance);
        const marginFree = clampNumber(info.freeMargin, 0, 100000000, equity);
        const currency =
          typeof info.currency === 'string' && info.currency.length === 3
            ? info.currency.toUpperCase()
            : existing.currency;
        const leverage = clampNumber(info.leverage, 1, 1000, existing.leverage);
        const brokerCompany =
          typeof info.broker === 'string' && info.broker.trim()
            ? sanitizeText(info.broker, 64)
            : existing.broker_company;

        const now = new Date().toISOString();
        db.prepare(
          `UPDATE mt5_accounts
           SET balance = ?, equity = ?, margin_free = ?, currency = ?, leverage = ?, broker_company = ?, positions_json = ?, status = 'SYNCED', last_sync_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(
          balance,
          equity,
          marginFree,
          currency,
          leverage,
          brokerCompany,
          JSON.stringify(positions),
          now,
          accountId,
          userId
        );

        const updated = db
          .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
          .get(accountId, userId);
        return {
          account: mapMt5Row(updated),
          syncedLive: true,
          message: 'Live MT5 account & positions synced via MetaApi.',
        };
      } catch {
        // try next MetaApi region host
      }
    }

    return {
      account: mapMt5Row(existing),
      syncedLive: false,
      message:
        'Could not reach MetaApi for that Account ID & Token. Verify your MetaApi Account ID / Token or attach the .mq5 EA directly in MT5.',
    };
  }

  return {
    account: mapMt5Row(existing),
    syncedLive: existing.status === 'SYNCED',
    message:
      existing.status === 'SYNCED'
        ? 'Refreshed latest real MT5 EA telemetry.'
        : 'Waiting for live heartbeat from your .mq5 Expert Advisor in MetaTrader 5.',
  };
}

export function requestMt5Payout(
  db: Database,
  userId: string,
  params: {
    mt5AccountId: string;
    amount?: number;
    method: string;
    destination: string;
  },
  ip?: string
): { account: Mt5AccountRecord; payout: PropPayoutRecord } {
  const row = db
    .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(params.mt5AccountId, userId) as any;

  if (!row) {
    throw new Error('Connected MT5 account not found.');
  }
  if (row.account_mode === 'company_demo' || row.account_mode === 'mt5_demo') {
    throw new Error('Payouts are only available on MT5 Live or Prop / Funded accounts.');
  }

  const available = Math.max(0, Math.floor(Math.min(Number(row.balance || 0), Number(row.equity || 0)) * 100) / 100);
  if (available <= 0) {
    throw new Error('No synced balance available for payout on this MT5 account yet.');
  }

  const requested =
    params.amount !== undefined && Number(params.amount) > 0
      ? Math.round(Number(params.amount) * 100) / 100
      : available;

  if (requested <= 0 || requested > available) {
    throw new Error(`Payout amount must be between $1 and $${available.toLocaleString()}.`);
  }

  const method = sanitizeText(params.method || 'Wise', 40);
  const destination = sanitizeText(params.destination || '', 120);
  if (!destination) {
    throw new Error('Enter payout account or wallet details.');
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const methodLabel = `${method} · MT5 #${row.login_id}`;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO prop_payouts (id, user_id, date, method, destination, amount, status, source_type, source_account_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending', 'mt5', ?, ?)`
    ).run(id, userId, now.toLocaleDateString(), methodLabel, destination, requested, row.id, now.toISOString());

    const nextBalance = Math.max(0, Number((Number(row.balance) - requested).toFixed(2)));
    const nextEquity = Math.max(0, Number((Number(row.equity) - requested).toFixed(2)));
    const nextMarginFree = Math.max(0, Number((Number(row.margin_free) - requested).toFixed(2)));
    db.prepare(
      `UPDATE mt5_accounts
       SET balance = ?, equity = ?, margin_free = ?, last_sync_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(nextBalance, nextEquity, nextMarginFree, now.toISOString(), row.id, userId);

    db.prepare(
      `INSERT INTO notifications (id, user_id, alert_id, title, message, category, channel, read, dedupe_key, created_at)
       VALUES (?, ?, NULL, ?, ?, 'prop', 'in_app', 0, ?, ?)`
    ).run(
      crypto.randomUUID(),
      userId,
      'MT5 Payout Request Queued',
      `Your $${requested.toLocaleString()} withdrawal via ${methodLabel} is queued for 24h settlement.`,
      `payout:${id}`,
      now.toISOString()
    );

    logAuditEvent(db, {
      userId,
      action: 'MT5_PAYOUT_REQUESTED',
      targetType: 'broker',
      targetId: `mt5:${row.login_id}`,
      details: { amount: requested, method: methodLabel },
      ipAddress: ip,
    });
  });

  tx();

  const updated = db
    .prepare('SELECT * FROM mt5_accounts WHERE id = ? AND user_id = ?')
    .get(row.id, userId);

  return {
    account: mapMt5Row(updated),
    payout: {
      id,
      date: now.toLocaleDateString(),
      method: methodLabel,
      destination,
      amount: requested,
      status: 'Pending',
      sourceType: 'mt5',
      txRef: null,
      reviewedAt: null,
    },
  };
}

export function generateMql5BridgeSource(params: {
  syncEndpointUrl: string;
  loginId: string;
  serverName: string;
}): string {
  const safeUrl = params.syncEndpointUrl.replace(/[^a-zA-Z0-9:/._-]/g, '');
  const safeLogin = sanitizeText(params.loginId, 32).replace(/[^a-zA-Z0-9_-]/g, '');
  const safeServer = sanitizeText(params.serverName, 64).replace(/[^a-zA-Z0-9 ._-]/g, '');

  return `//+------------------------------------------------------------------+
//|                                   RRMarkets_Global_Bridge.mq5    |
//|         Syncs any MetaTrader 5 Live/Eval/Demo terminal worldwide |
//+------------------------------------------------------------------+
#property copyright "RR Markets"
#property version   "1.10"
#property strict

input string InpSyncUrl     = "${safeUrl}";
input string InpEaBridgeKey = "PASTE_YOUR_RRM_MT5_KEY_HERE";
input int    InpIntervalSec = 5;

int OnInit()
{
   EventSetTimer(MathMax(2, InpIntervalSec));
   Print("RR Markets Bridge attached to MT5 Login ", "${safeLogin}", " on ", "${safeServer}");
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTimer()
{
   if(StringLen(InpEaBridgeKey) < 12 || StringFind(InpEaBridgeKey, "PASTE_") == 0)
      return;

   string posJson = "[";
   int total = PositionsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      long ptype = PositionGetInteger(POSITION_TYPE);
      double vol = PositionGetDouble(POSITION_VOLUME);
      double openPx = PositionGetDouble(POSITION_PRICE_OPEN);
      double curPx = PositionGetDouble(POSITION_PRICE_CURRENT);
      double pnl = PositionGetDouble(POSITION_PROFIT);

      if(i > 0) posJson += ",";
      posJson += StringFormat(
         "{\\"ticket\\":\\"%I64u\\",\\"symbol\\":\\"%s\\",\\"side\\":\\"%s\\",\\"volume\\":%.2f,\\"openPrice\\":%.5f,\\"currentPrice\\":%.5f,\\"profit\\":%.2f}",
         ticket, sym, (ptype == POSITION_TYPE_BUY ? "BUY" : "SELL"), vol, openPx, curPx, pnl
      );
   }
   posJson += "]";

   string acctCurrency = AccountInfoString(ACCOUNT_CURRENCY);
   long acctLeverage = AccountInfoInteger(ACCOUNT_LEVERAGE);
   string acctCompany = AccountInfoString(ACCOUNT_COMPANY);

   string body = StringFormat(
      "{\\"balance\\":%.2f,\\"equity\\":%.2f,\\"marginFree\\":%.2f,\\"currency\\":\\"%s\\",\\"leverage\\":%I64d,\\"brokerCompany\\":\\"%s\\",\\"positions\\":%s}",
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoDouble(ACCOUNT_MARGIN_FREE),
      acctCurrency,
      acctLeverage,
      acctCompany,
      posJson
   );

   char postData[];
   StringToCharArray(body, postData, 0, StringLen(body));
   char result[];
   string resHeaders;
   string headers = "Content-Type: application/json\\r\\nX-RR-EA-Key: " + InpEaBridgeKey + "\\r\\n";

   int code = WebRequest("POST", InpSyncUrl, headers, 4000, postData, result, resHeaders);
   if(code == -1)
      Print("Add ", InpSyncUrl, " to MT5 Tools -> Options -> Expert Advisors -> Allow WebRequest");
}
//+------------------------------------------------------------------+
`;
}
