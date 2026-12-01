import crypto from 'crypto';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import {
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateSupportResistance,
  calculateVWAP,
} from '../shared/indicators';
import { ASSET_CATALOG, getAssetDefinition } from '../shared/assets';
import {
  computeFuturesMicroUnits,
  computePropConsistencyPct,
  computePropDrawdownFloor,
  getEffectiveProfitSplit,
  getPropFee,
  PROP_TYPES,
} from '../shared/propFirm';
import type { MarketQuote, NotificationItem, OHLCVCandle } from '../shared/types';
import { resolveAlertSoundTone } from '../client/utils/soundAlert';
import { alertEngine } from '../server/alerts/alertEngine';
import { previewBrokerOrder } from '../server/broker/brokerRegistry';
import {
  connectMt5Account,
  generateMql5BridgeSource,
  listMt5Accounts,
  requestMt5Payout,
  rotateMt5EaKey,
  syncMt5WithEaKey,
} from '../server/broker/mt5Service';
import { runMigrations } from '../server/db/migrations';
import {
  analyzeBreakingNewsHeadline,
  generateLiveNewsSuggestions,
} from '../server/markets/newsSuggestionEngine';
import {
  ensurePaperPortfolio,
  evaluatePendingLimitOrders,
  executePaperFill,
  getPaperPortfolioSummary,
} from '../server/paper/paperEngine';
import { marketDataService } from '../server/providers/marketDataService';
import { provisionUserDefaults } from '../server/security/auth';
import {
  extractGeminiErrorMessage,
  formatGeminiError,
  GEMINI_CHAT_MODELS,
  GEMINI_ROLE_PRESETS,
  GEMINI_VOICES,
  GeminiConfigError,
  isGeminiConfigured,
  isTransientGeminiError,
  withGeminiRetry,
} from '../server/ai/geminiClient';
import {
  decryptSensitivePayload,
  encryptSensitivePayload,
  hashPassword,
  verifyPassword,
} from '../server/security/crypto';

function createMemoryDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

function makeCandles(count = 60): OHLCVCandle[] {
  const base = 1700000000;
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + Math.sin(i * 0.25) * 8 + i * 0.2;
    return {
      time: base + i * 3600,
      open: close - 0.5,
      high: close + 1.4,
      low: close - 1.2,
      close,
      volume: 1000 + i * 25,
    };
  });
}

describe('Technical Indicators', () => {
  const candles = makeCandles(60);

  it('computes SMA, EMA, RSI, MACD, Bollinger, VWAP, and S/R accurately', () => {
    const sma20 = calculateSMA(candles, 20);
    expect(sma20.length).toBe(41);

    const ema9 = calculateEMA(candles, 9);
    expect(ema9.length).toBe(52);

    const rsi = calculateRSI(candles, 14);
    expect(rsi.length).toBe(46);
    for (const p of rsi) {
      expect(p.value).toBeGreaterThanOrEqual(0);
      expect(p.value).toBeLessThanOrEqual(100);
    }

    const macd = calculateMACD(candles, 12, 26, 9);
    expect(macd.length).toBeGreaterThan(10);

    const bb = calculateBollingerBands(candles, 20, 2);
    expect(bb.length).toBe(41);
    expect(bb[0].upper).toBeGreaterThan(bb[0].middle);
    expect(bb[0].lower).toBeLessThan(bb[0].middle);

    const vwap = calculateVWAP(candles);
    expect(vwap.length).toBe(60);

    const sr = calculateSupportResistance(candles, 3);
    expect(Array.isArray(sr)).toBe(true);
  });
});

