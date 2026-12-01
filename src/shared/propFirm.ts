import type { PropPlanType } from './types';

export const PROP_SIZES = [5000, 10000, 25000, 50000, 100000, 150000, 200000] as const;

export const FOREX_PROP_SIZES = [5000, 10000, 25000, 50000, 100000, 200000] as const;
export const FUTURES_PROP_SIZES = [25000, 50000, 100000, 150000] as const;

export type PropMarketGroup = 'forex_cfd' | 'futures';

export interface PropTypeConfig {
  id: PropPlanType;
  name: string;
  badge: string;
  marketGroup: PropMarketGroup;
  phases: number[];
  maxDrawdownPct: number;
  dailyLossPct: number; // 0 means No Daily Loss Limit (Lucid Flex style)
  profitSplitPct: number;
  challengeBonusPct: number; // e.g., 15% FundedNext Stellar phase profit share
  firstTenK100Pct?: boolean; // FundedNext / Lucid Futures rapid perk
  trailingMode: 'Static' | 'Trailing' | 'Trailing (EOD)';
  minTradingDays: number;
  payoutWindow: string;
  scalingCap: number;
  availableSizes: readonly number[];
  feesBySize: Record<number, number>;
  description: string;
  highlights: string[];
  resetsAllowed?: boolean;
  consistencyTargetPct?: number;
  expiryDays?: number;
  maxMiniContracts?: number;
  maxMicroContracts?: number;
  freeActivation?: boolean;
  noRebill?: boolean;
  oneTimeDrop?: boolean;
}

