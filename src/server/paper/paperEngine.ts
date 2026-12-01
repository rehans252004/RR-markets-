import crypto from 'crypto';
import type { Database } from 'better-sqlite3';
import type {
  MarketQuote,
  PaperOrder,
  PaperPortfolioSummary,
  PaperPosition,
  PaperTrade,
} from '../../shared/types';
import { getAssetDefinition } from '../../shared/assets';
import { marketDataService } from '../providers/marketDataService';
import { logAuditEvent } from '../security/audit';

interface DbPortfolio {
  id: string;
  user_id: string;
  name: string;
  cash_balance: number;
  initial_balance: number;
  currency: string;
}

interface DbPosition {
  id: string;
  portfolio_id: string;
  user_id: string;
  symbol: string;
  quantity: number;
  avg_entry_price: number;
  realized_pnl: number;
  updated_at: string;
}

interface DbOrder {
  id: string;
  portfolio_id: string;
  user_id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  order_type: 'MARKET' | 'LIMIT';
  quantity: number;
  limit_price: number | null;
  filled_price: number | null;
  fee: number;
  status: 'PENDING' | 'FILLED' | 'CANCELLED' | 'REJECTED';
  created_at: string;
  filled_at: string | null;
}

interface DbTrade {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  entry_price: number;
  exit_price: number | null;
  fee: number;
  realized_pnl: number;
  executed_at: string;
}

