import { AreaSeries, ColorType, createChart, type Time } from 'lightweight-charts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { getAssetDefinition } from '../../shared/assets';
import type { AuthUser, PaperPortfolioSummary } from '../../shared/types';
import type { AppRoute } from '../components/TopNav';

interface PortfolioViewProps {
  user: AuthUser | null;
  portfolio: PaperPortfolioSummary | null;
  isDark: boolean;
  onCancelOrder: (id: string) => Promise<void>;
  onClosePaperPosition: (symbol: string, quantity: number) => Promise<void>;
  onResetPortfolio: () => Promise<void>;
  onOpenSymbol: (symbol: string) => void;
  onNavigate: (route: AppRoute) => void;
}

const ALLOCATION_COLORS = [
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#6366f1',
];

const CASH_COLOR_LIGHT = '#94a3b8';
const CASH_COLOR_DARK = '#475569';

const fmtCurrency = (v: number) =>
  `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function PortfolioView({
  user,
  portfolio,
  isDark,
  onCancelOrder,
  onClosePaperPosition,
  onResetPortfolio,
  onOpenSymbol,
  onNavigate,
}: PortfolioViewProps) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const [allocationMode, setAllocationMode] = useState<'asset' | 'class'>('asset');

  const allocationData = useMemo(() => {
    if (!portfolio) return { slices: [] as { name: string; label: string; value: number; pct: number; color: string; isCash: boolean; clickableSymbol?: string }[], total: 0, investedPct: 0 };

    const cashVal = Math.max(0, portfolio.cashBalance);
    const nonCashEntries: {
      name: string;
      label: string;
      value: number;
      isCash: boolean;
      clickableSymbol?: string;
    }[] = [];

    if (allocationMode === 'asset') {
      for (const pos of portfolio.positions) {
        const val = Math.abs(pos.marketValue);
        if (val <= 0) continue;
        const asset = getAssetDefinition(pos.symbol);
        nonCashEntries.push({
          name: pos.symbol,
          label: asset?.name || pos.symbol,
          value: val,
          isCash: false,
          clickableSymbol: pos.symbol,
        });
      }
    } else {
      const byClass = new Map<string, number>();
      for (const pos of portfolio.positions) {
        const val = Math.abs(pos.marketValue);
        if (val <= 0) continue;
        const cls = getAssetDefinition(pos.symbol)?.assetClass || 'OTHER';
        byClass.set(cls, (byClass.get(cls) || 0) + val);
      }
      for (const [cls, val] of byClass.entries()) {
        nonCashEntries.push({
          name: cls,
          label: `${cls} Positions`,
          value: val,
          isCash: false,
        });
      }
    }

    nonCashEntries.sort((a, b) => b.value - a.value);

    const investedTotal = nonCashEntries.reduce((acc, s) => acc + s.value, 0);
    const total = investedTotal + cashVal;
    const cashColor = isDark ? CASH_COLOR_DARK : CASH_COLOR_LIGHT;

    const slices = nonCashEntries.map((entry, idx) => ({
      ...entry,
      pct: total > 0 ? (entry.value / total) * 100 : 0,
      color: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
    }));

    if (cashVal > 0 || slices.length === 0) {
      slices.push({
        name: 'CASH',
        label: 'Virtual Cash (USD)',
        value: cashVal > 0 ? cashVal : 1,
        pct: total > 0 ? (cashVal / total) * 100 : 100,
        color: cashColor,
        isCash: true,
      });
    }

    return {
      slices,
      total,
      investedPct: total > 0 ? (investedTotal / total) * 100 : 0,
    };
  }, [portfolio, allocationMode, isDark]);

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el || !portfolio || portfolio.equityCurve.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 240,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#131722' : '#ffffff' },
        textColor: isDark ? '#94a3b8' : '#5b6478',
      },
      grid: {
        vertLines: { color: isDark ? '#232a3b' : '#e2e6f0' },
        horzLines: { color: isDark ? '#232a3b' : '#e2e6f0' },
      },
      rightPriceScale: { borderColor: isDark ? '#232a3b' : '#e2e6f0' },
      timeScale: { borderColor: isDark ? '#232a3b' : '#e2e6f0', timeVisible: true },
    });

    const area = chart.addSeries(AreaSeries, {
      lineColor: '#0ea5e9',
      topColor: 'rgba(14, 165, 233, 0.25)',
      bottomColor: 'rgba(14, 165, 233, 0.02)',
      lineWidth: 2,
    });

    // Deduplicate timestamps cleanly for lightweight-charts ascending requirement
    const pointsMap = new Map<number, number>();
    portfolio.equityCurve.forEach((pt, idx) => {
      const sec = Math.floor(new Date(pt.time).getTime() / 1000) + idx;
      pointsMap.set(sec, pt.equity);
    });
    const seriesData = Array.from(pointsMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([t, val]) => ({ time: t as Time, value: val }));
    area.setData(seriesData);
    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [portfolio, isDark]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-8">
          <div className="text-xs font-bold text-[var(--warn)]">
            Paper Trading / Not Real Money
          </div>
          <h1 className="font-display mt-2 text-2xl font-extrabold text-[var(--text)]">
            Start with $100,000 Virtual Cash
          </h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Sign in or create a free account to test market &amp; limit orders, track unrealized P/L,
            and review risk metrics across global markets.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rr-gradient mt-6 cursor-pointer rounded-xl px-6 py-3 text-sm font-bold text-white"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  if (!portfolio) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
        <div className="h-48 animate-pulse rounded-xl bg-[var(--card)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-sky-500">
            PAPER PRACTICE · VIRTUAL SANDBOX ($100,000 FREE CASH · NOT REAL MONEY)
          </div>
          <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
            Paper Trading Portfolio
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('terminal')}
            className="rr-gradient cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-white"
          >
            New Paper Order
          </button>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="cursor-pointer rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-500 hover:bg-amber-500/20"
          >
            Switch to Prop Firm Desk →
          </button>
          <button
            type="button"
            onClick={onResetPortfolio}
            className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-xs font-bold text-[var(--text)]"
          >
            Reset to $100K
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 text-xs text-[var(--text)]">
        <strong className="text-sky-500">Paper Trading vs Prop Firm Account:</strong> This page is
        your <strong>rule-free virtual practice portfolio</strong> (unlimited time, zero daily loss
        limits, and zero funded payouts). To trade with challenge targets, drawdown meters, 15%
        phase bonuses, and real payout splits, open the{' '}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="cursor-pointer font-bold text-amber-500 underline"
        >
          Prop Firm Desk
        </button>
        .
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {[
          ['Total Equity', fmtCurrency(portfolio.equity), undefined],
          ['Virtual Cash', fmtCurrency(portfolio.cashBalance), undefined],
          [
            'Unrealized P/L',
            fmtCurrency(portfolio.unrealizedPnl),
            portfolio.unrealizedPnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]',
          ],
          [
            'Realized P/L',
            fmtCurrency(portfolio.realizedPnl),
            portfolio.realizedPnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]',
          ],
          [
            'Total Return',
            `${portfolio.totalReturnPct >= 0 ? '+' : ''}${portfolio.totalReturnPct.toFixed(2)}%`,
            portfolio.totalReturnPct >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]',
          ],
          ['Max Drawdown / Win Rate', `${portfolio.maxDrawdownPct}% / ${portfolio.winRatePct}%`, undefined],
        ].map(([label, val, colorCls]) => (
          <div
            key={label as string}
            className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4"
          >
            <div className="text-xs text-[var(--mute)]">{label as string}</div>
            <div
              className={`mt-1 font-mono tabular-nums text-lg font-extrabold ${
                (colorCls as string) || 'text-[var(--text)]'
              }`}
            >
              {val as string}
            </div>
          </div>
        ))}
      </div>

      {/* Equity Curve + Asset Allocation Donut */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[var(--text)]">
              Portfolio Equity Curve (Paper)
            </h2>
            <div className="text-xs text-[var(--mute)]">
              Gross Exposure:{' '}
              <span className="font-mono font-semibold text-[var(--text)]">
                {fmtCurrency(portfolio.grossExposure)}
              </span>{' '}
              · Total Fees Paid:{' '}
              <span className="font-mono font-semibold text-[var(--text)]">
                {fmtCurrency(portfolio.totalFees)}
              </span>
            </div>
          </div>
          <div ref={chartContainerRef} className="w-full" />
        </div>

        {/* Recharts Asset Allocation Donut Chart */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Asset Allocation
              </h2>
              <p className="text-xs text-[var(--mute)]">
                Exposure &amp; virtual cash mix
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[var(--bg)] p-1">
              <button
                type="button"
                onClick={() => setAllocationMode('asset')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                  allocationMode === 'asset'
                    ? 'bg-[var(--card)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                By Asset
              </button>
              <button
                type="button"
                onClick={() => setAllocationMode('class')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                  allocationMode === 'class'
                    ? 'bg-[var(--card)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                By Class
              </button>
            </div>
          </div>

          <div className="mt-3 grid items-center gap-4 sm:grid-cols-12">
            <div className="relative h-[210px] sm:col-span-6">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={allocationData.slices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={allocationData.slices.length > 1 ? 2 : 0}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {allocationData.slices.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload as (typeof allocationData.slices)[number];
                      return (
                        <div className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs shadow-lg">
                          <div className="font-display font-bold text-[var(--text)]">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-[var(--mute)]">{item.label}</div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-[var(--text)]">
                            {fmtCurrency(item.value)} ({item.pct.toFixed(1)}%)
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono tabular-nums text-base font-extrabold text-[var(--text)]">
                  {allocationData.investedPct.toFixed(1)}%
                </span>
                <span className="text-[11px] font-medium text-[var(--mute)]">
                  {portfolio.positions.length === 0 ? 'Cash Reserve' : 'Allocated'}
                </span>
              </div>
            </div>

            <div className="space-y-2 sm:col-span-6 max-h-[210px] overflow-y-auto pr-1">
              {allocationData.slices.map((slice) => (
                <div
                  key={slice.name}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: slice.color }}
                    />
                    {slice.clickableSymbol ? (
                      <button
                        type="button"
                        onClick={() => onOpenSymbol(slice.clickableSymbol!)}
                        className="cursor-pointer truncate font-semibold text-[var(--text)] hover:text-[var(--brand)]"
                      >
                        {slice.name}
                      </button>
                    ) : (
                      <span className="truncate font-semibold text-[var(--text)]">
                        {slice.name}
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <span className="font-semibold text-[var(--text)]">
                      {slice.pct.toFixed(1)}%
                    </span>
                    <span className="ml-1.5 text-[11px] text-[var(--mute)]">
                      {fmtCurrency(slice.value)}
                    </span>
                  </div>
                </div>
              ))}

              {portfolio.positions.length === 0 && (
                <div className="pt-2">
                  <p className="text-[11px] text-[var(--mute)]">
                    100% in virtual cash. Open any asset to build your paper allocation.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('terminal')}
                    className="mt-2 cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
                  >
                    Place Paper Trade →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Positions & Pending Orders */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h2 className="font-display text-base font-bold text-[var(--text)]">
            Open Positions ({portfolio.positions.length})
          </h2>
          {portfolio.positions.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--mute)]">
              No open paper positions. Place a simulated Buy or Sell order in the Terminal.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                    <th className="py-2 font-semibold">Symbol</th>
                    <th className="py-2 text-right font-semibold">Qty</th>
                    <th className="py-2 text-right font-semibold">Avg Entry</th>
                    <th className="py-2 text-right font-semibold">Current</th>
                    <th className="py-2 text-right font-semibold">Unrealized P/L</th>
                    <th className="py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {portfolio.positions.map((pos) => (
                    <tr key={pos.id} className="border-b border-[var(--line)] last:border-none">
                      <td className="py-2.5 font-sans font-bold">
                        <button
                          type="button"
                          onClick={() => onOpenSymbol(pos.symbol)}
                          className="cursor-pointer text-[var(--text)] hover:text-sky-500"
                        >
                          {pos.symbol}
                        </button>
                      </td>
                      <td className="py-2.5 text-right">{pos.quantity}</td>
                      <td className="py-2.5 text-right">{pos.avgEntryPrice.toFixed(4)}</td>
                      <td className="py-2.5 text-right">{pos.currentPrice.toFixed(4)}</td>
                      <td
                        className={`py-2.5 text-right font-bold ${
                          pos.unrealizedPnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                        }`}
                      >
                        {fmtCurrency(pos.unrealizedPnl)}
                      </td>
                      <td className="py-2.5 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => onClosePaperPosition(pos.symbol, pos.quantity)}
                          className="cursor-pointer rounded border border-[var(--err)]/50 px-2 py-0.5 font-semibold text-[var(--err)] hover:bg-[var(--err)] hover:text-white"
                        >
                          Close
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h2 className="font-display text-base font-bold text-[var(--text)]">
            Orders ({portfolio.orders.length})
          </h2>
          {portfolio.orders.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--mute)]">No paper orders recorded yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                    <th className="py-2 font-semibold">Symbol</th>
                    <th className="py-2 font-semibold">Side/Type</th>
                    <th className="py-2 text-right font-semibold">Qty</th>
                    <th className="py-2 text-right font-semibold">Price</th>
                    <th className="py-2 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {portfolio.orders.slice(0, 12).map((o) => (
                    <tr key={o.id} className="border-b border-[var(--line)] last:border-none">
                      <td className="py-2.5 font-sans font-bold text-[var(--text)]">
                        {o.symbol}
                      </td>
                      <td className="py-2.5 font-sans">
                        {o.side} · {o.orderType}
                      </td>
                      <td className="py-2.5 text-right">{o.quantity}</td>
                      <td className="py-2.5 text-right">
                        {(o.filledPrice ?? o.limitPrice ?? 0).toFixed(4)}
                      </td>
                      <td className="py-2.5 text-right">
                        <span className="font-sans font-semibold">{o.status}</span>
                        {o.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => onCancelOrder(o.id)}
                            className="ml-2 cursor-pointer font-sans text-[var(--err)] hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Trade History */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
        <h2 className="font-display text-base font-bold text-[var(--text)]">
          Simulated Trade History ({portfolio.trades.length})
        </h2>
        {portfolio.trades.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--mute)]">No filled paper trades yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 font-semibold">Time</th>
                  <th className="py-2 font-semibold">Symbol</th>
                  <th className="py-2 font-semibold">Side</th>
                  <th className="py-2 text-right font-semibold">Qty</th>
                  <th className="py-2 text-right font-semibold">Entry</th>
                  <th className="py-2 text-right font-semibold">Exit</th>
                  <th className="py-2 text-right font-semibold">Fee</th>
                  <th className="py-2 text-right font-semibold">Realized P/L</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {portfolio.trades.slice(0, 25).map((t) => (
                  <tr key={t.id} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 font-sans text-[var(--mute)]">
                      {new Date(t.executedAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 font-sans font-bold text-[var(--text)]">
                      {t.symbol}
                    </td>
                    <td className="py-2.5 font-sans">{t.side}</td>
                    <td className="py-2.5 text-right">{t.quantity}</td>
                    <td className="py-2.5 text-right">{t.entryPrice.toFixed(4)}</td>
                    <td className="py-2.5 text-right">
                      {t.exitPrice !== null ? t.exitPrice.toFixed(4) : '—'}
                    </td>
                    <td className="py-2.5 text-right">{fmtCurrency(t.fee)}</td>
                    <td
                      className={`py-2.5 text-right font-bold ${
                        t.realizedPnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                      }`}
                    >
                      {fmtCurrency(t.realizedPnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