export const PROP_TYPES: Record<PropPlanType, PropTypeConfig> = {
  two: {
    id: 'two',
    name: '2-Step Stellar',
    badge: 'Most Popular',
    marketGroup: 'forex_cfd',
    phases: [8, 5],
    maxDrawdownPct: 10,
    dailyLossPct: 5,
    profitSplitPct: 80,
    challengeBonusPct: 15,
    trailingMode: 'Static',
    minTradingDays: 0,
    payoutWindow: 'Tuesday / Bi-Weekly / On-Demand',
    scalingCap: 2000000,
    availableSizes: FOREX_PROP_SIZES,
    feesBySize: {
      5000: 39,
      10000: 69,
      25000: 149,
      50000: 269,
      100000: 459,
      200000: 849,
    },
    description: 'Two phases, lowest fee, and 15% profit share earned during evaluation.',
    highlights: [
      '15% Challenge Phase profit bonus paid when funded',
      'Static 10% max drawdown · 5% daily loss guard',
      'Zero minimum trading days & no time limit',
      'News trading & weekend holding allowed',
    ],
  },
  one: {
    id: 'one',
    name: '1-Step Express',
    badge: 'Fastest Pass',
    marketGroup: 'forex_cfd',
    phases: [10],
    maxDrawdownPct: 6,
    dailyLossPct: 3,
    profitSplitPct: 80,
    challengeBonusPct: 15,
    trailingMode: 'Static',
    minTradingDays: 0,
    payoutWindow: 'Tuesday / Bi-Weekly / On-Demand',
    scalingCap: 2000000,
    availableSizes: FOREX_PROP_SIZES,
    feesBySize: {
      5000: 59,
      10000: 99,
      25000: 219,
      50000: 349,
      100000: 579,
      200000: 1049,
    },
    description: 'One simple phase to get funded fast with up to 95% split.',
    highlights: [
      'Single 10% profit target — skip Phase 2',
      '15% Challenge Phase bonus on first payout',
      '24-hour guaranteed payout processing',
      'Scale up to $2,000,000 every 3 months',
    ],
  },
  ins: {
    id: 'ins',
    name: 'Zero / Instant Funded',
    badge: 'No Evaluation',
    marketGroup: 'forex_cfd',
    phases: [],
    maxDrawdownPct: 4,
    dailyLossPct: 2,
    profitSplitPct: 70,
    challengeBonusPct: 0,
    trailingMode: 'Trailing',
    minTradingDays: 0,
    payoutWindow: 'Weekly / On-Demand',
    scalingCap: 1000000,
    availableSizes: [10000, 25000, 50000, 100000, 200000],
    feesBySize: {
      10000: 149,
      25000: 329,
      50000: 549,
      100000: 949,
      200000: 1749,
    },
    description: 'Skip the challenge and trade funded capital from day one.',
    highlights: [
      'Instant funded account — 0 evaluation phases',
      'Request payouts on Tuesday or On-Demand',
      'Up to 90% profit split with scaling',
      'No time limit or hidden consistency traps',
    ],
  },
  fut_drop: {
    id: 'fut_drop',
    name: 'Futures Static Drop',
    badge: 'Limited Drop · $75',
    marketGroup: 'futures',
    phases: [4], // $2,000 on $50,000
    maxDrawdownPct: 2, // $1,000 Static on $50,000
    dailyLossPct: 1, // $500 on $50,000
    profitSplitPct: 90,
    challengeBonusPct: 0,
    trailingMode: 'Static',
    minTradingDays: 2,
    payoutWindow: 'Bi-Weekly / 5 Winning Days',
    scalingCap: 1500000,
    availableSizes: [50000],
    feesBySize: {
      50000: 75,
    },
    resetsAllowed: false,
    consistencyTargetPct: 55,
    expiryDays: 90,
    maxMiniContracts: 2,
    maxMicroContracts: 20,
    freeActivation: true,
    noRebill: true,
    oneTimeDrop: true,
    description:
      'Limited-drop $75 one-time static evaluation: $2,000 target, $1,000 static MLL, $500 daily limit, 55% consistency, and a 90-day window.',
    highlights: [
      '$75 one-time fee · No monthly rebills · Free activation',
      '$2,000 profit target · $1,000 Static Max Loss Limit (not trailing)',
      '$500 daily loss limit · 55% consistency target',
      'Up to 2 mini or 20 micro contracts · 90-day window · No resets',
    ],
  },
  fut_flex: {
    id: 'fut_flex',
    name: 'Futures Flex (EOD)',
    badge: 'No Daily Loss Limit',
    marketGroup: 'futures',
    phases: [6],
    maxDrawdownPct: 4,
    dailyLossPct: 0,
    profitSplitPct: 90,
    challengeBonusPct: 0,
    trailingMode: 'Trailing (EOD)',
    minTradingDays: 0,
    payoutWindow: 'Every 5 Winning Days',
    scalingCap: 1500000,
    availableSizes: FUTURES_PROP_SIZES,
    feesBySize: {
      25000: 119,
      50000: 189,
      100000: 329,
      150000: 479,
    },
    freeActivation: true,
    description: 'Trader-friendly Futures evaluation with zero daily loss limit and EOD trailing.',
    highlights: [
      'No daily loss limit — focus purely on EOD trailing floor',
      '1-day pass possible · Zero activation fee',
      'Trade ES, NQ, MES, MNQ, CL, GC & Micros',
      '90% profit split · Payouts in 24 hours',
    ],
  },
  fut: {
    id: 'fut',
    name: 'Futures Standard',
    badge: 'Balanced EOD',
    marketGroup: 'futures',
    phases: [6],
    maxDrawdownPct: 4,
    dailyLossPct: 2,
    profitSplitPct: 90,
    challengeBonusPct: 0,
    trailingMode: 'Trailing (EOD)',
    minTradingDays: 2,
    payoutWindow: 'Bi-Weekly / 5 Winning Days',
    scalingCap: 1500000,
    availableSizes: [10000, 25000, 50000, 100000, 150000, 200000],
    feesBySize: {
      10000: 129,
      25000: 229,
      50000: 329,
      100000: 549,
      150000: 749,
      200000: 999,
    },
    description: 'Contract-based CME/COMEX/NYMEX Futures with 90% profit split.',
    highlights: [
      'End-of-Day (EOD) trailing drawdown calculation',
      'Up to 15 E-mini or 150 Micro contracts',
      '90% profit split from payout #1',
      'Fee refunded upon first funded withdrawal',
    ],
  },
  fut_pro: {
    id: 'fut_pro',
    name: 'Futures Rapid',
    badge: '100% First $10K',
    marketGroup: 'futures',
    phases: [6],
    maxDrawdownPct: 3.5,
    dailyLossPct: 2,
    profitSplitPct: 90,
    challengeBonusPct: 0,
    firstTenK100Pct: true,
    trailingMode: 'Trailing (EOD)',
    minTradingDays: 0,
    payoutWindow: 'On-Demand (3 Winning Days)',
    scalingCap: 2000000,
    availableSizes: FUTURES_PROP_SIZES,
    feesBySize: {
      25000: 149,
      50000: 249,
      100000: 389,
      150000: 529,
    },
    freeActivation: true,
    description: 'Keep 100% of your first $10,000 in funded Futures profits, then 90%.',
    highlights: [
      'Keep 100% of your first $10,000 profit',
      'No activation fee & 1-day evaluation pass eligible',
      'Fast On-Demand payouts after 3 winning days',
      'Full Micro & E-mini CME contract support',
    ],
  },
};

