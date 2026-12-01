import { Bell, Moon, Sun, TrendingDown, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  AlertRule,
  AuthUser,
  ChartLayout,
  EconomicEvent,
  MarketQuote,
  MarketSessionInfo,
  Mt5AccountRecord,
  NewsArticle,
  NotificationItem,
  PaperPortfolioSummary,
  PropAccountState,
  PropPayoutCycle,
  PropPayoutRecord,
  PropPlanType,
  ProviderStatusInfo,
  UserPreferences,
  Watchlist,
} from './shared/types';
import { PROP_TYPES } from './shared/propFirm';
import { api, setAuthToken } from './client/api/client';
import { TopNav, type AppRoute } from './client/components/TopNav';
import { useMarketStream } from './client/hooks/useMarketStream';
import { initAudioUnlock, playAlertSound } from './client/utils/soundAlert';
import {
  AdminView,
  AffiliateView,
  AuthView,
  BrokerSettingsView,
  CheckoutView,
  LegalView,
  PayoutView,
  PropDashboardView,
  SettingsView,
  VerifyView,
} from './client/views/AccountPortalViews';
import { AiStudioView } from './client/views/AiStudioView';
import { AlertsView } from './client/views/AlertsView';
import { CommunityView } from './client/views/CommunityView';
import { HomeView } from './client/views/HomeView';
import { MarketsDashboardView } from './client/views/MarketsDashboardView';
import { NewsResearchView } from './client/views/NewsResearchView';
import { PortfolioView } from './client/views/PortfolioView';
import { TerminalChartView } from './client/views/TerminalChartView';

