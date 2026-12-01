import crypto from 'crypto';
import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import { getAssetDefinition } from '../../shared/assets';
import {
  computeFuturesMicroUnits,
  computePropConsistencyPct,
  computePropDrawdownFloor,
  getEffectiveProfitSplit,
  getPropFee,
  PROP_SIZES,
  PROP_TYPES,
} from '../../shared/propFirm';
import type {
  PropAccountState,
  PropClosedTrade,
  PropOpenPosition,
  PropPayoutCycle,
  PropPlanType,
} from '../../shared/types';
import { serverConfig } from '../config';
import { marketDataService } from '../providers/marketDataService';
import {
  attachOptionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../security/auth';
import { logAuditEvent } from '../security/audit';
import { clampNumber, sanitizeSymbol, sanitizeText } from '../security/sanitize';

function mapPropRow(row: any, kycRequired: boolean): PropAccountState {
  return {
    planType: (row.plan_type in PROP_TYPES ? row.plan_type : 'two') as PropPlanType,
    planSize: row.plan_size,
    couponApplied: row.coupon_applied,
    paid: Boolean(row.paid),
    phase: row.phase === 'F' ? 'F' : Number(row.phase) || 1,
    profit: row.profit,
    highWaterMark: row.high_water_mark,
    dayStartEquity: row.day_start_equity,
    failed: Boolean(row.failed),
    positions: JSON.parse(row.positions_json || '[]'),
    kycRequired,
    kycStatus: row.kyc_status || 'none',
    kycDocName: row.kyc_doc_name || '',
    payoutCycle: (['tuesday', 'biweekly', 'on_demand'].includes(row.payout_cycle)
      ? row.payout_cycle
      : 'biweekly') as PropPayoutCycle,
    splitUpgrade: Boolean(row.split_upgrade),
    challengeBonusEarned: Number(row.challenge_bonus || 0),
    tradingDays: Number(row.trading_days || 0),
    isFreeTrial: Boolean(row.is_free_trial),
    tradeHistory: JSON.parse(row.trade_history_json || '[]'),
  };
}

function getKycRequired(db: Database): boolean {
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get('kyc_required') as { value: string } | undefined;
  return row?.value === 'true';
}

function ensurePropAccount(db: Database, userId: string): any {
  let row = db
    .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
    .get(userId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO prop_accounts (user_id, plan_type, plan_size, coupon_applied, paid, phase, profit, high_water_mark, day_start_equity, failed, positions_json, kyc_status, kyc_doc_name, payout_cycle, split_upgrade, challenge_bonus, trading_days, is_free_trial, trade_history_json, updated_at)
       VALUES (?, 'two', 50000, 0, 0, '1', 0, 50000, 50000, 0, '[]', 'none', '', 'biweekly', 0, 0, 0, 0, '[]', ?)`
    ).run(userId, now);
    row = db.prepare('SELECT * FROM prop_accounts WHERE user_id = ?').get(userId);
  }
  return row;
}

function mapPayoutRow(p: any) {
  return {
    id: p.id,
    date: p.date,
    method: p.method,
    destination: p.destination,
    amount: p.amount,
    status: p.status,
    sourceType: p.source_type || 'prop',
    txRef: p.tx_ref || null,
    reviewedAt: p.reviewed_at || null,
  };
}

function resolvePublicOrigin(req: any): string {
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
    return `${forwardedProto}://${forwardedHost}`;
  }
  return serverConfig.appUrl.replace(/\/$/, '');
}

function activatePropAccountFromOrder(
  db: Database,
  params: {
    userId: string;
    planType: PropPlanType;
    planSize: number;
    couponApplied: number;
    payoutCycle: PropPayoutCycle;
    splitUpgrade: boolean;
    feePaid: number;
    paymentProvider: string;
    ipAddress?: string;
  }
) {
  const cfg = PROP_TYPES[params.planType];
  const phase = cfg.phases.length > 0 ? '1' : 'F';
  const now = new Date().toISOString();

  ensurePropAccount(db, params.userId);
  db.prepare(
    `UPDATE prop_accounts
     SET plan_type = ?, plan_size = ?, coupon_applied = ?, paid = 1, phase = ?, profit = 0, high_water_mark = ?, day_start_equity = ?, failed = 0, positions_json = '[]', payout_cycle = ?, split_upgrade = ?, challenge_bonus = 0, trading_days = 0, is_free_trial = 0, trade_history_json = '[]', updated_at = ?
     WHERE user_id = ?`
  ).run(
    params.planType,
    params.planSize,
    params.couponApplied,
    phase,
    params.planSize,
    params.planSize,
    params.payoutCycle,
    params.splitUpgrade ? 1 : 0,
    now,
    params.userId
  );

  logAuditEvent(db, {
    userId: params.userId,
    action: 'PROP_CHALLENGE_ACTIVATED',
    targetType: 'prop_account',
    targetId: params.userId,
    details: {
      planType: params.planType,
      planSize: params.planSize,
      payoutCycle: params.payoutCycle,
      splitUpgrade: params.splitUpgrade,
      feePaid: params.feePaid,
      paymentProvider: params.paymentProvider,
    },
    ipAddress: params.ipAddress,
  });
}

function verifyStripeWebhookSignature(
  rawBody: Buffer,
  sigHeader: string,
  secret: string
): boolean {
  if (!sigHeader || !secret) return false;
  const parts = Object.fromEntries(
    sigHeader.split(',').map((kv) => {
      const [k, v] = kv.trim().split('=');
      return [k, v];
    })
  );
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(ageSec) || ageSec > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'hex');
  const providedBuf = Buffer.from(v1, 'hex');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function createPropRouter(db: Database): Router {
  const router = Router();
  router.use(attachOptionalAuth(db));

  router.get('/checkout-config', (_req, res) => {
    res.json({
      stripeConfigured: Boolean(serverConfig.stripeSecretKey),
    });
  });

  router.post('/stripe-webhook', (req, res) => {
    if (!serverConfig.stripeSecretKey || !serverConfig.stripeWebhookSecret) {
      res.status(503).json({ error: 'Stripe webhook not configured.' });
      return;
    }
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}));
    const sig = String(req.headers['stripe-signature'] || '');
    if (!verifyStripeWebhookSignature(rawBody, sig, serverConfig.stripeWebhookSecret)) {
      res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      return;
    }

    try {
      const event = JSON.parse(rawBody.toString('utf8')) as {
        type?: string;
        data?: { object?: { id?: string; payment_status?: string; metadata?: Record<string, string> } };
      };
      if (event.type === 'checkout.session.completed' && event.data?.object?.id) {
        const sessionId = event.data.object.id;
        const order = db
          .prepare('SELECT * FROM prop_orders WHERE stripe_session_id = ?')
          .get(sessionId) as any;
        if (order && order.status !== 'paid' && event.data.object.payment_status === 'paid') {
          const tx = db.transaction(() => {
            db.prepare('UPDATE prop_orders SET status = ?, paid_at = ? WHERE id = ?').run(
              'paid',
              new Date().toISOString(),
              order.id
            );
            activatePropAccountFromOrder(db, {
              userId: order.user_id,
              planType: order.plan_type as PropPlanType,
              planSize: Number(order.plan_size),
              couponApplied: order.coupon_code === 'RR10' ? 0.1 : 0,
              payoutCycle: order.payout_cycle as PropPayoutCycle,
              splitUpgrade: Boolean(order.split_upgrade),
              feePaid: Number(order.amount_cents || 0) / 100,
              paymentProvider: 'stripe',
            });
          });
          tx();
        }
      }
      res.json({ received: true });
    } catch {
      res.status(400).json({ error: 'Invalid webhook payload.' });
    }
  });

  router.get('/account', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    const payouts = db
      .prepare('SELECT * FROM prop_payouts WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as any[];

    res.json({
      account: mapPropRow(row, getKycRequired(db)),
      payouts: payouts.map(mapPayoutRow),
    });
  });

  router.post('/checkout', requireAuth, async (req: AuthenticatedRequest, res) => {
    const planType = String(req.body?.planType || 'two') as PropPlanType;
    const planSize = Number(req.body?.planSize || 50000);
    const couponCode = sanitizeText(req.body?.couponCode || '', 20).toUpperCase();
    const payoutCycle = (['tuesday', 'biweekly', 'on_demand'].includes(
      req.body?.payoutCycle
    )
      ? req.body.payoutCycle
      : 'biweekly') as PropPayoutCycle;
    const splitUpgrade = Boolean(req.body?.splitUpgrade);

    if (!(planType in PROP_TYPES) || !PROP_SIZES.includes(planSize as any)) {
      res.status(400).json({ error: 'Invalid account type or size.' });
      return;
    }

    const cfg = PROP_TYPES[planType];
    if (!cfg.availableSizes.includes(planSize)) {
      res.status(400).json({
        error: `${cfg.name} is available for ${cfg.availableSizes.map((s) => '$' + s.toLocaleString()).join(', ')} accounts.`,
      });
      return;
    }

    const coupon = couponCode === 'RR10' ? 0.1 : 0;
    const fee = Math.round(
      getPropFee(planType, planSize, { splitUpgrade, payoutCycle }) * (1 - coupon)
    );
    const amountCents = Math.max(100, Math.round(fee * 100));
    const orderId = crypto.randomUUID();
    const now = new Date().toISOString();

    if (serverConfig.stripeSecretKey) {
      const origin = resolvePublicOrigin(req);
      const form = new URLSearchParams({
        mode: 'payment',
        'payment_method_types[0]': 'card',
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][product_data][name]': `${cfg.name} ($${planSize.toLocaleString()} Prop Evaluation)`,
        'line_items[0][price_data][product_data][description]': `RR Markets ${cfg.marketGroup === 'futures' ? 'CME Futures' : 'Forex/CFD'} evaluation`,
        'line_items[0][price_data][unit_amount]': String(amountCents),
        'line_items[0][quantity]': '1',
        customer_email: req.user!.email,
        success_url: `${origin}/?checkout_session_id={CHECKOUT_SESSION_ID}#checkout`,
        cancel_url: `${origin}/#checkout`,
        'metadata[orderId]': orderId,
        'metadata[userId]': req.user!.id,
        'metadata[planType]': planType,
        'metadata[planSize]': String(planSize),
      });

      try {
        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${serverConfig.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const stripeData = (await stripeRes.json()) as {
          id?: string;
          url?: string;
          error?: { message?: string };
        };
        if (!stripeRes.ok || !stripeData.id || !stripeData.url) {
          res.status(502).json({
            error: stripeData.error?.message || 'Unable to create Stripe Checkout session.',
          });
          return;
        }

        db.prepare(
          `INSERT INTO prop_orders (id, user_id, plan_type, plan_size, coupon_code, payout_cycle, split_upgrade, amount_cents, currency, payment_provider, stripe_session_id, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'usd', 'stripe', ?, 'pending', ?)`
        ).run(
          orderId,
          req.user!.id,
          planType,
          planSize,
          coupon > 0 ? 'RR10' : '',
          payoutCycle,
          splitUpgrade ? 1 : 0,
          amountCents,
          stripeData.id,
          now
        );

        res.json({
          mode: 'stripe',
          orderId,
          sessionId: stripeData.id,
          checkoutUrl: stripeData.url,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to reach Stripe Checkout API.' });
        return;
      }
    }

    // Without STRIPE_SECRET_KEY configured, allow admin-only comp activation so non-admins cannot bypass payment
    if (req.user!.role !== 'admin') {
      res.status(402).json({
        error:
          'Live card payments are awaiting Stripe configuration. Add STRIPE_SECRET_KEY in Settings → Secrets to accept public payments.',
        stripeRequired: true,
      });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO prop_orders (id, user_id, plan_type, plan_size, coupon_code, payout_cycle, split_upgrade, amount_cents, currency, payment_provider, status, created_at, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'usd', 'admin_comp', 'paid', ?, ?)`
      ).run(
        orderId,
        req.user!.id,
        planType,
        planSize,
        coupon > 0 ? 'RR10' : '',
        payoutCycle,
        splitUpgrade ? 1 : 0,
        now,
        now
      );

      activatePropAccountFromOrder(db, {
        userId: req.user!.id,
        planType,
        planSize,
        couponApplied: coupon,
        payoutCycle,
        splitUpgrade,
        feePaid: 0,
        paymentProvider: 'admin_comp',
        ipAddress: req.ip,
      });
    });
    tx();

    const row = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ mode: 'direct', account: mapPropRow(row, getKycRequired(db)) });
  });

  router.post('/checkout/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
    const sessionId = sanitizeText(req.body?.sessionId || '', 120);
    if (!sessionId || !serverConfig.stripeSecretKey) {
      res.status(400).json({ error: 'Invalid verification session.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM prop_orders WHERE stripe_session_id = ? AND user_id = ?')
      .get(sessionId, req.user!.id) as any;
    if (!order) {
      res.status(404).json({ error: 'Checkout order not found.' });
      return;
    }

    if (order.status === 'paid') {
      const row = db
        .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
        .get(req.user!.id);
      res.json({ verified: true, account: mapPropRow(row, getKycRequired(db)) });
      return;
    }

    const stripeRes = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: {
          Authorization: `Bearer ${serverConfig.stripeSecretKey}`,
        },
      }
    );
    const session = (await stripeRes.json()) as {
      payment_status?: string;
      metadata?: Record<string, string>;
    };
    if (
      !stripeRes.ok ||
      session.payment_status !== 'paid' ||
      session.metadata?.userId !== req.user!.id
    ) {
      res.status(402).json({ error: 'Stripe payment has not been completed yet.' });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare('UPDATE prop_orders SET status = ?, paid_at = ? WHERE id = ?').run(
        'paid',
        new Date().toISOString(),
        order.id
      );
      activatePropAccountFromOrder(db, {
        userId: req.user!.id,
        planType: order.plan_type as PropPlanType,
        planSize: Number(order.plan_size),
        couponApplied: order.coupon_code === 'RR10' ? 0.1 : 0,
        payoutCycle: order.payout_cycle as PropPayoutCycle,
        splitUpgrade: Boolean(order.split_upgrade),
        feePaid: Number(order.amount_cents || 0) / 100,
        paymentProvider: 'stripe',
        ipAddress: req.ip,
      });
    });
    tx();

    const row = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ verified: true, account: mapPropRow(row, getKycRequired(db)) });
  });

  router.patch('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    ensurePropAccount(db, req.user!.id);
    const payoutCycle = (['tuesday', 'biweekly', 'on_demand'].includes(
      req.body?.payoutCycle
    )
      ? req.body.payoutCycle
      : 'biweekly') as PropPayoutCycle;
    db.prepare(
      'UPDATE prop_accounts SET payout_cycle = ?, updated_at = ? WHERE user_id = ?'
    ).run(payoutCycle, new Date().toISOString(), req.user!.id);
    const row = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ account: mapPropRow(row, getKycRequired(db)) });
  });

  router.post('/positions', requireAuth, async (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    if (!row.paid) {
      res.status(400).json({ error: 'Activate a challenge or free trial account first.' });
      return;
    }
    if (row.failed) {
      res.status(400).json({ error: 'Account breached. Reset challenge to continue.' });
      return;
    }

    const symbol = sanitizeSymbol(req.body?.symbol);
    const asset = getAssetDefinition(symbol);
    if (!asset) {
      res.status(400).json({ error: 'Invalid symbol.' });
      return;
    }

    const direction = req.body?.direction === -1 ? -1 : 1;
    const isFutures = asset.assetClass === 'FUTURES';
    let lots = clampNumber(req.body?.lots, isFutures ? 1 : 0.01, 50, isFutures ? 1 : 0.5);
    if (isFutures) lots = Math.round(lots);

    const quote = await marketDataService.getQuote(symbol);
    if (!quote) {
      res.status(503).json({ error: 'Quote unavailable.' });
      return;
    }

    const cfg = PROP_TYPES[row.plan_type as PropPlanType];
    const positions: PropOpenPosition[] = JSON.parse(row.positions_json || '[]');
    if (cfg.maxMicroContracts && !row.is_free_trial) {
      if (!isFutures) {
        res.status(400).json({
          error: `${cfg.name} supports Futures contracts only (up to ${cfg.maxMiniContracts ?? 2} mini or ${cfg.maxMicroContracts} micro contracts).`,
        });
        return;
      }
      const nextUnits = computeFuturesMicroUnits([...positions, { symbol, lots }]);
      if (nextUnits > cfg.maxMicroContracts) {
        res.status(400).json({
          error: `Contract limit exceeded: ${cfg.name} allows up to ${cfg.maxMiniContracts ?? 2} mini or ${cfg.maxMicroContracts} micro contracts open.`,
        });
        return;
      }
    }

    positions.push({
      id: crypto.randomUUID(),
      symbol,
      direction,
      lots,
      entryPrice: quote.price,
      openedAt: new Date().toISOString(),
    });

    db.prepare('UPDATE prop_accounts SET positions_json = ?, updated_at = ? WHERE user_id = ?').run(
      JSON.stringify(positions),
      new Date().toISOString(),
      req.user!.id
    );

    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.status(201).json({ account: mapPropRow(updated, getKycRequired(db)) });
  });

  router.post('/positions/:id/close', requireAuth, async (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    const positions: PropOpenPosition[] = JSON.parse(row.positions_json || '[]');
    const idx = positions.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Position not found.' });
      return;
    }

    const pos = positions[idx];
    const asset = getAssetDefinition(pos.symbol);
    const quote = await marketDataService.getQuote(pos.symbol);
    const exitPrice = quote?.price ?? pos.entryPrice;
    const multiplier = asset?.contractMultiplier || 1;
    const realized = Math.round(
      pos.direction * (exitPrice - pos.entryPrice) * pos.lots * multiplier
    );

    positions.splice(idx, 1);
    const history: PropClosedTrade[] = JSON.parse(row.trade_history_json || '[]');
    history.unshift({
      id: pos.id,
      symbol: pos.symbol,
      direction: pos.direction,
      lots: pos.lots,
      entryPrice: pos.entryPrice,
      exitPrice,
      pnl: realized,
      closedAt: new Date().toISOString(),
    });

    const newProfit = row.profit + realized;
    const equity = row.plan_size + newProfit;
    const hwm = Math.max(row.high_water_mark || row.plan_size, equity);
    const cfg = PROP_TYPES[row.plan_type as PropPlanType];
    const floor = computePropDrawdownFloor(
      row.plan_type as PropPlanType,
      row.plan_size,
      hwm
    );
    const dailyFloor =
      cfg.dailyLossPct > 0
        ? (row.day_start_equity || row.plan_size) -
          (row.plan_size * cfg.dailyLossPct) / 100
        : -Infinity;
    const failed = equity < floor || equity < dailyFloor ? 1 : row.failed;

    db.prepare(
      `UPDATE prop_accounts
       SET profit = ?, high_water_mark = ?, failed = ?, positions_json = ?, trading_days = trading_days + 1, trade_history_json = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      newProfit,
      failed ? row.high_water_mark : hwm,
      failed,
      JSON.stringify(positions),
      JSON.stringify(history.slice(0, 60)),
      new Date().toISOString(),
      req.user!.id
    );

    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ account: mapPropRow(updated, getKycRequired(db)) });
  });

  router.post('/advance', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    const cfg = PROP_TYPES[row.plan_type as PropPlanType];
    const currentPhase = row.phase === 'F' ? 'F' : Number(row.phase) || 1;
    if (currentPhase === 'F') {
      res.status(400).json({ error: 'Account is already funded.' });
      return;
    }
    const target = (row.plan_size * cfg.phases[currentPhase - 1]) / 100;
    if (row.profit < target) {
      res.status(400).json({ error: 'Phase profit target has not been reached yet.' });
      return;
    }
    const tradeHistory: PropClosedTrade[] = JSON.parse(row.trade_history_json || '[]');
    if (cfg.consistencyTargetPct && tradeHistory.length > 0 && !row.is_free_trial) {
      const consistencyPct = computePropConsistencyPct(tradeHistory, row.profit);
      if (consistencyPct > cfg.consistencyTargetPct) {
        res.status(400).json({
          error: `Consistency target (${cfg.consistencyTargetPct}%) not met yet: best trade/day is ${consistencyPct}% of total profit.`,
        });
        return;
      }
    }

    // 15% Challenge Phase profit bonus (FundedNext Stellar style perk)
    const phaseBonus = Math.max(0, Math.round((row.profit * cfg.challengeBonusPct) / 100));
    const totalBonus = Number(row.challenge_bonus || 0) + phaseBonus;
    const nextPhase = currentPhase < cfg.phases.length ? String(currentPhase + 1) : 'F';

    db.prepare(
      `UPDATE prop_accounts
       SET phase = ?, profit = 0, high_water_mark = ?, day_start_equity = ?, positions_json = '[]', challenge_bonus = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      nextPhase,
      row.plan_size,
      row.plan_size,
      totalBonus,
      new Date().toISOString(),
      req.user!.id
    );

    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ account: mapPropRow(updated, getKycRequired(db)) });
  });

  router.post('/reset', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    const cfg = PROP_TYPES[row.plan_type as PropPlanType];
    if (cfg.resetsAllowed === false && !row.is_free_trial) {
      res.status(400).json({
        error: `Resets are unavailable on ${cfg.name} ($75 limited-drop).`,
      });
      return;
    }
    const startPhase = cfg.phases.length > 0 ? '1' : 'F';
    db.prepare(
      `UPDATE prop_accounts
       SET failed = 0, phase = ?, profit = 0, high_water_mark = ?, day_start_equity = ?, positions_json = '[]', challenge_bonus = 0, trading_days = 0, trade_history_json = '[]', updated_at = ?
       WHERE user_id = ?`
    ).run(
      startPhase,
      row.plan_size,
      row.plan_size,
      new Date().toISOString(),
      req.user!.id
    );
    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ account: mapPropRow(updated, getKycRequired(db)) });
  });

  router.post('/payout', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = ensurePropAccount(db, req.user!.id);
    const cfg = PROP_TYPES[row.plan_type as PropPlanType];
    if (row.phase !== 'F') {
      res.status(400).json({ error: 'Payouts unlock once your account is funded.' });
      return;
    }
    if (row.is_free_trial) {
      res.status(400).json({ error: 'Free Trial accounts are practice-only. Upgrade to a challenge for payouts.' });
      return;
    }
    if (getKycRequired(db) && row.kyc_status !== 'approved') {
      res.status(403).json({ error: 'ID verification is required before payouts.' });
      return;
    }

    const effectiveSplit = getEffectiveProfitSplit(
      row.plan_type as PropPlanType,
      Boolean(row.split_upgrade)
    );
    let share = Math.max(0, Math.round((row.profit * effectiveSplit) / 100));
    if (cfg.firstTenK100Pct && row.profit > 0) {
      const firstTen = Math.min(row.profit, 10000);
      const remainder = Math.max(0, row.profit - 10000);
      share = Math.round(firstTen + (remainder * effectiveSplit) / 100);
    }
    const bonus = Number(row.challenge_bonus || 0);
    const totalPayout = share + bonus;

    if (totalPayout <= 0) {
      res.status(400).json({ error: 'No profit or challenge bonus available to withdraw.' });
      return;
    }

    const requestedAmount =
      req.body?.amount !== undefined && req.body?.amount !== ''
        ? Math.round(Number(req.body.amount))
        : totalPayout;
    if (requestedAmount <= 0 || requestedAmount > totalPayout) {
      res.status(400).json({
        error: `Payout amount must be between $1 and $${totalPayout.toLocaleString()}.`,
      });
      return;
    }

    const method = sanitizeText(req.body?.method || 'Wise', 40);
    const destination = sanitizeText(req.body?.destination || '', 120);
    if (!destination) {
      res.status(400).json({ error: 'Enter payout account or wallet details.' });
      return;
    }

    const now = new Date();
    const id = crypto.randomUUID();
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO prop_payouts (id, user_id, date, method, destination, amount, status, source_type, source_account_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending', 'prop', ?, ?)`
      ).run(
        id,
        req.user!.id,
        now.toLocaleDateString(),
        method,
        destination,
        requestedAmount,
        req.user!.id,
        now.toISOString()
      );

      const remainingTotal = Math.max(0, totalPayout - requestedAmount);
      const nextBonus = Math.min(bonus, remainingTotal);
      const remainingShare = Math.max(0, remainingTotal - nextBonus);
      const nextProfit =
        effectiveSplit > 0 ? Math.round((remainingShare * 100) / effectiveSplit) : 0;

      db.prepare(
        'UPDATE prop_accounts SET profit = ?, challenge_bonus = ?, updated_at = ? WHERE user_id = ?'
      ).run(nextProfit, nextBonus, now.toISOString(), req.user!.id);

      db.prepare(
        `INSERT INTO notifications (id, user_id, alert_id, title, message, category, channel, read, dedupe_key, created_at)
         VALUES (?, ?, NULL, ?, ?, 'prop', 'in_app', 0, ?, ?)`
      ).run(
        crypto.randomUUID(),
        req.user!.id,
        'Prop Payout Request Queued',
        `Your $${requestedAmount.toLocaleString()} payout via ${method} is queued for 24h settlement.`,
        `payout:${id}`,
        now.toISOString()
      );

      logAuditEvent(db, {
        userId: req.user!.id,
        action: 'PROP_PAYOUT_REQUESTED',
        targetType: 'prop_account',
        targetId: req.user!.id,
        details: { payoutId: id, amount: requestedAmount, method },
        ipAddress: req.ip,
      });
    });
    tx();

    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    const payouts = db
      .prepare('SELECT * FROM prop_payouts WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as any[];

    res.status(201).json({
      account: mapPropRow(updated, getKycRequired(db)),
      payouts: payouts.map(mapPayoutRow),
    });
  });

  router.post('/kyc', requireAuth, (req: AuthenticatedRequest, res) => {
    const docName = sanitizeText(req.body?.docName || 'id_document.pdf', 100);
    ensurePropAccount(db, req.user!.id);
    db.prepare(
      `UPDATE prop_accounts SET kyc_status = 'pending', kyc_doc_name = ?, updated_at = ? WHERE user_id = ?`
    ).run(docName, new Date().toISOString(), req.user!.id);
    const updated = db
      .prepare('SELECT * FROM prop_accounts WHERE user_id = ?')
      .get(req.user!.id);
    res.json({ account: mapPropRow(updated, getKycRequired(db)) });
  });

  function isAdminAuthorized(req: AuthenticatedRequest): boolean {
    if (req.user?.role === 'admin') return true;
    const hdr =
      typeof req.headers['x-admin-passcode'] === 'string'
        ? req.headers['x-admin-passcode'].trim()
        : '';
    if (serverConfig.adminPasscode && hdr) {
      const a = Buffer.from(hdr);
      const b = Buffer.from(serverConfig.adminPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
    }
    return false;
  }

  router.post('/admin/verify-passcode', requireAuth, (req: AuthenticatedRequest, res) => {
    const passcode = sanitizeText(req.body?.passcode || '', 120);
    if (!serverConfig.adminPasscode) {
      res.status(400).json({ error: 'ADMIN_PASSCODE is not configured on the server.' });
      return;
    }
    const a = Buffer.from(passcode);
    const b = Buffer.from(serverConfig.adminPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ error: 'Invalid admin passcode.' });
      return;
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', req.user!.id);
    logAuditEvent(db, {
      userId: req.user!.id,
      action: 'ADMIN_ROLE_CLAIMED',
      targetType: 'user',
      targetId: req.user!.id,
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  });

  router.get('/admin/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    const canManage = isAdminAuthorized(req);
    if (!canManage) {
      res.json({
        tradersCount: 0,
        challengeRevenue: 0,
        paidOut: 0,
        pendingPayoutsTotal: 0,
        kycRequired: getKycRequired(db),
        canManage: false,
        pendingKyc: [],
        recentPayouts: [],
        launchChecklist: null,
      });
      return;
    }

    const userCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }
    ).cnt;
    const stripeRevenueCents = (
      db
        .prepare(
          "SELECT COALESCE(SUM(amount_cents), 0) as total FROM prop_orders WHERE status = 'paid' AND payment_provider = 'stripe'"
        )
        .get() as { total: number }
    ).total;
    const challengeRevenue = Math.round(stripeRevenueCents / 100);
    const paidOut = (
      db
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) as total FROM prop_payouts WHERE status = 'Paid'"
        )
        .get() as { total: number }
    ).total;
    const pendingPayoutsTotal = (
      db
        .prepare(
          "SELECT COALESCE(SUM(amount), 0) as total FROM prop_payouts WHERE status IN ('Pending', 'Processing')"
        )
        .get() as { total: number }
    ).total;
    const pendingKyc = db
      .prepare(
        `SELECT p.user_id, u.name, u.email, p.kyc_doc_name
         FROM prop_accounts p
         JOIN users u ON u.id = p.user_id
         WHERE p.kyc_status = 'pending'`
      )
      .all() as any[];
    const recentPayouts = db
      .prepare(
        `SELECT p.*, u.name as user_name, u.email as user_email
         FROM prop_payouts p
         JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC
         LIMIT 50`
      )
      .all() as any[];

    const providerStatus = marketDataService.getProviderStatus();

    res.json({
      tradersCount: userCount,
      challengeRevenue,
      paidOut,
      pendingPayoutsTotal,
      kycRequired: getKycRequired(db),
      canManage: true,
      pendingKyc,
      recentPayouts: recentPayouts.map((p) => ({
        ...mapPayoutRow(p),
        userName: p.user_name,
        userEmail: p.user_email,
      })),
      launchChecklist: {
        persistentEncryptionKey: serverConfig.hasPersistentEncryptionKey,
        stripeConfigured: Boolean(serverConfig.stripeSecretKey),
        stripeWebhookConfigured: Boolean(serverConfig.stripeWebhookSecret),
        adminPasscodeConfigured: Boolean(serverConfig.adminPasscode),
        liveMarketFeedsActive: providerStatus.mode === 'live',
        smtpConfigured: Boolean(serverConfig.smtpHost),
      },
    });
  });

  router.post('/admin/payouts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!isAdminAuthorized(req)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const payoutId = sanitizeText(req.params.id, 64);
    const nextStatus = String(req.body?.status || '') as 'Processing' | 'Paid' | 'Rejected';
    const txRef = sanitizeText(req.body?.txRef || '', 120);

    if (!['Processing', 'Paid', 'Rejected'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid payout status transition.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM prop_payouts WHERE id = ?')
      .get(payoutId) as any;
    if (!row) {
      res.status(404).json({ error: 'Payout request not found.' });
      return;
    }
    if (row.status === 'Paid' || row.status === 'Rejected') {
      res.status(400).json({ error: `Payout is already finalized (${row.status}).` });
      return;
    }

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE prop_payouts SET status = ?, tx_ref = ?, reviewed_at = ? WHERE id = ?`
      ).run(nextStatus, txRef || row.tx_ref || null, now, payoutId);

      // If rejected, refund reserved balance back to MT5 or Prop profit
      if (nextStatus === 'Rejected') {
        if (row.source_type === 'mt5' && row.source_account_id) {
          db.prepare(
            `UPDATE mt5_accounts
             SET balance = balance + ?, equity = equity + ?, margin_free = margin_free + ?
             WHERE id = ? AND user_id = ?`
          ).run(row.amount, row.amount, row.amount, row.source_account_id, row.user_id);
        } else {
          db.prepare(
            `UPDATE prop_accounts SET profit = profit + ?, updated_at = ? WHERE user_id = ?`
          ).run(row.amount, now, row.user_id);
        }
      }

      db.prepare(
        `INSERT INTO notifications (id, user_id, alert_id, title, message, category, channel, read, dedupe_key, created_at)
         VALUES (?, ?, NULL, ?, ?, 'prop', 'in_app', 0, ?, ?)`
      ).run(
        crypto.randomUUID(),
        row.user_id,
        `Payout ${nextStatus}`,
        nextStatus === 'Paid'
          ? `Your $${Number(row.amount).toLocaleString()} payout (${row.method}) has been settled${txRef ? ` · Ref ${txRef}` : ''}.`
          : nextStatus === 'Rejected'
            ? `Your $${Number(row.amount).toLocaleString()} payout was rejected and refunded to your account.`
            : `Your $${Number(row.amount).toLocaleString()} payout is now processing.`,
        `payout-status:${payoutId}:${nextStatus}`,
        now
      );

      logAuditEvent(db, {
        userId: req.user!.id,
        action: `ADMIN_PAYOUT_${nextStatus.toUpperCase()}`,
        targetType: 'prop_payout',
        targetId: payoutId,
        details: { amount: row.amount, txRef: txRef || null },
        ipAddress: req.ip,
      });
    });
    tx();

    res.json({ ok: true });
  });

  router.post('/admin/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!isAdminAuthorized(req)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const kycRequired = req.body?.kycRequired ? 'true' : 'false';
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('kyc_required', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(kycRequired, new Date().toISOString());
    res.json({ kycRequired: kycRequired === 'true' });
  });

  router.post('/admin/kyc/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!isAdminAuthorized(req)) {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    const decision = req.body?.decision === 'approved' ? 'approved' : 'none';
    db.prepare(
      'UPDATE prop_accounts SET kyc_status = ?, updated_at = ? WHERE user_id = ?'
    ).run(decision, new Date().toISOString(), req.params.userId);
    res.json({ ok: true });
  });

  return router;
}
