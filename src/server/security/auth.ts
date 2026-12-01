import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Database } from 'better-sqlite3';
import type { AuthUser, UserPreferences } from '../../shared/types';
import { generateOpaqueToken, hashToken } from './crypto';
import { serverConfig } from '../config';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'system',
  timezone: 'UTC',
  currency: 'USD',
  notifications: {
    inApp: true,
    email: false,
    browserPush: false,
    audio: true,
  },
  recentlyViewed: ['BTCUSD', 'EURUSD', 'NVDA', 'XAUUSD'],
  favorites: ['BTCUSD', 'EURUSD', 'NVDA', 'SPY'],
};

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

interface DbUserRow {
  id: string;
  email: string;
  name: string;
  country: string;
  role: string;
  is_verified_trader: number;
  preferences_json: string;
  created_at: string;
}

export function mapDbUser(row: DbUserRow): AuthUser {
  let prefs = DEFAULT_USER_PREFERENCES;
  try {
    const parsed = JSON.parse(row.preferences_json);
    prefs = {
      ...DEFAULT_USER_PREFERENCES,
      ...parsed,
      notifications: {
        ...DEFAULT_USER_PREFERENCES.notifications,
        ...(parsed.notifications || {}),
      },
    };
  } catch {
    prefs = DEFAULT_USER_PREFERENCES;
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    country: row.country,
    role: row.role === 'admin' ? 'admin' : 'trader',
    isVerifiedTrader: Boolean(row.is_verified_trader),
    preferences: prefs,
    createdAt: row.created_at,
  };
}

export function createSession(db: Database, userId: string): {
  token: string;
  expiresAt: string;
} {
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(tokenHash, userId, expiresAt, now.toISOString());

  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string): void {
  const isHttps = serverConfig.appUrl.startsWith('https://') || serverConfig.isProduction;
  res.cookie('rr_session', token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  const isHttps = serverConfig.appUrl.startsWith('https://') || serverConfig.isProduction;
  res.clearCookie('rr_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
  });
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('rr_session='));
    if (match) {
      return decodeURIComponent(match.split('=').slice(1).join('='));
    }
  }
  return null;
}

export function attachOptionalAuth(db: Database) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) {
      next();
      return;
    }
    const tokenHash = hashToken(token);
    const session = db
      .prepare(
        `SELECT s.token_hash, s.expires_at, u.*
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as ({ token_hash: string; expires_at: string } & DbUserRow) | undefined;

    if (session && new Date(session.expires_at).getTime() > Date.now()) {
      req.user = mapDbUser(session);
      req.sessionTokenHash = session.token_hash;
    }
    next();
  };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function provisionUserDefaults(db: Database, userId: string): void {
  const now = new Date().toISOString();

  // Default Watchlist
  db.prepare(
    `INSERT OR IGNORE INTO watchlists (id, user_id, name, symbols_json, is_default, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    'Core Global Watchlist',
    JSON.stringify(['BTCUSD', 'ETHUSD', 'EURUSD', 'XAUUSD', 'NVDA', 'SPY', 'ES']),
    now,
    now
  );

  // Default Paper Trading Portfolio ($100,000 virtual cash)
  db.prepare(
    `INSERT OR IGNORE INTO paper_portfolios (id, user_id, name, cash_balance, initial_balance, currency, created_at)
     VALUES (?, ?, 'Paper Trading Portfolio', 100000, 100000, 'USD', ?)`
  ).run(crypto.randomUUID(), userId, now);

  // Default Prop Account (unpaid until checkout)
  db.prepare(
    `INSERT OR IGNORE INTO prop_accounts (user_id, plan_type, plan_size, coupon_applied, paid, phase, profit, high_water_mark, day_start_equity, failed, positions_json, kyc_status, kyc_doc_name, updated_at)
     VALUES (?, 'two', 50000, 0, 0, '1', 0, 50000, 50000, 0, '[]', 'none', '', ?)`
  ).run(userId, now);
}