const SUB_NAV_ITEMS: { id: AppRoute; label: string }[] = [
  { id: 'alerts', label: 'Alerts' },
  { id: 'news', label: 'News & Trade Ideas' },
  { id: 'ai', label: 'AI Studio' },
  { id: 'dashboard', label: 'Prop Firm Desk' },
  { id: 'payout', label: 'Payouts' },
  { id: 'broker', label: 'MT5 Connect' },
  { id: 'affiliate', label: 'Affiliates' },
  { id: 'settings', label: 'Preferences' },
  { id: 'legal', label: 'Legal' },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [activeSymbol, setActiveSymbol] = useState<string>('BTCUSD');
  const [selectedPlanType, setSelectedPlanType] = useState<PropPlanType>('two');
  const [selectedPlanSize, setSelectedPlanSize] = useState<number>(50000);
  const [payoutCycle, setPayoutCycle] = useState<PropPayoutCycle>('biweekly');
  const [splitUpgrade, setSplitUpgrade] = useState<boolean>(false);

  // Market State
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [sessions, setSessions] = useState<MarketSessionInfo[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [calendar, setCalendar] = useState<EconomicEvent[]>([]);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);
  const [loadingMarkets, setLoadingMarkets] = useState(true);

  // User & Workspace State
  const [user, setUser] = useState<AuthUser | null>(null);
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [layouts, setLayouts] = useState<ChartLayout[]>([]);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [paperPortfolio, setPaperPortfolio] = useState<PaperPortfolioSummary | null>(null);
  const [propAccount, setPropAccount] = useState<PropAccountState | null>(null);
  const [propPayouts, setPropPayouts] = useState<PropPayoutRecord[]>([]);
  const [mt5Accounts, setMt5Accounts] = useState<Mt5AccountRecord[]>([]);

  // Theme & Toasts
  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>(() => {
    try {
      const saved = window.localStorage.getItem('rr_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'system';
  });
  const [isDark, setIsDark] = useState<boolean>(false);
  const [toasts, setToasts] = useState<
    { id: string; text: string; tone?: 'profit' | 'stoploss' | 'info' }[]
  >([]);

  const audioAlertsEnabled = user?.preferences.notifications.audio !== false;

  useEffect(() => {
    initAudioUnlock();
  }, []);

  const pushToast = useCallback(
    (
      text: string,
      opts?: { tone?: 'profit' | 'stoploss' | 'info'; playSound?: boolean }
    ) => {
      const id = `${Date.now()}-${Math.random()}`;
      const tone = opts?.tone || 'info';
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      if (opts?.playSound && audioAlertsEnabled) {
        playAlertSound(tone === 'info' ? 'neutral' : tone);
      }
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [audioAlertsEnabled]
  );

  // Theme Sync
  useEffect(() => {
    const apply = () => {
      const dark =
        themePref === 'dark' ||
        (themePref === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [themePref]);

  const loadUserWorkspace = useCallback(async (u: AuthUser | null) => {
    if (!u) {
      setWatchlists([]);
      setLayouts([]);
      setAlerts([]);
      setNotifications([]);
      setPaperPortfolio(null);
      setPropAccount(null);
      setPropPayouts([]);
      setMt5Accounts([]);
      return;
    }
    setThemePref(u.preferences.theme);
    const [wlRes, layRes, alertRes, paperRes, propRes, mt5Res] = await Promise.all([
      api.getWatchlists(),
      api.getLayouts(),
      api.getAlertsAndNotifications(),
      api.getPaperPortfolio(),
      api.getPropAccount(),
      api.getMt5Accounts(),
    ]);
    setWatchlists(wlRes.watchlists);
    setLayouts(layRes.layouts);
    setAlerts(alertRes.alerts);
    setNotifications(alertRes.notifications);
    setPaperPortfolio(paperRes.portfolio);
    setPropAccount(propRes.account);
    setPropPayouts(propRes.payouts);
    setMt5Accounts(mt5Res.accounts);
  }, []);

  // Initial Market & Session Bootstrap
  useEffect(() => {
    Promise.all([api.getMarketOverview(), api.getNews(), api.getCalendar(), api.me()])
      .then(async ([ov, newsRes, calRes, meRes]) => {
        const map: Record<string, MarketQuote> = {};
        for (const q of ov.quotes) map[q.symbol] = q;
        setQuotes(map);
        setSessions(ov.sessions);
        setProviderStatus(ov.providerStatus);
        setNews(newsRes.articles);
        setCalendar(calRes.events);
        if (meRes.user) {
          setUser(meRes.user);
          await loadUserWorkspace(meRes.user);
          const sessionId = new URLSearchParams(window.location.search).get(
            'checkout_session_id'
          );
          if (sessionId) {
            try {
              const verified = await api.verifyStripeCheckout(sessionId);
              setPropAccount(verified.account);
              pushToast('Payment confirmed — your funded challenge is active!', {
                tone: 'profit',
                playSound: true,
              });
              window.history.replaceState({}, '', `${window.location.pathname}#dashboard`);
              setRoute('dashboard');
            } catch {
              // ignore unverified or expired session params
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingMarkets(false));
  }, [loadUserWorkspace, pushToast]);

  // Live WebSocket Feed
  const { connectionState } = useMarketStream({
    userId: user?.id,
    browserPushEnabled: user?.preferences.notifications.browserPush,
    onQuoteTick: useCallback((quote: MarketQuote) => {
      setQuotes((prev) => ({ ...prev, [quote.symbol]: quote }));
    }, []),
    onNotification: useCallback(
      (notif: NotificationItem) => {
        setNotifications((prev) => [notif, ...prev]);
        const soundTone = notif.soundTone || 'neutral';
        const toastTone =
          soundTone === 'profit'
            ? 'profit'
            : soundTone === 'stoploss'
              ? 'stoploss'
              : 'info';
        if (notif.playAudio !== false && audioAlertsEnabled) {
          playAlertSound(soundTone);
        }
        pushToast(`${notif.title}: ${notif.message}`, {
          tone: toastTone,
          playSound: false,
        });
      },
      [audioAlertsEnabled, pushToast]
    ),
  });

  // Hash navigation sync
  useEffect(() => {
    const syncFromHash = () => {
      const rawHash = window.location.hash.slice(1);
      if (rawHash === 'labs') {
        setRoute('home');
        return;
      }
      const hash = rawHash as AppRoute;
      if (hash) setRoute(hash);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const navigate = (nextRoute: AppRoute) => {
    window.location.hash = nextRoute;
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAssetTerminal = async (symbol: string) => {
    setActiveSymbol(symbol);
    navigate('terminal');
    if (user) {
      const nextRecent = [
        symbol,
        ...user.preferences.recentlyViewed.filter((s) => s !== symbol),
      ].slice(0, 12);
      api
        .updatePreferences({ recentlyViewed: nextRecent })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }
  };

  const getValidPropSize = (type: PropPlanType, size: number) => {
    const valid = PROP_TYPES[type].availableSizes;
    return valid.includes(size) ? size : valid.includes(50000) ? 50000 : valid[0];
  };

  const handlePropCheckout = async (coupon: string) => {
    if (!user) {
      pushToast('Sign in or create your trader account to launch a funded challenge.');
      navigate('signup');
      return;
    }
    const isForex = PROP_TYPES[selectedPlanType].marketGroup === 'forex_cfd';
    const res = await api.checkoutPropChallenge({
      planType: selectedPlanType,
      planSize: getValidPropSize(selectedPlanType, selectedPlanSize),
      couponCode: coupon,
      payoutCycle: isForex ? payoutCycle : 'biweekly',
      splitUpgrade: isForex ? splitUpgrade : false,
    });
    if (res.mode === 'stripe' && res.checkoutUrl) {
      window.location.assign(res.checkoutUrl);
      return;
    }
    if (res.account) {
      setPropAccount(res.account);
      pushToast('Funded challenge activated', { tone: 'profit', playSound: true });
      navigate('dashboard');
    }
  };

  const handleClosePaperPosition = async (sym: string, qty: number) => {
    const absQty = Math.abs(qty);
    if (absQty <= 0) return;
    const prevRealized = paperPortfolio?.realizedPnl ?? 0;
    const res = await api.placePaperOrder({
      symbol: sym,
      side: qty > 0 ? 'SELL' : 'BUY',
      orderType: 'MARKET',
      quantity: absQty,
    });
    const realizedDelta = res.portfolio.realizedPnl - prevRealized;
    setPaperPortfolio(res.portfolio);
    pushToast(`Closed Paper position on ${sym} @ ${res.filledPrice}`, {
      tone: realizedDelta > 0.01 ? 'profit' : realizedDelta < -0.01 ? 'stoploss' : 'info',
      playSound: Math.abs(realizedDelta) > 0.01,
    });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <TopNav route={route} user={user} onNavigate={navigate} />

      {/* Workspace Utility Strip (below TopNav so Top Bar Contract stays clean 3-zone) */}
      <div className="border-b border-[var(--line)] bg-[var(--card)]/70">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6">
          <div className="hidden md:flex flex-wrap items-center gap-4">
            {SUB_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`cursor-pointer whitespace-nowrap font-medium transition-colors ${
                  route === item.id
                    ? 'font-bold text-[var(--brand)]'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 items-center justify-end gap-3">
            <span className="text-[var(--mute)]">
              Stream:{' '}
              <strong
                className={
                  connectionState === 'connected'
                    ? 'text-[var(--ok)]'
                    : 'text-[var(--warn)]'
                }
              >
                {connectionState === 'connected'
                  ? 'Live'
                  : connectionState === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Connecting'}
              </strong>
              {providerStatus && (
                <span className="ml-1.5 text-[var(--mute)]">
                  · {providerStatus.mode.toUpperCase()}
                </span>
              )}
            </span>

            {user && (
              <button
                type="button"
                onClick={() => navigate('alerts')}
                className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--text)]"
              >
                <Bell className="h-3.5 w-3.5" />
                <span className="font-mono tabular-nums">{unreadCount}</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Toggle Light/Dark Theme"
              onClick={() => {
                const next = isDark ? 'light' : 'dark';
                setThemePref(next);
                try {
                  window.localStorage.setItem('rr_theme', next);
                } catch {
                  // ignore
                }
                if (user) {
                  api
                    .updatePreferences({ theme: next })
                    .then((res) => setUser(res.user))
                    .catch(() => {});
                }
              }}
              className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--text)]"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Router */}
      <main>
        {route === 'home' && (
          <HomeView
            quotes={quotes}
            selectedType={selectedPlanType}
            selectedSize={selectedPlanSize}
            payoutCycle={payoutCycle}
            splitUpgrade={splitUpgrade}
            onSelectType={setSelectedPlanType}
            onSelectSize={setSelectedPlanSize}
            onChangePayoutCycle={setPayoutCycle}
            onChangeSplitUpgrade={setSplitUpgrade}
            onStartChallenge={() => navigate(user ? 'checkout' : 'signup')}
            onConnectMt5={() => navigate('broker')}
            onOpenAsset={openAssetTerminal}
            onNavigate={navigate}
          />
        )}

        {route === 'markets' && (
          <MarketsDashboardView
            quotes={quotes}
            sessions={sessions}
            news={news}
            calendar={calendar}
            providerStatus={providerStatus}
            watchlists={watchlists}
            user={user}
            loading={loadingMarkets}
            onSelectSymbol={openAssetTerminal}
            onCreateWatchlist={async (name) => {
              const res = await api.createWatchlist(name, [activeSymbol]);
              setWatchlists((prev) => [...prev, res.watchlist]);
              pushToast(`Watchlist "${name}" created`);
            }}
            onToggleWatchlistSymbol={async (wlId, sym) => {
              const wl = watchlists.find((w) => w.id === wlId);
              if (!wl) return;
              const exists = wl.symbols.includes(sym);
              const nextSymbols = exists
                ? wl.symbols.filter((s) => s !== sym)
                : [...wl.symbols, sym];
              const res = await api.updateWatchlist(wlId, { symbols: nextSymbols });
              setWatchlists((prev) =>
                prev.map((w) => (w.id === wlId ? res.watchlist : w))
              );
            }}
            onDeleteWatchlist={async (wlId) => {
              await api.deleteWatchlist(wlId);
              setWatchlists((prev) => prev.filter((w) => w.id !== wlId));
              pushToast('Watchlist deleted');
            }}
            onToggleFavorite={async (sym) => {
              if (!user) return;
              const exists = user.preferences.favorites.includes(sym);
              const nextFavs = exists
                ? user.preferences.favorites.filter((s) => s !== sym)
                : [...user.preferences.favorites, sym];
              const res = await api.updatePreferences({ favorites: nextFavs });
              setUser(res.user);
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'terminal' && (
          <TerminalChartView
            symbol={activeSymbol}
            quotes={quotes}
            user={user}
            paperPortfolio={paperPortfolio}
            propAccount={propAccount}
            layouts={layouts}
            isDark={isDark}
            onChangeSymbol={openAssetTerminal}
            onToggleFavorite={async (sym) => {
              if (!user) return;
              const exists = user.preferences.favorites.includes(sym);
              const nextFavs = exists
                ? user.preferences.favorites.filter((s) => s !== sym)
                : [...user.preferences.favorites, sym];
              const res = await api.updatePreferences({ favorites: nextFavs });
              setUser(res.user);
            }}
            onSaveLayout={async (layout) => {
              const res = await api.saveLayout(layout);
              setLayouts((prev) => [res.layout, ...prev]);
              pushToast(`Layout "${res.layout.name}" saved`);
            }}
            onPlacePaperOrder={async (payload) => {
              const res = await api.placePaperOrder(payload);
              setPaperPortfolio(res.portfolio);
              pushToast(
                res.status === 'FILLED'
                  ? `Paper ${payload.side} ${payload.quantity} ${payload.symbol} filled @ ${res.filledPrice}`
                  : `Paper Limit Order placed for ${payload.symbol}`
              );
            }}
            onClosePaperPosition={handleClosePaperPosition}
            onOpenPropPosition={async (payload) => {
              try {
                const res = await api.openPropPosition(payload);
                setPropAccount(res.account);
                pushToast(`Prop position opened on ${payload.symbol}`);
              } catch (err: any) {
                pushToast(err?.message || 'Unable to open prop position', {
                  tone: 'stoploss',
                });
              }
            }}
            onClosePropPosition={async (id) => {
              const prevProfit = propAccount?.profit ?? 0;
              const res = await api.closePropPosition(id);
              const realizedDelta = res.account.profit - prevProfit;
              setPropAccount(res.account);
              pushToast(
                realizedDelta >= 0
                  ? `Prop position closed (+$${realizedDelta.toFixed(0)})`
                  : `Prop position closed (-$${Math.abs(realizedDelta).toFixed(0)})`,
                {
                  tone:
                    realizedDelta > 0 ? 'profit' : realizedDelta < 0 ? 'stoploss' : 'info',
                  playSound: realizedDelta !== 0,
                }
              );
            }}
            onResetPropAccount={async () => {
              try {
                const res = await api.resetPropAccount();
                setPropAccount(res.account);
                pushToast('Prop challenge reset');
              } catch (err: any) {
                pushToast(err?.message || 'Resets are unavailable on this account', {
                  tone: 'stoploss',
                });
              }
            }}
            onQuickCreateAlert={async (sym, price) => {
              const res = await api.createAlert({
                symbol: sym,
                conditionType: 'PRICE_ABOVE',
                thresholdValue: Number((price * 1.005).toFixed(4)),
                channels: {
                  inApp: true,
                  email: false,
                  browserPush: false,
                  audio: true,
                  soundTone: 'auto',
                },
                cooldownMinutes: 15,
              });
              setAlerts((prev) => [res.alert, ...prev]);
              pushToast(`Audio & visual alert set for ${sym} above ${(price * 1.005).toFixed(4)}`);
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'portfolio' && (
          <PortfolioView
            user={user}
            portfolio={paperPortfolio}
            isDark={isDark}
            onCancelOrder={async (id) => {
              const res = await api.cancelPaperOrder(id);
              setPaperPortfolio(res.portfolio);
              pushToast('Pending paper order cancelled');
            }}
            onClosePaperPosition={handleClosePaperPosition}
            onResetPortfolio={async () => {
              const res = await api.resetPaperPortfolio();
              setPaperPortfolio(res.portfolio);
              pushToast('Paper portfolio reset to $100,000');
            }}
            onOpenSymbol={openAssetTerminal}
            onNavigate={navigate}
          />
        )}

        {route === 'alerts' && (
          <AlertsView
            user={user}
            alerts={alerts}
            notifications={notifications}
            onCreateAlert={async (payload) => {
              const res = await api.createAlert(payload);
              setAlerts((prev) => [res.alert, ...prev]);
              pushToast(`Alert created for ${payload.symbol}`);
            }}
            onToggleAlert={async (id, active) => {
              await api.toggleAlert(id, active);
              setAlerts((prev) =>
                prev.map((a) => (a.id === id ? { ...a, active } : a))
              );
            }}
            onDeleteAlert={async (id) => {
              await api.deleteAlert(id);
              setAlerts((prev) => prev.filter((a) => a.id !== id));
            }}
            onMarkAllRead={async () => {
              await api.markAllNotificationsRead();
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            }}
            onToggleAudioPref={async (enabled) => {
              if (!user) return;
              const res = await api.updatePreferences({
                notifications: {
                  ...user.preferences.notifications,
                  audio: enabled,
                },
              });
              setUser(res.user);
              if (enabled) {
                playAlertSound('profit');
                pushToast('Audio alert chimes enabled');
              } else {
                pushToast('Audio alert chimes muted');
              }
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'news' && (
          <NewsResearchView
            initialNews={news}
            calendar={calendar}
            onOpenAsset={openAssetTerminal}
          />
        )}

        {(route === 'community' || route === 'leaderboard') && (
          <CommunityView
            user={user}
            onOpenAsset={openAssetTerminal}
            onNavigate={navigate}
            onToast={pushToast}
          />
        )}

        {route === 'signup' && (
          <AuthView
            onAuthSuccess={async (nextUser, token) => {
              setAuthToken(token);
              setUser(nextUser);
              await loadUserWorkspace(nextUser);
              pushToast(`Welcome, ${nextUser.name}`);
              navigate('markets');
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'checkout' && (
          <CheckoutView
            propAccount={propAccount}
            selectedType={selectedPlanType}
            selectedSize={selectedPlanSize}
            payoutCycle={payoutCycle}
            splitUpgrade={splitUpgrade}
            onSelectType={setSelectedPlanType}
            onSelectSize={setSelectedPlanSize}
            onChangePayoutCycle={setPayoutCycle}
            onChangeSplitUpgrade={setSplitUpgrade}
            onCheckout={handlePropCheckout}
            onNavigate={navigate}
          />
        )}

        {route === 'dashboard' &&
          (!user ? (
            <AuthView
              onAuthSuccess={async (nextUser, token) => {
                setAuthToken(token);
                setUser(nextUser);
                await loadUserWorkspace(nextUser);
                navigate('dashboard');
              }}
              onNavigate={navigate}
            />
          ) : !propAccount?.paid ? (
            <CheckoutView
              propAccount={propAccount}
              selectedType={selectedPlanType}
              selectedSize={selectedPlanSize}
              payoutCycle={payoutCycle}
              splitUpgrade={splitUpgrade}
              onSelectType={setSelectedPlanType}
              onSelectSize={setSelectedPlanSize}
              onChangePayoutCycle={setPayoutCycle}
              onChangeSplitUpgrade={setSplitUpgrade}
              onCheckout={handlePropCheckout}
              onNavigate={navigate}
            />
          ) : (
            <PropDashboardView
              user={user}
              account={propAccount}
              quotes={quotes}
              onAdvance={async () => {
                try {
                  const res = await api.advancePropPhase();
                  setPropAccount(res.account);
                  pushToast('Advanced to next evaluation stage');
                } catch (err: any) {
                  pushToast(err?.message || 'Unable to advance phase yet', {
                    tone: 'stoploss',
                  });
                }
              }}
              onResetAccount={async () => {
                try {
                  const res = await api.resetPropAccount();
                  setPropAccount(res.account);
                  pushToast('Prop account reset');
                } catch (err: any) {
                  pushToast(err?.message || 'Resets are unavailable on this account', {
                    tone: 'stoploss',
                  });
                }
              }}
              onUpdatePayoutCycle={async (cycle) => {
                const res = await api.updatePropSettings(cycle);
                setPropAccount(res.account);
                pushToast(`Payout schedule updated to ${cycle}`);
              }}
              onNavigate={navigate}
            />
          ))}

        {route === 'payout' &&
          (!user ? (
            <AuthView
              onAuthSuccess={async (nextUser, token) => {
                setAuthToken(token);
                setUser(nextUser);
                await loadUserWorkspace(nextUser);
                navigate('payout');
              }}
              onNavigate={navigate}
            />
          ) : (
            <PayoutView
              account={propAccount}
              mt5Accounts={mt5Accounts}
              payouts={propPayouts}
              onRequestPropPayout={async (method, destination, amount) => {
                const res = await api.requestPropPayout({ method, destination, amount });
                setPropAccount(res.account);
                setPropPayouts(res.payouts);
                pushToast('Prop payout request submitted');
              }}
              onRequestMt5Payout={async (mt5AccountId, method, destination, amount) => {
                const res = await api.requestMt5Payout({
                  mt5AccountId,
                  method,
                  destination,
                  amount,
                });
                setMt5Accounts(res.mt5Accounts);
                setPropPayouts(res.payouts);
                pushToast(`MT5 payout of $${res.payout.amount.toLocaleString()} submitted`);
              }}
              onNavigate={navigate}
            />
          ))}

        {route === 'verify' && user && propAccount && (
          <VerifyView
            account={propAccount}
            onSubmitKyc={async (docName) => {
              const res = await api.submitPropKyc(docName);
              setPropAccount(res.account);
              pushToast('Verification submitted');
            }}
          />
        )}

        {route === 'affiliate' && <AffiliateView user={user} />}

        {route === 'broker' && (
          <BrokerSettingsView
            user={user}
            onMt5AccountsChange={setMt5Accounts}
            onNavigate={navigate}
            onToast={pushToast}
          />
        )}

        {route === 'settings' && (
          <SettingsView
            user={user}
            onSavePreferences={async (prefs: Partial<UserPreferences>) => {
              const res = await api.updatePreferences(prefs);
              setUser(res.user);
              if (prefs.theme) setThemePref(prefs.theme);
              pushToast('Preferences saved');
            }}
            onLogout={async () => {
              await api.logout();
              setAuthToken(null);
              setUser(null);
              await loadUserWorkspace(null);
              pushToast('Signed out');
              navigate('home');
            }}
            onOpenAsset={openAssetTerminal}
            onNavigate={navigate}
          />
        )}

        {route === 'legal' && <LegalView providerStatus={providerStatus} />}

        {route === 'ai' && <AiStudioView />}

        {route === 'admin' && (
          <AdminView user={user} onNavigate={navigate} onToast={pushToast} />
        )}
      </main>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => {
            const borderCls =
              t.tone === 'profit'
                ? 'border-[var(--ok)]/60'
                : t.tone === 'stoploss'
                  ? 'border-[var(--err)]/60'
                  : 'border-[var(--line)]';
            return (
              <div
                key={t.id}
                className={`flex items-start gap-2.5 rounded-xl border ${borderCls} bg-[var(--card)] px-4 py-3 text-xs font-semibold text-[var(--text)] shadow-lg`}
              >
                {t.tone === 'profit' ? (
                  <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" />
                ) : t.tone === 'stoploss' ? (
                  <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-[var(--err)]" />
                ) : (
                  <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
                )}
                <span>{t.text}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
