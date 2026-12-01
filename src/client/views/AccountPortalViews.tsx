import { Database, Download } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { getAssetDefinition } from '../../shared/assets';
import {
  computeFuturesMicroUnits,
  computePropConsistencyPct,
  computePropDrawdownFloor,
  getEffectiveProfitSplit,
  getPropFee,
  PROP_TYPES,
} from '../../shared/propFirm';
import type {
  AuthUser,
  MarketQuote,
  Mt5AccountMode,
  Mt5AccountRecord,
  PropAccountState,
  PropPayoutCycle,
  PropPayoutRecord,
  PropPlanType,
  ProviderStatusInfo,
  UserPreferences,
} from '../../shared/types';
import { api } from '../api/client';
import { RRLogoMark } from '../components/RRLogo';
import type { AppRoute } from '../components/TopNav';

const fmtUSD = (n: number) => `$${Math.round(n).toLocaleString()}`;
const fmtSigned = (n: number) =>
  `${n < 0 ? '-' : '+'}$${Math.abs(Math.round(n)).toLocaleString()}`;

const AUTH_SETUP_STEPS = [
  {
    step: '01',
    title: 'Spot the Setup',
    detail: 'Live multi-asset candles, EMA/VWAP overlays, and news catalyst alerts.',
  },
  {
    step: '02',
    title: 'Define Your Risk',
    detail: 'Practice in a $100K rule-free sandbox or step into funded evaluations.',
  },
  {
    step: '03',
    title: 'Make the Move',
    detail: 'Execute directly on the chart with 1-click position closing and MT5 sync.',
  },
];

