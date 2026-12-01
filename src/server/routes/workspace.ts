import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import { getAssetDefinition } from '../../shared/assets';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { clampNumber, sanitizeSymbol, sanitizeText } from '../security/sanitize';

export function createWorkspaceRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  // Watchlists
  router.get('/watchlists', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM watchlists WHERE user_id = ? ORDER BY is_default DESC, created_at ASC')
      .all(req.user!.id) as any[];
    res.json({
      watchlists: rows.map((r) => ({
        id: r.id,
        name: r.name,
        symbols: JSON.parse(r.symbols_json || '[]'),
        isDefault: Boolean(r.is_default),
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/watchlists', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = sanitizeText(req.body?.name, 50);
    if (!name) {
      res.status(400).json({ error: 'Watchlist name is required.' });
      return;
    }
    const rawSymbols = Array.isArray(req.body?.symbols) ? req.body.symbols : [];
    const symbols = rawSymbols
      .map((s: unknown) => sanitizeSymbol(s))
      .filter((s: string) => Boolean(getAssetDefinition(s)));

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO watchlists (id, user_id, name, symbols_json, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    ).run(id, req.user!.id, name, JSON.stringify(symbols), now, now);

    res.status(201).json({
      watchlist: { id, name, symbols, isDefault: false, updatedAt: now },
    });
  });

  router.patch('/watchlists/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const existing = db
      .prepare('SELECT * FROM watchlists WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Watchlist not found.' });
      return;
    }
    const name = req.body?.name ? sanitizeText(req.body.name, 50) : existing.name;
    const symbols = Array.isArray(req.body?.symbols)
      ? Array.from(
          new Set(
            req.body.symbols
              .map((s: unknown) => sanitizeSymbol(s))
              .filter((s: string) => Boolean(getAssetDefinition(s)))
          )
        )
      : JSON.parse(existing.symbols_json || '[]');
    const now = new Date().toISOString();

    db.prepare(
      'UPDATE watchlists SET name = ?, symbols_json = ?, updated_at = ? WHERE id = ?'
    ).run(name, JSON.stringify(symbols), now, existing.id);

    res.json({
      watchlist: {
        id: existing.id,
        name,
        symbols,
        isDefault: Boolean(existing.is_default),
        updatedAt: now,
      },
    });
  });

  router.delete('/watchlists/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const existing = db
      .prepare('SELECT * FROM watchlists WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Watchlist not found.' });
      return;
    }
    if (existing.is_default) {
      res.status(400).json({ error: 'Default watchlist cannot be deleted.' });
      return;
    }
    db.prepare('DELETE FROM watchlists WHERE id = ?').run(existing.id);
    res.json({ ok: true });
  });

  // Saved Chart Layouts
  router.get('/layouts', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM chart_layouts WHERE user_id = ? ORDER BY updated_at DESC')
      .all(req.user!.id) as any[];
    res.json({
      layouts: rows.map((r) => ({
        id: r.id,
        name: r.name,
        symbol: r.symbol,
        timeframe: r.timeframe,
        chartType: r.chart_type,
        indicators: JSON.parse(r.indicators_json || '{}'),
        drawings: JSON.parse(r.drawings_json || '[]'),
        compareSymbol: r.compare_symbol,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/layouts', requireAuth, (req: AuthenticatedRequest, res) => {
    const name = sanitizeText(req.body?.name, 60) || 'Saved Layout';
    const symbol = sanitizeSymbol(req.body?.symbol) || 'BTCUSD';
    const timeframe = sanitizeText(req.body?.timeframe || '1h', 8);
    const chartType = sanitizeText(req.body?.chartType || 'candlestick', 16);
    const indicators = req.body?.indicators || {};
    const drawings = Array.isArray(req.body?.drawings) ? req.body.drawings.slice(0, 40) : [];
    const compareSymbol = req.body?.compareSymbol
      ? sanitizeSymbol(req.body.compareSymbol)
      : null;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO chart_layouts (id, user_id, name, symbol, timeframe, chart_type, indicators_json, drawings_json, compare_symbol, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      name,
      symbol,
      timeframe,
      chartType,
      JSON.stringify(indicators),
      JSON.stringify(drawings),
      compareSymbol,
      now
    );

    res.status(201).json({
      layout: {
        id,
        name,
        symbol,
        timeframe,
        chartType,
        indicators,
        drawings,
        compareSymbol,
        updatedAt: now,
      },
    });
  });

  router.delete('/layouts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM chart_layouts WHERE id = ? AND user_id = ?').run(
      req.params.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  // Alerts & Notifications
  router.get('/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
    const alerts = db
      .prepare('SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as any[];
    const notifications = db
      .prepare(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80'
      )
      .all(req.user!.id) as any[];

    res.json({
      alerts: alerts.map((a) => ({
        id: a.id,
        symbol: a.symbol,
        conditionType: a.condition_type,
        thresholdValue: a.threshold_value,
        keyword: a.keyword || undefined,
        channels: (() => {
          const parsed = JSON.parse(
            a.channels_json || '{"inApp":true,"email":false,"browserPush":false}'
          );
          return {
            inApp: parsed.inApp !== false,
            email: Boolean(parsed.email),
            browserPush: Boolean(parsed.browserPush),
            audio: parsed.audio !== false,
            soundTone: ['auto', 'profit', 'stoploss', 'chime'].includes(parsed.soundTone)
              ? parsed.soundTone
              : 'auto',
          };
        })(),
        cooldownMinutes: a.cooldown_minutes,
        active: Boolean(a.active),
        lastTriggeredAt: a.last_triggered_at,
        triggerCount: a.trigger_count,
        createdAt: a.created_at,
      })),
      notifications: notifications.map((n) => ({
        id: n.id,
        alertId: n.alert_id,
        title: n.title,
        message: n.message,
        category: n.category,
        channel: n.channel,
        read: Boolean(n.read),
        createdAt: n.created_at,
      })),
    });
  });

  router.post('/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
    const rawSymbol = sanitizeSymbol(req.body?.symbol);
    const symbol = rawSymbol === '*' ? '*' : rawSymbol;
    if (symbol !== '*' && !getAssetDefinition(symbol)) {
      res.status(400).json({ error: 'Please select a valid asset symbol.' });
      return;
    }

    const allowedConditions = [
      'PRICE_ABOVE',
      'PRICE_BELOW',
      'PCT_CHANGE_ABOVE',
      'PCT_CHANGE_BELOW',
      'VOLUME_SPIKE',
      'RSI_OVERBOUGHT',
      'RSI_OVERSOLD',
      'EMA_CROSS_ABOVE',
      'MARKET_OPEN',
      'MARKET_CLOSE',
      'NEWS_KEYWORD',
    ];
    const conditionType = String(req.body?.conditionType || '');
    if (!allowedConditions.includes(conditionType)) {
      res.status(400).json({ error: 'Invalid alert condition type.' });
      return;
    }

    const thresholdValue = clampNumber(req.body?.thresholdValue, -1e9, 1e9, 0);
    const keyword =
      conditionType === 'NEWS_KEYWORD' ? sanitizeText(req.body?.keyword, 64) : null;
    if (conditionType === 'NEWS_KEYWORD' && !keyword) {
      res.status(400).json({ error: 'Keyword is required for news keyword alerts.' });
      return;
    }

    const rawTone = String(req.body?.channels?.soundTone || 'auto');
    const soundTone = ['auto', 'profit', 'stoploss', 'chime'].includes(rawTone)
      ? rawTone
      : 'auto';
    const channels = {
      inApp: req.body?.channels?.inApp !== false,
      email: Boolean(req.body?.channels?.email),
      browserPush: Boolean(req.body?.channels?.browserPush),
      audio: req.body?.channels?.audio !== false,
      soundTone,
    };
    const cooldownMinutes = Math.round(
      clampNumber(req.body?.cooldownMinutes, 1, 1440, 15)
    );

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO alerts (id, user_id, symbol, condition_type, threshold_value, keyword, channels_json, cooldown_minutes, active, last_triggered_at, trigger_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, 0, ?)`
    ).run(
      id,
      req.user!.id,
      symbol,
      conditionType,
      thresholdValue,
      keyword,
      JSON.stringify(channels),
      cooldownMinutes,
      now
    );

    res.status(201).json({
      alert: {
        id,
        symbol,
        conditionType,
        thresholdValue,
        keyword: keyword || undefined,
        channels,
        cooldownMinutes,
        active: true,
        lastTriggeredAt: null,
        triggerCount: 0,
        createdAt: now,
      },
    });
  });

  router.patch('/alerts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const active = req.body?.active ? 1 : 0;
    db.prepare('UPDATE alerts SET active = ? WHERE id = ? AND user_id = ?').run(
      active,
      req.params.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  router.delete('/alerts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM alerts WHERE id = ? AND user_id = ?').run(
      req.params.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  return router;
}
