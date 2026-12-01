import { Check, ShieldCheck, Sparkles, TrendingUp, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  getEffectiveProfitSplit,
  getPropFee,
  PROP_TYPES,
  type PropMarketGroup,
} from '../../shared/propFirm';
import type { MarketQuote, PropPayoutCycle, PropPlanType } from '../../shared/types';
import { Change24hLabel } from '../components/Change24hLabel';
import type { AppRoute } from '../components/TopNav';

interface HomeViewProps {
  quotes: Record<string, MarketQuote>;
  selectedType: PropPlanType;
  selectedSize: number;
  payoutCycle: PropPayoutCycle;
  splitUpgrade: boolean;
  onSelectType: (t: PropPlanType) => void;
  onSelectSize: (s: number) => void;
  onChangePayoutCycle: (c: PropPayoutCycle) => void;
  onChangeSplitUpgrade: (v: boolean) => void;
  onStartChallenge: () => void;
  onConnectMt5: () => void;
  onOpenAsset: (symbol: string) => void;
  onNavigate: (route: AppRoute) => void;
}

const fmtUSD = (n: number) => `$${Number(n).toLocaleString()}`;

const PAYOUT_CYCLE_LABELS: { id: PropPayoutCycle; label: string; hint: string }[] = [
  { id: 'biweekly', label: 'Bi-Weekly', hint: 'Standard 14-day cycle' },
  { id: 'tuesday', label: 'Tuesday Payday', hint: 'Weekly Tuesday payouts' },
  { id: 'on_demand', label: 'On-Demand (+10%)', hint: 'Withdraw anytime' },
];

