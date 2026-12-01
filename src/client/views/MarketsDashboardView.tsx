import { Plus, Search, Sparkles, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ASSET_CATALOG } from '../../shared/assets';
import type {
  AssetClass,
  AuthUser,
  EconomicEvent,
  MarketQuote,
  MarketSessionInfo,
  NewsArticle,
  NewsTradeSuggestion,
  ProviderStatusInfo,
  Watchlist,
} from '../../shared/types';
import { api } from '../api/client';
import { Change24hLabel } from '../components/Change24hLabel';
import { PriceSparkline } from '../components/PriceSparkline';
import type { AppRoute } from '../components/TopNav';

interface MarketsDashboardViewProps {
  quotes: Record<string, MarketQuote>;
  sessions: MarketSessionInfo[];
  news: NewsArticle[];
  calendar: EconomicEvent[];
  providerStatus: ProviderStatusInfo | null;
  watchlists: Watchlist[];
  user: AuthUser | null;
  loading: boolean;
  onSelectSymbol: (symbol: string) => void;
  onCreateWatchlist: (name: string) => Promise<void>;
  onToggleWatchlistSymbol: (watchlistId: string, symbol: string) => Promise<void>;
  onDeleteWatchlist: (watchlistId: string) => Promise<void>;
  onToggleFavorite: (symbol: string) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const ASSET_CLASS_FILTERS: { id: 'ALL' | AssetClass; label: string }[] = [
  { id: 'ALL', label: 'All Assets' },
  { id: 'STOCK', label: 'Stocks' },
  { id: 'ETF', label: 'ETFs' },
  { id: 'FOREX', label: 'Forex' },
  { id: 'CRYPTO', label: 'Crypto' },
  { id: 'INDEX', label: 'Indices' },
  { id: 'COMMODITY', label: 'Commodities' },
  { id: 'FUTURES', label: 'Futures' },
];

export function MarketsDashboardView({
  quotes,
  sessions,
  news,
  calendar,
  providerStatus,
  watchlists,
  user,
  loading,
  onSelectSymbol,
  onCreateWatchlist,
  onToggleWatchlistSymbol,
  onDeleteWatchlist,
  onToggleFavorite,
  onNavigate,
}: MarketsDashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [assetFilter, setAssetFilter] = useState<'ALL' | AssetClass>('ALL');
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>('');
  const [newWatchlistName, setNewWatchlistName] = useState('');
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [newsIdeas, setNewsIdeas] = useState<NewsTradeSuggestion[]>([]);
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .getNewsSuggestions('ALL')
      .then((res) => setNewsIdeas(res.suggestions.slice(0, 3)))
      .catch(() => {});
    api
      .getSparklines()
      .then((res) => setSparklines(res.sparklines || {}))
      .catch(() => {});
  }, []);

  const allQuotes = useMemo(() => Object.values(quotes), [quotes]);

  const filteredQuotes = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return allQuotes.filter((item) => {
      if (assetFilter !== 'ALL' && item.assetClass !== assetFilter) return false;
      if (!q) return true;
      return (
        item.symbol.includes(q) ||
        item.name.toUpperCase().includes(q) ||
        item.exchange.toUpperCase().includes(q)
      );
    });
  }, [allQuotes, assetFilter, searchQuery]);

  const autocompleteMatches = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    if (!q) return [];
    return ASSET_CATALOG.filter(
      (a) => a.symbol.includes(q) || a.name.toUpperCase().includes(q)
    ).slice(0, 7);
  }, [searchQuery]);

  const topGainers = useMemo(
    () => [...allQuotes].sort((a, b) => b.changePercent - a.changePercent).slice(0, 5),
    [allQuotes]
  );
  const topLosers = useMemo(
    () => [...allQuotes].sort((a, b) => a.changePercent - b.changePercent).slice(0, 5),
    [allQuotes]
  );
  const mostActive = useMemo(
    () => [...allQuotes].sort((a, b) => b.volume - a.volume).slice(0, 5),
    [allQuotes]
  );
  const indicesAndFutures = useMemo(
    () =>
      allQuotes.filter(
        (q) => q.assetClass === 'INDEX' || q.assetClass === 'FUTURES'
      ),
    [allQuotes]
  );

  const currentWatchlist =
    watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0] || null;
  const favorites = new Set(user?.preferences.favorites || []);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Search Autocomplete */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
            Global Markets Overview
          </h1>
          <p className="mt-1 text-sm text-[var(--mute)]">
            {providerStatus?.mode === 'live'
              ? 'Live multi-asset feeds active via Coinbase WebSocket & global exchange feeds.'
              : providerStatus?.mode === 'hybrid'
                ? 'Live cryptocurrency & global market feeds active.'
                : 'Reference market data feed active — configure API keys for institutional low-latency streams.'}
          </p>
        </div>

        <div className="relative w-full lg:w-96">
          <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--mute)]" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setShowAutocomplete(true)}
            onBlur={() => setTimeout(() => setShowAutocomplete(false), 180)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowAutocomplete(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && autocompleteMatches[0]) {
                onSelectSymbol(autocompleteMatches[0].symbol);
              }
            }}
            placeholder="Search symbol or company (AAPL, BTCUSD, EURUSD, ES)…"
            aria-label="Search market symbols"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] py-2.5 pr-3 pl-9 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
          />

          {showAutocomplete && autocompleteMatches.length > 0 && (
            <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[var(--line)] bg-[var(--card)] p-1.5 shadow-lg">
              {autocompleteMatches.map((item) => {
                const q = quotes[item.symbol];
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    onMouseDown={() => onSelectSymbol(item.symbol)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--surface-alt)]"
                  >
                    <div className="min-w-0 truncate pr-2">
                      <span className="font-display font-bold text-[var(--text)]">
                        {item.symbol}
                      </span>
                      <span className="ml-2 text-xs text-[var(--mute)]">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-xs font-semibold text-[var(--text)]">
                        {q ? q.price.toFixed(q.decimals) : item.assetClass}
                      </span>
                      {q && <Change24hLabel changePercent={q.changePercent} />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Global Market Sessions */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {sessions.map((s) => (
          <div
            key={s.id}
            className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[var(--text)]">{s.name}</span>
              <span
                className={`text-[11px] font-bold ${
                  s.status === 'OPEN'
                    ? 'text-[var(--ok)]'
                    : s.status === 'CLOSED'
                      ? 'text-[var(--mute)]'
                      : 'text-[var(--warn)]'
                }`}
              >
                {s.status.replace('_', ' ')}
              </span>
            </div>
            <div className="mt-1.5 font-mono tabular-nums text-sm font-semibold text-[var(--text)]">
              {s.localTime}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[var(--mute)]">
              {s.sessionLabel} · {s.hoursLabel}
            </div>
          </div>
        ))}
      </section>

      {/* Indices & Futures Strip */}
      <section>
        <h2 className="font-display text-lg font-bold text-[var(--text)]">
          Major Indices &amp; Futures
        </h2>
        <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {indicesAndFutures.map((q) => (
              <button
                key={q.symbol}
                type="button"
                onClick={() => onSelectSymbol(q.symbol)}
                className="cursor-pointer rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 text-left transition-colors hover:border-[var(--brand)]"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--text)]">{q.symbol}</span>
                  <span className="text-[10px] text-[var(--mute)]">{q.assetClass}</span>
                </div>
                <div className="mt-1 font-mono tabular-nums text-sm font-bold text-[var(--text)]">
                  {q.price.toFixed(q.decimals)}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <Change24hLabel changePercent={q.changePercent} />
                  <PriceSparkline
                    symbol={q.symbol}
                    data={sparklines[q.symbol]}
                    currentPrice={q.price}
                    changePercent={q.changePercent}
                    width={54}
                    height={20}
                  />
                </div>
              </button>
          ))}
        </div>
      </section>

      {/* Main Grid: Asset Table + Watchlists */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 cols: Full Market Screener Table */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-1.5">
            {ASSET_CLASS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAssetFilter(f.id)}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  assetFilter === f.id
                    ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                    : 'border-[var(--line)] bg-[var(--card)] text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--card)]">
            {loading && allQuotes.length === 0 ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-10 animate-pulse rounded-lg bg-[var(--surface-alt)]"
                  />
                ))}
              </div>
            ) : filteredQuotes.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-semibold text-[var(--text)]">No matching instruments</p>
                <p className="mt-1 text-xs text-[var(--mute)]">
                  Clear your search filter or pick another asset class.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-xs text-[var(--mute)]">
                    <th className="py-3 pl-4 pr-2 font-semibold">Asset</th>
                    <th className="py-3 px-2 text-right font-semibold">Price</th>
                    <th className="py-3 px-2 text-right font-semibold">Bid / Ask</th>
                    <th className="py-3 px-2 text-right font-semibold">24h %</th>
                    <th className="py-3 px-2 text-center font-semibold">24h Trend</th>
                    <th className="py-3 px-2 text-right font-semibold">Volume</th>
                    <th className="py-3 px-2 font-semibold">Session &amp; Feed</th>
                    <th className="py-3 pr-4 text-right font-semibold">Watch</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {filteredQuotes.map((q) => {
                    const isFav = favorites.has(q.symbol);
                    return (
                      <tr
                        key={q.symbol}
                        className="border-b border-[var(--line)] last:border-none hover:bg-[var(--surface-alt)]/60"
                      >
                        <td className="py-3 pl-4 pr-2">
                          <button
                            type="button"
                            onClick={() => onSelectSymbol(q.symbol)}
                            className="cursor-pointer text-left"
                          >
                            <div className="font-display font-bold text-[var(--text)] hover:text-[var(--brand)]">
                              {q.symbol}
                            </div>
                            <div className="text-xs text-[var(--mute)]">
                              {q.name} · {q.assetClass}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-2 text-right font-mono font-bold text-[var(--text)]">
                          {q.price.toFixed(q.decimals)}
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-xs text-[var(--mute)]">
                          {q.bid.toFixed(q.decimals)} / {q.ask.toFixed(q.decimals)}
                        </td>
                        <td className="py-3 px-2 text-right">
                          <Change24hLabel changePercent={q.changePercent} size="sm" />
                        </td>
                        <td className="py-3 px-2 text-center">
                          <PriceSparkline
                            symbol={q.symbol}
                            data={sparklines[q.symbol]}
                            currentPrice={q.price}
                            changePercent={q.changePercent}
                            width={92}
                            height={26}
                          />
                        </td>
                        <td className="py-3 px-2 text-right font-mono text-xs text-[var(--mute)]">
                          {q.volume.toLocaleString()}
                        </td>
                        <td className="py-3 px-2 text-xs text-[var(--mute)]">
                          <span
                            className={
                              q.marketStatus === 'OPEN'
                                ? 'font-semibold text-[var(--ok)]'
                                : 'font-semibold text-[var(--warn)]'
                            }
                          >
                            {q.marketStatus}
                          </span>
                          {' · '}
                          <span>{q.dataQuality}</span>
                        </td>
                        <td className="py-3 pr-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {user && (
                              <button
                                type="button"
                                title="Toggle Favorite"
                                onClick={() => onToggleFavorite(q.symbol)}
                                className="cursor-pointer rounded p-1.5 hover:bg-[var(--bg)]"
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    isFav
                                      ? 'fill-[var(--warn)] text-[var(--warn)]'
                                      : 'text-[var(--mute)]'
                                  }`}
                                />
                              </button>
                            )}
                            {currentWatchlist && (
                              <button
                                type="button"
                                title="Add/Remove from active watchlist"
                                onClick={() =>
                                  onToggleWatchlistSymbol(currentWatchlist.id, q.symbol)
                                }
                                className="cursor-pointer rounded border border-[var(--line)] px-2 py-1 text-xs font-semibold text-[var(--text)] hover:border-[var(--brand)]"
                              >
                                {currentWatchlist.symbols.includes(q.symbol) ? '−' : '+'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right 4 cols: Watchlists + Movers */}
        <div className="space-y-4 lg:col-span-4">
          {/* Watchlists Panel */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Watchlists
              </h2>
              {!user && (
                <button
                  type="button"
                  onClick={() => onNavigate('signup')}
                  className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
                >
                  Sign in to save
                </button>
              )}
            </div>

            {user ? (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {watchlists.map((wl) => (
                    <button
                      key={wl.id}
                      type="button"
                      onClick={() => setActiveWatchlistId(wl.id)}
                      className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        currentWatchlist?.id === wl.id
                          ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                          : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                      }`}
                    >
                      {wl.name}
                    </button>
                  ))}
                </div>

                {currentWatchlist && (
                  <div className="mt-3 space-y-2">
                    {currentWatchlist.symbols.length === 0 ? (
                      <p className="text-xs text-[var(--mute)]">
                        Empty watchlist. Click “+” on any asset row to add it here.
                      </p>
                    ) : (
                      currentWatchlist.symbols.map((sym) => {
                        const q = quotes[sym];
                        return (
                          <div
                            key={sym}
                            className="flex items-center justify-between border-b border-[var(--line)] pb-2 last:border-none"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectSymbol(sym)}
                              className="cursor-pointer text-left font-display text-sm font-bold text-[var(--text)] hover:text-[var(--brand)]"
                            >
                              {sym}
                            </button>
                            <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                              {q && (
                                <PriceSparkline
                                  symbol={sym}
                                  data={sparklines[sym]}
                                  currentPrice={q.price}
                                  changePercent={q.changePercent}
                                  width={48}
                                  height={18}
                                />
                              )}
                              <span>{q ? q.price.toFixed(q.decimals) : '—'}</span>
                              <Change24hLabel changePercent={q?.changePercent} />
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleWatchlistSymbol(currentWatchlist.id, sym)
                                }
                                className="cursor-pointer text-[var(--mute)] hover:text-[var(--err)]"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}

                    <div className="flex items-center justify-between pt-2">
                      <div className="flex flex-1 gap-1.5">
                        <input
                          type="text"
                          value={newWatchlistName}
                          onChange={(e) => setNewWatchlistName(e.target.value)}
                          placeholder="New watchlist name"
                          className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!newWatchlistName.trim()) return;
                            await onCreateWatchlist(newWatchlistName.trim());
                            setNewWatchlistName('');
                          }}
                          className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {!currentWatchlist.isDefault && (
                        <button
                          type="button"
                          onClick={() => onDeleteWatchlist(currentWatchlist.id)}
                          title="Delete Watchlist"
                          className="ml-2 cursor-pointer text-[var(--mute)] hover:text-[var(--err)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-2 text-xs text-[var(--mute)]">
                Create an account to build custom multi-asset watchlists, save chart layouts, and manage price/indicator alerts.
              </p>
            )}
          </div>

          {/* Gainers / Losers / Active */}
          {[
            ['Top Gainers', topGainers],
            ['Top Losers', topLosers],
            ['Most Active', mostActive],
          ].map(([title, list]) => (
            <div
              key={title as string}
              className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4"
            >
              <h3 className="font-display text-sm font-bold text-[var(--text)]">
                {title as string}
              </h3>
              <div className="mt-2.5 space-y-2">
                {(list as MarketQuote[]).map((q) => (
                    <button
                      key={q.symbol}
                      type="button"
                      onClick={() => onSelectSymbol(q.symbol)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 text-xs hover:text-[var(--brand)]"
                    >
                      <span className="font-semibold text-[var(--text)]">{q.symbol}</span>
                      <PriceSparkline
                        symbol={q.symbol}
                        data={sparklines[q.symbol]}
                        currentPrice={q.price}
                        changePercent={q.changePercent}
                        width={52}
                        height={18}
                      />
                      <span className="flex-1 text-right font-mono tabular-nums text-[var(--mute)]">
                        {q.price.toFixed(q.decimals)}
                      </span>
                      <Change24hLabel changePercent={q.changePercent} />
                    </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* News-Driven Trade Ideas Strip */}
      {newsIdeas.length > 0 && (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--brand)]" />
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Pairs to Watch From Current News &amp; Calendar
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              Open Breaking News Pair Finder →
            </button>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {newsIdeas.map((idea) => (
              <div
                key={idea.id}
                className="flex flex-col justify-between rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-extrabold text-[var(--text)]">
                      {idea.symbol}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        idea.bias === 'BUY'
                          ? 'text-[var(--ok)]'
                          : idea.bias === 'SELL'
                            ? 'text-[var(--err)]'
                            : 'text-[var(--warn)]'
                      }`}
                    >
                      {idea.bias} · {idea.confidence}%
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--mute)]">
                    {idea.catalystTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSymbol(idea.symbol)}
                  className="mt-3 cursor-pointer text-left text-xs font-semibold text-[var(--brand)] hover:underline"
                >
                  Open {idea.symbol} Terminal ({idea.entryPrice}) →
                </button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-[var(--mute)]">
            Informational screening only — not financial advice.
          </p>
        </section>
      )}

      {/* News & Economic Calendar Bottom Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              Market News Wire
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              All news &amp; filters →
            </button>
          </div>
          <div className="mt-3 divide-y divide-[var(--line)]">
            {news.slice(0, 4).map((a) => (
              <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                <div className="text-xs text-[var(--mute)]">
                  {a.source} · {a.category} · {new Date(a.publishedAt).toLocaleTimeString()}
                </div>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-sm font-semibold text-[var(--text)] hover:text-[var(--brand)]"
                >
                  {a.title}
                </a>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              Economic Calendar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="cursor-pointer text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              Full calendar →
            </button>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 font-semibold">Event</th>
                  <th className="py-2 font-semibold">CCY</th>
                  <th className="py-2 font-semibold">Impact</th>
                  <th className="py-2 text-right font-semibold">Forecast</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {calendar.slice(0, 5).map((ev) => (
                  <tr key={ev.id} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 pr-2 font-medium text-[var(--text)]">{ev.title}</td>
                    <td className="py-2.5 pr-2 font-mono text-[var(--mute)]">{ev.currency}</td>
                    <td
                      className={`py-2.5 pr-2 font-semibold ${
                        ev.impact === 'High'
                          ? 'text-[var(--err)]'
                          : ev.impact === 'Medium'
                            ? 'text-[var(--warn)]'
                            : 'text-[var(--mute)]'
                      }`}
                    >
                      {ev.impact}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[var(--text)]">
                      {ev.forecast}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