describe('Security, Password Hashing, and Encrypted Token Vault', () => {
  it('verifies scrypt passwords and rejects wrong passwords', () => {
    const hash = hashPassword('Str0ngPass!23');
    expect(verifyPassword('Str0ngPass!23', hash)).toBe(true);
    expect(verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('encrypts and decrypts broker tokens with AES-256-GCM', () => {
    const secret = JSON.stringify({ accessToken: 'tok_live_123', scope: 'read' });
    const encrypted = encryptSensitivePayload(secret);
    expect(encrypted).not.toContain('tok_live_123');
    expect(decryptSensitivePayload(encrypted)).toBe(secret);
    expect(decryptSensitivePayload('tampered:payload:data')).toBeNull();
  });
});

describe('Paper Trading, Limit Orders, and Alert Deduplication', () => {
  it('executes market and limit paper orders and tracks realized/unrealized P&L', async () => {
    const db = createMemoryDb();
    const userId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, country, password_hash, role, is_verified_trader, preferences_json, created_at)
       VALUES (?, 'trader@example.com', 'Test Trader', 'US', ?, 'trader', 1, '{}', ?)`
    ).run(userId, hashPassword('Pass12345!'), new Date().toISOString());

    provisionUserDefaults(db, userId);
    const portfolio = ensurePaperPortfolio(db, userId);

    // Buy 2 AAPL @ 200
    executePaperFill(db, {
      portfolio,
      userId,
      symbol: 'AAPL',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 2,
      fillPrice: 200,
    });

    // Place pending limit sell 2 AAPL @ 220
    db.prepare(
      `INSERT INTO paper_orders (id, portfolio_id, user_id, symbol, side, order_type, quantity, limit_price, filled_price, fee, status, created_at, filled_at)
       VALUES (?, ?, ?, 'AAPL', 'SELL', 'LIMIT', 2, 220, NULL, 0.22, 'PENDING', ?, NULL)`
    ).run(crypto.randomUUID(), portfolio.id, userId, new Date().toISOString());

    // Simulate tick reaching 220.5 bid
    const tick: MarketQuote = {
      symbol: 'AAPL',
      name: 'Apple Inc.',
      assetClass: 'STOCK',
      exchange: 'NASDAQ',
      region: 'US',
      currency: 'USD',
      price: 220.6,
      bid: 220.5,
      ask: 220.7,
      open: 210,
      high: 221,
      low: 209,
      previousClose: 210,
      volume: 100000,
      change: 10.6,
      changePercent: 5.05,
      marketStatus: 'OPEN',
      tradingSession: 'Regular US Session',
      dataQuality: 'SIMULATED',
      provider: 'Test',
      updatedAt: new Date().toISOString(),
      decimals: 2,
    };

    evaluatePendingLimitOrders(db, tick);
    const summary = await getPaperPortfolioSummary(db, userId);
    expect(summary.positions.length).toBe(0);
    expect(summary.realizedPnl).toBeCloseTo(40, 1);
    expect(summary.trades.length).toBe(2);
  });

  it('triggers alerts once and prevents duplicate notifications within cooldown', async () => {
    const db = createMemoryDb();
    const userId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, country, password_hash, role, is_verified_trader, preferences_json, created_at)
       VALUES (?, 'alert@example.com', 'Alert User', 'US', ?, 'trader', 1, '{}', ?)`
    ).run(userId, hashPassword('Pass12345!'), new Date().toISOString());

    db.prepare(
      `INSERT INTO alerts (id, user_id, symbol, condition_type, threshold_value, keyword, channels_json, cooldown_minutes, active, last_triggered_at, trigger_count, created_at)
       VALUES (?, ?, 'BTCUSD', 'PRICE_ABOVE', 90000, NULL, '{"inApp":true,"email":false,"browserPush":false}', 15, 1, NULL, 0, ?)`
    ).run(crypto.randomUUID(), userId, new Date().toISOString());

    const quote: MarketQuote = {
      symbol: 'BTCUSD',
      name: 'Bitcoin',
      assetClass: 'CRYPTO',
      exchange: 'Coinbase',
      region: 'GLOBAL',
      currency: 'USD',
      price: 91500,
      bid: 91490,
      ask: 91510,
      open: 89000,
      high: 92000,
      low: 88500,
      previousClose: 89000,
      volume: 5000,
      change: 2500,
      changePercent: 2.8,
      marketStatus: 'OPEN',
      tradingSession: '24/7 Continuous',
      dataQuality: 'REALTIME',
      provider: 'Test',
      updatedAt: new Date().toISOString(),
      decimals: 2,
    };

    let fired = 0;
    let firstNotif: NotificationItem | null = null;
    await alertEngine.evaluateQuoteTick(db, quote, (_userId, item) => {
      fired += 1;
      firstNotif = item;
    });
    await alertEngine.evaluateQuoteTick(db, quote, () => {
      fired += 1;
    });
    expect(fired).toBe(1);
    expect(firstNotif).not.toBeNull();
    expect(firstNotif!.soundTone).toBe('profit');
    expect(firstNotif!.playAudio).toBe(true);

    // Stop-loss (PRICE_BELOW) with muted audio respects rule config
    db.prepare(
      `INSERT INTO alerts (id, user_id, symbol, condition_type, threshold_value, keyword, channels_json, cooldown_minutes, active, last_triggered_at, trigger_count, created_at)
       VALUES (?, ?, 'BTCUSD', 'PRICE_BELOW', 95000, NULL, '{"inApp":true,"email":false,"browserPush":false,"audio":false,"soundTone":"auto"}', 15, 1, NULL, 0, ?)`
    ).run(crypto.randomUUID(), userId, new Date().toISOString());

    let stopNotif: NotificationItem | null = null;
    await alertEngine.evaluateQuoteTick(db, quote, (_userId, item) => {
      stopNotif = item;
    });
    expect(stopNotif).not.toBeNull();
    expect(stopNotif!.soundTone).toBe('stoploss');
    expect(stopNotif!.playAudio).toBe(false);

    expect(resolveAlertSoundTone('PRICE_ABOVE', 'auto')).toBe('profit');
    expect(resolveAlertSoundTone('PRICE_BELOW', 'auto')).toBe('stoploss');
    expect(resolveAlertSoundTone('NEWS_KEYWORD', 'auto')).toBe('neutral');
    expect(resolveAlertSoundTone('PRICE_ABOVE', 'stoploss')).toBe('stoploss');
  });
});

describe('Prop Firm Rules, Broker Safety Lock & Market Error Handling', () => {
  it('computes static and trailing prop drawdown floors and fees accurately', () => {
    expect(getPropFee('two', 50000)).toBe(269);
    expect(getPropFee('two', 50000, { splitUpgrade: true })).toBe(309);
    expect(getPropFee('two', 50000, { payoutCycle: 'on_demand' })).toBe(296);
    expect(computePropDrawdownFloor('two', 50000, 52000)).toBe(45000);
    expect(computePropDrawdownFloor('ins', 50000, 51500)).toBe(49500);
    expect(computePropDrawdownFloor('fut_flex', 50000, 51500)).toBe(49500);
  });

  it('configures FundingPips, FundedNext, and Lucid style rules and assets cleanly', () => {
    expect(PROP_TYPES.fut_flex.dailyLossPct).toBe(0);
    expect(PROP_TYPES.fut_pro.firstTenK100Pct).toBe(true);
    expect(PROP_TYPES.two.challengeBonusPct).toBe(15);
    expect(getEffectiveProfitSplit('two', false)).toBe(80);
    expect(getEffectiveProfitSplit('two', true)).toBe(95);

    expect(getAssetDefinition('MES')?.assetClass).toBe('FUTURES');
    expect(getAssetDefinition('MNQ')?.contractMultiplier).toBe(2);
    expect(getAssetDefinition('GBPJPY')?.assetClass).toBe('FOREX');
  });

  it('configures Futures Static Drop ($75) with static drawdown, consistency, contract limits, and no resets', () => {
    const drop = PROP_TYPES.fut_drop;
    expect(drop.availableSizes).toEqual([50000]);
    expect(getPropFee('fut_drop', 50000)).toBe(75);
    expect(drop.phases).toEqual([4]); // $2,000 profit target
    expect((50000 * drop.phases[0]) / 100).toBe(2000);
    expect((50000 * drop.dailyLossPct) / 100).toBe(500);
    expect((50000 * drop.maxDrawdownPct) / 100).toBe(1000);
    // Static drawdown stays fixed at $49,000 even when highWaterMark climbs
    expect(computePropDrawdownFloor('fut_drop', 50000, 50000)).toBe(49000);
    expect(computePropDrawdownFloor('fut_drop', 50000, 52400)).toBe(49000);
    expect(drop.consistencyTargetPct).toBe(55);
    expect(drop.expiryDays).toBe(90);
    expect(drop.maxMiniContracts).toBe(2);
    expect(drop.maxMicroContracts).toBe(20);
    expect(drop.resetsAllowed).toBe(false);
    expect(drop.freeActivation).toBe(true);
    expect(drop.noRebill).toBe(true);

    // Contract limit units: 2 mini = 20 micro units, 1 mini + 10 micro = 20
    expect(computeFuturesMicroUnits([{ symbol: 'ES', lots: 2 }])).toBe(20);
    expect(computeFuturesMicroUnits([{ symbol: 'MES', lots: 20 }])).toBe(20);
    expect(
      computeFuturesMicroUnits([
        { symbol: 'NQ', lots: 1 },
        { symbol: 'MNQ', lots: 10 },
      ])
    ).toBe(20);

    // Consistency calculation across days
    expect(
      computePropConsistencyPct(
        [
          { pnl: 1000, closedAt: '2026-11-20T14:00:00Z' },
          { pnl: 1000, closedAt: '2026-11-21T14:00:00Z' },
        ],
        2000
      )
    ).toBe(50);
    expect(
      computePropConsistencyPct(
        [
          { pnl: 1400, closedAt: '2026-11-20T14:00:00Z' },
          { pnl: 600, closedAt: '2026-11-21T14:00:00Z' },
        ],
        2000
      )
    ).toBe(70);
  });

  it('provisions Migration v2 prop_accounts columns cleanly', () => {
    const db = createMemoryDb();
    const cols = db.prepare('PRAGMA table_info(prop_accounts)').all() as { name: string }[];
    const colNames = cols.map((c) => c.name);
    expect(colNames).toContain('payout_cycle');
    expect(colNames).toContain('split_upgrade');
    expect(colNames).toContain('challenge_bonus');
    expect(colNames).toContain('trading_days');
    expect(colNames).toContain('is_free_trial');
    expect(colNames).toContain('trade_history_json');
  });

  it('blocks real-money broker execution when BROKER_TRADING_ENABLED is false', () => {
    const preview = previewBrokerOrder({
      provider: 'alpaca',
      symbol: 'SPY',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 2,
      price: 590,
    });
    expect(preview.tradingAllowed).toBe(false);
    expect(preview.blockReason).toContain('BROKER_TRADING_ENABLED=false');
  });

  it('handles invalid symbols gracefully without crashing', async () => {
    const res = await marketDataService.getHistoricalCandles('INVALID_SYM_XYZ', '1h');
    expect(res.candles.length).toBe(0);
    expect(res.unavailableReason).toBeTruthy();
  });
});

describe('Worldwide MT5 Bridge, Company Demo & News Trade Suggestions', () => {
  it('provisions Migration v3 mt5_accounts table and indexes', () => {
    const db = createMemoryDb();
    const cols = db.prepare('PRAGMA table_info(mt5_accounts)').all() as { name: string }[];
    const colNames = cols.map((c) => c.name);
    expect(colNames).toContain('login_id');
    expect(colNames).toContain('server_name');
    expect(colNames).toContain('ea_key_hash');
    expect(colNames).toContain('encrypted_bridge_token');
    expect(colNames).toContain('positions_json');

    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'mt5_accounts'")
      .all() as { name: string }[];
    const indexNames = indexes.map((idx) => idx.name);
    expect(indexNames).toContain('idx_mt5_accounts_user');
    expect(indexNames).toContain('idx_mt5_accounts_ea_hash');
  });

  it('provisions Company Global Demo and external MT5 worldwide with hashed EA key & encrypted token', () => {
    const db = createMemoryDb();
    const userId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, country, password_hash, role, is_verified_trader, preferences_json, created_at)
       VALUES (?, 'mt5@example.com', 'MT5 Trader', 'GB', ?, 'trader', 1, '{}', ?)`
    ).run(userId, hashPassword('Pass12345!'), new Date().toISOString());

    const companyRes = connectMt5Account(db, userId, {
      accountMode: 'company_demo',
      initialBalance: 100000,
      leverage: 100,
      currency: 'USD',
    });
    expect(companyRes.account.serverName).toBe('RRMarkets-Demo-Global');
    expect(companyRes.account.status).toBe('CONNECTED');
    expect(companyRes.eaBridgeKey.startsWith('rrm_mt5_')).toBe(true);

    const extRes = connectMt5Account(db, userId, {
      accountMode: 'mt5_demo',
      loginId: '99112233',
      serverName: 'ICMarketsSC-Demo',
      brokerCompany: 'IC Markets',
      initialBalance: 50000,
      bridgeToken: 'metaapi_secret_tok_987',
    });
    expect(extRes.account.loginId).toBe('99112233');
    expect(extRes.account.hasBridgeToken).toBe(true);

    // Ensure plaintext EA key and bridge token are never stored unhashed/unencrypted
    const rawRow = db
      .prepare('SELECT ea_key_hash, encrypted_bridge_token FROM mt5_accounts WHERE id = ?')
      .get(extRes.account.id) as { ea_key_hash: string; encrypted_bridge_token: string };
    expect(rawRow.ea_key_hash).not.toBe(extRes.eaBridgeKey);
    expect(rawRow.encrypted_bridge_token).not.toContain('metaapi_secret_tok_987');
    expect(decryptSensitivePayload(rawRow.encrypted_bridge_token)).toBe('metaapi_secret_tok_987');

    // Sync telemetry via valid EA key and reject invalid key
    expect(syncMt5WithEaKey(db, 'rrm_mt5_invalid', { balance: 10 })).toBeNull();
    const synced = syncMt5WithEaKey(db, extRes.eaBridgeKey, {
      balance: 50420,
      equity: 50810,
      marginFree: 49200,
      positions: [
        {
          ticket: '77101',
          symbol: 'EURUSD',
          side: 'BUY',
          volume: 1.5,
          openPrice: 1.081,
          currentPrice: 1.084,
          profit: 390,
        },
      ],
    });
    expect(synced).not.toBeNull();
    expect(synced?.balance).toBe(50420);
    expect(synced?.equity).toBe(50810);
    expect(synced?.positions.length).toBe(1);

    // Rotate EA key invalidates previous key
    const rotated = rotateMt5EaKey(db, userId, extRes.account.id);
    expect(rotated?.eaBridgeKey.startsWith('rrm_mt5_')).toBe(true);
    expect(syncMt5WithEaKey(db, extRes.eaBridgeKey, { balance: 1 })).toBeNull();
    expect(listMt5Accounts(db, userId).length).toBe(2);

    // Sanitizes generated MQL5 script cleanly
    const mq5 = generateMql5BridgeSource({
      syncEndpointUrl: 'https://rrmarkets.example/api/mt5/ea-sync',
      loginId: '99112233";Alert("x")',
      serverName: 'ICMarketsSC-Demo',
    });
    expect(mq5).toContain('RRMarkets_Global_Bridge.mq5');
    expect(mq5).toContain('X-RR-EA-Key');
    expect(mq5).not.toContain('Alert("x")');
  });

  it('connects real mt5_live at 0 initial balance, syncs live EA telemetry, and processes MT5 payouts', () => {
    const db = createMemoryDb();
    const userId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, country, password_hash, role, is_verified_trader, preferences_json, created_at)
       VALUES (?, 'live-mt5@example.com', 'Live Trader', 'AE', ?, 'trader', 1, '{}', ?)`
    ).run(userId, hashPassword('Pass12345!'), new Date().toISOString());

    const liveConn = connectMt5Account(db, userId, {
      accountMode: 'mt5_live',
      loginId: '50192837',
      serverName: 'ICMarketsSC-Live',
      metaApiAccountId: 'meta-acct-1234',
      bridgeToken: 'metaapi_live_tok_abc',
    });
    expect(liveConn.account.accountMode).toBe('mt5_live');
    expect(liveConn.account.balance).toBe(0);
    expect(liveConn.account.status).toBe('PENDING_EA');
    expect(liveConn.account.hasBridgeToken).toBe(true);

    // Sync real live balance/equity/metadata from MT5 terminal EA
    const synced = syncMt5WithEaKey(db, liveConn.eaBridgeKey, {
      balance: 12450,
      equity: 12600,
      marginFree: 11800,
      currency: 'EUR',
      leverage: 200,
      brokerCompany: 'IC Markets Global',
      positions: [
        {
          ticket: '88201',
          symbol: 'XAUUSD',
          side: 'BUY',
          volume: 0.5,
          openPrice: 2620.5,
          currentPrice: 2623.5,
          profit: 150,
        },
      ],
    });
    expect(synced?.status).toBe('SYNCED');
    expect(synced?.currency).toBe('EUR');
    expect(synced?.leverage).toBe(200);
    expect(synced?.brokerCompany).toBe('IC Markets Global');
    expect(synced?.balance).toBe(12450);

    // Reject payout exceeding synced withdrawable balance
    expect(() =>
      requestMt5Payout(db, userId, {
        mt5AccountId: liveConn.account.id,
        amount: 20000,
        method: 'Wise',
        destination: 'wise@example.com',
      })
    ).toThrow(/between \$1 and \$12,450/i);

    // Reject payouts from MT5 demo accounts
    const demoConn = connectMt5Account(db, userId, {
      accountMode: 'mt5_demo',
      loginId: '44001122',
      serverName: 'MetaQuotes-Demo',
      initialBalance: 5000,
    });
    expect(() =>
      requestMt5Payout(db, userId, {
        mt5AccountId: demoConn.account.id,
        amount: 500,
        method: 'Wise',
        destination: 'wise@example.com',
      })
    ).toThrow(/Live or Prop/i);

    // Queue partial MT5 payout and verify balance deduction + Pending status + source tracking
    const payoutRes = requestMt5Payout(db, userId, {
      mt5AccountId: liveConn.account.id,
      amount: 2450,
      method: 'Wise',
      destination: 'wise@example.com',
    });
    expect(payoutRes.payout.amount).toBe(2450);
    expect(payoutRes.payout.method).toContain('MT5 #50192837');
    expect(payoutRes.payout.status).toBe('Pending');
    expect(payoutRes.account.balance).toBe(10000);
    expect(payoutRes.account.equity).toBe(10150);

    const payoutRows = db
      .prepare(
        'SELECT amount, method, destination, status, source_type, source_account_id FROM prop_payouts WHERE user_id = ?'
      )
      .all(userId) as {
      amount: number;
      method: string;
      destination: string;
      status: string;
      source_type: string;
      source_account_id: string;
    }[];
    expect(payoutRows.length).toBe(1);
    expect(payoutRows[0].amount).toBe(2450);
    expect(payoutRows[0].status).toBe('Pending');
    expect(payoutRows[0].source_type).toBe('mt5');
    expect(payoutRows[0].source_account_id).toBe(liveConn.account.id);

    // Verify Migration v4 prop_orders table exists
    const orderCols = db.prepare('PRAGMA table_info(prop_orders)').all() as { name: string }[];
    expect(orderCols.map((c) => c.name)).toContain('stripe_session_id');
  });

  it('suggests directional tradeable pairs from breaking headlines and live news', async () => {
    const cpiSuggestions = await analyzeBreakingNewsHeadline(
      'Hot US CPI inflation beats expectations'
    );
    expect(cpiSuggestions.length).toBeGreaterThan(0);

    const usdJpy = cpiSuggestions.find((s) => s.symbol === 'USDJPY');
    const eurUsd = cpiSuggestions.find((s) => s.symbol === 'EURUSD');
    expect(usdJpy?.bias).toBe('BUY');
    expect(eurUsd?.bias).toBe('SELL');

    for (const s of cpiSuggestions) {
      expect(s.entryPrice).toBeGreaterThan(0);
      expect(s.riskReward).toBe('1 : 2.0');
      if (s.bias === 'BUY') {
        expect(s.takeProfit).toBeGreaterThan(s.entryPrice);
        expect(s.stopLoss).toBeLessThan(s.entryPrice);
      } else if (s.bias === 'SELL') {
        expect(s.takeProfit).toBeLessThan(s.entryPrice);
        expect(s.stopLoss).toBeGreaterThan(s.entryPrice);
      }
    }

    const liveIdeas = await generateLiveNewsSuggestions('ALL');
    expect(liveIdeas.length).toBeGreaterThan(0);
  });
});

