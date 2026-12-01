import { ExternalLink, Search, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ASSET_CATALOG } from '../../shared/assets';
import type {
  EconomicEvent,
  NewsArticle,
  NewsTradeSuggestion,
} from '../../shared/types';
import { api } from '../api/client';

interface NewsResearchViewProps {
  initialNews: NewsArticle[];
  calendar: EconomicEvent[];
  onOpenAsset: (symbol: string) => void;
}

const SAMPLE_HEADLINES = [
  'Hot US CPI inflation beats expectations',
  'Fed signals December interest rate cut',
  'OPEC announces deeper crude supply cut',
  'Bank of Japan signals rate hike to support Yen',
];

export function NewsResearchView({
  initialNews,
  calendar,
  onOpenAsset,
}: NewsResearchViewProps) {
  const [articles, setArticles] = useState<NewsArticle[]>(initialNews);
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [symbol, setSymbol] = useState('');
  const [loading, setLoading] = useState(false);

  // News-to-Pair Trade Suggestions
  const [suggestions, setSuggestions] = useState<NewsTradeSuggestion[]>([]);
  const [suggFilter, setSuggFilter] = useState('ALL');
  const [suggLoading, setSuggLoading] = useState(true);
  const [customHeadline, setCustomHeadline] = useState('');
  const [activeHeadlineBanner, setActiveHeadlineBanner] = useState<string | null>(null);

  const loadLiveSuggestions = (assetClass = suggFilter) => {
    setSuggLoading(true);
    setActiveHeadlineBanner(null);
    api
      .getNewsSuggestions(assetClass)
      .then((res) => setSuggestions(res.suggestions))
      .catch(() => {})
      .finally(() => setSuggLoading(false));
  };

  useEffect(() => {
    loadLiveSuggestions(suggFilter);
  }, [suggFilter]);

  useEffect(() => {
    setLoading(true);
    api
      .getNews({
        symbol: symbol || undefined,
        region,
        category,
        q: search || undefined,
      })
      .then((res) => setArticles(res.articles))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [symbol, region, category, search]);

  const handleAnalyzeHeadline = async (headlineText: string) => {
    const clean = headlineText.trim();
    if (!clean) return loadLiveSuggestions(suggFilter);
    setSuggLoading(true);
    try {
      const res = await api.analyzeNewsHeadline(clean);
      setSuggestions(res.suggestions);
      setActiveHeadlineBanner(res.headline);
    } finally {
      setSuggLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
          News, Pair Suggestions &amp; Economic Calendar
        </h1>
        <p className="mt-1 text-xs text-[var(--mute)]">
          Disclaimer: Market news, macro calendars, and algorithmic news-to-pair suggestions are strictly informational and educational — not financial advice.
        </p>
      </div>

      {/* Breaking News Pair Finder & Live Suggestions */}
      <section className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--brand)]" />
              <h2 className="font-display text-lg font-bold text-[var(--text)]">
                Which Pair to Trade on the News
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--mute)]">
              Automatically pairs live macro news and high-impact calendar releases with 1H EMA/RSI technical confirmation — or paste any breaking headline below.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              ['ALL', 'All Markets'],
              ['FOREX', 'Forex'],
              ['FUTURES', 'Futures'],
              ['COMMODITY', 'Metals/Oil'],
              ['CRYPTO', 'Crypto'],
              ['STOCK', 'Stocks'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSuggFilter(id)}
                className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold ${
                  suggFilter === id
                    ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                    : 'border-[var(--line)] bg-[var(--bg)] text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Breaking Headline Analyzer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAnalyzeHeadline(customHeadline);
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={customHeadline}
            onChange={(e) => setCustomHeadline(e.target.value)}
            placeholder="Paste any breaking news headline (e.g., 'Fed cuts 25bps', 'OPEC supply cut', 'Hot USD CPI')…"
            className="min-w-[240px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
          />
          <button
            type="submit"
            className="rr-gradient cursor-pointer rounded-lg px-4 py-2 text-xs font-bold text-white"
          >
            Suggest Best Pairs
          </button>
          {activeHeadlineBanner && (
            <button
              type="button"
              onClick={() => {
                setCustomHeadline('');
                loadLiveSuggestions(suggFilter);
              }}
              className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
            >
              Reset to Live Wire
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-[var(--mute)]">Try scenario:</span>
          {SAMPLE_HEADLINES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setCustomHeadline(sample);
                handleAnalyzeHeadline(sample);
              }}
              className="cursor-pointer rounded border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 font-medium text-[var(--text)] hover:border-[var(--brand)]"
            >
              {sample}
            </button>
          ))}
        </div>

        {activeHeadlineBanner && (
          <div className="rounded-lg border border-[var(--brand)]/40 bg-[var(--brand)]/10 px-3 py-2 text-xs text-[var(--text)]">
            Showing pair suggestions for breaking headline:{' '}
            <strong>“{activeHeadlineBanner}”</strong>
          </div>
        )}

        {suggLoading ? (
          <div className="grid gap-3 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
            ))}
          </div>
        ) : suggestions.length === 0 ? (
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-6 text-center text-xs text-[var(--mute)]">
            No matching pair setups for this filter. Switch to All Markets or enter a headline above.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((s) => {
              const isBuy = s.bias === 'BUY';
              const isSell = s.bias === 'SELL';
              return (
                <div
                  key={s.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-extrabold text-[var(--text)]">
                          {s.symbol}
                        </span>
                        <span className="text-[11px] text-[var(--mute)]">
                          {s.assetClass}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs font-bold ${
                            isBuy
                              ? 'border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]'
                              : isSell
                                ? 'border-[var(--err)]/40 bg-[var(--err)]/10 text-[var(--err)]'
                                : 'border-[var(--warn)]/40 bg-[var(--warn)]/10 text-[var(--warn)]'
                          }`}
                        >
                          {isBuy ? (
                            <TrendingUp className="h-3 w-3" />
                          ) : isSell ? (
                            <TrendingDown className="h-3 w-3" />
                          ) : null}
                          {s.bias}
                        </span>
                        <span className="font-mono tabular-nums text-xs font-bold text-[var(--text)]">
                          {s.confidence}%
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 line-clamp-2 text-xs font-semibold text-[var(--text)]">
                      {s.catalystTitle}
                    </p>

                    <ul className="mt-2 space-y-1 text-[11px] text-[var(--mute)]">
                      {s.reasons.map((r) => (
                        <li key={r}>· {r}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-3 border-t border-[var(--line)] pt-3">
                    <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                      <div>
                        <div className="text-[10px] text-[var(--mute)]">Ref Entry</div>
                        <div className="font-bold text-[var(--text)]">{s.entryPrice}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--mute)]">Stop</div>
                        <div className="font-bold text-[var(--err)]">{s.stopLoss}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--mute)]">Target ({s.riskReward})</div>
                        <div className="font-bold text-[var(--ok)]">{s.takeProfit}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenAsset(s.symbol)}
                      className="mt-3 w-full cursor-pointer rounded-lg border border-[var(--brand)] bg-[var(--card)] py-2 text-xs font-bold text-[var(--brand)] transition-colors hover:bg-[var(--brand)] hover:text-white"
                    >
                      Open {s.symbol} Chart &amp; Trade →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--mute)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter headlines…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] py-2 pr-3 pl-9 text-sm text-[var(--text)]"
          />
        </div>

        <select
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
        >
          <option value="">All Assets</option>
          {ASSET_CATALOG.map((a) => (
            <option key={a.symbol} value={a.symbol}>
              {a.symbol} — {a.name}
            </option>
          ))}
        </select>

        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {['ALL', 'US', 'EU', 'UK', 'APAC', 'GLOBAL'].map((r) => (
            <option key={r} value={r}>
              Region: {r}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {['ALL', 'Macro', 'Equities', 'Forex', 'Crypto', 'Commodities', 'Futures'].map(
            (c) => (
              <option key={c} value={c}>
                Category: {c}
              </option>
            )
          )}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* News List */}
        <div className="space-y-3 lg:col-span-7">
          {loading ? (
            <div className="h-40 animate-pulse rounded-xl bg-[var(--card)]" />
          ) : articles.length === 0 ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-8 text-center">
              <p className="font-semibold text-[var(--text)]">No matching articles</p>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Adjust region, category, or symbol filters to see market updates.
              </p>
            </div>
          ) : (
            articles.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
                  <span>
                    {item.source} · {item.region} · {item.category} ·{' '}
                    {new Date(item.publishedAt).toLocaleString()}
                  </span>
                  {item.sentiment && item.sentimentSource && (
                    <span className="font-semibold text-[var(--text)]">
                      {item.sentiment} ({item.sentimentSource})
                    </span>
                  )}
                </div>

                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-start gap-1.5 font-display text-base font-bold text-[var(--text)] hover:text-[var(--brand)]"
                >
                  <span>{item.title}</span>
                  <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0" />
                </a>
                <p className="mt-1.5 text-sm text-[var(--mute)]">{item.summary}</p>

                {item.symbols.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-3 text-xs font-mono font-semibold text-[var(--brand)]">
                    {item.symbols.map((s) => (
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
                )}
              </article>
            ))
          )}
        </div>

        {/* Full Economic Calendar */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-[var(--text)]">
            Global Economic Calendar
          </h2>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Upcoming macro releases across USD, EUR, GBP, and JPY sessions.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 font-semibold">Time</th>
                  <th className="py-2 font-semibold">Event</th>
                  <th className="py-2 font-semibold">Impact</th>
                  <th className="py-2 text-right font-semibold">Forecast / Prev</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {calendar.map((ev) => (
                  <tr key={ev.id} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 pr-2 font-mono text-[var(--mute)]">
                      {new Date(ev.scheduledAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-[var(--text)]">{ev.title}</div>
                      <div className="text-[11px] text-[var(--mute)]">
                        {ev.country} · {ev.currency}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 pr-2 font-bold ${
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
                      {ev.forecast} / {ev.previous}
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
