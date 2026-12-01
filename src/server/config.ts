import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeFallbackEncryptionKey = crypto.randomBytes(32);
const runtimeFallbackSessionSecret = crypto.randomBytes(32).toString('hex');

function resolveEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  if (raw && raw.length >= 32) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return runtimeFallbackEncryptionKey;
}

export const serverConfig = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 3000),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  marketDataMode: (process.env.MARKET_DATA_MODE || 'auto').toLowerCase() as
    | 'auto'
    | 'live'
    | 'simulated',
  twelveDataApiKey: process.env.TWELVE_DATA_API_KEY?.trim() || '',
  finnhubApiKey: process.env.FINNHUB_API_KEY?.trim() || '',
  alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY?.trim() || '',
  massiveApiKey: process.env.MASSIVE_API_KEY?.trim() || '',
  cryptoWsEnabled: (process.env.CRYPTO_WS_ENABLED ?? 'true').toLowerCase() !== 'false',
  brokerTradingEnabled:
    (process.env.BROKER_TRADING_ENABLED ?? 'false').toLowerCase() === 'true',
  alpacaClientId: process.env.ALPACA_OAUTH_CLIENT_ID?.trim() || '',
  alpacaClientSecret: process.env.ALPACA_OAUTH_CLIENT_SECRET?.trim() || '',
  alpacaRedirectUri: process.env.ALPACA_REDIRECT_URI?.trim() || '',
  ibkrClientId: process.env.IBKR_OAUTH_CLIENT_ID?.trim() || '',
  ibkrClientSecret: process.env.IBKR_OAUTH_CLIENT_SECRET?.trim() || '',
  mt5BridgeUrl: process.env.MT5_BRIDGE_URL?.trim() || '',
  mt5BridgeApiKey: process.env.MT5_BRIDGE_API_KEY?.trim() || '',
  adminPasscode: process.env.ADMIN_PASSCODE?.trim() || '',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() || '',
  hasPersistentEncryptionKey: Boolean(process.env.ENCRYPTION_KEY?.trim()),
  sessionSecret: process.env.SESSION_SECRET?.trim() || runtimeFallbackSessionSecret,
  encryptionKey: resolveEncryptionKey(),
  smtpHost: process.env.SMTP_HOST?.trim() || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER?.trim() || '',
  smtpPass: process.env.SMTP_PASS?.trim() || '',
  smtpFrom: process.env.SMTP_FROM?.trim() || 'alerts@rrmarkets.example',
};
