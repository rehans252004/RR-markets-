import { Bell, BookmarkCheck, ShieldAlert, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ASSET_CATALOG, getAssetDefinition } from '../../shared/assets';
import {
  computeFuturesMicroUnits,
  computePropDrawdownFloor,
  PROP_TYPES,
} from '../../shared/propFirm';
import type {
  AuthUser,
  ChartDrawing,
  ChartIndicatorConfig,
  ChartLayout,
  ChartType,
  HistoricalDataResult,
  MarketQuote,
  NewsArticle,
  PaperPortfolioSummary,
  PropAccountState,
  Timeframe,
} from '../../shared/types';
import { api } from '../api/client';
import { FinancialChart, type ChartOpenPosition } from '../components/FinancialChart';
import type { AppRoute } from '../components/TopNav';

interface TerminalChartViewProps {
  symbol: string;
  quotes: Record<string, MarketQuote>;
  user: AuthUser | null;
  paperPortfolio: PaperPortfolioSummary | null;
  propAccount: PropAccountState | null;
  layouts: ChartLayout[];
  isDark: boolean;
  onChangeSymbol: (symbol: string) => void;
  onToggleFavorite: (symbol: string) => Promise<void>;
  onSaveLayout: (layout: Omit<ChartLayout, 'id' | 'updatedAt'>) => Promise<void>;
  onPlacePaperOrder: (payload: {
    symbol: string;
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT';
    quantity: number;
    limitPrice?: number;
  }) => Promise<void>;
  onClosePaperPosition: (symbol: string, quantity: number) => Promise<void>;
  onOpenPropPosition: (payload: {
    symbol: string;
    direction: 1 | -1;
    lots: number;
  }) => Promise<void>;
  onClosePropPosition: (id: string) => Promise<void>;
  onResetPropAccount: () => Promise<void>;
  onQuickCreateAlert: (symbol: string, price: number) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', 'MAX'];
const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: 'candlestick', label: 'Candles' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'bar', label: 'Bars' },
];

const DEFAULT_INDICATORS: ChartIndicatorConfig = {
  volume: true,
  sma20: true,
  sma50: false,
  ema9: false,
  ema21: false,
  bollinger: false,
  vwap: false,
  rsi: false,
  macd: false,
  supportResistance: false,
};

