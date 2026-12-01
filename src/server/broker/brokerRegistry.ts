import crypto from 'crypto';
import type { Database } from 'better-sqlite3';
import type { BrokerConnection, BrokerOrderPreview } from '../../shared/types';
import { serverConfig } from '../config';
import { encryptSensitivePayload } from '../security/crypto';
import { logAuditEvent } from '../security/audit';

export interface BrokerDescriptor {
  provider: 'alpaca' | 'ibkr' | 'tradier';
  name: string;
  oauthSupported: boolean;
  defaultScopes: string[];
  oauthConfigured: boolean;
  description: string;
}

export const SUPPORTED_BROKERS: BrokerDescriptor[] = [
  {
    provider: 'alpaca',
    name: 'Alpaca Markets',
    oauthSupported: true,
    defaultScopes: ['account:read', 'positions:read'],
    oauthConfigured: Boolean(
      serverConfig.alpacaClientId && serverConfig.alpacaClientSecret
    ),
    description:
      'US Equities & ETFs via OAuth2. Trading scope remains disabled until explicit production authorization.',
  },
  {
    provider: 'ibkr',
    name: 'Interactive Brokers',
    oauthSupported: true,
    defaultScopes: ['accounts.read', 'marketdata.read'],
    oauthConfigured: Boolean(serverConfig.ibkrClientId && serverConfig.ibkrClientSecret),
    description:
      'Global Multi-Asset & Futures via OAuth2 Client Portal. Read-only account sync enabled by default.',
  },
  {
    provider: 'tradier',
    name: 'Tradier Brokerage',
    oauthSupported: true,
    defaultScopes: ['read'],
    oauthConfigured: false,
    description:
      'US Equities & Options brokerage adapter. Configure provider OAuth credentials to activate.',
  },
];

export function listBrokerConnections(
  db: Database,
  userId: string
): BrokerConnection[] {
  const rows = db
    .prepare('SELECT * FROM broker_connections WHERE user_id = ?')
    .all(userId) as {
    id: string;
    provider: 'alpaca' | 'ibkr' | 'tradier';
    provider_name: string;
    account_label: string;
    status: 'DISCONNECTED' | 'CONNECTED_READONLY' | 'ERROR';
    scopes_json: string;
    last_sync_at: string | null;
  }[];

  const byProvider = new Map(rows.map((r) => [r.provider, r]));

  return SUPPORTED_BROKERS.map((descriptor) => {
    const existing = byProvider.get(descriptor.provider);
    if (existing) {
      return {
        id: existing.id,
        provider: existing.provider,
        providerName: existing.provider_name,
        accountLabel: existing.account_label,
        status: existing.status,
        scopes: JSON.parse(existing.scopes_json || '[]'),
        lastSyncAt: existing.last_sync_at,
        tradingEnabled: serverConfig.brokerTradingEnabled,
      };
    }
    return {
      id: `unlinked-${descriptor.provider}`,
      provider: descriptor.provider,
      providerName: descriptor.name,
      accountLabel: 'Not Connected',
      status: 'DISCONNECTED',
      scopes: descriptor.defaultScopes,
      lastSyncAt: null,
      tradingEnabled: serverConfig.brokerTradingEnabled,
    };
  });
}

export function buildBrokerOAuthUrl(
  provider: 'alpaca' | 'ibkr' | 'tradier',
  state: string
): { url: string | null; configured: boolean; reason?: string } {
  if (provider === 'alpaca' && serverConfig.alpacaClientId) {
    const redirect =
      serverConfig.alpacaRedirectUri ||
      `${serverConfig.appUrl}/api/broker/callback?provider=alpaca`;
    const url = `https://app.alpaca.markets/oauth/authorize?response_type=code&client_id=${encodeURIComponent(
      serverConfig.alpacaClientId
    )}&redirect_uri=${encodeURIComponent(redirect)}&state=${encodeURIComponent(
      state
    )}&scope=account:write%20trading`;
    return { url, configured: true };
  }

  return {
    url: null,
    configured: false,
    reason:
      'Broker OAuth credentials are not configured on this server. Add provider client ID/secret in environment secrets to authorize a live broker link.',
  };
}

export function previewBrokerOrder(params: {
  provider: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  price: number;
}): BrokerOrderPreview {
  const notional = params.quantity * params.price;
  const fee = Number((notional * 0.0005).toFixed(2));
  return {
    provider: params.provider,
    symbol: params.symbol,
    side: params.side,
    orderType: params.orderType,
    quantity: params.quantity,
    estimatedPrice: params.price,
    estimatedNotional: Number(notional.toFixed(2)),
    estimatedFee: fee,
    tradingAllowed: serverConfig.brokerTradingEnabled,
    blockReason: serverConfig.brokerTradingEnabled
      ? undefined
      : 'Real-money order routing is disabled by BROKER_TRADING_ENABLED=false feature flag. Use Paper Trading or Prop Challenge mode.',
  };
}

export function connectBrokerReadOnlyPlaceholder(
  db: Database,
  userId: string,
  provider: 'alpaca' | 'ibkr' | 'tradier',
  tokenPayload: Record<string, unknown>,
  ip?: string
): BrokerConnection {
  const descriptor = SUPPORTED_BROKERS.find((b) => b.provider === provider);
  if (!descriptor) {
    throw new Error('Unsupported broker provider');
  }
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const encrypted = encryptSensitivePayload(JSON.stringify(tokenPayload));

  db.prepare(
    `INSERT INTO broker_connections (id, user_id, provider, provider_name, account_label, status, scopes_json, encrypted_tokens, last_sync_at, created_at)
     VALUES (?, ?, ?, ?, ?, 'CONNECTED_READONLY', ?, ?, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       status = 'CONNECTED_READONLY',
       encrypted_tokens = excluded.encrypted_tokens,
       last_sync_at = excluded.last_sync_at`
  ).run(
    id,
    userId,
    provider,
    descriptor.name,
    `${descriptor.name} (Read-Only OAuth)`,
    JSON.stringify(descriptor.defaultScopes),
    encrypted,
    now,
    now
  );

  logAuditEvent(db, {
    userId,
    action: 'BROKER_CONNECTED',
    targetType: 'broker',
    targetId: provider,
    details: { scopes: descriptor.defaultScopes },
    ipAddress: ip,
  });

  return {
    id,
    provider,
    providerName: descriptor.name,
    accountLabel: `${descriptor.name} (Read-Only OAuth)`,
    status: 'CONNECTED_READONLY',
    scopes: descriptor.defaultScopes,
    lastSyncAt: now,
    tradingEnabled: serverConfig.brokerTradingEnabled,
  };
}

export function revokeBrokerConnection(
  db: Database,
  userId: string,
  provider: string,
  ip?: string
): void {
  db.prepare(
    `UPDATE broker_connections
     SET status = 'DISCONNECTED', encrypted_tokens = NULL
     WHERE user_id = ? AND provider = ?`
  ).run(userId, provider);

  logAuditEvent(db, {
    userId,
    action: 'BROKER_REVOKED',
    targetType: 'broker',
    targetId: provider,
    details: { revokedAt: new Date().toISOString() },
    ipAddress: ip,
  });
}