describe('Gemini AI Catalog, Role Presets & Error Handling', () => {
  it('exposes all requested Gemini 4 and 3.1 chat models and role instructions', () => {
    const ids = GEMINI_CHAT_MODELS.map((m) => m.id);
    expect(ids).toContain('gemini-4-carbon');
    expect(ids).toContain('gemini-4-neon');
    expect(ids).toContain('gemini-4-hydrogen');
    expect(ids).toContain('gemini-3.1-flash-lite');

    expect(Object.keys(GEMINI_ROLE_PRESETS)).toContain('market_analyst');
    expect(Object.keys(GEMINI_ROLE_PRESETS)).toContain('prop_coach');
    expect(GEMINI_ROLE_PRESETS.market_analyst.systemInstruction.length).toBeGreaterThan(40);
    expect(GEMINI_VOICES.length).toBeGreaterThanOrEqual(4);
  });

  it('formats Gemini config, permission, quota, invalid-arg, and not-found errors cleanly', () => {
    expect(typeof isGeminiConfigured()).toBe('boolean');

    const cfgErr = formatGeminiError(new GeminiConfigError('Missing key', 503));
    expect(cfgErr.status).toBe(503);
    expect(cfgErr.message).toContain('Missing key');

    const permErr = formatGeminiError(new Error('403 PERMISSION_DENIED'));
    expect(permErr.status).toBe(403);

    const quotaErr = formatGeminiError(new Error('429 RESOURCE_EXHAUSTED quota exceeded'));
    expect(quotaErr.status).toBe(429);

    const badArgErr = formatGeminiError(new Error('400 API_KEY_INVALID'));
    expect(badArgErr.status).toBe(400);

    const notFoundErr = formatGeminiError(new Error('404 NOT_FOUND model missing'));
    expect(notFoundErr.status).toBe(404);

    // Nested 503 UNAVAILABLE JSON payload
    const nested503 = new Error(
      JSON.stringify({
        error: {
          message: JSON.stringify({
            error: {
              code: 503,
              message:
                'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
              status: 'UNAVAILABLE',
            },
          }),
          code: 503,
          status: 'Service Unavailable',
        },
      })
    );
    expect(isTransientGeminiError(nested503)).toBe(true);
    expect(extractGeminiErrorMessage(nested503)).toContain('experiencing high demand');
    const formatted503 = formatGeminiError(nested503);
    expect(formatted503.status).toBe(503);
    expect(formatted503.message).not.toContain('{"error"');
    expect(formatted503.message).toContain('high demand');
  });

  it('retries transient 503 errors with backoff and recovers', async () => {
    let attempts = 0;
    const result = await withGeminiRetry(
      async () => {
        attempts += 1;
        if (attempts < 2) {
          throw new Error('503 Service Unavailable UNAVAILABLE');
        }
        return 'ok';
      },
      2,
      10
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(2);
  });
});

describe('Live Market Data Provider Coverage', () => {
  it('maps every asset in ASSET_CATALOG to a Yahoo Finance symbol and exposes live mode status', () => {
    expect(ASSET_CATALOG.length).toBeGreaterThanOrEqual(25);
    for (const asset of ASSET_CATALOG) {
      expect(asset.providerSymbols?.yahoo).toBeTruthy();
    }
    const status = marketDataService.getProviderStatus();
    expect(status.mode).toBe('live');
    const yahooProvider = status.providers.find((p) => p.id === 'yahoo-finance');
    expect(yahooProvider?.configured).toBe(true);
    expect(yahooProvider?.status).toBe('active');
  });
});