export function ensurePaperPortfolio(db: Database, userId: string): DbPortfolio {
  let portfolio = db
    .prepare('SELECT * FROM paper_portfolios WHERE user_id = ?')
    .get(userId) as DbPortfolio | undefined;
  if (!portfolio) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO paper_portfolios (id, user_id, name, cash_balance, initial_balance, currency, created_at)
       VALUES (?, ?, 'Paper Trading Portfolio', 100000, 100000, 'USD', ?)`
    ).run(id, userId, now);
    portfolio = db
      .prepare('SELECT * FROM paper_portfolios WHERE id = ?')
      .get(id) as DbPortfolio;
  }
  return portfolio;
}

export function computeOrderFee(symbol: string, quantity: number, price: number): number {
  const asset = getAssetDefinition(symbol);
  if (!asset) return 0;
  if (asset.assetClass === 'FOREX' || asset.assetClass === 'FUTURES' || asset.assetClass === 'COMMODITY') {
    return Number((Math.max(1, quantity) * 2.5).toFixed(2));
  }
  return Number((quantity * price * 0.0005).toFixed(2));
}

export function executePaperFill(
  db: Database,
  params: {
    portfolio: DbPortfolio;
    userId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT';
    quantity: number;
    fillPrice: number;
    existingOrderId?: string;
  }
): { orderId: string; realizedPnl: number; fee: number } {
  const asset = getAssetDefinition(params.symbol);
  if (!asset) throw new Error('Invalid symbol');

  const multiplier = asset.contractMultiplier || 1;
  const fee = computeOrderFee(params.symbol, params.quantity, params.fillPrice);
  const now = new Date().toISOString();
  const signedQty = params.side === 'BUY' ? params.quantity : -params.quantity;
  const orderId = params.existingOrderId || crypto.randomUUID();

  let realizedPnl = 0;

  const runTx = db.transaction(() => {
    const pos = db
      .prepare('SELECT * FROM paper_positions WHERE portfolio_id = ? AND symbol = ?')
      .get(params.portfolio.id, params.symbol) as DbPosition | undefined;


    if (!pos) {
      db.prepare(
        `INSERT INTO paper_positions (id, portfolio_id, user_id, symbol, quantity, avg_entry_price, realized_pnl, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(
        crypto.randomUUID(),
        params.portfolio.id,
        params.userId,
        params.symbol,
        signedQty,
        params.fillPrice,
        now
      );
    } else if (Math.sign(pos.quantity) === Math.sign(signedQty)) {
      // Increasing existing position
      const totalAbs = Math.abs(pos.quantity) + Math.abs(signedQty);
      const newAvg =
        (Math.abs(pos.quantity) * pos.avg_entry_price +
          Math.abs(signedQty) * params.fillPrice) /
        totalAbs;
      db.prepare(
        `UPDATE paper_positions SET quantity = ?, avg_entry_price = ?, updated_at = ? WHERE id = ?`
      ).run(pos.quantity + signedQty, newAvg, now, pos.id);
    } else {
      // Reducing, closing, or flipping position
      const closeQty = Math.min(Math.abs(pos.quantity), Math.abs(signedQty));
      const direction = Math.sign(pos.quantity);
      realizedPnl =
        direction * (params.fillPrice - pos.avg_entry_price) * closeQty * multiplier;

      const remainingQty = pos.quantity + signedQty;
      if (Math.abs(remainingQty) < 1e-8) {
        db.prepare('DELETE FROM paper_positions WHERE id = ?').run(pos.id);
      } else {
        const newAvg =
          Math.sign(remainingQty) === Math.sign(pos.quantity)
            ? pos.avg_entry_price
            : params.fillPrice;
        db.prepare(
          `UPDATE paper_positions SET quantity = ?, avg_entry_price = ?, realized_pnl = realized_pnl + ?, updated_at = ? WHERE id = ?`
        ).run(remainingQty, newAvg, realizedPnl, now, pos.id);
      }
    }

    // Update cash balance by realized P/L minus fee (margin/cash-settled model across multi-asset)
    db.prepare(
      `UPDATE paper_portfolios SET cash_balance = cash_balance + ? - ? WHERE id = ?`
    ).run(realizedPnl, fee, params.portfolio.id);

    if (params.existingOrderId) {
      db.prepare(
        `UPDATE paper_orders SET filled_price = ?, fee = ?, status = 'FILLED', filled_at = ? WHERE id = ?`
      ).run(params.fillPrice, fee, now, params.existingOrderId);
    } else {
      db.prepare(
        `INSERT INTO paper_orders (id, portfolio_id, user_id, symbol, side, order_type, quantity, limit_price, filled_price, fee, status, created_at, filled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'FILLED', ?, ?)`
      ).run(
        orderId,
        params.portfolio.id,
        params.userId,
        params.symbol,
        params.side,
        params.orderType,
        params.quantity,
        params.fillPrice,
        fee,
        now,
        now
      );
    }

    db.prepare(
      `INSERT INTO paper_trades (id, portfolio_id, user_id, symbol, side, quantity, entry_price, exit_price, fee, realized_pnl, executed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.portfolio.id,
      params.userId,
      params.symbol,
      params.side,
      params.quantity,
      pos && Math.sign(pos.quantity) !== Math.sign(signedQty)
        ? pos.avg_entry_price
        : params.fillPrice,
      pos && Math.sign(pos.quantity) !== Math.sign(signedQty)
        ? params.fillPrice
        : null,
      fee,
      realizedPnl,
      now
    );
  });

  runTx();
  logAuditEvent(db, {
    userId: params.userId,
    action: 'PAPER_ORDER_FILLED',
    targetType: 'paper_order',
    targetId: orderId,
    details: {
      symbol: params.symbol,
      side: params.side,
      quantity: params.quantity,
      fillPrice: params.fillPrice,
      fee,
      realizedPnl,
    },
  });

  return { orderId, realizedPnl, fee };
}

export function evaluatePendingLimitOrders(
  db: Database,
  quote: MarketQuote
): void {
  const pending = db
    .prepare(
      `SELECT * FROM paper_orders WHERE status = 'PENDING' AND order_type = 'LIMIT' AND symbol = ?`
    )
    .all(quote.symbol) as DbOrder[];

  for (const order of pending) {
    if (!order.limit_price) continue;
    const shouldFill =
      (order.side === 'BUY' && quote.ask <= order.limit_price) ||
      (order.side === 'SELL' && quote.bid >= order.limit_price);
    if (!shouldFill) continue;

    const portfolio = ensurePaperPortfolio(db, order.user_id);
    executePaperFill(db, {
      portfolio,
      userId: order.user_id,
      symbol: order.symbol,
      side: order.side,
      orderType: 'LIMIT',
      quantity: order.quantity,
      fillPrice: order.limit_price,
      existingOrderId: order.id,
    });
  }
}

export async function getPaperPortfolioSummary(
  db: Database,
  userId: string
): Promise<PaperPortfolioSummary> {
  const portfolio = ensurePaperPortfolio(db, userId);

  const rawPositions = db
    .prepare('SELECT * FROM paper_positions WHERE portfolio_id = ?')
    .all(portfolio.id) as DbPosition[];

  const rawOrders = db
    .prepare(
      'SELECT * FROM paper_orders WHERE portfolio_id = ? ORDER BY created_at DESC LIMIT 100'
    )
    .all(portfolio.id) as DbOrder[];

  const rawTrades = db
    .prepare(
      'SELECT * FROM paper_trades WHERE portfolio_id = ? ORDER BY executed_at DESC LIMIT 100'
    )
    .all(portfolio.id) as DbTrade[];

  let unrealizedPnlTotal = 0;
  let grossExposure = 0;

  const positions = await Promise.all(
    rawPositions.map(async (pos) => {
      const asset = getAssetDefinition(pos.symbol);
      const quote = await marketDataService.getQuote(pos.symbol);
      const currentPrice = quote?.price ?? pos.avg_entry_price;
      const multiplier = asset?.contractMultiplier || 1;
      const unrealizedPnl =
        (currentPrice - pos.avg_entry_price) * pos.quantity * multiplier;
      const marketValue = Math.abs(pos.quantity) * currentPrice * multiplier;
      const basis = Math.abs(pos.quantity) * pos.avg_entry_price * multiplier;
      const unrealizedPnlPct = basis > 0 ? (unrealizedPnl / basis) * 100 : 0;

      unrealizedPnlTotal += unrealizedPnl;
      grossExposure += marketValue;

      const mapped: PaperPosition = {
        id: pos.id,
        symbol: pos.symbol,
        quantity: pos.quantity,
        avgEntryPrice: pos.avg_entry_price,
        realizedPnl: pos.realized_pnl,
        updatedAt: pos.updated_at,
      };

      return {
        ...mapped,
        currentPrice,
        marketValue,
        unrealizedPnl,
        unrealizedPnlPct,
      };
    })
  );

  const realizedPnlTotal = rawTrades.reduce((acc, t) => acc + t.realized_pnl, 0);
  const totalFees = rawTrades.reduce((acc, t) => acc + t.fee, 0);
  const equity = portfolio.cash_balance + unrealizedPnlTotal;
  const totalReturnPct =
    ((equity - portfolio.initial_balance) / portfolio.initial_balance) * 100;

  // Build chronological equity curve & max drawdown
  const chronoTrades = [...rawTrades].reverse();
  let runningEq = portfolio.initial_balance;
  let peakEq = runningEq;
  let maxDd = 0;
  const equityCurve: { time: string; equity: number }[] = [
    {
      time: chronoTrades[0]?.executed_at || new Date(Date.now() - 86400000).toISOString(),
      equity: portfolio.initial_balance,
    },
  ];
  for (const t of chronoTrades) {
    runningEq += t.realized_pnl - t.fee;
    peakEq = Math.max(peakEq, runningEq);
    const dd = peakEq > 0 ? ((peakEq - runningEq) / peakEq) * 100 : 0;
    maxDd = Math.max(maxDd, dd);
    equityCurve.push({ time: t.executed_at, equity: Number(runningEq.toFixed(2)) });
  }
  equityCurve.push({ time: new Date().toISOString(), equity: Number(equity.toFixed(2)) });

  const closingTrades = rawTrades.filter((t) => t.exit_price !== null);
  const wins = closingTrades.filter((t) => t.realized_pnl > 0).length;
  const winRatePct = closingTrades.length > 0 ? (wins / closingTrades.length) * 100 : 0;

  const orders: PaperOrder[] = rawOrders.map((o) => ({
    id: o.id,
    symbol: o.symbol,
    side: o.side,
    orderType: o.order_type,
    quantity: o.quantity,
    limitPrice: o.limit_price,
    filledPrice: o.filled_price,
    fee: o.fee,
    status: o.status,
    createdAt: o.created_at,
    filledAt: o.filled_at,
  }));

  const trades: PaperTrade[] = rawTrades.map((t) => ({
    id: t.id,
    symbol: t.symbol,
    side: t.side,
    quantity: t.quantity,
    entryPrice: t.entry_price,
    exitPrice: t.exit_price,
    fee: t.fee,
    realizedPnl: t.realized_pnl,
    executedAt: t.executed_at,
  }));

  return {
    id: portfolio.id,
    name: portfolio.name,
    cashBalance: Number(portfolio.cash_balance.toFixed(2)),
    initialBalance: portfolio.initial_balance,
    equity: Number(equity.toFixed(2)),
    unrealizedPnl: Number(unrealizedPnlTotal.toFixed(2)),
    realizedPnl: Number(realizedPnlTotal.toFixed(2)),
    totalFees: Number(totalFees.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    winRatePct: Number(winRatePct.toFixed(1)),
    grossExposure: Number(grossExposure.toFixed(2)),
    positions,
    orders,
    trades,
    equityCurve,
  };
}
