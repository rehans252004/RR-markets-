import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import { getAssetDefinition } from '../../shared/assets';
import {
  computeOrderFee,
  ensurePaperPortfolio,
  executePaperFill,
  getPaperPortfolioSummary,
} from '../paper/paperEngine';
import { marketDataService } from '../providers/marketDataService';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { logAuditEvent } from '../security/audit';
import { clampNumber, sanitizeSymbol } from '../security/sanitize';

export function createPaperRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.get('/portfolio', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const summary = await getPaperPortfolioSummary(db, req.user!.id);
      res.json({ portfolio: summary });
    } catch {
      res.status(500).json({ error: 'Failed to load paper trading portfolio.' });
    }
  });

  router.post('/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    const symbol = sanitizeSymbol(req.body?.symbol);
    const asset = getAssetDefinition(symbol);
    if (!asset) {
      res.status(400).json({ error: 'Invalid trading symbol.' });
      return;
    }

    const side = req.body?.side === 'SELL' ? 'SELL' : req.body?.side === 'BUY' ? 'BUY' : null;
    if (!side) {
      res.status(400).json({ error: 'Order side must be BUY or SELL.' });
      return;
    }

    const orderType =
      req.body?.orderType === 'LIMIT'
        ? 'LIMIT'
        : req.body?.orderType === 'MARKET'
          ? 'MARKET'
          : null;
    if (!orderType) {
      res.status(400).json({ error: 'Order type must be MARKET or LIMIT.' });
      return;
    }

    const quantity = clampNumber(req.body?.quantity, 0.01, 10000, 0);
    if (quantity <= 0) {
      res.status(400).json({ error: 'Quantity must be greater than zero.' });
      return;
    }

    const quote = await marketDataService.getQuote(symbol);
    if (!quote) {
      res.status(503).json({ error: `Live quote unavailable for ${symbol}.` });
      return;
    }

    const portfolio = ensurePaperPortfolio(db, req.user!.id);
    const execPrice = side === 'BUY' ? quote.ask : quote.bid;

    if (orderType === 'MARKET') {
      const result = executePaperFill(db, {
        portfolio,
        userId: req.user!.id,
        symbol,
        side,
        orderType: 'MARKET',
        quantity,
        fillPrice: execPrice,
      });
      const summary = await getPaperPortfolioSummary(db, req.user!.id);
      res.status(201).json({
        status: 'FILLED',
        orderId: result.orderId,
        filledPrice: execPrice,
        fee: result.fee,
        realizedPnl: result.realizedPnl,
        portfolio: summary,
      });
      return;
    }

    // LIMIT order
    const limitPrice = clampNumber(req.body?.limitPrice, 0.00001, 1e8, 0);
    if (limitPrice <= 0) {
      res.status(400).json({ error: 'Valid limit price is required for LIMIT orders.' });
      return;
    }

    const immediateFill =
      (side === 'BUY' && quote.ask <= limitPrice) ||
      (side === 'SELL' && quote.bid >= limitPrice);

    if (immediateFill) {
      const result = executePaperFill(db, {
        portfolio,
        userId: req.user!.id,
        symbol,
        side,
        orderType: 'LIMIT',
        quantity,
        fillPrice: execPrice,
      });
      const summary = await getPaperPortfolioSummary(db, req.user!.id);
      res.status(201).json({
        status: 'FILLED',
        orderId: result.orderId,
        filledPrice: execPrice,
        fee: result.fee,
        realizedPnl: result.realizedPnl,
        portfolio: summary,
      });
      return;
    }

    const orderId = crypto.randomUUID();
    const now = new Date().toISOString();
    const estFee = computeOrderFee(symbol, quantity, limitPrice);
    db.prepare(
      `INSERT INTO paper_orders (id, portfolio_id, user_id, symbol, side, order_type, quantity, limit_price, filled_price, fee, status, created_at, filled_at)
       VALUES (?, ?, ?, ?, ?, 'LIMIT', ?, ?, NULL, ?, 'PENDING', ?, NULL)`
    ).run(orderId, portfolio.id, req.user!.id, symbol, side, quantity, limitPrice, estFee, now);

    logAuditEvent(db, {
      userId: req.user!.id,
      action: 'PAPER_LIMIT_PLACED',
      targetType: 'paper_order',
      targetId: orderId,
      details: { symbol, side, quantity, limitPrice },
      ipAddress: req.ip,
    });

    const summary = await getPaperPortfolioSummary(db, req.user!.id);
    res.status(201).json({
      status: 'PENDING',
      orderId,
      portfolio: summary,
    });
  });

  router.delete('/orders/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const result = db
      .prepare(
        `UPDATE paper_orders SET status = 'CANCELLED' WHERE id = ? AND user_id = ? AND status = 'PENDING'`
      )
      .run(req.params.id, req.user!.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Pending order not found.' });
      return;
    }
    const summary = await getPaperPortfolioSummary(db, req.user!.id);
    res.json({ portfolio: summary });
  });

  router.post('/reset', requireAuth, async (req: AuthenticatedRequest, res) => {
    const portfolio = ensurePaperPortfolio(db, req.user!.id);
    const resetTx = db.transaction(() => {
      db.prepare('DELETE FROM paper_positions WHERE portfolio_id = ?').run(portfolio.id);
      db.prepare('DELETE FROM paper_orders WHERE portfolio_id = ?').run(portfolio.id);
      db.prepare('DELETE FROM paper_trades WHERE portfolio_id = ?').run(portfolio.id);
      db.prepare('UPDATE paper_portfolios SET cash_balance = 100000 WHERE id = ?').run(
        portfolio.id
      );
    });
    resetTx();
    logAuditEvent(db, {
      userId: req.user!.id,
      action: 'PAPER_PORTFOLIO_RESET',
      targetType: 'paper_portfolio',
      targetId: portfolio.id,
      ipAddress: req.ip,
    });
    const summary = await getPaperPortfolioSummary(db, req.user!.id);
    res.json({ portfolio: summary });
  });

  return router;
}
