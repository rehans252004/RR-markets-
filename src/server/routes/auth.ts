import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import {
  attachOptionalAuth,
  clearSessionCookie,
  createSession,
  DEFAULT_USER_PREFERENCES,
  mapDbUser,
  provisionUserDefaults,
  requireAuth,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../security/auth';
import { hashPassword, verifyPassword } from '../security/crypto';
import { logAuditEvent } from '../security/audit';
import { isValidEmail, sanitizeSymbol, sanitizeText } from '../security/sanitize';

export function createAuthRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.post('/register', (req: AuthenticatedRequest, res) => {
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const country = sanitizeText(req.body?.country || 'United States', 64);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!name) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    // First registered user becomes verified trader & admin-capable or standard trader
    const userCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
    ).cnt;
    const role = userCount === 0 ? 'admin' : 'trader';

    db.prepare(
      `INSERT INTO users (id, email, name, country, password_hash, role, is_verified_trader, preferences_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      userId,
      email,
      name,
      country,
      passwordHash,
      role,
      JSON.stringify(DEFAULT_USER_PREFERENCES),
      now
    );

    provisionUserDefaults(db, userId);

    const { token } = createSession(db, userId);
    setSessionCookie(res, token);

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
    logAuditEvent(db, {
      userId,
      action: 'USER_REGISTERED',
      targetType: 'user',
      targetId: userId,
      details: { country, role },
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: mapDbUser(userRow),
      token,
    });
  });

  router.post('/login', (req: AuthenticatedRequest, res) => {
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email) as any;

    if (!row || !verifyPassword(password, row.password_hash)) {
      logAuditEvent(db, {
        action: 'LOGIN_FAILED',
        targetType: 'auth',
        targetId: email,
        details: { reason: 'invalid_credentials' },
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    provisionUserDefaults(db, row.id);
    const { token } = createSession(db, row.id);
    setSessionCookie(res, token);

    logAuditEvent(db, {
      userId: row.id,
      action: 'USER_LOGIN',
      targetType: 'user',
      targetId: row.id,
      ipAddress: req.ip,
    });

    res.json({
      user: mapDbUser(row),
      token,
    });
  });

  router.post('/logout', (req: AuthenticatedRequest, res) => {
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      res.json({ user: null });
      return;
    }
    res.json({ user: req.user });
  });

  router.patch('/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const current = req.user!.preferences;
    const incoming = req.body || {};

    const nextTheme = ['light', 'dark', 'system'].includes(incoming.theme)
      ? incoming.theme
      : current.theme;
    const nextCurrency = ['USD', 'EUR', 'GBP', 'INR', 'AED'].includes(incoming.currency)
      ? incoming.currency
      : current.currency;
    const nextTimezone = sanitizeText(incoming.timezone || current.timezone, 64) || 'UTC';

    const nextPrefs = {
      ...current,
      theme: nextTheme,
      currency: nextCurrency,
      timezone: nextTimezone,
      notifications: {
        inApp:
          typeof incoming.notifications?.inApp === 'boolean'
            ? incoming.notifications.inApp
            : current.notifications.inApp,
        email:
          typeof incoming.notifications?.email === 'boolean'
            ? incoming.notifications.email
            : current.notifications.email,
        browserPush:
          typeof incoming.notifications?.browserPush === 'boolean'
            ? incoming.notifications.browserPush
            : current.notifications.browserPush,
        audio:
          typeof incoming.notifications?.audio === 'boolean'
            ? incoming.notifications.audio
            : current.notifications.audio,
      },
      recentlyViewed: Array.isArray(incoming.recentlyViewed)
        ? incoming.recentlyViewed
            .map((s: unknown) => sanitizeSymbol(s))
            .filter(Boolean)
            .slice(0, 12)
        : current.recentlyViewed,
      favorites: Array.isArray(incoming.favorites)
        ? incoming.favorites
            .map((s: unknown) => sanitizeSymbol(s))
            .filter(Boolean)
            .slice(0, 30)
        : current.favorites,
    };

    db.prepare('UPDATE users SET preferences_json = ? WHERE id = ?').run(
      JSON.stringify(nextPrefs),
      req.user!.id
    );

    const updated = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.user!.id) as any;
    res.json({ user: mapDbUser(updated) });
  });

  router.get('/my-data', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;

    const watchlists = db
      .prepare('SELECT id, name, symbols_json, is_default, created_at, updated_at FROM watchlists WHERE user_id = ?')
      .all(userId);
    const chartLayouts = db
      .prepare('SELECT id, name, symbol, timeframe, chart_type, indicators_json, drawings_json, compare_symbol, updated_at FROM chart_layouts WHERE user_id = ?')
      .all(userId);
    const alerts = db
      .prepare('SELECT id, symbol, condition_type, threshold_value, keyword, active, trigger_count, created_at FROM alerts WHERE user_id = ?')
      .all(userId);
    const paperPortfolio = db
      .prepare('SELECT id, name, cash_balance, initial_balance, currency, created_at FROM paper_portfolios WHERE user_id = ?')
      .get(userId);
    const paperPositions = db
      .prepare('SELECT id, symbol, quantity, avg_entry_price, realized_pnl, updated_at FROM paper_positions WHERE user_id = ?')
      .all(userId);
    const paperTrades = db
      .prepare('SELECT id, symbol, side, quantity, entry_price, exit_price, fee, realized_pnl, executed_at FROM paper_trades WHERE user_id = ? ORDER BY executed_at DESC LIMIT 200')
      .all(userId);
    const propAccount = db
      .prepare('SELECT plan_type, plan_size, phase, profit, high_water_mark, day_start_equity, payout_cycle, split_upgrade, trading_days, is_free_trial, kyc_status, updated_at FROM prop_accounts WHERE user_id = ?')
      .get(userId);
    const propPayouts = db
      .prepare('SELECT id, date, method, destination, amount, status, created_at FROM prop_payouts WHERE user_id = ?')
      .all(userId);
    const mt5Accounts = db
      .prepare('SELECT id, login_id, server_name, broker_company, account_mode, currency, leverage, balance, equity, status, last_sync_at, created_at FROM mt5_accounts WHERE user_id = ?')
      .all(userId);
    const brokerConnections = db
      .prepare('SELECT id, provider, provider_name, account_label, status, last_sync_at, created_at FROM broker_connections WHERE user_id = ?')
      .all(userId);

    res.json({
      storage: {
        engine: 'SQLite Persistent Vault (WAL Mode)',
        location: 'data/rr_markets.db (Server-side persistent database)',
        browserCache: 'Theme preference cached locally in browser localStorage (rr_theme)',
        security:
          'Passwords hashed with scrypt; OAuth & MT5 bridge tokens encrypted at rest using AES-256-GCM.',
      },
      counts: {
        watchlists: watchlists.length,
        chartLayouts: chartLayouts.length,
        alerts: alerts.length,
        paperPositions: paperPositions.length,
        paperTrades: paperTrades.length,
        mt5Accounts: mt5Accounts.length,
        brokerConnections: brokerConnections.length,
      },
      exportBundle: {
        exportedAt: new Date().toISOString(),
        profile: req.user,
        watchlists,
        chartLayouts,
        alerts,
        paperPortfolio,
        paperPositions,
        paperTrades,
        propAccount,
        propPayouts,
        mt5Accounts,
        brokerConnections,
      },
    });
  });

  return router;
}