export function getPropFee(
  type: PropPlanType,
  size: number,
  options?: { splitUpgrade?: boolean; payoutCycle?: 'tuesday' | 'biweekly' | 'on_demand' }
): number {
  const cfg = PROP_TYPES[type] || PROP_TYPES.two;
  const base = cfg.feesBySize[size] ?? cfg.feesBySize[50000] ?? 269;
  let multiplier = 1;
  if (options?.splitUpgrade) multiplier += 0.15;
  if (options?.payoutCycle === 'on_demand') multiplier += 0.1;
  return Math.round(base * multiplier);
}

export function getEffectiveProfitSplit(
  type: PropPlanType,
  splitUpgrade?: boolean
): number {
  const base = PROP_TYPES[type]?.profitSplitPct ?? 80;
  if (!splitUpgrade) return base;
  return Math.min(95, base + 15);
}

export function computePropDrawdownFloor(
  type: PropPlanType,
  planSize: number,
  highWaterMark: number
): number {
  const cfg = PROP_TYPES[type];
  if (cfg.trailingMode === 'Static') {
    return planSize * (1 - cfg.maxDrawdownPct / 100);
  }
  return Math.min(
    planSize,
    (highWaterMark || planSize) - (planSize * cfg.maxDrawdownPct) / 100
  );
}

export const MICRO_FUTURES_SYMBOLS = new Set(['MES', 'MNQ', 'MGC']);
export const MINI_FUTURES_SYMBOLS = new Set(['ES', 'NQ', 'CL', 'GC']);

/**
 * Converts open positions into micro-contract equivalent units (1 mini = 10 micro slots).
 */
export function computeFuturesMicroUnits(
  positions: { symbol: string; lots: number }[]
): number {
  return positions.reduce((sum, pos) => {
    const sym = pos.symbol.trim().toUpperCase();
    const qty = Math.max(0, Number(pos.lots) || 0);
    if (MICRO_FUTURES_SYMBOLS.has(sym)) return sum + qty;
    if (MINI_FUTURES_SYMBOLS.has(sym)) return sum + qty * 10;
    return sum + qty * 10;
  }, 0);
}

/**
 * Computes the largest single-day (or single-trade if same day) share of total positive profit (%).
 */
export function computePropConsistencyPct(
  tradeHistory: { pnl: number; closedAt: string }[],
  totalProfit: number
): number {
  if (totalProfit <= 0 || tradeHistory.length === 0) return 0;
  const dailyTotals = new Map<string, number>();
  for (const t of tradeHistory) {
    const dayKey = (t.closedAt || '').slice(0, 10) || 'day';
    dailyTotals.set(dayKey, (dailyTotals.get(dayKey) || 0) + Number(t.pnl || 0));
  }
  const bestDay = Math.max(0, ...dailyTotals.values());
  const bestTrade = Math.max(0, ...tradeHistory.map((t) => Number(t.pnl || 0)));
  const largestComponent = Math.max(bestDay, bestTrade);
  return Math.round((largestComponent / totalProfit) * 1000) / 10;
}
