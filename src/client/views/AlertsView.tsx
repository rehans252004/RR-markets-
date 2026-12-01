import { Bell, CheckCheck, Clock, Search, Trash2, Volume2, VolumeX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ASSET_CATALOG } from '../../shared/assets';
import type {
  AlertConditionType,
  AlertRule,
  AlertSoundTone,
  AuthUser,
  NotificationItem,
} from '../../shared/types';
import type { AppRoute } from '../components/TopNav';
import { playAlertSound, resolveAlertSoundTone } from '../utils/soundAlert';

interface AlertsViewProps {
  user: AuthUser | null;
  alerts: AlertRule[];
  notifications: NotificationItem[];
  onCreateAlert: (payload: {
    symbol: string;
    conditionType: AlertConditionType;
    thresholdValue: number;
    keyword?: string;
    channels: {
      inApp: boolean;
      email: boolean;
      browserPush: boolean;
      audio?: boolean;
      soundTone?: AlertSoundTone;
    };
    cooldownMinutes: number;
  }) => Promise<void>;
  onToggleAlert: (id: string, active: boolean) => Promise<void>;
  onDeleteAlert: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onToggleAudioPref: (enabled: boolean) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const CONDITIONS: { id: AlertConditionType; label: string; needsThreshold: boolean }[] = [
  { id: 'PRICE_ABOVE', label: 'Price Above (Profit Target)', needsThreshold: true },
  { id: 'PRICE_BELOW', label: 'Price Below (Stop Loss)', needsThreshold: true },
  { id: 'PCT_CHANGE_ABOVE', label: '% Change Above', needsThreshold: true },
  { id: 'PCT_CHANGE_BELOW', label: '% Change Below', needsThreshold: true },
  { id: 'VOLUME_SPIKE', label: 'Volume Spike (%)', needsThreshold: true },
  { id: 'RSI_OVERBOUGHT', label: 'RSI(14) Overbought ≥', needsThreshold: true },
  { id: 'RSI_OVERSOLD', label: 'RSI(14) Oversold ≤', needsThreshold: true },
  { id: 'EMA_CROSS_ABOVE', label: 'Price Above EMA(n)', needsThreshold: true },
  { id: 'MARKET_OPEN', label: 'Market Session Open', needsThreshold: false },
  { id: 'MARKET_CLOSE', label: 'Market Session Close', needsThreshold: false },
  { id: 'NEWS_KEYWORD', label: 'News Keyword Match', needsThreshold: false },
];

const SOUND_TONE_LABELS: Record<AlertSoundTone, string> = {
  auto: 'Auto (Profit / Stop Loss by Target)',
  profit: 'Profit Hit (Ascending Chime)',
  stoploss: 'Stop Loss (Warning Tone)',
  chime: 'Neutral Studio Ping',
};

function isTodayLocal(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function AlertsView({
  user,
  alerts,
  notifications,
  onCreateAlert,
  onToggleAlert,
  onDeleteAlert,
  onMarkAllRead,
  onToggleAudioPref,
  onNavigate,
}: AlertsViewProps) {
  const [activeTab, setActiveTab] = useState<'rules' | 'history'>('rules');
  const [historyRange, setHistoryRange] = useState<'today' | 'all'>('today');
  const [historyQuery, setHistoryQuery] = useState('');

  const [symbol, setSymbol] = useState('BTCUSD');
  const [conditionType, setConditionType] = useState<AlertConditionType>('PRICE_ABOVE');
  const [thresholdValue, setThresholdValue] = useState('92000');
  const [keyword, setKeyword] = useState('');
  const [cooldownMinutes, setCooldownMinutes] = useState('15');
  const [inApp, setInApp] = useState(true);
  const [email, setEmail] = useState(false);
  const [browserPush, setBrowserPush] = useState(false);
  const [audio, setAudio] = useState(true);
  const [soundTone, setSoundTone] = useState<AlertSoundTone>('auto');
  const [pushStatus, setPushStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [err, setErr] = useState('');

  const todayCount = useMemo(
    () => notifications.filter((n) => isTodayLocal(n.createdAt)).length,
    [notifications]
  );
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (historyRange === 'today' && !isTodayLocal(n.createdAt)) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q)
      );
    });
  }, [notifications, historyRange, historyQuery]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-8">
          <h1 className="font-display text-2xl font-extrabold text-[var(--text)]">
            Price, Indicator &amp; News Alerts
          </h1>
          <p className="mt-2 text-sm text-[var(--mute)]">
            Sign in to configure real-time WebSocket alerts with audio chimes, deduplication, and notification history.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="rr-gradient mt-5 cursor-pointer rounded-xl px-6 py-3 text-sm font-bold text-white"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  const condMeta = CONDITIONS.find((c) => c.id === conditionType)!;
  const globalAudioEnabled = user.preferences.notifications.audio !== false;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
            Alerts &amp; Notifications
          </h1>
          <p className="mt-1 text-sm text-[var(--mute)]">
            Server-side rule evaluation with cooldown deduplication, toast banners, and subtle profit/stop-loss audio chimes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleAudioPref(!globalAudioEnabled)}
            className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              globalAudioEnabled
                ? 'border-[var(--brand)]/40 bg-[var(--brand)]/10 text-[var(--text)]'
                : 'border-[var(--line)] bg-[var(--card)] text-[var(--mute)]'
            }`}
          >
            {globalAudioEnabled ? (
              <>
                <Volume2 className="h-4 w-4 text-[var(--brand)]" /> Sound Alerts: On
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4" /> Sound Alerts: Muted
              </>
            )}
          </button>
          {typeof Notification !== 'undefined' && pushStatus !== 'granted' && (
            <button
              type="button"
              onClick={async () => {
                const perm = await Notification.requestPermission();
                setPushStatus(perm);
                if (perm === 'granted') setBrowserPush(true);
              }}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-xs font-semibold text-[var(--text)] whitespace-nowrap shrink-0"
            >
              <Bell className="h-4 w-4" /> Enable Browser Push
            </button>
          )}
        </div>
      </div>

      {/* Primary View Tabs */}
      <div
        role="tablist"
        aria-label="Alerts sections"
        className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--card)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rules'}
          onClick={() => setActiveTab('rules')}
          className={`cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'rules'
              ? 'bg-[var(--brand)] text-white'
              : 'text-[var(--mute)] hover:text-[var(--text)]'
          }`}
        >
          Alert Rules ({alerts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`cursor-pointer inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'history'
              ? 'bg-[var(--brand)] text-white'
              : 'text-[var(--mute)] hover:text-[var(--text)]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Alert History ({notifications.length})
          {unreadCount > 0 && (
            <span
              className={`font-mono tabular-nums ${
                activeTab === 'history' ? 'text-white/90' : 'text-[var(--brand)]'
              }`}
            >
              · {unreadCount} new
            </span>
          )}
        </button>
      </div>

      {activeTab === 'rules' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Create Alert Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErr('');
              try {
                await onCreateAlert({
                  symbol,
                  conditionType,
                  thresholdValue: Number(thresholdValue) || 0,
                  keyword: conditionType === 'NEWS_KEYWORD' ? keyword : undefined,
                  channels: { inApp, email, browserPush, audio, soundTone },
                  cooldownMinutes: Number(cooldownMinutes) || 15,
                });
                setKeyword('');
              } catch (error) {
                setErr(error instanceof Error ? error.message : 'Failed to create alert');
              }
            }}
            className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-5"
          >
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              Create Alert Rule
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[var(--mute)]">
                  Symbol
                </label>
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                >
                  {conditionType === 'NEWS_KEYWORD' && (
                    <option value="*">All Markets (*)</option>
                  )}
                  {ASSET_CATALOG.map((a) => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.symbol} ({a.assetClass})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--mute)]">
                  Condition
                </label>
                <select
                  value={conditionType}
                  onChange={(e) =>
                    setConditionType(e.target.value as AlertConditionType)
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {condMeta.needsThreshold && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[var(--mute)]">
                    Threshold Value
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={thresholdValue}
                    onChange={(e) => setThresholdValue(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--mute)]">
                    Cooldown (minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={cooldownMinutes}
                    onChange={(e) => setCooldownMinutes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)]"
                  />
                </div>
              </div>
            )}

            {conditionType === 'NEWS_KEYWORD' && (
              <div>
                <label className="block text-xs font-semibold text-[var(--mute)]">
                  Keyword
                </label>
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="e.g. FOMC, inflation, ETF, earnings"
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
                />
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-[var(--mute)]">
                Delivery Channels
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--text)]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={inApp}
                    onChange={(e) => setInApp(e.target.checked)}
                  />
                  In-App (WebSocket)
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={audio}
                    onChange={(e) => setAudio(e.target.checked)}
                  />
                  Audio Alert (Chime)
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={email}
                    onChange={(e) => setEmail(e.target.checked)}
                  />
                  Email (when SMTP set)
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={browserPush}
                    onChange={(e) => setBrowserPush(e.target.checked)}
                  />
                  Browser Push
                </label>
              </div>

              {audio && (
                <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div className="flex-1 min-w-[180px]">
                      <label className="block text-[11px] font-semibold text-[var(--mute)]">
                        Sound Notification Profile
                      </label>
                      <select
                        value={soundTone}
                        onChange={(e) => setSoundTone(e.target.value as AlertSoundTone)}
                        className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                      >
                        {(Object.keys(SOUND_TONE_LABELS) as AlertSoundTone[]).map((tone) => (
                          <option key={tone} value={tone}>
                            {SOUND_TONE_LABELS[tone]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        playAlertSound(resolveAlertSoundTone(conditionType, soundTone))
                      }
                      className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)] whitespace-nowrap shrink-0"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-[var(--brand)]" />
                      Preview Sound
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--mute)]">
                    Auto plays an ascending chime on upside/profit targets and a muted descending tone on stop-loss/downside breaches.
                  </p>
                </div>
              )}
            </div>

            {err && <div className="text-xs font-medium text-[var(--err)]">{err}</div>}

            <button
              type="submit"
              className="rr-gradient w-full cursor-pointer rounded-xl py-2.5 text-sm font-bold text-white"
            >
              Create Alert
            </button>
          </form>

          {/* Configured Rules */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Configured Rules ({alerts.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
              >
                View Triggered Today ({todayCount}) →
              </button>
            </div>
            {alerts.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--mute)]">
                No alerts created yet. Use the form to add a price, indicator, or keyword alert.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--line)]">
                {alerts.map((a) => {
                  const audioLabel =
                    a.channels.audio === false
                      ? 'Audio: Off'
                      : a.channels.soundTone === 'profit'
                        ? 'Audio: Profit Hit'
                        : a.channels.soundTone === 'stoploss'
                          ? 'Audio: Stop Loss'
                          : a.channels.soundTone === 'chime'
                            ? 'Audio: Ping'
                            : 'Audio: Auto';
                  return (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <div className="font-semibold text-[var(--text)]">
                          {a.symbol} · {a.conditionType.replace(/_/g, ' ')}{' '}
                          {a.keyword ? `"${a.keyword}"` : a.thresholdValue}
                        </div>
                        <div className="text-xs text-[var(--mute)]">
                          Cooldown {a.cooldownMinutes}m · {audioLabel} · Triggered{' '}
                          {a.triggerCount}x
                          {a.lastTriggeredAt
                            ? ` · Last: ${new Date(a.lastTriggeredAt).toLocaleString()}`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleAlert(a.id, !a.active)}
                          className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold ${
                            a.active
                              ? 'border-[var(--ok)] text-[var(--ok)]'
                              : 'border-[var(--line)] text-[var(--mute)]'
                          }`}
                        >
                          {a.active ? 'Active' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAlert(a.id)}
                          className="cursor-pointer p-1 text-[var(--mute)] hover:text-[var(--err)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Alert History Tab */
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 sm:max-w-lg">
            {[
              ['Hit Today', todayCount],
              ['Unread', unreadCount],
              ['Total Logged', notifications.length],
            ].map(([label, val]) => (
              <div
                key={label as string}
                className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-3"
              >
                <div className="text-[11px] text-[var(--mute)]">{label as string}</div>
                <div className="mt-0.5 font-mono tabular-nums text-lg font-extrabold text-[var(--text)]">
                  {val as number}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg)] p-1">
                  <button
                    type="button"
                    onClick={() => setHistoryRange('today')}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      historyRange === 'today'
                        ? 'bg-[var(--card)] text-[var(--text)] shadow-sm'
                        : 'text-[var(--mute)] hover:text-[var(--text)]'
                    }`}
                  >
                    Today ({todayCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryRange('all')}
                    className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      historyRange === 'all'
                        ? 'bg-[var(--card)] text-[var(--text)] shadow-sm'
                        : 'text-[var(--mute)] hover:text-[var(--text)]'
                    }`}
                  >
                    All History ({notifications.length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--mute)]" />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder="Filter by symbol or trigger…"
                    aria-label="Filter alert history"
                    className="rounded-lg border border-[var(--line)] bg-[var(--bg)] py-1.5 pr-3 pl-8 text-xs text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--brand)] hover:border-[var(--brand)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-semibold text-[var(--text)]">
                  {historyRange === 'today' && notifications.length > 0
                    ? 'No price triggers hit today yet.'
                    : 'No triggered alerts recorded yet.'}
                </p>
                <p className="mt-1 text-xs text-[var(--mute)]">
                  {historyRange === 'today' && notifications.length > 0
                    ? 'Switch to All History to inspect earlier triggered alerts, or add a tighter target.'
                    : 'Create an alert rule to track live price targets, percentage moves, and news triggers.'}
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  {historyRange === 'today' && notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistoryRange('all')}
                      className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold text-[var(--text)]"
                    >
                      Show All History
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('rules')}
                    className="rr-gradient cursor-pointer rounded-lg px-4 py-2 text-xs font-bold text-white"
                  >
                    Configure Alert Rule
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                      <th className="py-2.5 pr-3 font-semibold">Timestamp</th>
                      <th className="py-2.5 px-3 font-semibold">Trigger</th>
                      <th className="py-2.5 px-3 font-semibold">Target Details</th>
                      <th className="py-2.5 pl-3 text-right font-semibold">Channel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {filteredHistory.map((n) => {
                      const dt = new Date(n.createdAt);
                      return (
                        <tr
                          key={n.id}
                          className={
                            n.read
                              ? 'hover:bg-[var(--surface-alt)]/50'
                              : 'bg-[var(--brand)]/5 hover:bg-[var(--brand)]/10'
                          }
                        >
                          <td className="py-3 pr-3 font-mono tabular-nums whitespace-nowrap text-[var(--text)]">
                            <div>{dt.toLocaleTimeString()}</div>
                            <div className="text-[11px] text-[var(--mute)]">
                              {dt.toLocaleDateString()}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-semibold text-[var(--text)]">
                            <span>{n.title}</span>
                            {!n.read && (
                              <span className="ml-2 text-[11px] font-bold text-[var(--brand)]">
                                · New
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-[var(--mute)]">{n.message}</td>
                          <td className="py-3 pl-3 text-right font-mono text-[11px] text-[var(--mute)] whitespace-nowrap">
                            {n.category} · {n.channel}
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
      )}
    </div>
  );
}

