import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import { getAssetDefinition } from '../../shared/assets';
import { getPaperPortfolioSummary } from '../paper/paperEngine';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { logAuditEvent } from '../security/audit';
import { clampNumber, sanitizeSymbol, sanitizeText } from '../security/sanitize';

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', 'MAX'];

export function createCommunityRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.get('/posts', async (req: AuthenticatedRequest, res) => {
    const symbolFilter =
      typeof req.query.symbol === 'string' && req.query.symbol.trim()
        ? sanitizeSymbol(req.query.symbol)
        : null;

    const blockedIds = req.user
      ? new Set(
          (
            db
              .prepare('SELECT blocked_id FROM community_blocks WHERE blocker_id = ?')
              .all(req.user.id) as { blocked_id: string }[]
          ).map((r) => r.blocked_id)
        )
      : new Set<string>();

    const rows = db
      .prepare(
        `SELECT p.*, u.name as author_name, u.is_verified_trader as author_verified,
                (SELECT COUNT(*) FROM community_reactions r WHERE r.post_id = p.id) as likes_count,
                (SELECT COUNT(*) FROM community_comments c WHERE c.post_id = p.id) as comments_count
         FROM community_posts p
         JOIN users u ON u.id = p.user_id
         ${symbolFilter ? 'WHERE p.symbol = ?' : ''}
         ORDER BY p.created_at DESC LIMIT 50`
      )
      .all(...(symbolFilter ? [symbolFilter] : [])) as any[];

    const posts = [];
    for (const r of rows) {
      if (blockedIds.has(r.user_id)) continue;

      const likedByMe = req.user
        ? Boolean(
            db
              .prepare(
                'SELECT 1 FROM community_reactions WHERE post_id = ? AND user_id = ?'
              )
              .get(r.id, req.user.id)
          )
        : false;

      let paperReturnPct: number | null = null;
      try {
        const summary = await getPaperPortfolioSummary(db, r.user_id);
        paperReturnPct = summary.totalReturnPct;
      } catch {
        paperReturnPct = null;
      }

      posts.push({
        id: r.id,
        userId: r.user_id,
        authorName: r.author_name,
        authorVerified: Boolean(r.author_verified),
        symbol: r.symbol,
        timeframe: r.timeframe,
        bias: r.bias,
        title: r.title,
        analysis: r.analysis,
        entryPrice: r.entry_price ?? undefined,
        targetPrice: r.target_price ?? undefined,
        stopPrice: r.stop_price ?? undefined,
        likesCount: r.likes_count,
        commentsCount: r.comments_count,
        likedByMe,
        authorPaperReturnPct: paperReturnPct,
        createdAt: r.created_at,
      });
    }

    res.json({
      posts,
      disclaimer:
        'Community posts represent individual user opinions and simulated ideas only, not verified financial advice.',
    });
  });

  router.post('/posts', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.user!.isVerifiedTrader) {
      res.status(403).json({ error: 'Only verified users can publish trade ideas.' });
      return;
    }

    // Anti-spam: 1 post per 20 seconds per user
    const recent = db
      .prepare(
        'SELECT created_at FROM community_posts WHERE user_id = ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(req.user!.id) as { created_at: string } | undefined;
    if (recent && Date.now() - new Date(recent.created_at).getTime() < 20000) {
      res
        .status(429)
        .json({ error: 'Please wait a few seconds before posting another idea.' });
      return;
    }

    const symbol = sanitizeSymbol(req.body?.symbol);
    if (!getAssetDefinition(symbol)) {
      res.status(400).json({ error: 'Select a valid market symbol.' });
      return;
    }

    const timeframe = TIMEFRAMES.includes(req.body?.timeframe) ? req.body.timeframe : '1h';
    const bias = ['Bullish', 'Bearish', 'Neutral'].includes(req.body?.bias)
      ? req.body.bias
      : 'Neutral';
    const title = sanitizeText(req.body?.title, 120);
    const analysis = sanitizeText(req.body?.analysis, 1200);

    if (title.length < 5 || analysis.length < 15) {
      res.status(400).json({
        error: 'Provide a descriptive title (5+ chars) and thesis (15+ chars).',
      });
      return;
    }

    const entryPrice = req.body?.entryPrice
      ? clampNumber(req.body.entryPrice, 0.0001, 1e8, 0)
      : null;
    const targetPrice = req.body?.targetPrice
      ? clampNumber(req.body.targetPrice, 0.0001, 1e8, 0)
      : null;
    const stopPrice = req.body?.stopPrice
      ? clampNumber(req.body.stopPrice, 0.0001, 1e8, 0)
      : null;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO community_posts (id, user_id, symbol, timeframe, bias, title, analysis, entry_price, target_price, stop_price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      symbol,
      timeframe,
      bias,
      title,
      analysis,
      entryPrice,
      targetPrice,
      stopPrice,
      now
    );

    res.status(201).json({ id });
  });

  router.get('/posts/:id/comments', (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, u.name as author_name, u.is_verified_trader as author_verified
         FROM community_comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.post_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(req.params.id) as any[];

    res.json({
      comments: rows.map((c) => ({
        id: c.id,
        postId: c.post_id,
        userId: c.user_id,
        authorName: c.author_name,
        authorVerified: Boolean(c.author_verified),
        body: c.body,
        createdAt: c.created_at,
      })),
    });
  });

  router.post('/posts/:id/comments', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = sanitizeText(req.body?.body, 500);
    if (body.length < 2) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO community_comments (id, post_id, user_id, body, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, req.params.id, req.user!.id, body, now);

    res.status(201).json({
      comment: {
        id,
        postId: req.params.id,
        userId: req.user!.id,
        authorName: req.user!.name,
        authorVerified: req.user!.isVerifiedTrader,
        body,
        createdAt: now,
      },
    });
  });

  router.post('/posts/:id/react', requireAuth, (req: AuthenticatedRequest, res) => {
    const existing = db
      .prepare('SELECT 1 FROM community_reactions WHERE post_id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id);

    if (existing) {
      db.prepare('DELETE FROM community_reactions WHERE post_id = ? AND user_id = ?').run(
        req.params.id,
        req.user!.id
      );
    } else {
      db.prepare(
        'INSERT INTO community_reactions (post_id, user_id, created_at) VALUES (?, ?, ?)'
      ).run(req.params.id, req.user!.id, new Date().toISOString());
    }

    const count = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM community_reactions WHERE post_id = ?')
        .get(req.params.id) as { cnt: number }
    ).cnt;
    res.json({ liked: !existing, likesCount: count });
  });

  router.post('/follow', requireAuth, (req: AuthenticatedRequest, res) => {
    const targetUserId = sanitizeText(req.body?.userId, 64);
    if (!targetUserId || targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM community_follows WHERE follower_id = ? AND followee_id = ?')
      .get(req.user!.id, targetUserId);
    if (existing) {
      db.prepare(
        'DELETE FROM community_follows WHERE follower_id = ? AND followee_id = ?'
      ).run(req.user!.id, targetUserId);
    } else {
      db.prepare(
        'INSERT INTO community_follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)'
      ).run(req.user!.id, targetUserId, new Date().toISOString());
    }
    res.json({ following: !existing });
  });

  router.post('/block', requireAuth, (req: AuthenticatedRequest, res) => {
    const targetUserId = sanitizeText(req.body?.userId, 64);
    if (!targetUserId || targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    db.prepare(
      'INSERT OR IGNORE INTO community_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)'
    ).run(req.user!.id, targetUserId, new Date().toISOString());
    res.json({ blocked: true });
  });

  router.post('/report', requireAuth, (req: AuthenticatedRequest, res) => {
    const targetType = sanitizeText(req.body?.targetType || 'post', 24);
    const targetId = sanitizeText(req.body?.targetId || '', 64);
    const reason = sanitizeText(req.body?.reason || '', 240);
    if (!targetId || reason.length < 4) {
      res.status(400).json({ error: 'Provide a report reason.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO community_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`
    ).run(id, req.user!.id, targetType, targetId, reason, new Date().toISOString());

    logAuditEvent(db, {
      userId: req.user!.id,
      action: 'COMMUNITY_REPORT_FILED',
      targetType,
      targetId,
      details: { reason },
      ipAddress: req.ip,
    });
    res.status(201).json({ id, status: 'open' });
  });

  router.get('/leaderboard', async (_req, res) => {
    // Combine transparent registered paper trading users + RR Markets prop benchmark entries
    const users = db
      .prepare('SELECT id, name, country FROM users LIMIT 20')
      .all() as { id: string; name: string; country: string }[];

    const rows: {
      name: string;
      region: string;
      returnPct: number;
      isPlatformTrader: boolean;
      userId?: string;
    }[] = [
      { name: 'AlphaWolf', region: 'IN', returnPct: 12.4, isPlatformTrader: false },
      { name: 'PipHunter', region: 'AE', returnPct: 10.8, isPlatformTrader: false },
      { name: 'NovaFX', region: 'UK', returnPct: 9.6, isPlatformTrader: false },
      { name: 'QuantMira', region: 'SG', returnPct: 8.9, isPlatformTrader: false },
      { name: 'SwingKing', region: 'DE', returnPct: 7.7, isPlatformTrader: false },
    ];

    for (const u of users) {
      try {
        const paper = await getPaperPortfolioSummary(db, u.id);
        rows.push({
          name: u.name,
          region: u.country.slice(0, 2).toUpperCase(),
          returnPct: paper.totalReturnPct,
          isPlatformTrader: true,
          userId: u.id,
        });
      } catch {
        // ignore
      }
    }

    rows.sort((a, b) => b.returnPct - a.returnPct);
    res.json({ leaderboard: rows });
  });

  return router;
}