export function HomeView({
  quotes,
  selectedType,
  selectedSize,
  payoutCycle,
  splitUpgrade,
  onSelectType,
  onSelectSize,
  onChangePayoutCycle,
  onChangeSplitUpgrade,
  onStartChallenge,
  onConnectMt5,
  onOpenAsset,
  onNavigate,
}: HomeViewProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [compareGroup, setCompareGroup] = useState<PropMarketGroup>('forex_cfd');

  const cfg = PROP_TYPES[selectedType];
  const activeGroup: PropMarketGroup = cfg.marketGroup;
  const groupPlans = (Object.keys(PROP_TYPES) as PropPlanType[]).filter(
    (k) => PROP_TYPES[k].marketGroup === activeGroup
  );
  const validSizes = cfg.availableSizes;
  const activeSize = validSizes.includes(selectedSize)
    ? selectedSize
    : validSizes[Math.min(2, validSizes.length - 1)] ?? validSizes[0];

  const fee = getPropFee(selectedType, activeSize, {
    splitUpgrade: activeGroup === 'forex_cfd' ? splitUpgrade : false,
    payoutCycle: activeGroup === 'forex_cfd' ? payoutCycle : 'biweekly',
  });
  const effectiveSplit = getEffectiveProfitSplit(
    selectedType,
    activeGroup === 'forex_cfd' ? splitUpgrade : false
  );

  const switchMarketGroup = (group: PropMarketGroup) => {
    if (group === activeGroup) return;
    const firstPlan = (Object.keys(PROP_TYPES) as PropPlanType[]).find(
      (k) => PROP_TYPES[k].marketGroup === group
    );
    if (!firstPlan) return;
    onSelectType(firstPlan);
    const sizes = PROP_TYPES[firstPlan].availableSizes;
    if (!sizes.includes(selectedSize)) {
      onSelectSize(sizes.includes(50000) ? 50000 : sizes[0]);
    }
    setCompareGroup(group);
  };

  const featuredSymbols = ['EURUSD', 'XAUUSD', 'BTCUSD', 'NVDA', 'MES', 'MNQ'];

  const comparePlans = (Object.keys(PROP_TYPES) as PropPlanType[]).filter(
    (k) => PROP_TYPES[k].marketGroup === compareGroup
  );

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-16 sm:px-6">
      {/* Hero Section */}
      <section className="py-14 text-center sm:py-20">
        <h1 className="font-display mx-auto max-w-3xl text-balance text-4xl font-extrabold tracking-tight text-[var(--text)] sm:text-6xl sm:leading-[1.08]">
          Trade Forex &amp; Futures.
          <br />
          Keep up to <span className="text-[var(--brand)]">100%</span> of your profits.
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--mute)] sm:text-lg">
          Simple rules built for real traders: 15% Challenge Phase profit bonuses, No Daily Loss
          Limit on Futures Flex, 24-hour payouts, and a live multi-asset terminal across Stocks,
          Forex, Crypto, and CME Micro Futures.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="rr-gradient cursor-pointer rounded-xl px-6 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
          >
            Launch Funded Challenge
          </button>
          <button
            type="button"
            onClick={onConnectMt5}
            className="cursor-pointer rounded-xl border border-[var(--brand)] bg-[var(--card)] px-6 py-3 text-sm font-bold text-[var(--brand)] transition-colors hover:bg-[var(--brand)]/10"
          >
            Connect Real MT5
          </button>
          <button
            type="button"
            onClick={() => onNavigate('markets')}
            className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-sm font-bold text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]"
          >
            Explore Global Markets
          </button>
        </div>
      </section>

      {/* Stats Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['$2M', 'Max scaling capital'],
          ['95% / 100%', 'Upgraded & first $10K'],
          ['15%', 'Challenge phase bonus'],
          ['24 Hours', 'Payout guarantee'],
          ['7 Plans', 'Forex, CFD & Futures'],
        ].map(([val, label]) => (
          <div
            key={label}
            className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
          >
            <div className="font-display tabular-nums text-2xl font-extrabold text-[var(--text)] sm:text-3xl">
              {val}
            </div>
            <div className="mt-1 text-xs text-[var(--mute)]">{label}</div>
          </div>
        ))}
      </section>

      {/* Trader-Friendly Guarantees */}
      <section className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Sparkles,
            title: '15% Challenge Bonus',
            desc: 'Earn a 15% profit share during Phase 1 & 2 on Stellar & Express accounts, paid out once funded.',
          },
          {
            icon: ShieldCheck,
            title: 'Zero Daily Loss (Flex)',
            desc: 'Futures Flex uses clean End-of-Day trailing drawdown with no intraday daily loss trap.',
          },
          {
            icon: Zap,
            title: 'Tuesday & On-Demand',
            desc: 'Choose Bi-Weekly, weekly Tuesday Paydays, or On-Demand payouts with a 24h guarantee.',
          },
          {
            icon: TrendingUp,
            title: 'Scale up to $2,000,000',
            desc: 'Grow your funded balance by +25% every 3 months with consistent positive performance.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Icon className="h-4 w-4 text-[var(--brand)]" />
                <span>{item.title}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--mute)]">{item.desc}</p>
            </div>
          );
        })}
      </section>

      {/* Live Market Pulse Strip */}
      <section className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text)]">
              Live Global Market Pulse
            </h2>
            <p className="mt-1 text-sm text-[var(--mute)]">
              Click any Forex pair, Stock, Crypto, or Micro Futures contract to launch the trading terminal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('markets')}
            className="cursor-pointer text-sm font-semibold text-[var(--brand)] hover:underline"
          >
            View full market dashboard →
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {featuredSymbols.map((sym) => {
            const q = quotes[sym];
            return (
              <button
                key={sym}
                type="button"
                onClick={() => onOpenAsset(sym)}
                className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 text-left transition-colors hover:border-[var(--brand)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-bold text-[var(--text)]">
                    {sym}
                  </span>
                  <span className="text-xs text-[var(--mute)]">
                    {q ? `${q.assetClass} · ${q.dataQuality}` : 'Loading'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-xl font-bold text-[var(--text)]">
                    {q ? q.price.toFixed(q.decimals) : '—'}
                  </span>
                  <Change24hLabel changePercent={q?.changePercent} size="sm" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Account Plans Selector */}
      <section id="plans" className="mt-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
              Choose your funded account
            </h2>
            <p className="mt-1 text-sm text-[var(--mute)]">
              Pick Forex &amp; CFDs or CME Futures, select your balance, and start immediately.
            </p>
          </div>

          {/* Market Group Switch */}
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--card)] p-1">
            <button
              type="button"
              onClick={() => switchMarketGroup('forex_cfd')}
              className={`cursor-pointer rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeGroup === 'forex_cfd'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--mute)] hover:text-[var(--text)]'
              }`}
            >
              Forex &amp; CFDs
            </button>
            <button
              type="button"
              onClick={() => switchMarketGroup('futures')}
              className={`cursor-pointer rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeGroup === 'futures'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--mute)] hover:text-[var(--text)]'
              }`}
            >
              Futures (Static &amp; EOD)
            </button>
          </div>
        </div>

        {/* Plan Type Selector */}
        <div
          className={`mt-5 grid gap-2.5 ${
            groupPlans.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          }`}
        >
          {groupPlans.map((key) => {
            const p = PROP_TYPES[key];
            const active = selectedType === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  onSelectType(key);
                  if (!p.availableSizes.includes(selectedSize)) {
                    onSelectSize(
                      p.availableSizes.includes(50000) ? 50000 : p.availableSizes[0]
                    );
                  }
                }}
                className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[var(--brand)] bg-[var(--brand)]/10'
                    : 'border-[var(--line)] bg-[var(--card)] hover:border-[var(--brand)]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[var(--text)]">
                    {p.name}
                  </span>
                  <span className="rounded border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mute)]">
                    {p.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--mute)]">{p.description}</p>
              </button>
            );
          })}
        </div>

        {/* Account Size Selector */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold text-[var(--mute)]">
            Select Account Capital
          </div>
          <div className="flex flex-wrap gap-2">
            {validSizes.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onSelectSize(size)}
                className={`cursor-pointer rounded-lg border px-4 py-2 font-mono tabular-nums text-sm font-semibold transition-colors whitespace-nowrap ${
                  activeSize === size
                    ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                    : 'border-[var(--line)] bg-[var(--card)] text-[var(--text)] hover:bg-[var(--surface-alt)]'
                }`}
              >
                {fmtUSD(size)}
              </button>
            ))}
          </div>
        </div>

        {/* Forex/CFD Add-on Perks */}
        {activeGroup === 'forex_cfd' && (
          <div className="mt-4 grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 sm:grid-cols-2">
            <div>
              <div className="text-xs font-semibold text-[var(--mute)]">
                Payout Schedule Preference
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {PAYOUT_CYCLE_LABELS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangePayoutCycle(c.id)}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      payoutCycle === c.id
                        ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-3">
              <div>
                <div className="text-xs font-bold text-[var(--text)]">
                  Upgrade to {getEffectiveProfitSplit(selectedType, true)}% Profit Split
                </div>
                <div className="text-[11px] text-[var(--mute)]">
                  Optional +15% profit share boost from Payout #1 (+15% fee)
                </div>
              </div>
              <input
                type="checkbox"
                aria-label="Upgrade profit split"
                checked={splitUpgrade}
                onChange={(e) => onChangeSplitUpgrade(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand)]"
              />
            </div>
          </div>
        )}

        {/* Plan Summary & Rules Matrix */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-display tabular-nums text-4xl font-extrabold text-[var(--text)]">
                  ${fee}{' '}
                  <span className="text-sm font-medium text-[var(--mute)]">
                    / {fmtUSD(activeSize)}
                  </span>
                </div>
                <span className="text-xs font-semibold text-[var(--ok)]">
                  {cfg.oneTimeDrop
                    ? `${cfg.expiryDays}-Day Window · Free Activation`
                    : 'Refundable on Payout #1'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--mute)]">
                {cfg.noRebill
                  ? 'Limited-drop one-time fee · No monthly rebills · Free activation · No resets'
                  : 'One-time evaluation fee · Zero activation fees · Use code RR10 for 10% off'}
              </p>

              <ul className="mt-5 space-y-2.5">
                {cfg.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2 text-sm text-[var(--text)]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onStartChallenge}
                className="rr-gradient flex-1 cursor-pointer rounded-xl px-6 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
              >
                Get Funded Now
              </button>
              <button
                type="button"
                onClick={onConnectMt5}
                className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--bg)] px-5 py-3 text-sm font-bold text-[var(--text)] transition-colors hover:border-[var(--brand)]"
              >
                Connect MT5
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
            <table className="w-full text-sm">
              <tbody>
                {[
                  ['Account Capital', fmtUSD(activeSize)],
                  [
                    'Profit Target',
                    cfg.phases[0]
                      ? cfg.phases.length > 1
                        ? `${cfg.phases[0]}% / ${cfg.phases[1]}% (${fmtUSD((activeSize * cfg.phases[0]) / 100)})`
                        : `${cfg.phases[0]}% (${fmtUSD((activeSize * cfg.phases[0]) / 100)})`
                      : 'None (Instant)',
                  ],
                  [
                    'Daily Loss Limit',
                    cfg.dailyLossPct > 0
                      ? `${cfg.dailyLossPct}% (${fmtUSD((activeSize * cfg.dailyLossPct) / 100)})`
                      : 'No Daily Loss Limit',
                  ],
                  [
                    'Max Loss Limit',
                    `${cfg.maxDrawdownPct}% (${fmtUSD((activeSize * cfg.maxDrawdownPct) / 100)} ${cfg.trailingMode})`,
                  ],
                  ...(cfg.consistencyTargetPct
                    ? [['Consistency Target', `${cfg.consistencyTargetPct}%`]]
                    : []),
                  ...(cfg.maxMiniContracts && cfg.maxMicroContracts
                    ? [
                        [
                          'Contract Limit',
                          `Up to ${cfg.maxMiniContracts} Minis or ${cfg.maxMicroContracts} Micros`,
                        ],
                      ]
                    : []),
                  [
                    'Profit Split',
                    cfg.firstTenK100Pct
                      ? `100% first $10K, then ${effectiveSplit}%`
                      : `${effectiveSplit}%`,
                  ],
                  ...(cfg.expiryDays
                    ? [['Expiration Window', `${cfg.expiryDays} Days`]]
                    : []),
                  ...(cfg.resetsAllowed === false
                    ? [['Resets', 'Unavailable']]
                    : []),
                  ...(cfg.challengeBonusPct > 0
                    ? [['Challenge Phase Bonus', `${cfg.challengeBonusPct}% Paid Funded`]]
                    : []),
                  [
                    'Billing & Activation',
                    cfg.noRebill
                      ? 'One-Time · No Rebill · Free Activation'
                      : cfg.freeActivation
                        ? 'One-Time · Free Activation'
                        : `Scaling Cap ${fmtUSD(cfg.scalingCap)}`,
                  ],
                ].map(([label, val]) => (
                  <tr key={label} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 text-[var(--mute)]">{label}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[var(--text)]">
                      {val}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Compare Account Types */}
      <section className="mt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
              Compare programs side-by-side
            </h2>
            <p className="mt-1 text-sm text-[var(--mute)]">
              Transparent rules for Forex, CFDs, and CME Futures accounts.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--card)] p-1">
            <button
              type="button"
              onClick={() => setCompareGroup('forex_cfd')}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold ${
                compareGroup === 'forex_cfd'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--mute)]'
              }`}
            >
              Forex &amp; CFDs
            </button>
            <button
              type="button"
              onClick={() => setCompareGroup('futures')}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold ${
                compareGroup === 'futures'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--mute)]'
              }`}
            >
              Futures
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                <th className="py-3 pr-4 font-semibold">Rule</th>
                {comparePlans.map((k) => (
                  <th key={k} className="py-3 px-3 font-semibold text-[var(--text)]">
                    {PROP_TYPES[k].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[
                [
                  'Evaluation Phases',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.phases.length ? `${t.phases.length} Step` : 'Instant',
                ],
                [
                  'Profit Target',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.phases.length
                      ? t.phases.map((p) => `${p}%`).join(' / ')
                      : 'None',
                ],
                [
                  'Daily Loss Limit',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.dailyLossPct > 0
                      ? `${t.dailyLossPct}% (${fmtUSD((t.availableSizes.includes(50000) ? 50000 : t.availableSizes[0]) * t.dailyLossPct / 100)})`
                      : 'None',
                ],
                [
                  'Max Drawdown',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    `${t.maxDrawdownPct}% ${t.trailingMode}`,
                ],
                [
                  'Consistency Target',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.consistencyTargetPct ? `${t.consistencyTargetPct}%` : '—',
                ],
                [
                  'Contract / Lot Limit',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.maxMiniContracts && t.maxMicroContracts
                      ? `${t.maxMiniContracts} Mini / ${t.maxMicroContracts} Micro`
                      : t.marketGroup === 'futures'
                        ? '15 Mini / 150 Micro'
                        : 'Standard Lots',
                ],
                [
                  'Resets & Window',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.resetsAllowed === false
                      ? `No Resets · ${t.expiryDays || 90}d`
                      : 'Available · Unlimited',
                ],
                [
                  'Profit Split',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    t.firstTenK100Pct ? `100% 1st $10K / ${t.profitSplitPct}%` : `${t.profitSplitPct}%`,
                ],
                [
                  'Fee Starting At',
                  (t: (typeof PROP_TYPES)[PropPlanType]) =>
                    `$${t.feesBySize[t.availableSizes[0]]}${t.noRebill ? ' (No Rebill)' : ''}`,
                ],
              ].map(([label, getter]) => (
                <tr key={label as string} className="border-b border-[var(--line)] last:border-none">
                  <td className="py-3 pr-4 text-[var(--mute)]">{label as string}</td>
                  {comparePlans.map((k) => (
                    <td key={k} className="py-3 px-3 font-mono font-medium text-[var(--text)]">
                      {(getter as (t: (typeof PROP_TYPES)[PropPlanType]) => string)(PROP_TYPES[k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* How It Works */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
          How it works
        </h2>
        <p className="mt-1 text-sm text-[var(--mute)]">
          Clean workflow from challenge activation or MT5 connection to 24-hour payouts.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['1', 'Choose Plan or Link MT5', 'Launch a Forex/Futures challenge or connect your real MetaTrader 5 terminal via .mq5 EA or MetaApi.'],
            ['2', 'Trade With Clear Rules', 'Use 1-click Risk % sizing in the terminal while tracking your Drawdown Floor live.'],
            ['3', 'Earn Challenge Bonus', 'Hit your Phase targets and lock in a 15% challenge bonus on Stellar & Express.'],
            ['4', 'Get Paid in 24 Hours', 'Withdraw directly from your MT5 or funded account via Wise, Riseworks, Bank, or USDT.'],
          ].map(([num, title, desc]) => (
            <div
              key={num}
              className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
            >
              <div className="mb-3 grid h-8 w-8 place-items-center rounded-full bg-[var(--brand)] text-sm font-bold text-white">
                {num}
              </div>
              <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
              <p className="mt-1.5 text-sm text-[var(--mute)]">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Global Markets Coverage */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
          Instruments you can analyze &amp; trade
        </h2>
        <p className="mt-1 text-sm text-[var(--mute)]">
          Forex majors &amp; crosses, E-mini &amp; Micro Futures, Stocks, ETFs, Crypto, and Metals.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Forex Majors & Crosses', 'Tight spreads across G10 currency pairs.', ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'GBPJPY']],
            ['CME & Micro Futures', 'Full & Micro contracts with exchange tick precision.', ['ES', 'NQ', 'MES', 'MNQ', 'CL', 'GC', 'MGC']],
            ['Stocks & ETFs', 'Liquid US equities and benchmark index funds.', ['AAPL', 'NVDA', 'MSFT', 'SPY', 'QQQ']],
            ['Index CFDs', 'Global equity benchmarks around the clock.', ['US30', 'NAS100', 'GER40', 'UK100']],
            ['Metals & Energy', 'Gold, silver, and WTI crude oil.', ['XAUUSD', 'XAGUSD', 'WTI']],
            ['Crypto', '24/7 digital assets with real-time feeds.', ['BTCUSD', 'ETHUSD', 'SOLUSD']],
          ].map(([title, desc, syms]) => (
            <div
              key={title as string}
              className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
            >
              <h3 className="font-display text-lg font-bold text-[var(--text)]">
                {title as string}
              </h3>
              <p className="mt-1 text-sm text-[var(--mute)]">{desc as string}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-mono font-semibold text-[var(--brand)]">
                {(syms as string[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onOpenAsset(s)}
                    className="cursor-pointer hover:underline"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Limited-Drop Challenge & Platform Features */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
          Limited-Drop Static Futures &amp; Trader Toolkit
        </h2>
        <p className="mt-1 text-sm text-[var(--mute)]">
          $75 one-time static drawdown experiment, virtual paper portfolios, and technical price alerts.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--brand)]/50 bg-[var(--card)] p-5">
            <h3 className="font-display text-base font-bold text-[var(--text)]">
              Futures Static Drop ($75)
            </h3>
            <p className="mt-1.5 text-sm text-[var(--mute)]">
              $75 one-time fee with no monthly rebills, free activation, and a 90-day window.
              $2,000 target, $1,000 fixed Static Max Loss Limit, $500 daily limit, 55% consistency,
              up to 2 mini or 20 micro contracts, and no resets.
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectType('fut_drop');
                onSelectSize(50000);
                setCompareGroup('futures');
                document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="mt-3 cursor-pointer text-sm font-semibold text-[var(--brand)] hover:underline"
            >
              Select $75 Static Drop →
            </button>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
            <h3 className="font-display text-base font-bold text-[var(--text)]">
              Paper Trading Portfolio
            </h3>
            <p className="mt-1.5 text-sm text-[var(--mute)]">
              Practice with $100,000 virtual cash, market &amp; limit orders, allocation charts, and zero real-money risk.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="mt-3 cursor-pointer text-sm font-semibold text-[var(--brand)] hover:underline"
            >
              Open Paper Portfolio →
            </button>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
            <h3 className="font-display text-base font-bold text-[var(--text)]">
              Technical Alerts &amp; Calendar
            </h3>
            <p className="mt-1.5 text-sm text-[var(--mute)]">
              Real-time price, % move, RSI/EMA, audio chimes, and daily alert history logs.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="mt-3 cursor-pointer text-sm font-semibold text-[var(--brand)] hover:underline"
            >
              Configure Alerts →
            </button>
          </div>
        </div>
      </section>

      {/* CEO Quote */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
          A word from the CEO
        </h2>
        <div className="mt-4 flex flex-wrap items-center gap-5 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <div className="rr-gradient grid h-16 w-16 shrink-0 place-items-center rounded-full font-display text-2xl font-extrabold text-white">
            R
          </div>
          <div className="min-w-[240px] flex-1">
            <p className="text-base text-[var(--text)]">
              “We built RR Markets so Forex and Futures traders get simple rules, no surprise traps,
              15% challenge bonuses, and fast 24-hour payouts in one clean terminal.”
            </p>
            <p className="mt-2 text-sm font-bold text-[var(--text)]">
              Rehan · Founder &amp; CEO
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mt-16">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text)]">
          FAQ
        </h2>
        <div className="mt-4 space-y-2.5">
          {[
            [
              'How does the 15% Challenge Phase profit bonus work?',
              'On 2-Step Stellar and 1-Step Express Forex/CFD accounts, 15% of the profit you earn during your evaluation phases is tracked as a Challenge Bonus and unlocked with your first funded payout.',
            ],
            [
              'How does the $75 Futures Static Drop limited-drop work?',
              'Offered for a $75 one-time fee with no monthly rebills, free activation, and a 90-day window. You get a $2,000 profit target, a fixed $1,000 Static Max Loss Limit (instead of trailing), a $500 daily loss limit, a 55% consistency target, and up to 2 mini or 20 micro contracts. Resets are unavailable on this limited drop.',
            ],
            [
              'What makes Futures Flex different from Futures Standard & Rapid?',
              'Futures Flex has No Daily Loss Limit and uses an End-of-Day (EOD) trailing floor. Futures Rapid lets you keep 100% of your first $10,000 in funded Futures profits, then 90% afterward.',
            ],
            [
              'How do I connect my real MetaTrader 5 (MT5) account?',
              'Open MT5 Connect, enter your MT5 Login ID and Broker Server, then attach our .mq5 Expert Advisor or enter your MetaApi Cloud token to sync live balances, equity, positions, and request direct payouts.',
            ],
            [
              'How does market data & payout settlement work?',
              'Live quotes stream via exchange WebSocket and global market feeds. Payout requests from Funded Prop or Live MT5 accounts are queued with 24-hour settlement processing via Wise, Riseworks, Bank transfer, UPI, or USDT.',
            ],
          ].map(([q, a], idx) => (
            <div
              key={q}
              className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-5 py-4"
            >
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="flex w-full cursor-pointer items-center justify-between text-left font-semibold text-[var(--text)]"
              >
                <span>{q}</span>
                <span className="ml-4 text-[var(--mute)]">{openFaq === idx ? '−' : '+'}</span>
              </button>
              {openFaq === idx && (
                <p className="mt-2 text-sm text-[var(--mute)]">{a}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="rr-gradient mt-16 rounded-2xl px-6 py-12 text-center text-white">
        <h2 className="font-display text-3xl font-extrabold">Ready to get funded?</h2>
        <p className="mt-2 text-sm opacity-90">
          Launch your Forex or Futures funded evaluation or connect your real MetaTrader 5 account today.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onStartChallenge}
            className="cursor-pointer rounded-xl bg-white px-6 py-3 text-sm font-bold text-[#0f1424]"
          >
            Choose Your Account
          </button>
          <button
            type="button"
            onClick={onConnectMt5}
            className="cursor-pointer rounded-xl border border-white/40 bg-white/10 px-6 py-3 text-sm font-bold text-white"
          >
            Connect Real MT5
          </button>
        </div>
      </section>

      {/* Compliance Footer */}
      <footer className="mt-12 border-t border-[var(--line)] pt-6 text-xs leading-relaxed text-[var(--mute)]">
        <p>
          © 2026 RR Markets. Information on this platform is for educational and analytical purposes
          only and is not financial advice. Market data may be real-time or exchange-delayed depending
          on venue feed schedules. Paper trading uses virtual funds only. Evaluation and funded
          accounts operate under RR Markets challenge rules.
        </p>
        <div className="mt-3 flex flex-wrap gap-4">
          <button type="button" onClick={() => onNavigate('legal')} className="cursor-pointer hover:text-[var(--text)]">
            Legal &amp; Disclosures
          </button>
          <button type="button" onClick={() => onNavigate('broker')} className="cursor-pointer hover:text-[var(--text)]">
            Broker Architecture
          </button>
          <button type="button" onClick={() => onNavigate('affiliate')} className="cursor-pointer hover:text-[var(--text)]">
            Affiliates
          </button>
          <button type="button" onClick={() => onNavigate('admin')} className="cursor-pointer hover:text-[var(--text)]">
            Admin Console
          </button>
        </div>
      </footer>
    </div>
  );
}