export function TerminalChartView({
  symbol,
  quotes,
  user,
  paperPortfolio,
  propAccount,
  layouts,
  isDark,
  onChangeSymbol,
  onToggleFavorite,
  onSaveLayout,
  onPlacePaperOrder,
  onClosePaperPosition,
  onOpenPropPosition,
  onClosePropPosition,
  onResetPropAccount,
  onQuickCreateAlert,
  onNavigate,
}: TerminalChartViewProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [chartType, setChartType] = useState<ChartType>('candlestick');
  const [indicators, setIndicators] = useState<ChartIndicatorConfig>(DEFAULT_INDICATORS);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [compareSymbol, setCompareSymbol] = useState<string>('');
  const [history, setHistory] = useState<HistoricalDataResult | null>(null);
  const [compareHistory, setCompareHistory] = useState<HistoricalDataResult | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [assetNews, setAssetNews] = useState<NewsArticle[]>([]);

  // Order Ticket state
  const [execMode, setExecMode] = useState<'paper' | 'prop'>('paper');
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [quantity, setQuantity] = useState<string>('1');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);
  const [closingPositionId, setClosingPositionId] = useState<string | null>(null);
  const [layoutName, setLayoutName] = useState('');

  const asset = getAssetDefinition(symbol) || ASSET_CATALOG[0];
  const quote = quotes[symbol];

  useEffect(() => {
    let active = true;
    setLoadingChart(true);
    api
      .getHistory(symbol, timeframe, 180)
      .then((res) => {
        if (active) setHistory(res);
      })
      .catch(() => {
        if (active) {
          setHistory({
            symbol,
            timeframe,
            candles: [],
            dataQuality: 'SIMULATED',
            provider: 'Unavailable',
            attribution: 'Historical endpoint error',
            unavailableReason: 'Failed to retrieve historical bars from backend.',
          });
        }
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });

    api
      .getNews({ symbol })
      .then((res) => {
        if (active) setAssetNews(res.articles);
      })
      .catch(() => {
        if (active) setAssetNews([]);
      });

    return () => {
      active = false;
    };
  }, [symbol, timeframe]);

  useEffect(() => {
    if (!compareSymbol) {
      setCompareHistory(null);
      return;
    }
    api
      .getHistory(compareSymbol, timeframe, 180)
      .then(setCompareHistory)
      .catch(() => setCompareHistory(null));
  }, [compareSymbol, timeframe]);

  // Append live streaming tick into the active candle series seamlessly
  const liveCandles = (() => {
    if (!history || history.candles.length === 0 || !quote) {
      return history?.candles || [];
    }
    const copy = [...history.candles];
    const last = { ...copy[copy.length - 1] };
    last.close = quote.price;
    last.high = Math.max(last.high, quote.price);
    last.low = Math.min(last.low, quote.price);
    copy[copy.length - 1] = last;
    return copy;
  })();

  const isFavorite = user?.preferences.favorites.includes(symbol);
  const up = (quote?.changePercent ?? 0) >= 0;

  // Prop metrics
  const propCfg = propAccount ? PROP_TYPES[propAccount.planType] : null;
  const propFloating = (propAccount?.positions || []).reduce((sum, pos) => {
    const posAsset = getAssetDefinition(pos.symbol);
    const livePx = quotes[pos.symbol]?.price ?? pos.entryPrice;
    return (
      sum +
      pos.direction *
        (livePx - pos.entryPrice) *
        pos.lots *
        (posAsset?.contractMultiplier || 1)
    );
  }, 0);
  const propEquity = propAccount
    ? propAccount.planSize + propAccount.profit + propFloating
    : 0;
  const propFloor = propAccount
    ? computePropDrawdownFloor(
        propAccount.planType,
        propAccount.planSize,
        propAccount.highWaterMark
      )
    : 0;

  // Combined open positions for active symbol rendered directly inside the Chart viewport
  const chartOpenPositions: ChartOpenPosition[] = [
    ...(paperPortfolio?.positions || [])
      .filter((p) => p.symbol === symbol && Math.abs(p.quantity) > 1e-8)
      .map((p) => {
        const livePx = quote?.price ?? p.currentPrice;
        const mult = asset.contractMultiplier || 1;
        const unrealized = (livePx - p.avgEntryPrice) * p.quantity * mult;
        return {
          id: p.id,
          accountKind: 'paper' as const,
          accountLabel: 'Paper Practice ($100K Sandbox)',
          symbol: p.symbol,
          side: p.quantity >= 0 ? ('BUY' as const) : ('SELL' as const),
          sizeLabel: `${Math.abs(p.quantity)} ${asset.lotLabel}`,
          entryPrice: p.avgEntryPrice,
          livePrice: livePx,
          unrealizedPnl: unrealized,
          decimals: asset.decimals,
        };
      }),
    ...(propAccount?.paid ? propAccount.positions : [])
      .filter((p) => p.symbol === symbol)
      .map((p) => {
        const livePx = quote?.price ?? p.entryPrice;
        const mult = asset.contractMultiplier || 1;
        const unrealized = p.direction * (livePx - p.entryPrice) * p.lots * mult;
        return {
          id: p.id,
          accountKind: 'prop' as const,
          accountLabel: propCfg
            ? `${propCfg.name} (${propAccount?.isFreeTrial ? 'Trial' : propAccount?.phase === 'F' ? 'Funded' : `Phase ${propAccount?.phase}`})`
            : 'Prop Account',
          symbol: p.symbol,
          side: p.direction > 0 ? ('BUY' as const) : ('SELL' as const),
          sizeLabel: `${p.lots} ${asset.lotLabel}`,
          entryPrice: p.entryPrice,
          livePrice: livePx,
          unrealizedPnl: unrealized,
          decimals: asset.decimals,
        };
      }),
  ];

  const handleCloseChartPosition = async (pos: ChartOpenPosition) => {
    setClosingPositionId(pos.id);
    try {
      if (pos.accountKind === 'prop') {
        await onClosePropPosition(pos.id);
      } else {
        const paperPos = paperPortfolio?.positions.find((p) => p.id === pos.id);
        if (paperPos) {
          await onClosePaperPosition(paperPos.symbol, paperPos.quantity);
        }
      }
    } finally {
      setClosingPositionId(null);
    }
  };

  const handleCloseAllChartPositions = async () => {
    for (const pos of chartOpenPositions) {
      await handleCloseChartPosition(pos);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
      {/* Clear Account Mode Comparison Strip so customers always know Paper vs Prop */}
      <div className="grid gap-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => setExecMode('paper')}
          className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
            execMode === 'paper'
              ? 'border-sky-500 bg-sky-500/10'
              : 'border-[var(--line)] bg-[var(--card)] hover:border-sky-500/50'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-sky-500">
              <span>PAPER TRADING · VIRTUAL SANDBOX</span>
              {execMode === 'paper' && <span>· Active in Ticket</span>}
            </div>
            <div className="mt-0.5 text-xs text-[var(--mute)]">
              Free $100K virtual cash practice · Zero drawdown limits · Not real money
            </div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-sm font-extrabold text-[var(--text)]">
              {paperPortfolio
                ? `$${Math.round(paperPortfolio.equity).toLocaleString()}`
                : '$100,000'}
            </div>
            <div className="text-[11px] text-[var(--mute)]">
              {paperPortfolio?.positions.length || 0} open
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExecMode('prop')}
          className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
            execMode === 'prop'
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-[var(--line)] bg-[var(--card)] hover:border-amber-500/50'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-amber-500">
              <span>PROP FIRM ACCOUNT · EVALUATION / FUNDED</span>
              {execMode === 'prop' && <span>· Active in Ticket</span>}
            </div>
            <div className="mt-0.5 text-xs text-[var(--mute)]">
              {propAccount?.paid && propCfg
                ? `${propCfg.name} · ${propAccount.isFreeTrial ? 'Free Trial' : propAccount.phase === 'F' ? 'Funded Payouts' : `Phase ${propAccount.phase}`} · Rules tracked`
                : 'Challenge rules, drawdown meter, 15% phase bonus & funded payouts'}
            </div>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-sm font-extrabold text-[var(--text)]">
              {propAccount?.paid ? `$${Math.round(propEquity).toLocaleString()}` : 'Not Active'}
            </div>
            <div className="text-[11px] text-[var(--mute)]">
              {propAccount?.paid ? `${propAccount.positions.length} open` : 'Click to activate'}
            </div>
          </div>
        </button>
      </div>
      {/* Asset Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
        <div className="flex flex-wrap items-center gap-4">
          <select
            aria-label="Select trading symbol"
            value={symbol}
            onChange={(e) => onChangeSymbol(e.target.value)}
            className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-display text-sm font-bold text-[var(--text)]"
          >
            {ASSET_CATALOG.map((a) => (
              <option key={a.symbol} value={a.symbol}>
                {a.symbol} — {a.name} ({a.assetClass})
              </option>
            ))}
          </select>

          <div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono tabular-nums text-2xl font-extrabold text-[var(--text)]">
                {quote ? quote.price.toFixed(asset.decimals) : '—'}
              </span>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  up ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                }`}
              >
                {quote
                  ? `${up ? '+' : ''}${quote.change.toFixed(asset.decimals)} (${
                      up ? '+' : ''
                    }${quote.changePercent.toFixed(2)}%)`
                  : '—'}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-[var(--mute)]">
              {asset.exchange} · Bid {quote ? quote.bid.toFixed(asset.decimals) : '—'} / Ask{' '}
              {quote ? quote.ask.toFixed(asset.decimals) : '—'} · Vol{' '}
              {quote ? quote.volume.toLocaleString() : '—'} ·{' '}
              <span
                className={
                  quote?.marketStatus === 'OPEN'
                    ? 'font-semibold text-[var(--ok)]'
                    : 'font-semibold text-[var(--warn)]'
                }
              >
                {quote?.marketStatus || 'UNKNOWN'}
              </span>{' '}
              ({quote?.tradingSession || '—'})
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && (
            <>
              <button
                type="button"
                onClick={() => onToggleFavorite(symbol)}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    isFavorite ? 'fill-[var(--warn)] text-[var(--warn)]' : ''
                  }`}
                />
                {isFavorite ? 'Favorited' : 'Favorite'}
              </button>
              <button
                type="button"
                onClick={() => quote && onQuickCreateAlert(symbol, quote.price)}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
              >
                <Bell className="h-3.5 w-3.5" /> Alert at Price
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Chart + Order Ticket Split */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Chart Workspace (8 cols) */}
        <div className="space-y-3 lg:col-span-8">
          {/* Timeframe, Chart Type, Indicators & Compare Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] p-3">
            <div className="flex flex-wrap items-center gap-1">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
                    timeframe === tf
                      ? 'bg-[var(--brand)] text-white'
                      : 'text-[var(--mute)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {CHART_TYPES.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => setChartType(ct.id)}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold ${
                    chartType === ct.id
                      ? 'border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)]'
                      : 'border-[var(--line)] text-[var(--mute)]'
                  }`}
                >
                  {ct.label}
                </button>
              ))}

              <select
                aria-label="Compare symbol"
                value={compareSymbol}
                onChange={(e) => setCompareSymbol(e.target.value)}
                className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
              >
                <option value="">Compare…</option>
                {ASSET_CATALOG.filter((a) => a.symbol !== symbol).map((a) => (
                  <option key={a.symbol} value={a.symbol}>
                    vs {a.symbol}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Indicator Toggles & Layout Persistence */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['volume', 'Vol'],
                  ['sma20', 'SMA 20'],
                  ['sma50', 'SMA 50'],
                  ['ema9', 'EMA 9'],
                  ['ema21', 'EMA 21'],
                  ['bollinger', 'BB'],
                  ['vwap', 'VWAP'],
                  ['rsi', 'RSI'],
                  ['macd', 'MACD'],
                  ['supportResistance', 'Auto S/R'],
                ] as [keyof ChartIndicatorConfig, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  className={`cursor-pointer rounded-md border px-2 py-1 text-xs font-medium ${
                    indicators[key]
                      ? 'border-[var(--brand2)] bg-[var(--brand2)]/15 text-[var(--text)]'
                      : 'border-[var(--line)] text-[var(--mute)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {user && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={layoutName}
                  onChange={(e) => setLayoutName(e.target.value)}
                  placeholder="Layout name"
                  className="w-28 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveLayout({
                      name: layoutName.trim() || `${symbol} ${timeframe}`,
                      symbol,
                      timeframe,
                      chartType,
                      indicators,
                      drawings,
                      compareSymbol: compareSymbol || null,
                    });
                    setLayoutName('');
                  }}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]"
                >
                  <BookmarkCheck className="h-3.5 w-3.5" /> Save
                </button>
                {layouts.length > 0 && (
                  <select
                    aria-label="Load saved chart layout"
                    defaultValue=""
                    onChange={(e) => {
                      const found = layouts.find((l) => l.id === e.target.value);
                      if (found) {
                        onChangeSymbol(found.symbol);
                        setTimeframe(found.timeframe);
                        setChartType(found.chartType);
                        setIndicators(found.indicators);
                        setDrawings(found.drawings || []);
                        setCompareSymbol(found.compareSymbol || '');
                      }
                    }}
                    className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
                  >
                    <option value="">Load layout ({layouts.length})</option>
                    {layouts.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.symbol})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          <FinancialChart
            symbol={symbol}
            candles={liveCandles}
            compareCandles={compareHistory?.candles}
            compareSymbol={compareSymbol || null}
            timeframe={timeframe}
            chartType={chartType}
            indicators={indicators}
            drawings={drawings}
            openPositions={chartOpenPositions}
            closingPositionId={closingPositionId}
            dataQuality={history?.dataQuality || quote?.dataQuality || 'SIMULATED'}
            provider={history?.provider || quote?.provider || 'Market Feed'}
            attribution={
              history?.attribution || 'RR Markets Data Layer — Educational Display'
            }
            unavailableReason={history?.unavailableReason}
            loading={loadingChart}
            isDark={isDark}
            onAddDrawing={(d) => setDrawings((prev) => [...prev, d])}
            onClearDrawings={() => setDrawings([])}
            onClosePosition={handleCloseChartPosition}
            onCloseAllPositions={handleCloseAllChartPositions}
          />
        </div>

        {/* Right 4 cols: Dual-Mode Execution Ticket */}
        <div className="space-y-4 lg:col-span-4">
          <div
            className={`rounded-xl border bg-[var(--card)] p-5 ${
              execMode === 'paper' ? 'border-sky-500/45' : 'border-amber-500/45'
            }`}
          >
            {/* Execution Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg)] p-1">
              <button
                type="button"
                onClick={() => setExecMode('paper')}
                className={`cursor-pointer rounded-md py-2 text-xs font-bold transition-colors ${
                  execMode === 'paper'
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                Paper Practice
              </button>
              <button
                type="button"
                onClick={() => setExecMode('prop')}
                className={`cursor-pointer rounded-md py-2 text-xs font-bold transition-colors ${
                  execMode === 'prop'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                Prop Challenge
              </button>
            </div>

            {execMode === 'paper' ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-500">
                  Paper Practice / Not Real Money — Rule-free virtual cash simulation
                </div>

                {!user ? (
                  <div className="py-4 text-center">
                    <p className="text-sm text-[var(--mute)]">
                      Sign in to trade your $100,000 Paper Trading Portfolio.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('signup')}
                      className="rr-gradient mt-3 cursor-pointer rounded-lg px-5 py-2.5 text-xs font-bold text-white"
                    >
                      Create Free Account
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setOrderSide('BUY')}
                        className={`cursor-pointer rounded-lg py-2.5 text-sm font-bold ${
                          orderSide === 'BUY'
                            ? 'bg-[var(--ok)] text-white'
                            : 'border border-[var(--line)] bg-[var(--bg)] text-[var(--mute)]'
                        }`}
                      >
                        Buy / Long
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderSide('SELL')}
                        className={`cursor-pointer rounded-lg py-2.5 text-sm font-bold ${
                          orderSide === 'SELL'
                            ? 'bg-[var(--err)] text-white'
                            : 'border border-[var(--line)] bg-[var(--bg)] text-[var(--mute)]'
                        }`}
                      >
                        Sell / Short
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[var(--mute)]">
                        Order Type
                      </label>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        {(['MARKET', 'LIMIT'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setOrderType(t);
                              if (t === 'LIMIT' && quote && !limitPrice) {
                                setLimitPrice(quote.price.toFixed(asset.decimals));
                              }
                            }}
                            className={`cursor-pointer rounded-lg border py-2 text-xs font-bold ${
                              orderType === t
                                ? 'border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--text)]'
                                : 'border-[var(--line)] text-[var(--mute)]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[var(--mute)]">
                        Quantity ({asset.lotLabel})
                      </label>
                      <input
                        type="number"
                        step={asset.assetClass === 'FUTURES' ? 1 : 0.01}
                        min={0.01}
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)]"
                      />
                    </div>

                    {orderType === 'LIMIT' && (
                      <div>
                        <label className="block text-xs font-semibold text-[var(--mute)]">
                          Limit Price
                        </label>
                        <input
                          type="number"
                          step={asset.tickSize}
                          value={limitPrice}
                          onChange={(e) => setLimitPrice(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)]"
                        />
                      </div>
                    )}

                    <div className="space-y-1 border-t border-[var(--line)] pt-3 text-xs text-[var(--mute)]">
                      <div className="flex justify-between">
                        <span>Reference Price</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text)]">
                          {quote
                            ? (orderSide === 'BUY' ? quote.ask : quote.bid).toFixed(
                                asset.decimals
                              )
                            : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Execution</span>
                        <span className="font-semibold text-[var(--brand2)]">
                          Paper Portfolio Fill
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!quote || Number(quantity) <= 0}
                      onClick={() => setConfirmModalOpen(true)}
                      className="rr-gradient w-full cursor-pointer rounded-xl py-3 text-sm font-bold text-white disabled:opacity-45"
                    >
                      Review {orderSide} Paper Order
                    </button>

                    <div className="border-t border-[var(--line)] pt-3">
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--text)]">
                        <span>Open Paper Positions ({paperPortfolio?.positions.length || 0})</span>
                        <button
                          type="button"
                          onClick={() => onNavigate('portfolio')}
                          className="cursor-pointer font-semibold text-sky-500 hover:underline"
                        >
                          Full Portfolio →
                        </button>
                      </div>
                      {!paperPortfolio || paperPortfolio.positions.length === 0 ? (
                        <p className="mt-1 text-xs text-[var(--mute)]">
                          No open paper positions. You can close positions right on the chart once opened.
                        </p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {paperPortfolio.positions.map((pos) => {
                            const pa = getAssetDefinition(pos.symbol);
                            const livePx = quotes[pos.symbol]?.price ?? pos.currentPrice;
                            const pnl =
                              (livePx - pos.avgEntryPrice) *
                              pos.quantity *
                              (pa?.contractMultiplier || 1);
                            return (
                              <div
                                key={pos.id}
                                className="flex items-center justify-between text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => onChangeSymbol(pos.symbol)}
                                  className="cursor-pointer text-left hover:text-sky-500"
                                >
                                  <span className="font-bold">{pos.symbol}</span>{' '}
                                  <span className="text-[var(--mute)]">
                                    {pos.quantity >= 0 ? 'Buy' : 'Sell'} {Math.abs(pos.quantity)}
                                  </span>
                                </button>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-mono tabular-nums font-bold ${
                                      pnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                                    }`}
                                  >
                                    {pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={closingPositionId === pos.id}
                                    onClick={async () => {
                                      setClosingPositionId(pos.id);
                                      try {
                                        await onClosePaperPosition(pos.symbol, pos.quantity);
                                      } finally {
                                        setClosingPositionId(null);
                                      }
                                    }}
                                    className="cursor-pointer rounded border border-[var(--err)]/50 px-2 py-0.5 font-semibold text-[var(--err)] hover:bg-[var(--err)] hover:text-white disabled:opacity-50"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-500">
                  Prop Firm Account — Challenge rules, daily loss &amp; drawdown floor apply
                </div>
                {!user || !propAccount?.paid ? (
                  <div className="py-4 text-center">
                    <p className="text-sm text-[var(--mute)]">
                      Activate an RR Markets Prop Challenge to trade evaluation rules live.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate(user ? 'checkout' : 'signup')}
                      className="rr-gradient mt-3 cursor-pointer rounded-lg px-5 py-2.5 text-xs font-bold text-white"
                    >
                      {user ? 'Start Challenge Checkout' : 'Sign Up'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg)] p-3 text-center">
                      <div>
                        <div className="text-[11px] text-[var(--mute)]">Equity</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[var(--text)]">
                          ${Math.round(propEquity).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[var(--mute)]">Floating</div>
                        <div
                          className={`font-mono tabular-nums text-sm font-bold ${
                            propFloating >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                          }`}
                        >
                          {propFloating >= 0 ? '+' : '-'}$
                          {Math.abs(Math.round(propFloating)).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[var(--mute)]">Floor</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[var(--text)]">
                          ${Math.round(propFloor).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {propAccount.failed && (
                      <div className="rounded-lg border border-[var(--err)] bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
                        <div className="flex items-center gap-1.5 font-bold">
                          <ShieldAlert className="h-4 w-4" /> Account Breached
                        </div>
                        <p className="mt-1">
                          {propCfg?.name} loss limit hit.{' '}
                          {propCfg?.resetsAllowed === false && !propAccount.isFreeTrial
                            ? 'Resets are unavailable on this limited-drop.'
                            : 'Reset challenge to resume.'}
                        </p>
                        {propCfg?.resetsAllowed === false && !propAccount.isFreeTrial ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('checkout')}
                            className="mt-2 cursor-pointer rounded border border-[var(--err)] px-3 py-1 font-semibold"
                          >
                            Start New Challenge
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onResetPropAccount}
                            className="mt-2 cursor-pointer rounded border border-[var(--err)] px-3 py-1 font-semibold"
                          >
                            Reset Challenge
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-[var(--mute)]">
                      <span>
                        {propCfg?.name} · Phase {propAccount.phase}
                      </span>
                      <span className="font-semibold text-[var(--ok)]">
                        {propCfg?.dailyLossPct === 0
                          ? 'No Daily Loss Limit'
                          : `${propCfg?.dailyLossPct}% Daily Limit`}
                      </span>
                    </div>
                    {propCfg?.maxMiniContracts && propCfg?.maxMicroContracts && (
                      <div className="flex items-center justify-between text-[11px] text-[var(--mute)]">
                        <span>Contract Cap</span>
                        <span className="font-mono font-semibold text-[var(--text)]">
                          {computeFuturesMicroUnits(propAccount.positions)}/{propCfg.maxMicroContracts} Micros ({propCfg.maxMiniContracts} Minis)
                        </span>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-semibold text-[var(--mute)]">
                          Size ({asset.lotLabel})
                        </label>
                        <div className="flex items-center gap-1">
                          {[0.5, 1, 2].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const px = quote?.price || asset.basePrice;
                                const stopDist = Math.max(
                                  asset.tickSize * 5,
                                  px * Math.max(0.0025, asset.volatility * 1.5)
                                );
                                const riskUsd = propEquity * (pct / 100);
                                const raw =
                                  riskUsd /
                                  (stopDist * (asset.contractMultiplier || 1));
                                if (asset.assetClass === 'FUTURES') {
                                  setQuantity(
                                    String(Math.max(1, Math.min(20, Math.round(raw))))
                                  );
                                } else {
                                  setQuantity(
                                    String(
                                      Math.max(0.05, Math.min(50, Number(raw.toFixed(2))))
                                    )
                                  );
                                }
                              }}
                              className="cursor-pointer rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text)] hover:border-[var(--brand)]"
                            >
                              {pct}% Risk
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="number"
                        step={asset.assetClass === 'FUTURES' ? 1 : 0.1}
                        min={asset.assetClass === 'FUTURES' ? 1 : 0.01}
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)]"
                      />
                      <div className="mt-1 text-[11px] text-[var(--mute)]">
                        {asset.assetClass === 'FUTURES'
                          ? `CME Contract · Multiplier ${asset.contractMultiplier}x/pt`
                          : `Contract multiplier ${asset.contractMultiplier.toLocaleString()} units`}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={propAccount.failed}
                        onClick={() =>
                          onOpenPropPosition({
                            symbol,
                            direction: 1,
                            lots: Number(quantity) || 1,
                          })
                        }
                        className="cursor-pointer rounded-lg bg-[var(--ok)] py-2.5 text-sm font-bold text-white disabled:opacity-40"
                      >
                        Prop Buy
                      </button>
                      <button
                        type="button"
                        disabled={propAccount.failed}
                        onClick={() =>
                          onOpenPropPosition({
                            symbol,
                            direction: -1,
                            lots: Number(quantity) || 1,
                          })
                        }
                        className="cursor-pointer rounded-lg bg-[var(--err)] py-2.5 text-sm font-bold text-white disabled:opacity-40"
                      >
                        Prop Sell
                      </button>
                    </div>

                    <div className="border-t border-[var(--line)] pt-3">
                      <div className="text-xs font-bold text-[var(--text)]">
                        Open Prop Positions ({propAccount.positions.length})
                      </div>
                      {propAccount.positions.length === 0 ? (
                        <p className="mt-1 text-xs text-[var(--mute)]">No open positions.</p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {propAccount.positions.map((p) => {
                            const pa = getAssetDefinition(p.symbol);
                            const livePx = quotes[p.symbol]?.price ?? p.entryPrice;
                            const pnl =
                              p.direction *
                              (livePx - p.entryPrice) *
                              p.lots *
                              (pa?.contractMultiplier || 1);
                            return (
                              <div
                                key={p.id}
                                className="flex items-center justify-between text-xs"
                              >
                                <div>
                                  <span className="font-bold">{p.symbol}</span>{' '}
                                  <span className="text-[var(--mute)]">
                                    {p.direction > 0 ? 'Buy' : 'Sell'} {p.lots}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-mono tabular-nums font-bold ${
                                      pnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                                    }`}
                                  >
                                    {pnl >= 0 ? '+' : '-'}${Math.abs(Math.round(pnl))}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onClosePropPosition(p.id)}
                                    className="cursor-pointer rounded border border-[var(--line)] px-2 py-0.5 font-semibold"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Asset-Specific News */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="font-display text-sm font-bold text-[var(--text)]">
              {symbol} Related News
            </h3>
            {assetNews.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--mute)]">
                No recent headlines tagged specifically to {symbol}.
              </p>
            ) : (
              <div className="mt-2 space-y-2.5">
                {assetNews.slice(0, 3).map((n) => (
                  <div key={n.id} className="border-b border-[var(--line)] pb-2 last:border-none">
                    <div className="text-[11px] text-[var(--mute)]">
                      {n.source} · {new Date(n.publishedAt).toLocaleDateString()}
                    </div>
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 block text-xs font-semibold text-[var(--text)] hover:text-[var(--brand)]"
                    >
                      {n.title}
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory Confirmation Modal for Simulated Paper Orders */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
            <div className="text-xs font-bold text-[var(--warn)]">
              Paper Trading / Not Real Money
            </div>
            <h2 className="font-display mt-1 text-xl font-bold text-[var(--text)]">
              Confirm Simulated {orderSide} Order
            </h2>
            <p className="mt-1 text-xs text-[var(--mute)]">
              This order executes only inside your virtual paper trading portfolio. No real broker funds are involved.
            </p>

            <div className="mt-4 space-y-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--mute)]">Instrument</span>
                <span className="font-bold text-[var(--text)]">{symbol}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mute)]">Side &amp; Type</span>
                <span className="font-semibold text-[var(--text)]">
                  {orderSide} · {orderType}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mute)]">Quantity</span>
                <span className="font-mono tabular-nums font-bold text-[var(--text)]">
                  {quantity} {asset.lotLabel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mute)]">Price</span>
                <span className="font-mono tabular-nums font-bold text-[var(--text)]">
                  {orderType === 'LIMIT'
                    ? limitPrice
                    : quote
                      ? (orderSide === 'BUY' ? quote.ask : quote.bid).toFixed(asset.decimals)
                      : 'Market'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="flex-1 cursor-pointer rounded-xl border border-[var(--line)] py-2.5 text-sm font-semibold text-[var(--text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={orderBusy}
                onClick={async () => {
                  setOrderBusy(true);
                  try {
                    await onPlacePaperOrder({
                      symbol,
                      side: orderSide,
                      orderType,
                      quantity: Number(quantity),
                      limitPrice: orderType === 'LIMIT' ? Number(limitPrice) : undefined,
                    });
                    setConfirmModalOpen(false);
                  } finally {
                    setOrderBusy(false);
                  }
                }}
                className="rr-gradient flex-1 cursor-pointer rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {orderBusy ? 'Executing…' : 'Confirm Paper Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