export function AuthView({
  onAuthSuccess,
  onNavigate,
}: {
  onAuthSuccess: (user: AuthUser, token: string) => Promise<void>;
  onNavigate: (r: AppRoute) => void;
}) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('United States');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (shouldReduceMotion) return;
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % AUTH_SETUP_STEPS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [shouldReduceMotion]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (mode === 'register') {
      if (!name.trim()) return setErr('Enter your full name.');
      if (!accepted) return setErr('Please accept the Terms and Risk Disclosure.');
    }
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({ name, email, country, password })
          : await api.login({ email, password });
      await onAuthSuccess(res.user, res.token);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid items-stretch gap-8 lg:grid-cols-12">
        {/* Left Showcase: Animated Brand & Setup Visualization */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)] p-7 sm:p-9 lg:col-span-6"
        >
          <div className="space-y-6">
            <div className="inline-flex items-center gap-3">
              <RRLogoMark size={38} />
              <div>
                <div className="font-display text-lg font-extrabold tracking-tight text-[var(--text)]">
                  <span className="rr-gradient-text">RR</span> Markets
                </div>
                <div className="text-xs text-[var(--mute)]">
                  Global Multi-Asset Desk
                </div>
              </div>
            </div>

            <div>
              <h1 className="font-display text-balance text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl sm:leading-[1.12]">
                See the setup.{' '}
                <span className="rr-gradient-text">Make the move.</span>
              </h1>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--mute)]">
                Your watchlists, saved chart drawings, price alerts, $100K paper sandbox, and prop firm accounts stay synced automatically to your account vault.
              </p>
            </div>

            {/* Animated Breakout Curve & Execution Pulse */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4">
              <div className="mb-2 flex items-center justify-between font-mono text-xs">
                <span className="font-semibold text-[var(--text)]">XAUUSD · 15m Setup</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  ▲ Breakout Active
                </span>
              </div>
              <svg
                viewBox="0 0 360 110"
                className="h-28 w-full overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="authChartArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Support & Resistance guides */}
                <line
                  x1="0"
                  y1="72"
                  x2="360"
                  y2="72"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeDasharray="4 4"
                  className="text-[var(--mute)]"
                />
                <line
                  x1="0"
                  y1="38"
                  x2="360"
                  y2="38"
                  stroke="#10b981"
                  strokeOpacity="0.35"
                  strokeDasharray="4 4"
                />
                <motion.path
                  d="M8,88 L52,78 L88,83 L128,60 L168,68 L208,46 L246,52 L288,24 L344,16 L344,104 L8,104 Z"
                  fill="url(#authChartArea)"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.8 }}
                />
                <motion.path
                  d="M8,88 L52,78 L88,83 L128,60 L168,68 L208,46 L246,52 L288,24 L344,16"
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={shouldReduceMotion ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
                />
                {/* Breakout Trigger Point */}
                <motion.circle
                  cx="288"
                  cy="24"
                  r="5.5"
                  fill="#22c55e"
                  animate={
                    shouldReduceMotion
                      ? undefined
                      : { scale: [1, 1.35, 1], opacity: [0.95, 1, 0.95] }
                  }
                  transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
                />
              </svg>
            </div>
          </div>

          {/* Animated Step Cadence */}
          <div className="mt-6 space-y-2 border-t border-[var(--line)] pt-5">
            {AUTH_SETUP_STEPS.map((item, idx) => {
              const isCurrent = idx === activeStep;
              return (
                <div
                  key={item.step}
                  className={`flex items-start gap-3 rounded-lg border px-3.5 py-2.5 transition-colors ${
                    isCurrent
                      ? 'border-[var(--brand)]/50 bg-[var(--brand)]/8'
                      : 'border-transparent bg-transparent'
                  }`}
                >
                  <span className="font-mono text-xs font-bold text-[var(--brand)]">
                    {item.step}
                  </span>
                  <div>
                    <div className="font-display text-xs font-bold text-[var(--text)]">
                      {item.title}
                    </div>
                    <div className="text-xs text-[var(--mute)]">{item.detail}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* Right Column: Sign Up / Sign In Form */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] p-7 sm:p-9 lg:col-span-6"
        >
          <div className="mb-6 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErr('');
              }}
              className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'rr-gradient text-white'
                  : 'text-[var(--mute)] hover:text-[var(--text)]'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErr('');
              }}
              className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'rr-gradient text-white'
                  : 'text-[var(--mute)] hover:text-[var(--text)]'
              }`}
            >
              Sign In
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.form
              key={mode}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleSubmit}
              className="space-y-4"
            >
              <div>
                <h2 className="font-display text-2xl font-extrabold text-[var(--text)]">
                  {mode === 'register'
                    ? 'Open your trading workspace'
                    : 'Welcome back to RR Markets'}
                </h2>
                <p className="mt-1 text-sm text-[var(--mute)]">
                  {mode === 'register'
                    ? 'Start with a $100K paper sandbox, saved chart layouts, and global market alerts.'
                    : 'Sign in to restore your watchlists, open positions, alerts, and saved layouts.'}
                </p>
              </div>

              {mode === 'register' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--mute)]">
                      Full name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--mute)]">
                      Country
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                    >
                      <option>United States</option>
                      <option>India</option>
                      <option>United Arab Emirates</option>
                      <option>United Kingdom</option>
                      <option>Singapore</option>
                      <option>Germany</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--mute)]">
                    Email address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="trader@domain.com"
                    className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--mute)]">
                    Password (8+ characters)
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <label className="flex items-start gap-2.5 text-xs text-[var(--mute)]">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I am 18 or older and accept the{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('legal')}
                      className="cursor-pointer font-semibold text-[var(--brand)] underline"
                    >
                      Terms and Risk Disclosure
                    </button>
                    .
                  </span>
                </label>
              )}

              {err && (
                <div className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 px-3 py-2 text-xs font-semibold text-[var(--err)]">
                  {err}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="rr-gradient w-full cursor-pointer rounded-xl px-6 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                {busy
                  ? 'Please wait…'
                  : mode === 'register'
                    ? 'Create Account & Launch Desk'
                    : 'Sign In to My Desk'}
              </button>
            </motion.form>
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}

export function CheckoutView({
  propAccount,
  selectedType,
  selectedSize,
  payoutCycle,
  splitUpgrade,
  onSelectType,
  onSelectSize,
  onChangePayoutCycle,
  onChangeSplitUpgrade,
  onCheckout,
  onNavigate,
}: {
  propAccount: PropAccountState | null;
  selectedType: PropPlanType;
  selectedSize: number;
  payoutCycle: PropPayoutCycle;
  splitUpgrade: boolean;
  onSelectType: (t: PropPlanType) => void;
  onSelectSize: (s: number) => void;
  onChangePayoutCycle: (c: PropPayoutCycle) => void;
  onChangeSplitUpgrade: (v: boolean) => void;
  onCheckout: (coupon: string) => Promise<void>;
  onNavigate: (r: AppRoute) => void;
}) {
  const [couponInput, setCouponInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stripeConfigured, setStripeConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .getCheckoutConfig()
      .then((res) => setStripeConfigured(res.stripeConfigured))
      .catch(() => setStripeConfigured(false));
  }, []);

  if (propAccount?.paid && !propAccount.isFreeTrial) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
            Challenge Account Active
          </h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Your {PROP_TYPES[propAccount.planType].name} {fmtUSD(propAccount.planSize)} evaluation
            account is active.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="rr-gradient mt-5 cursor-pointer rounded-xl px-6 py-2.5 text-sm font-bold text-white"
          >
            Open Prop Dashboard
          </button>
        </div>
      </div>
    );
  }

  const cfg = PROP_TYPES[selectedType];
  const validSizes = cfg.availableSizes;
  const activeSize = validSizes.includes(selectedSize)
    ? selectedSize
    : validSizes[Math.min(2, validSizes.length - 1)] ?? validSizes[0];
  const isForex = cfg.marketGroup === 'forex_cfd';
  const base = getPropFee(selectedType, activeSize, {
    splitUpgrade: isForex ? splitUpgrade : false,
    payoutCycle: isForex ? payoutCycle : 'biweekly',
  });
  const disc = Math.round(base * appliedDiscount);
  const total = base - disc;
  const effectiveSplit = getEffectiveProfitSplit(selectedType, isForex ? splitUpgrade : false);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
          Start your funded challenge
        </h1>
        <p className="text-sm text-[var(--mute)]">
          Simple setup for Forex &amp; CME Futures. Fee refunded with your first funded payout.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Program Type
            </label>
            <select
              value={selectedType}
              onChange={(e) => {
                const nextType = e.target.value as PropPlanType;
                onSelectType(nextType);
                const nextSizes = PROP_TYPES[nextType].availableSizes;
                if (!nextSizes.includes(activeSize)) {
                  onSelectSize(nextSizes.includes(50000) ? 50000 : nextSizes[0]);
                }
              }}
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              {(Object.keys(PROP_TYPES) as PropPlanType[]).map((k) => (
                <option key={k} value={k}>
                  {PROP_TYPES[k].marketGroup === 'futures' ? 'Futures' : 'Forex/CFD'} — {PROP_TYPES[k].name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Account Capital
            </label>
            <select
              value={activeSize}
              onChange={(e) => onSelectSize(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
            >
              {validSizes.map((z) => (
                <option key={z} value={z}>
                  {fmtUSD(z)}
                </option>
              ))}
            </select>
          </div>

          {isForex && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[var(--mute)]">
                  Payout Cycle
                </label>
                <select
                  value={payoutCycle}
                  onChange={(e) => onChangePayoutCycle(e.target.value as PropPayoutCycle)}
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="biweekly">Bi-Weekly (Every 14 Days)</option>
                  <option value="tuesday">Tuesday Payday (Weekly)</option>
                  <option value="on_demand">On-Demand Withdrawals (+10% fee)</option>
                </select>
              </div>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-xs">
                <span className="font-semibold text-[var(--text)]">
                  95% Profit Split Upgrade (+15% fee)
                </span>
                <input
                  type="checkbox"
                  checked={splitUpgrade}
                  onChange={(e) => onChangeSplitUpgrade(e.target.checked)}
                />
              </label>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Coupon code
            </label>
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Try RR10"
                className="flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  if (couponInput.trim().toUpperCase() === 'RR10') {
                    setAppliedDiscount(0.1);
                    setErr('');
                  } else {
                    setErr('Invalid coupon code.');
                  }
                }}
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold"
              >
                Apply
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] p-3 text-xs text-[var(--mute)]">
            Instant evaluation activation — link directly with your MT5 or web trading terminal.
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">Order summary</h2>
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--mute)]">
                  {cfg.name} {fmtUSD(activeSize)}
                </td>
                <td className="py-2 text-right font-mono">{fmtUSD(base)}</td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--mute)]">Profit Split</td>
                <td className="py-2 text-right font-mono">
                  {cfg.firstTenK100Pct ? `100% 1st $10K / ${effectiveSplit}%` : `${effectiveSplit}%`}
                </td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--mute)]">Daily Loss Limit</td>
                <td className="py-2 text-right font-mono">
                  {cfg.dailyLossPct > 0
                    ? `${cfg.dailyLossPct}% (${fmtUSD((activeSize * cfg.dailyLossPct) / 100)})`
                    : 'No Limit'}
                </td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--mute)]">Max Loss Limit</td>
                <td className="py-2 text-right font-mono">
                  {cfg.maxDrawdownPct}% ({fmtUSD((activeSize * cfg.maxDrawdownPct) / 100)} {cfg.trailingMode})
                </td>
              </tr>
              {cfg.consistencyTargetPct && (
                <tr className="border-b border-[var(--line)]">
                  <td className="py-2 text-[var(--mute)]">Consistency Target</td>
                  <td className="py-2 text-right font-mono">{cfg.consistencyTargetPct}%</td>
                </tr>
              )}
              {cfg.maxMiniContracts && cfg.maxMicroContracts && (
                <tr className="border-b border-[var(--line)]">
                  <td className="py-2 text-[var(--mute)]">Contract Limit</td>
                  <td className="py-2 text-right font-mono">
                    {cfg.maxMiniContracts} Mini / {cfg.maxMicroContracts} Micro
                  </td>
                </tr>
              )}
              {(cfg.noRebill || cfg.freeActivation || cfg.expiryDays) && (
                <tr className="border-b border-[var(--line)]">
                  <td className="py-2 text-[var(--mute)]">Terms</td>
                  <td className="py-2 text-right font-mono">
                    {[
                      cfg.noRebill ? 'No Rebill' : null,
                      cfg.freeActivation ? 'Free Activation' : null,
                      cfg.expiryDays ? `${cfg.expiryDays}d Window` : null,
                      cfg.resetsAllowed === false ? 'No Resets' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                </tr>
              )}
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--mute)]">Discount</td>
                <td className="py-2 text-right font-mono text-[var(--ok)]">-{fmtUSD(disc)}</td>
              </tr>
              <tr>
                <th className="py-3 text-left">Total</th>
                <th className="py-3 text-right font-mono text-lg">{fmtUSD(total)}</th>
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-[var(--mute)]">
            {cfg.phases.length
              ? `Targets: ${cfg.phases.map((p, i) => `Phase ${i + 1} (${p}% · ${fmtUSD((activeSize * p) / 100)})`).join(', ')}${cfg.challengeBonusPct > 0 ? ` · +${cfg.challengeBonusPct}% Phase Bonus` : ''}`
              : 'Instant funded access — trade with no evaluation phase.'}
          </p>
          <label className="flex items-start gap-2 text-xs text-[var(--mute)]">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5"
            />
            <span>I agree to the RR Markets evaluation terms and risk disclosure.</span>
          </label>
          <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] p-3 text-xs text-[var(--mute)]">
            {stripeConfigured
              ? 'Secured by Stripe Checkout — pay by Card, Apple Pay, or Google Pay with instant evaluation activation.'
              : stripeConfigured === false
                ? 'Live card billing requires STRIPE_SECRET_KEY in server Secrets (admin comp activation available when signed in as Admin).'
                : 'Checking payment gateway status…'}
          </div>
          {err && <div className="text-xs font-semibold text-[var(--err)]">{err}</div>}
          <button
            type="button"
            disabled={submitting}
            onClick={async () => {
              if (!agreed) return setErr('Please accept the terms.');
              setErr('');
              setSubmitting(true);
              try {
                await onCheckout(appliedDiscount > 0 ? 'RR10' : '');
              } catch (e: any) {
                setErr(e?.message || 'Unable to initiate challenge checkout.');
              } finally {
                setSubmitting(false);
              }
            }}
            className="rr-gradient w-full cursor-pointer rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {submitting
              ? 'Redirecting to Checkout…'
              : stripeConfigured
                ? `Pay ${fmtUSD(total)} with Stripe`
                : `Activate ${fmtUSD(total)} Challenge`}
          </button>
        </div>
      </div>
    </div>
  );
}

const CYCLE_DISPLAY: Record<PropPayoutCycle, string> = {
  biweekly: 'Bi-Weekly (Every 14 Days)',
  tuesday: 'Tuesday Payday (Weekly)',
  on_demand: 'On-Demand (Withdraw Anytime)',
};

export function PropDashboardView({
  user,
  account,
  quotes,
  onAdvance,
  onResetAccount,
  onUpdatePayoutCycle,
  onNavigate,
}: {
  user: AuthUser;
  account: PropAccountState;
  quotes: Record<string, MarketQuote>;
  onAdvance: () => Promise<void>;
  onResetAccount: () => Promise<void>;
  onUpdatePayoutCycle: (cycle: PropPayoutCycle) => Promise<void>;
  onNavigate: (r: AppRoute) => void;
}) {
  const cfg = PROP_TYPES[account.planType];
  const isFunded = account.phase === 'F';
  const target = isFunded ? 0 : (account.planSize * cfg.phases[(account.phase as number) - 1]) / 100;
  const targetHit = !isFunded && account.profit >= target;

  const floating = account.positions.reduce((sum, p) => {
    const asset = getAssetDefinition(p.symbol);
    const px = quotes[p.symbol]?.price ?? p.entryPrice;
    return sum + p.direction * (px - p.entryPrice) * p.lots * (asset?.contractMultiplier || 1);
  }, 0);
  const equity = account.planSize + account.profit + floating;
  const floor = computePropDrawdownFloor(
    account.planType,
    account.planSize,
    account.highWaterMark
  );
  const dailyLossLimit = (account.planSize * cfg.dailyLossPct) / 100;
  const maxDdLimit = (account.planSize * cfg.maxDrawdownPct) / 100;
  const dailyUsed = Math.max(0, account.dayStartEquity - equity);
  const ddUsed = Math.max(
    0,
    (cfg.trailingMode === 'Static' ? account.planSize : account.highWaterMark) - equity
  );

  const effectiveSplit = getEffectiveProfitSplit(account.planType, account.splitUpgrade);
  const steps = cfg.phases.map((_, i) => `Phase ${i + 1}`).concat('Funded');
  const currentStep = isFunded ? steps.length - 1 : (account.phase as number) - 1;
  const scalingThreshold = Math.round(account.planSize * 0.1);
  const scalingPct = Math.min(100, Math.max(0, Math.round((account.profit / scalingThreshold) * 100)));
  const resetsDisabled = cfg.resetsAllowed === false && !account.isFreeTrial;
  const usedMicroUnits = computeFuturesMicroUnits(account.positions);
  const consistencyPct = computePropConsistencyPct(account.tradeHistory, account.profit);

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-amber-500">
            RR MARKETS PROP FIRM · EVALUATION &amp; FUNDED RULES
          </div>
          <h1 className="font-display mt-1 text-2xl font-extrabold text-[var(--text)]">
            Welcome, {user.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-[var(--mute)]">
            {cfg.name} · {fmtUSD(account.planSize)} ·{' '}
            {isFunded ? 'Funded Account' : 'Active Evaluation'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('terminal')}
            className="rr-gradient cursor-pointer rounded-lg px-3.5 py-2 text-xs font-bold text-white"
          >
            Open Chart &amp; Trade / Close
          </button>
          <button
            type="button"
            onClick={() => onNavigate('portfolio')}
            className="cursor-pointer rounded-lg border border-sky-500/50 bg-sky-500/10 px-3.5 py-2 text-xs font-bold text-sky-500 hover:bg-sky-500/20"
          >
            Switch to Paper Practice →
          </button>
          {resetsDisabled ? (
            <span className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--mute)]">
              Resets Unavailable
            </span>
          ) : (
            <button
              type="button"
              onClick={onResetAccount}
              className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)]"
            >
              Reset Account
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[var(--text)]">
        <strong className="text-amber-500">Prop Firm Account vs Paper Practice:</strong> This desk
        tracks your funded challenge <strong>profit targets, drawdown floor,{' '}
        {cfg.consistencyTargetPct ? `${cfg.consistencyTargetPct}% consistency, ` : ''}
        {cfg.challengeBonusPct > 0 ? '15% phase bonus, ' : ''}
        and payout eligibility</strong>. Want rule-free virtual practice instead? Use{' '}
        <button
          type="button"
          onClick={() => onNavigate('portfolio')}
          className="cursor-pointer font-bold text-sky-500 underline"
        >
          Paper Practice ($100K)
        </button>
        .
      </div>

      {account.isFreeTrial && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--brand)]/50 bg-[var(--brand)]/10 p-4 text-xs">
          <div>
            <strong className="text-[var(--text)]">Free Trial Mode Active:</strong>{' '}
            <span className="text-[var(--mute)]">
              Practice our exact challenge rules risk-free. Upgrade when ready for live funded payouts.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('checkout')}
            className="rr-gradient cursor-pointer rounded-lg px-4 py-2 font-bold text-white"
          >
            Upgrade to Funded Challenge
          </button>
        </div>
      )}

      {account.failed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--err)] bg-[var(--err)]/10 p-4 text-xs text-[var(--err)]">
          <div>
            <strong>Loss Limit Reached:</strong>{' '}
            {resetsDisabled
              ? `Resets are unavailable on ${cfg.name}. Open a new evaluation in Checkout to continue.`
              : 'Reset your challenge account to begin a fresh evaluation attempt.'}
          </div>
          {resetsDisabled ? (
            <button
              type="button"
              onClick={() => onNavigate('checkout')}
              className="cursor-pointer rounded-lg bg-[var(--err)] px-4 py-2 font-bold text-white"
            >
              Start New Challenge
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetAccount}
              className="cursor-pointer rounded-lg bg-[var(--err)] px-4 py-2 font-bold text-white"
            >
              Reset Challenge Now
            </button>
          )}
        </div>
      )}

      {/* Stepper */}
      <div className="flex flex-wrap gap-2">
        {steps.map((s, idx) => (
          <div
            key={s}
            className={`flex-1 rounded-lg border px-3 py-2 text-center text-xs font-bold ${
              idx < currentStep
                ? 'border-[var(--ok)] text-[var(--ok)]'
                : idx === currentStep
                  ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                  : 'border-[var(--line)] bg-[var(--card)] text-[var(--mute)]'
            }`}
          >
            {s}
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Equity</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-[var(--text)]">
            {fmtUSD(equity)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">
            {isFunded ? 'Profit' : 'Phase Profit'}
          </div>
          <div
            className={`mt-1 font-mono tabular-nums text-2xl font-extrabold ${
              account.profit >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
            }`}
          >
            {fmtSigned(account.profit)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Profit Split</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-[var(--text)]">
            {cfg.firstTenK100Pct ? `100% / ${effectiveSplit}%` : `${effectiveSplit}%`}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">15% Phase Bonus</div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-[var(--ok)]">
            {fmtUSD(account.challengeBonusEarned)}
          </div>
        </div>
      </div>

      {/* Rules Tracker & Objective Checklist */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">Rules Tracker</h2>

          {!isFunded ? (
            <div>
              <div className="flex justify-between text-xs text-[var(--mute)]">
                <span>Profit target ({cfg.phases[(account.phase as number) - 1]}%)</span>
                <span className="font-mono tabular-nums">
                  {fmtUSD(Math.max(0, account.profit))} / {fmtUSD(target)}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className="h-full bg-[var(--ok)]"
                  style={{ width: `${Math.max(0, Math.min(100, (account.profit / target) * 100))}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-xs font-semibold text-[var(--ok)]">
              Funded account active: no profit target required.
            </p>
          )}

          {cfg.dailyLossPct > 0 ? (
            <div>
              <div className="flex justify-between text-xs text-[var(--mute)]">
                <span>Daily loss used ({cfg.dailyLossPct}%)</span>
                <span className="font-mono tabular-nums">
                  {fmtUSD(dailyUsed)} / {fmtUSD(dailyLossLimit)}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className="h-full bg-[var(--warn)]"
                  style={{ width: `${Math.min(100, (dailyUsed / dailyLossLimit) * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--ok)]/40 bg-[var(--ok)]/10 px-3 py-2 text-xs font-semibold text-[var(--ok)]">
              No Daily Loss Limit active on {cfg.name} — only EOD trailing drawdown applies.
            </div>
          )}

          <div>
            <div className="flex justify-between text-xs text-[var(--mute)]">
              <span>
                Drawdown used ({cfg.trailingMode} · Floor {fmtUSD(floor)})
              </span>
              <span className="font-mono tabular-nums">
                {fmtUSD(ddUsed)} / {fmtUSD(maxDdLimit)}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--line)]">
              <div
                className="h-full bg-[var(--err)]"
                style={{ width: `${Math.min(100, (ddUsed / maxDdLimit) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Simple Objective Checklist */}
        <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">
            Objective Checklist
          </h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <span className="text-[var(--mute)]">Trading Days</span>
              <span className="font-mono font-bold text-[var(--text)]">
                {account.tradingDays} / {cfg.minTradingDays > 0 ? `${cfg.minTradingDays} min` : 'No Min'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <span className="text-[var(--mute)]">Daily Loss Status</span>
              <span className="font-bold text-[var(--ok)]">
                {cfg.dailyLossPct === 0 ? 'Unlimited' : dailyUsed < dailyLossLimit ? 'Passing' : 'Breached'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
              <span className="text-[var(--mute)]">Max Drawdown</span>
              <span className={`font-bold ${account.failed ? 'text-[var(--err)]' : 'text-[var(--ok)]'}`}>
                {account.failed ? 'Breached' : `Safe (${cfg.trailingMode})`}
              </span>
            </div>
            {cfg.consistencyTargetPct && (
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <span className="text-[var(--mute)]">Consistency ({cfg.consistencyTargetPct}% max)</span>
                <span
                  className={`font-mono font-bold ${
                    consistencyPct > cfg.consistencyTargetPct ? 'text-[var(--warn)]' : 'text-[var(--ok)]'
                  }`}
                >
                  {consistencyPct}%
                </span>
              </div>
            )}
            {cfg.maxMiniContracts && cfg.maxMicroContracts && (
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <span className="text-[var(--mute)]">Contract Cap</span>
                <span className="font-mono font-bold text-[var(--text)]">
                  {usedMicroUnits}/{cfg.maxMicroContracts} Micros ({cfg.maxMiniContracts} Minis)
                </span>
              </div>
            )}
            {cfg.expiryDays && (
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <span className="text-[var(--mute)]">Drop Window &amp; Resets</span>
                <span className="font-bold text-[var(--text)]">
                  {cfg.expiryDays} Days · {resetsDisabled ? 'No Resets' : 'Resets OK'}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[var(--mute)]">Payout Guarantee</span>
              <span className="font-bold text-[var(--text)]">24 Hours</span>
            </div>
          </div>
        </div>
      </div>

      {/* Payout Schedule & Scaling Tracker */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[var(--text)]">
              Payout Schedule
            </h3>
            <span className="text-xs font-semibold text-[var(--brand)]">
              {CYCLE_DISPLAY[account.payoutCycle]}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Switch between Bi-Weekly, Tuesday Paydays, or On-Demand payouts.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['biweekly', 'tuesday', 'on_demand'] as PropPayoutCycle[]).map((cycle) => (
              <button
                key={cycle}
                type="button"
                onClick={() => onUpdatePayoutCycle(cycle)}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  account.payoutCycle === cycle
                    ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                    : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                }`}
              >
                {cycle === 'biweekly' ? 'Bi-Weekly' : cycle === 'tuesday' ? 'Tuesday Payday' : 'On-Demand'}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[var(--text)]">
              Scaling Plan Progress
            </h3>
            <span className="font-mono text-xs font-bold text-[var(--text)]">
              Cap {fmtUSD(cfg.scalingCap)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--mute)]">
            +25% account size boost every 3 months after +10% cumulative net profit.
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--line)]">
            <div className="h-full bg-[var(--brand2)]" style={{ width: `${scalingPct}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[var(--mute)]">
            <span>Current Cycle: {fmtUSD(Math.max(0, account.profit))}</span>
            <span>Milestone: {fmtUSD(scalingThreshold)}</span>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
        {targetHit && (
          <button
            type="button"
            onClick={onAdvance}
            className="rr-gradient cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          >
            {(account.phase as number) < cfg.phases.length
              ? `Start Phase ${(account.phase as number) + 1}${cfg.challengeBonusPct > 0 ? ` (+${cfg.challengeBonusPct}% Bonus)` : ''}`
              : 'Unlock Funded Account'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('terminal')}
          className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--bg)] px-5 py-2.5 text-sm font-semibold text-[var(--text)]"
        >
          Open Trading Terminal
        </button>
        <button
          type="button"
          onClick={() => onNavigate('broker')}
          className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--bg)] px-5 py-2.5 text-sm font-semibold text-[var(--text)] hover:border-[var(--brand)]"
        >
          Connect MT5 Account
        </button>
        {isFunded && !account.isFreeTrial && (
          <button
            type="button"
            onClick={() => onNavigate('payout')}
            className="rr-gradient cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          >
            Request Payout
          </button>
        )}
      </div>

      {/* Prop Trade Journal */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="font-display text-lg font-bold text-[var(--text)]">
          Closed Prop Trades Journal
        </h2>
        {account.tradeHistory.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--mute)]">
            No closed trades yet. Execute positions in the Trading Terminal to log performance here.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2">Symbol</th>
                  <th className="py-2">Side</th>
                  <th className="py-2 text-right">Size</th>
                  <th className="py-2 text-right">Entry</th>
                  <th className="py-2 text-right">Exit</th>
                  <th className="py-2 text-right">Realized P/L</th>
                  <th className="py-2 text-right">Closed</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {account.tradeHistory.slice(0, 15).map((t) => (
                  <tr key={t.id} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2 font-sans font-bold text-[var(--text)]">{t.symbol}</td>
                    <td className={`py-2 font-sans font-semibold ${t.direction > 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'}`}>
                      {t.direction > 0 ? 'BUY' : 'SELL'}
                    </td>
                    <td className="py-2 text-right">{t.lots}</td>
                    <td className="py-2 text-right">{t.entryPrice}</td>
                    <td className="py-2 text-right">{t.exitPrice}</td>
                    <td className={`py-2 text-right font-bold ${t.pnl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'}`}>
                      {fmtSigned(t.pnl)}
                    </td>
                    <td className="py-2 text-right font-sans text-[var(--mute)]">
                      {new Date(t.closedAt).toLocaleTimeString()}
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

export function PayoutView({
  account,
  mt5Accounts,
  payouts,
  onRequestPropPayout,
  onRequestMt5Payout,
  onNavigate,
}: {
  account: PropAccountState | null;
  mt5Accounts: Mt5AccountRecord[];
  payouts: PropPayoutRecord[];
  onRequestPropPayout: (method: string, destination: string, amount?: number) => Promise<void>;
  onRequestMt5Payout: (
    mt5AccountId: string,
    method: string,
    destination: string,
    amount?: number
  ) => Promise<void>;
  onNavigate: (r: AppRoute) => void;
}) {
  const hasMt5 = mt5Accounts.length > 0;
  const hasPaidProp = Boolean(account?.paid && !account.isFreeTrial);
  const [sourceType, setSourceType] = useState<'mt5' | 'prop'>(() =>
    hasMt5 ? 'mt5' : 'prop'
  );
  const [selectedMt5Id, setSelectedMt5Id] = useState<string>(() => mt5Accounts[0]?.id || '');
  const [method, setMethod] = useState('Wise');
  const [destination, setDestination] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (mt5Accounts.length > 0 && !mt5Accounts.some((m) => m.id === selectedMt5Id)) {
      setSelectedMt5Id(mt5Accounts[0].id);
    }
    if (!hasPaidProp && hasMt5 && sourceType === 'prop') {
      setSourceType('mt5');
    }
  }, [mt5Accounts, selectedMt5Id, hasPaidProp, hasMt5, sourceType]);

  const activeMt5 =
    mt5Accounts.find((m) => m.id === selectedMt5Id) || mt5Accounts[0] || null;

  const cfg = account ? PROP_TYPES[account.planType] : null;
  const isFunded = account?.phase === 'F';
  const effectiveSplit = account
    ? getEffectiveProfitSplit(account.planType, account.splitUpgrade)
    : 90;

  let propShare = 0;
  if (account && cfg) {
    propShare = Math.max(0, Math.round((account.profit * effectiveSplit) / 100));
    if (cfg.firstTenK100Pct && account.profit > 0) {
      const firstTen = Math.min(account.profit, 10000);
      const remainder = Math.max(0, account.profit - 10000);
      propShare = Math.round(firstTen + (remainder * effectiveSplit) / 100);
    }
  }
  const propWithdrawable = propShare + (account?.challengeBonusEarned || 0);
  const activeMt5IsDemo =
    activeMt5?.accountMode === 'mt5_demo' || activeMt5?.accountMode === 'company_demo';
  const mt5Withdrawable =
    activeMt5 && !activeMt5IsDemo
      ? Math.max(
          0,
          Math.floor(Math.min(activeMt5.balance || 0, activeMt5.equity || 0) * 100) / 100
        )
      : 0;

  const activeSource: 'mt5' | 'prop' =
    sourceType === 'mt5' && hasMt5 ? 'mt5' : hasPaidProp ? 'prop' : hasMt5 ? 'mt5' : 'prop';

  const availableAmount = activeSource === 'mt5' ? mt5Withdrawable : propWithdrawable;
  const needsKyc = Boolean(account?.kycRequired && account.kycStatus !== 'approved');
  const canRequest =
    availableAmount > 0 &&
    !needsKyc &&
    (activeSource === 'mt5'
      ? Boolean(activeMt5 && !activeMt5IsDemo)
      : Boolean(isFunded && hasPaidProp));

  const totalPaidOut = payouts
    .filter((p) => p.status === 'Paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  useEffect(() => {
    setAmountInput(availableAmount > 0 ? String(availableAmount) : '');
  }, [activeSource, availableAmount]);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">Payouts</h1>
          <p className="text-sm text-[var(--mute)]">
            {activeSource === 'mt5' && activeMt5
              ? `Connected MT5 #${activeMt5.loginId} (${activeMt5.serverName}) · 24-Hour Payout Processing`
              : account && cfg
                ? `Schedule: ${CYCLE_DISPLAY[account.payoutCycle]} · Split: ${cfg.firstTenK100Pct ? `100% first $10K, then ${effectiveSplit}%` : `${effectiveSplit}%`} · 24-Hour Payout Guarantee`
                : 'Withdraw profits from your connected MT5 or funded account.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('broker')}
          className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)]"
        >
          Manage Real MT5 Connections
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Available for Payout</div>
          <div className="mt-1 font-mono tabular-nums text-3xl font-extrabold text-[var(--text)]">
            {fmtUSD(availableAmount)}
          </div>
          {activeSource === 'mt5' && activeMt5 && (
            <div className="mt-1 text-[11px] text-[var(--mute)]">
              MT5 #{activeMt5.loginId} · {activeMt5.status}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Total Paid Out</div>
          <div className="mt-1 font-mono tabular-nums text-3xl font-extrabold text-[var(--text)]">
            {fmtUSD(totalPaidOut)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Processing SLA</div>
          <div className="mt-1 font-mono tabular-nums text-3xl font-extrabold text-[var(--ok)]">
            24h
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">Request Payout</h2>
          {(hasMt5 || hasPaidProp) && (
            <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--bg)] p-1">
              <button
                type="button"
                disabled={!hasMt5}
                onClick={() => setSourceType('mt5')}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${
                  activeSource === 'mt5'
                    ? 'bg-[var(--brand)] text-white'
                    : 'text-[var(--mute)]'
                }`}
              >
                Connected MT5 ({mt5Accounts.length})
              </button>
              <button
                type="button"
                disabled={!hasPaidProp}
                onClick={() => setSourceType('prop')}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-bold disabled:opacity-40 ${
                  activeSource === 'prop'
                    ? 'bg-[var(--brand)] text-white'
                    : 'text-[var(--mute)]'
                }`}
              >
                Funded Prop Account
              </button>
            </div>
          )}
        </div>

        {!hasMt5 && !hasPaidProp && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--line)] p-4 text-xs">
            <span className="text-[var(--mute)]">
              Connect your real MetaTrader 5 account or activate a funded challenge to withdraw payouts.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onNavigate('broker')}
                className="rr-gradient cursor-pointer rounded-lg px-4 py-2 font-bold text-white"
              >
                Connect Real MT5
              </button>
              <button
                type="button"
                onClick={() => onNavigate('checkout')}
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2 font-bold text-[var(--text)]"
              >
                Funded Challenges
              </button>
            </div>
          </div>
        )}

        {activeSource === 'mt5' && hasMt5 && (
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Connected MT5 Account
            </label>
            <select
              value={activeMt5?.id || ''}
              onChange={(e) => setSelectedMt5Id(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
            >
              {mt5Accounts.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.loginId} · {m.serverName} — Balance {fmtUSD(m.balance)} ({m.status})
                </option>
              ))}
            </select>
            {activeMt5 && activeMt5IsDemo ? (
              <p className="mt-1.5 text-xs text-[var(--warn)]">
                Payouts are only enabled on MT5 Live or Prop / Funded accounts (not MT5 Demo).
              </p>
            ) : activeMt5 && activeMt5.balance <= 0 ? (
              <p className="mt-1.5 text-xs text-[var(--mute)]">
                Awaiting live MT5 sync balance from your terminal/MetaApi before requesting payout.
              </p>
            ) : null}
          </div>
        )}

        {activeSource === 'prop' && hasPaidProp && !isFunded && (
          <div className="rounded-lg border border-dashed border-[var(--line)] p-3 text-xs text-[var(--mute)]">
            Prop payouts unlock once your evaluation reaches Funded status.
          </div>
        )}

        {needsKyc && (
          <div className="rounded-lg border border-dashed border-[var(--warn)] p-3 text-xs text-[var(--warn)]">
            ID verification is enabled by Admin.{' '}
            <button
              type="button"
              onClick={() => onNavigate('verify')}
              className="cursor-pointer font-bold underline"
            >
              Verify now
            </button>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Amount (USD)
            </label>
            <input
              type="number"
              min={1}
              step="0.01"
              max={availableAmount || undefined}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={availableAmount > 0 ? String(availableAmount) : '0.00'}
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              <option>Wise</option>
              <option>Riseworks</option>
              <option>Bank transfer</option>
              <option>UPI</option>
              <option>USDT (TRC20)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--mute)]">
              Account or wallet details
            </label>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Account number, UPI ID or wallet"
              className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
          </div>
        </div>
        {err && <div className="text-xs text-[var(--err)]">{err}</div>}
        <button
          type="button"
          disabled={!canRequest || submitting}
          onClick={async () => {
            const parsedAmt = Number(amountInput);
            if (!Number.isFinite(parsedAmt) || parsedAmt <= 0 || parsedAmt > availableAmount) {
              return setErr(`Enter a valid amount up to $${availableAmount.toLocaleString()}.`);
            }
            if (!destination.trim()) return setErr('Enter payout destination.');
            setErr('');
            setSubmitting(true);
            try {
              if (activeSource === 'mt5' && activeMt5) {
                await onRequestMt5Payout(activeMt5.id, method, destination.trim(), parsedAmt);
              } else {
                await onRequestPropPayout(method, destination.trim(), parsedAmt);
              }
              setDestination('');
            } catch (e: any) {
              setErr(e?.message || 'Unable to process payout request.');
            } finally {
              setSubmitting(false);
            }
          }}
          className="rr-gradient cursor-pointer rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-40"
        >
          {submitting
            ? 'Processing…'
            : `Request ${fmtUSD(Number(amountInput) > 0 ? Number(amountInput) : availableAmount)}`}
        </button>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="font-display text-lg font-bold text-[var(--text)]">Payout History</h2>
        {payouts.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--mute)]">No payouts yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2">Date</th>
                  <th className="py-2">Source &amp; Method</th>
                  <th className="py-2">Destination</th>
                  <th className="py-2">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {payouts.map((p) => {
                  const statusTone =
                    p.status === 'Paid'
                      ? 'text-[var(--ok)]'
                      : p.status === 'Rejected'
                        ? 'text-[var(--err)]'
                        : p.status === 'Processing'
                          ? 'text-sky-500'
                          : 'text-[var(--warn)]';
                  return (
                    <tr key={p.id} className="border-b border-[var(--line)] last:border-none">
                      <td className="py-2.5">{p.date}</td>
                      <td className="py-2.5 font-sans">
                        <div>{p.method}</div>
                        {p.txRef && (
                          <div className="font-mono text-[10px] text-[var(--mute)]">
                            Ref: {p.txRef}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 font-sans text-[var(--mute)]">{p.destination}</td>
                      <td className="py-2.5">{fmtUSD(p.amount)}</td>
                      <td className={`py-2.5 text-right font-sans font-bold ${statusTone}`}>
                        {p.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function VerifyView({
  account,
  onSubmitKyc,
}: {
  account: PropAccountState;
  onSubmitKyc: (docName: string) => Promise<void>;
}) {
  const [docName, setDocName] = useState('passport_scan.pdf');
  const [selfieOk, setSelfieOk] = useState(false);

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-8">
      <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
        Identity Verification
      </h1>
      <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        {account.kycStatus === 'approved' ? (
          <div className="font-semibold text-[var(--ok)]">Verification Status: Approved</div>
        ) : account.kycStatus === 'pending' ? (
          <div>
            <div className="font-semibold text-[var(--warn)]">Status: Under Review</div>
            <p className="mt-1 text-sm text-[var(--mute)]">
              Document ({account.kycDocName}) is queued for admin review.
            </p>
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                ID Document Reference
              </label>
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--mute)]">
              <input
                type="checkbox"
                checked={selfieOk}
                onChange={(e) => setSelfieOk(e.target.checked)}
              />
              I completed the liveness verification check
            </label>
            <button
              type="button"
              disabled={!selfieOk}
              onClick={() => onSubmitKyc(docName)}
              className="rr-gradient cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
            >
              Submit Verification
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function AffiliateView({ user }: { user: AuthUser | null }) {
  const [referrals, setReferrals] = useState(10);
  const code =
    (user?.name || 'RRUSER')
      .replace(/\W/g, '')
      .slice(0, 6)
      .toUpperCase() || 'RR';
  const rate = referrals >= 100 ? 0.18 : referrals >= 25 ? 0.15 : 0.12;
  const est = Math.round(referrals * 300 * rate);

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
        Affiliate Program
      </h1>
      <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <div>
          <label className="block text-xs font-semibold text-[var(--mute)]">
            Your referral link
          </label>
          <input
            readOnly
            value={`https://rrmarkets.example/?ref=${code}`}
            className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--mute)]">
            Referrals per month: <strong className="text-[var(--text)]">{referrals}</strong>
          </label>
          <input
            type="range"
            min={1}
            max={150}
            value={referrals}
            onChange={(e) => setReferrals(Number(e.target.value))}
            className="mt-2 w-full"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="text-xs text-[var(--mute)]">Commission rate</div>
            <div className="font-mono text-2xl font-extrabold text-[var(--text)]">
              {Math.round(rate * 100)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--mute)]">Estimated monthly earnings</div>
            <div className="font-mono text-2xl font-extrabold text-[var(--ok)]">
              {fmtUSD(est)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BrokerSettingsView({
  user,
  onMt5AccountsChange,
  onNavigate,
  onToast,
}: {
  user: AuthUser | null;
  onMt5AccountsChange?: (accounts: Mt5AccountRecord[]) => void;
  onNavigate: (r: AppRoute) => void;
  onToast: (m: string, opts?: { tone?: 'profit' | 'stoploss' | 'info' }) => void;
}) {
  const [mt5Data, setMt5Data] = useState<{
    accounts: Mt5AccountRecord[];
    serverPresets: {
      id: string;
      serverName: string;
      brokerCompany: string;
      region: string;
      mode: Mt5AccountMode;
      description: string;
    }[];
    syncEndpointUrl: string;
    bridgeConfigured: boolean;
    tradingEnabled: boolean;
  } | null>(null);

  const [mt5Mode, setMt5Mode] = useState<Mt5AccountMode>('mt5_live');
  const [mt5Login, setMt5Login] = useState('');
  const [mt5Server, setMt5Server] = useState('ICMarketsSC-Live');
  const [mt5Broker, setMt5Broker] = useState('IC Markets Raw Spread');
  const [metaApiAccountId, setMetaApiAccountId] = useState('');
  const [mt5BridgeToken, setMt5BridgeToken] = useState('');
  const [revealedKey, setRevealedKey] = useState<{ loginId: string; key: string } | null>(null);
  const [mt5Busy, setMt5Busy] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [formErr, setFormErr] = useState('');

  const load = async () => {
    if (!user) return;
    const mt5Res = await api.getMt5Accounts();
    setMt5Data(mt5Res);
    onMt5AccountsChange?.(mt5Res.accounts);
  };

  useEffect(() => {
    load();
  }, [user]);

  const handleDownloadEa = async (account: Mt5AccountRecord) => {
    try {
      const code = await api.fetchMt5EaScript(account.id);
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RRMarkets_Bridge_${account.loginId}.mq5`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast(`Downloaded RRMarkets_Bridge_${account.loginId}.mq5`);
    } catch {
      onToast('Could not generate .mq5 bridge file', { tone: 'stoploss' });
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-8">
          <h1 className="font-display text-2xl font-bold">Connect Real MetaTrader 5 (MT5)</h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Sign in to link your real MetaTrader 5 Live, Prop, or Demo account via the MQL5 Expert Advisor Bridge or MetaApi Cloud Token, sync live positions, and withdraw payouts.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rr-gradient mt-4 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          >
            Sign In to Connect MT5
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
            Connect Real MetaTrader 5 (MT5)
          </h1>
          <p className="mt-1 text-sm text-[var(--mute)]">
            Link your live MetaTrader 5 broker or prop account via MetaApi Cloud Sync or our direct .mq5 Expert Advisor Bridge for live balance tracking and payouts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('payout')}
          className="rr-gradient cursor-pointer rounded-xl px-4 py-2.5 text-xs font-bold text-white"
        >
          Go to Payouts →
        </button>
      </div>

      {/* Real MT5 Connection Form */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <div className="border-b border-[var(--line)] pb-4">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">
            Link Your MT5 Account
          </h2>
          <p className="text-xs text-[var(--mute)]">
            Choose a broker server preset or type any MetaTrader 5 server worldwide. MT5 investor/master passwords are never asked or stored.
          </p>
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {mt5Data?.serverPresets
              .filter((p) => p.mode !== 'company_demo')
              .map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setMt5Server(preset.serverName);
                    setMt5Broker(preset.brokerCompany);
                    setMt5Mode(preset.mode);
                  }}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    mt5Server === preset.serverName
                      ? 'border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--text)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--mute)]'
                  }`}
                >
                  {preset.serverName}
                </button>
              ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Account Type
              </label>
              <select
                value={mt5Mode}
                onChange={(e) => setMt5Mode(e.target.value as Mt5AccountMode)}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              >
                <option value="mt5_live">MT5 Live Account</option>
                <option value="mt5_eval">MT5 Prop / Funded</option>
                <option value="mt5_demo">MT5 Demo</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                MT5 Login ID
              </label>
              <input
                type="text"
                value={mt5Login}
                onChange={(e) => setMt5Login(e.target.value)}
                placeholder="e.g. 50294188"
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                MT5 Server Name
              </label>
              <input
                type="text"
                value={mt5Server}
                onChange={(e) => setMt5Server(e.target.value)}
                placeholder="Any broker MT5 server"
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Broker Company
              </label>
              <input
                type="text"
                value={mt5Broker}
                onChange={(e) => setMt5Broker(e.target.value)}
                placeholder="Broker name"
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                MetaApi Account ID (Optional)
              </label>
              <input
                type="text"
                value={metaApiAccountId}
                onChange={(e) => setMetaApiAccountId(e.target.value)}
                placeholder="UUID from MetaApi if using cloud sync"
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                MetaApi / Cloud Token (AES-256 Encrypted)
              </label>
              <input
                type="password"
                value={mt5BridgeToken}
                onChange={(e) => setMt5BridgeToken(e.target.value)}
                placeholder="Leave blank if using free .mq5 EA Bridge"
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={mt5Busy}
                onClick={async () => {
                  if (!mt5Login.trim()) {
                    setFormErr('Enter your real MT5 Login ID.');
                    return;
                  }
                  if (!mt5Server.trim()) {
                    setFormErr('Enter your broker MT5 Server Name.');
                    return;
                  }
                  setFormErr('');
                  setMt5Busy(true);
                  try {
                    const res = await api.connectMt5Account({
                      accountMode: mt5Mode,
                      loginId: mt5Login.trim(),
                      serverName: mt5Server.trim(),
                      brokerCompany: mt5Broker.trim() || 'External MT5 Broker',
                      metaApiAccountId: metaApiAccountId.trim() || undefined,
                      bridgeToken: mt5BridgeToken.trim() || undefined,
                    });
                    setRevealedKey({ loginId: res.account.loginId, key: res.eaBridgeKey });
                    setMt5Login('');
                    setMetaApiAccountId('');
                    setMt5BridgeToken('');
                    onToast(
                      res.syncMessage ||
                        `MT5 #${res.account.loginId} linked — copy your EA Key or attach .mq5`
                    );
                    await load();
                  } catch (e: any) {
                    setFormErr(e?.message || 'Unable to connect MT5 account.');
                  } finally {
                    setMt5Busy(false);
                  }
                }}
                className="rr-gradient w-full cursor-pointer rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {mt5Busy ? 'Connecting…' : 'Connect Real MT5 & Generate EA Key'}
              </button>
            </div>
          </div>

          {formErr && <div className="text-xs font-semibold text-[var(--err)]">{formErr}</div>}
        </div>

        {/* One-time EA Key Banner */}
        {revealedKey && (
          <div className="mt-4 rounded-xl border border-[var(--ok)] bg-[var(--ok)]/10 p-4 text-xs">
            <div className="font-bold text-[var(--ok)]">
              MT5 EA Bridge Key Generated for Login #{revealedKey.loginId} (Shown Once)
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="flex-1 rounded border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-[var(--text)]">
                {revealedKey.key}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(revealedKey.key);
                  onToast('Copied EA Bridge Key');
                }}
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 font-bold text-[var(--text)]"
              >
                Copy Key
              </button>
            </div>
          </div>
        )}

        {/* How to Connect Real MT5 Terminal Guide */}
        <div className="mt-5 grid gap-3 border-t border-[var(--line)] pt-4 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
            <div className="font-bold text-[var(--text)]">Step 1 · Download .mq5 EA</div>
            <p className="mt-1 text-[var(--mute)]">
              Click <strong>Download .mq5 EA</strong> on your linked account and place it in MetaTrader 5{' '}
              <span className="font-mono">MQL5/Experts</span>, then compile in MetaEditor.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
            <div className="font-bold text-[var(--text)]">Step 2 · Allow WebRequest</div>
            <p className="mt-1 text-[var(--mute)]">
              In MT5 Desktop/VPS: <strong>Tools → Options → Expert Advisors</strong> → Allow WebRequest for:{' '}
              <span className="break-all font-mono text-[var(--text)]">
                {mt5Data?.syncEndpointUrl || '/api/mt5/ea-sync'}
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
            <div className="font-bold text-[var(--text)]">Step 3 · Sync &amp; Payout</div>
            <p className="mt-1 text-[var(--mute)]">
              Attach the EA to any chart, paste your <span className="font-mono">rrm_mt5_...</span> key, and live balance, equity, and positions sync every 5s for instant payouts.
            </p>
          </div>
        </div>
      </div>

      {/* Connected MT5 Accounts */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">
            Connected MT5 Accounts ({mt5Data?.accounts.length || 0})
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('payout')}
              className="cursor-pointer text-xs font-semibold text-[var(--ok)] hover:underline"
            >
              Request Payout →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('terminal')}
              className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              Open Web Terminal →
            </button>
          </div>
        </div>

        {!mt5Data?.accounts.length ? (
          <p className="mt-3 text-xs text-[var(--mute)]">
            No MT5 accounts connected yet. Enter your MT5 Login ID and Broker Server above to generate your bridge script or sync via MetaApi.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {mt5Data.accounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[var(--text)]">
                        #{acc.loginId}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text)]">
                        {acc.serverName}
                      </span>
                      <span
                        className={`rounded border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-bold ${
                          acc.status === 'SYNCED' ? 'text-[var(--ok)]' : 'text-[var(--warn)]'
                        }`}
                      >
                        {acc.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--mute)]">
                      {acc.brokerCompany} · 1:{acc.leverage} · {acc.currency}
                      {acc.lastSyncAt
                        ? ` · Last Sync ${new Date(acc.lastSyncAt).toLocaleTimeString()}`
                        : ' · Waiting for live MT5 EA heartbeat or MetaApi sync'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-xs">
                    <div>
                      <div className="text-[10px] text-[var(--mute)]">Balance</div>
                      <div className="font-bold text-[var(--text)]">{fmtUSD(acc.balance)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--mute)]">Equity</div>
                      <div className="font-bold text-[var(--text)]">{fmtUSD(acc.equity)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--mute)]">Free Margin</div>
                      <div className="font-bold text-[var(--text)]">{fmtUSD(acc.marginFree)}</div>
                    </div>
                  </div>
                </div>

                {acc.positions.length > 0 && (
                  <div className="mt-3 overflow-x-auto border-t border-[var(--line)] pt-2">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-[var(--mute)]">
                          <th className="py-1">Ticket</th>
                          <th className="py-1">Symbol</th>
                          <th className="py-1">Side</th>
                          <th className="py-1 text-right">Lots</th>
                          <th className="py-1 text-right">Price</th>
                          <th className="py-1 text-right">Profit</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono tabular-nums">
                        {acc.positions.map((pos) => (
                          <tr key={pos.ticket}>
                            <td className="py-1 text-[var(--mute)]">{pos.ticket}</td>
                            <td className="py-1 font-bold">{pos.symbol}</td>
                            <td className={pos.side === 'BUY' ? 'text-[var(--ok)]' : 'text-[var(--err)]'}>
                              {pos.side}
                            </td>
                            <td className="py-1 text-right">{pos.volume}</td>
                            <td className="py-1 text-right">{pos.currentPrice}</td>
                            <td
                              className={`py-1 text-right font-bold ${
                                pos.profit >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                              }`}
                            >
                              {fmtSigned(pos.profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={syncingId === acc.id}
                    onClick={async () => {
                      setSyncingId(acc.id);
                      try {
                        const res = await api.syncMt5Account(acc.id);
                        onToast(res.message, {
                          tone: res.syncedLive ? 'profit' : 'info',
                        });
                        await load();
                      } finally {
                        setSyncingId(null);
                      }
                    }}
                    className="rr-gradient cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {syncingId === acc.id ? 'Syncing…' : 'Sync Live MT5'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadEa(acc)}
                    className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)]"
                  >
                    Download .mq5 EA
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const rot = await api.rotateMt5Key(acc.id);
                      setRevealedKey({ loginId: acc.loginId, key: rot.eaBridgeKey });
                      onToast(`Rotated EA Bridge Key for #${acc.loginId}`);
                    }}
                    className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
                  >
                    Rotate EA Key
                  </button>
                  {acc.balance > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('payout')}
                      className="cursor-pointer rounded-lg border border-[var(--ok)] px-3 py-1.5 text-xs font-bold text-[var(--ok)]"
                    >
                      Withdraw Payout
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await api.disconnectMt5Account(acc.id);
                      onToast(`Disconnected MT5 #${acc.loginId}`);
                      await load();
                    }}
                    className="cursor-pointer rounded-lg border border-[var(--err)] px-3 py-1.5 text-xs font-semibold text-[var(--err)]"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsView({
  user,
  onSavePreferences,
  onLogout,
  onOpenAsset,
  onNavigate,
}: {
  user: AuthUser | null;
  onSavePreferences: (prefs: Partial<UserPreferences>) => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenAsset: (symbol: string) => void;
  onNavigate: (r: AppRoute) => void;
}) {
  const [storedInfo, setStoredInfo] = useState<{
    storage: { engine: string; location: string; browserCache: string; security: string };
    counts: {
      watchlists: number;
      chartLayouts: number;
      alerts: number;
      paperPositions: number;
      paperTrades: number;
      mt5Accounts: number;
      brokerConnections: number;
    };
    exportBundle: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    if (!user) {
      setStoredInfo(null);
      return;
    }
    api
      .getMyStoredData()
      .then(setStoredInfo)
      .catch(() => {});
  }, [user]);

  const handleDownloadBackup = () => {
    if (!storedInfo) return;
    const blob = new Blob([JSON.stringify(storedInfo.exportBundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rrmarkets-account-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-8">
          <h1 className="font-display text-xl font-bold">Profile &amp; Preferences</h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Sign in to customize your theme, timezone, currency, and view or export your stored account data.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rr-gradient mt-4 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
            Profile &amp; Personalization
          </h1>
          <p className="text-sm text-[var(--mute)]">
            {user.name} · {user.email} · {user.country}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="cursor-pointer rounded-xl border border-[var(--err)] px-4 py-2 text-xs font-bold text-[var(--err)]"
        >
          Sign Out
        </button>
      </div>

      <div className="grid gap-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-semibold text-[var(--mute)]">Theme</label>
          <select
            value={user.preferences.theme}
            onChange={(e) =>
              onSavePreferences({ theme: e.target.value as UserPreferences['theme'] })
            }
            className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--mute)]">Timezone</label>
          <select
            value={user.preferences.timezone}
            onChange={(e) => onSavePreferences({ timezone: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="UTC">UTC</option>
            <option value="America/New_York">New York (ET)</option>
            <option value="Europe/London">London (GMT/BST)</option>
            <option value="Europe/Berlin">Frankfurt (CET)</option>
            <option value="Asia/Dubai">Dubai (GST)</option>
            <option value="Asia/Kolkata">India (IST)</option>
            <option value="Asia/Tokyo">Tokyo (JST)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[var(--mute)]">
            Display Currency
          </label>
          <select
            value={user.preferences.currency}
            onChange={(e) =>
              onSavePreferences({
                currency: e.target.value as UserPreferences['currency'],
              })
            }
            className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
          >
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="INR">INR (₹)</option>
            <option value="AED">AED (د.إ)</option>
          </select>
        </div>

        <div className="sm:col-span-3 border-t border-[var(--line)] pt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-[var(--text)]">
              Audio Price &amp; Execution Chimes
            </div>
            <p className="text-xs text-[var(--mute)]">
              Play subtle profit-hit and stop-loss audio cues alongside visual toast alerts.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text)]">
            <input
              type="checkbox"
              checked={user.preferences.notifications.audio !== false}
              onChange={(e) =>
                onSavePreferences({
                  notifications: {
                    ...user.preferences.notifications,
                    audio: e.target.checked,
                  },
                })
              }
            />
            {user.preferences.notifications.audio !== false ? 'Audio Enabled' : 'Muted'}
          </label>
        </div>
      </div>

      {/* Stored User Data & Export Vault */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 font-display text-base font-bold text-[var(--text)]">
              <Database className="h-4 w-4 text-[var(--brand)]" />
              Your Stored Data &amp; Account Vault
            </div>
            <p className="mt-1 text-xs text-[var(--mute)]">
              {storedInfo
                ? `${storedInfo.storage.engine} · ${storedInfo.storage.location}`
                : 'Loading storage summary…'}
            </p>
          </div>
          <button
            type="button"
            disabled={!storedInfo}
            onClick={handleDownloadBackup}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download My Data (JSON)
          </button>
        </div>

        {storedInfo && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Watchlists', storedInfo.counts.watchlists],
                ['Saved Chart Layouts', storedInfo.counts.chartLayouts],
                ['Price & Alert Rules', storedInfo.counts.alerts],
                ['Paper Trades', storedInfo.counts.paperTrades],
              ].map(([label, count]) => (
                <div
                  key={label as string}
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3"
                >
                  <div className="font-mono tabular-nums text-lg font-bold text-[var(--text)]">
                    {count}
                  </div>
                  <div className="text-[11px] text-[var(--mute)]">{label}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-[var(--mute)]">
              {storedInfo.storage.security} {storedInfo.storage.browserCache}.
            </p>
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h2 className="font-display text-sm font-bold text-[var(--text)]">
            Favorite Assets
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {user.preferences.favorites.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => onOpenAsset(sym)}
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs font-bold hover:border-[var(--brand)]"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <h2 className="font-display text-sm font-bold text-[var(--text)]">
            Recently Viewed
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {user.preferences.recentlyViewed.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => onOpenAsset(sym)}
                className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs font-bold hover:border-[var(--brand)]"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegalView({ providerStatus }: { providerStatus: ProviderStatusInfo | null }) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
          Legal, Compliance &amp; Market Data Disclosures
        </h1>
        <p className="text-sm text-[var(--mute)]">
          Important regulatory, risk, and data-licensing disclosures for RR Markets.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 text-sm">
        {[
          [
            'Educational & Informational Purpose — Not Financial Advice',
            'All market prices, charts, technical indicators, economic calendars, news feeds, and community trade ideas displayed on RR Markets are provided strictly for educational and informational purposes. Nothing on this platform constitutes investment, tax, or financial advice.',
          ],
          [
            'Market Data Delay & Simulation Notice',
            'Depending on the active provider and licensing tier, market quotes and historical candles may be real-time, delayed, or simulated (local development mode). Each chart and quote row clearly labels its feed mode.',
          ],
          [
            'Paper Trading Is Simulated',
            'The Paper Trading Portfolio uses virtual funds only ($100,000 simulated starting balance). Simulated fills do not represent real liquidity, partial fills, or guaranteed real-market execution.',
          ],
          [
            'Real-Money Broker Trading Requires Explicit Authorization',
            'Live broker order routing is disabled by default (BROKER_TRADING_ENABLED=false). Real-money execution requires explicit broker credentials, OAuth authorization, and applicable regulatory compliance review.',
          ],
          [
            'Evaluation & Funded Prop Accounts',
            'RR Markets provides simulated trading evaluations. Evaluation and funded accounts use simulated capital. Fees buy access to the evaluation service, and challenge fees are refunded with the first funded profit payout.',
          ],
          [
            'Prohibited Conduct & AML Verification',
            'Account sharing, latency arbitrage, identity fraud, and abuse of platform errors lead to account closure. Automated risk checks may require identity verification prior to payouts.',
          ],
        ].map(([title, body]) => (
          <div key={title} className="border-b border-[var(--line)] pb-4 last:border-none last:pb-0">
            <h2 className="font-display text-base font-bold text-[var(--text)]">{title}</h2>
            <p className="mt-1 text-[var(--mute)]">{body}</p>
          </div>
        ))}

        {providerStatus && (
          <div className="border-t border-[var(--line)] pt-4">
            <h2 className="font-display text-base font-bold text-[var(--text)]">
              Data Provider Attributions
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--mute)]">
              {providerStatus.providers.map((p) => (
                <li key={p.id}>
                  <strong>{p.name}</strong> ({p.status}): {p.attribution}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminView({
  user,
  onNavigate,
  onToast,
}: {
  user: AuthUser | null;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string, opts?: { tone?: 'profit' | 'stoploss' | 'info' }) => void;
}) {
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof api.getAdminOverview>
  > | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeErr, setPasscodeErr] = useState('');
  const [txRefs, setTxRefs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    const res = await api.getAdminOverview();
    setOverview(res);
  };

  useEffect(() => {
    load();
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-8">
          <h1 className="font-display text-xl font-bold">Admin Operations Console</h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Sign in with your administrator account to manage payouts, KYC approvals, and launch checks.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rr-gradient mt-4 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="h-40 animate-pulse rounded-xl bg-[var(--card)]" />
      </div>
    );
  }

  if (!overview.canManage) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <h1 className="font-display text-xl font-bold text-[var(--text)]">
            Admin Access Required
          </h1>
          <p className="text-xs text-[var(--mute)]">
            Only the platform administrator can access payout settlement queues, KYC verification, and launch readiness. Enter your server ADMIN_PASSCODE to claim admin privileges on this account.
          </p>
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Server ADMIN_PASSCODE"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
          />
          {passcodeErr && <div className="text-xs text-[var(--err)]">{passcodeErr}</div>}
          <button
            type="button"
            onClick={async () => {
              setPasscodeErr('');
              try {
                await api.verifyAdminPasscode(passcodeInput);
                onToast('Admin access granted', { tone: 'profit' });
                setPasscodeInput('');
                await load();
              } catch (e: any) {
                setPasscodeErr(e?.message || 'Invalid admin passcode.');
              }
            }}
            className="rr-gradient w-full cursor-pointer rounded-xl py-2.5 text-sm font-bold text-white"
          >
            Unlock Admin Console
          </button>
        </div>
      </div>
    );
  }

  const checklist = overview.launchChecklist;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
          Admin Operations &amp; Launch Console
        </h1>
        <p className="text-sm text-[var(--mute)]">
          Real Stripe revenue, payout settlement queue, KYC verification, and production environment checks.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Registered Traders</div>
          <div className="mt-1 font-mono text-3xl font-extrabold">{overview.tradersCount}</div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Verified Stripe Revenue</div>
          <div className="mt-1 font-mono text-3xl font-extrabold text-[var(--ok)]">
            {fmtUSD(overview.challengeRevenue)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Pending Payout Queue</div>
          <div className="mt-1 font-mono text-3xl font-extrabold text-[var(--warn)]">
            {fmtUSD(overview.pendingPayoutsTotal)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="text-xs text-[var(--mute)]">Settled Paid Out</div>
          <div className="mt-1 font-mono text-3xl font-extrabold">
            {fmtUSD(overview.paidOut)}
          </div>
        </div>
      </div>

      {checklist && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Production Launch Readiness
              </h2>
              <p className="text-xs text-[var(--mute)]">
                Configure missing server environment variables in Settings → Secrets before public traffic.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              [
                'Live Market Feeds',
                checklist.liveMarketFeedsActive,
                'Coinbase WS & global feeds streaming',
              ],
              [
                'Stripe Live Billing',
                checklist.stripeConfigured,
                'STRIPE_SECRET_KEY for card checkouts',
              ],
              [
                'Stripe Webhook',
                checklist.stripeWebhookConfigured,
                'STRIPE_WEBHOOK_SECRET for async fulfillment',
              ],
              [
                'Persistent Encryption Key',
                checklist.persistentEncryptionKey,
                'ENCRYPTION_KEY keeps MT5 tokens across restarts',
              ],
              [
                'Admin Passcode',
                checklist.adminPasscodeConfigured,
                'ADMIN_PASSCODE protects operator access',
              ],
              [
                'SMTP Alert Delivery',
                checklist.smtpConfigured,
                'SMTP_HOST optional for outbound emails',
              ],
            ].map(([label, ok, desc]) => (
              <div
                key={label as string}
                className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-bold text-[var(--text)]">
                  <span>{label}</span>
                  <span className={ok ? 'text-[var(--ok)]' : 'text-[var(--warn)]'}>
                    {ok ? 'Ready' : 'Setup Needed'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--mute)]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payout Operations Queue */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="font-display text-base font-bold text-[var(--text)]">
          Payout Settlement Queue ({overview.recentPayouts.length})
        </h2>
        {overview.recentPayouts.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--mute)]">No payout requests yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2">Date</th>
                  <th className="py-2">Trader</th>
                  <th className="py-2">Method</th>
                  <th className="py-2">Destination</th>
                  <th className="py-2">Amount</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Settlement Actions</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentPayouts.map((p) => {
                  const isOpen = p.status === 'Pending' || p.status === 'Processing';
                  return (
                    <tr key={p.id} className="border-b border-[var(--line)] last:border-none">
                      <td className="py-2.5 font-mono">{p.date}</td>
                      <td className="py-2.5">
                        <div className="font-semibold text-[var(--text)]">{p.userName || 'Trader'}</div>
                        <div className="text-[11px] text-[var(--mute)]">{p.userEmail}</div>
                      </td>
                      <td className="py-2.5">{p.method}</td>
                      <td className="py-2.5 font-mono text-[var(--mute)]">{p.destination}</td>
                      <td className="py-2.5 font-mono font-bold">{fmtUSD(p.amount)}</td>
                      <td
                        className={`py-2.5 font-bold ${
                          p.status === 'Paid'
                            ? 'text-[var(--ok)]'
                            : p.status === 'Rejected'
                              ? 'text-[var(--err)]'
                              : p.status === 'Processing'
                                ? 'text-sky-500'
                                : 'text-[var(--warn)]'
                        }`}
                      >
                        {p.status}
                        {p.txRef && (
                          <div className="font-mono text-[10px] font-normal text-[var(--mute)]">
                            {p.txRef}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {isOpen ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              type="text"
                              value={txRefs[p.id] || ''}
                              onChange={(e) =>
                                setTxRefs((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              placeholder="TX / Wise Ref"
                              className="w-28 rounded border border-[var(--line)] bg-[var(--bg)] px-2 py-1 font-mono text-[11px]"
                            />
                            {p.status === 'Pending' && (
                              <button
                                type="button"
                                disabled={busyId === p.id}
                                onClick={async () => {
                                  setBusyId(p.id);
                                  try {
                                    await api.processAdminPayout(p.id, 'Processing', txRefs[p.id]);
                                    onToast('Marked payout as Processing');
                                    await load();
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="cursor-pointer rounded bg-sky-500 px-2 py-1 font-bold text-white disabled:opacity-50"
                              >
                                Process
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={async () => {
                                setBusyId(p.id);
                                try {
                                  await api.processAdminPayout(p.id, 'Paid', txRefs[p.id]);
                                  onToast('Payout marked as Paid', { tone: 'profit' });
                                  await load();
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="cursor-pointer rounded bg-[var(--ok)] px-2 py-1 font-bold text-white disabled:opacity-50"
                            >
                              Mark Paid
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={async () => {
                                setBusyId(p.id);
                                try {
                                  await api.processAdminPayout(p.id, 'Rejected', txRefs[p.id]);
                                  onToast('Payout rejected and balance refunded', {
                                    tone: 'stoploss',
                                  });
                                  await load();
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="cursor-pointer rounded border border-[var(--err)] px-2 py-1 font-bold text-[var(--err)] disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--mute)]">Finalized</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="font-display text-base font-bold">Compliance Settings</h2>
        <label className="mt-3 flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={overview.kycRequired}
            onChange={async (e) => {
              await api.updateAdminSettings(e.target.checked);
              onToast('KYC requirement updated');
              await load();
            }}
          />
          <span>Require ID verification before prop payouts</span>
        </label>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="font-display text-base font-bold">Verification Queue</h2>
        {overview.pendingKyc.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--mute)]">No pending verification requests.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {overview.pendingKyc.map((item) => (
              <div
                key={item.user_id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2 text-sm"
              >
                <div>
                  <span className="font-bold">{item.name}</span> ·{' '}
                  <span className="text-[var(--mute)]">{item.kyc_doc_name}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.reviewKyc(item.user_id, 'approved');
                      await load();
                    }}
                    className="cursor-pointer rounded-lg bg-[var(--ok)] px-3 py-1 text-xs font-bold text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.reviewKyc(item.user_id, 'rejected');
                      await load();
                    }}
                    className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-bold"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
