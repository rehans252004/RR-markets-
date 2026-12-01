import { Flag, Heart, MessageSquare, ShieldBan, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ASSET_CATALOG } from '../../shared/assets';
import type {
  AuthUser,
  CommunityComment,
  CommunityPost,
  Timeframe,
} from '../../shared/types';
import { api } from '../api/client';
import type { AppRoute } from '../components/TopNav';

interface CommunityViewProps {
  user: AuthUser | null;
  onOpenAsset: (symbol: string) => void;
  onNavigate: (route: AppRoute) => void;
  onToast: (msg: string) => void;
}

export function CommunityView({
  user,
  onOpenAsset,
  onNavigate,
  onToast,
}: CommunityViewProps) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [leaderboard, setLeaderboard] = useState<
    { name: string; region: string; returnPct: number; isPlatformTrader: boolean }[]
  >([]);
  const [symbolFilter, setSymbolFilter] = useState('');
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, CommunityComment[]>>({});
  const [commentDraft, setCommentDraft] = useState('');

  // Composer
  const [symbol, setSymbol] = useState('BTCUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('4h');
  const [bias, setBias] = useState<'Bullish' | 'Bearish' | 'Neutral'>('Bullish');
  const [title, setTitle] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [entryPrice, setEntryPrice] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');

  const loadFeed = async () => {
    try {
      const [feedRes, lbRes] = await Promise.all([
        api.getCommunityPosts(symbolFilter || undefined),
        api.getLeaderboard(),
      ]);
      setPosts(feedRes.posts);
      setLeaderboard(lbRes.leaderboard);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadFeed();
  }, [symbolFilter]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
            Community Ideas &amp; Paper Performance
          </h1>
          <p className="mt-1 text-xs text-[var(--mute)]">
            Community trade ideas and chart analyses are user opinions only — never verified financial advice. Report spam or misleading posts anytime.
          </p>
        </div>

        <select
          value={symbolFilter}
          onChange={(e) => setSymbolFilter(e.target.value)}
          className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
        >
          <option value="">All Instruments</option>
          {ASSET_CATALOG.map((a) => (
            <option key={a.symbol} value={a.symbol}>
              {a.symbol}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Feed & Composer */}
        <div className="space-y-5 lg:col-span-8">
          {user ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.createCommunityPost({
                    symbol,
                    timeframe,
                    bias,
                    title,
                    analysis,
                    entryPrice: entryPrice ? Number(entryPrice) : undefined,
                    targetPrice: targetPrice ? Number(targetPrice) : undefined,
                    stopPrice: stopPrice ? Number(stopPrice) : undefined,
                  });
                  setTitle('');
                  setAnalysis('');
                  setEntryPrice('');
                  setTargetPrice('');
                  setStopPrice('');
                  onToast('Trade idea published');
                  await loadFeed();
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Unable to post');
                }
              }}
              className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
            >
              <h2 className="font-display text-base font-bold text-[var(--text)]">
                Share Trade Idea / Chart Analysis
              </h2>
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold"
                >
                  {ASSET_CATALOG.map((a) => (
                    <option key={a.symbol} value={a.symbol}>
                      {a.symbol}
                    </option>
                  ))}
                </select>
                <select
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold"
                >
                  {(['15m', '1h', '4h', '1D', '1W'] as Timeframe[]).map((tf) => (
                    <option key={tf} value={tf}>
                      Timeframe: {tf}
                    </option>
                  ))}
                </select>
                <select
                  value={bias}
                  onChange={(e) => setBias(e.target.value as any)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold"
                >
                  <option value="Bullish">Bias: Bullish</option>
                  <option value="Bearish">Bias: Bearish</option>
                  <option value="Neutral">Bias: Neutral</option>
                </select>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Idea headline (e.g. BTCUSD 4h Breakout Structure)"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={analysis}
                onChange={(e) => setAnalysis(e.target.value)}
                placeholder="Outline your technical setup, invalidation, and risk parameters…"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm"
              />
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="number"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  placeholder="Entry (optional)"
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs"
                />
                <input
                  type="number"
                  step="any"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="Target (optional)"
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs"
                />
                <input
                  type="number"
                  step="any"
                  value={stopPrice}
                  onChange={(e) => setStopPrice(e.target.value)}
                  placeholder="Stop (optional)"
                  className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                className="rr-gradient cursor-pointer rounded-xl px-5 py-2 text-xs font-bold text-white"
              >
                Publish Idea
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 text-sm text-[var(--mute)]">
              <button
                type="button"
                onClick={() => onNavigate('signup')}
                className="cursor-pointer font-semibold text-[var(--brand)] hover:underline"
              >
                Sign in
              </button>{' '}
              as a verified trader to share trade ideas, comment, and follow authors.
            </div>
          )}

          {posts.length === 0 ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-8 text-center">
              <p className="font-semibold text-[var(--text)]">No trade ideas yet</p>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Be the first verified trader to post a chart analysis.
              </p>
            </div>
          ) : (
            posts.map((post) => (
              <article
                key={post.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
                  <div>
                    <span className="font-bold text-[var(--text)]">{post.authorName}</span>
                    {post.authorVerified && <span> · Verified</span>}
                    {post.authorPaperReturnPct !== null && (
                      <span>
                        {' '}
                        · Paper Return{' '}
                        <span
                          className={`font-mono font-semibold ${
                            post.authorPaperReturnPct >= 0
                              ? 'text-[var(--ok)]'
                              : 'text-[var(--err)]'
                          }`}
                        >
                          {post.authorPaperReturnPct >= 0 ? '+' : ''}
                          {post.authorPaperReturnPct.toFixed(2)}%
                        </span>
                      </span>
                    )}
                    <span> · {new Date(post.createdAt).toLocaleString()}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAsset(post.symbol)}
                      className="cursor-pointer font-mono font-bold text-[var(--brand)] hover:underline"
                    >
                      {post.symbol} · {post.timeframe}
                    </button>
                    <span
                      className={`font-bold ${
                        post.bias === 'Bullish'
                          ? 'text-[var(--ok)]'
                          : post.bias === 'Bearish'
                            ? 'text-[var(--err)]'
                            : 'text-[var(--mute)]'
                      }`}
                    >
                      {post.bias}
                    </span>
                  </div>
                </div>

                <h3 className="font-display mt-2 text-base font-bold text-[var(--text)]">
                  {post.title}
                </h3>
                <p className="mt-1 whitespace-pre-line text-sm text-[var(--mute)]">
                  {post.analysis}
                </p>

                {(post.entryPrice || post.targetPrice || post.stopPrice) && (
                  <div className="mt-3 flex flex-wrap gap-4 font-mono text-xs text-[var(--text)]">
                    {post.entryPrice && <span>Entry: {post.entryPrice}</span>}
                    {post.targetPrice && (
                      <span className="text-[var(--ok)]">Target: {post.targetPrice}</span>
                    )}
                    {post.stopPrice && (
                      <span className="text-[var(--err)]">Stop: {post.stopPrice}</span>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-xs">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return onNavigate('signup');
                        await api.togglePostReaction(post.id);
                        await loadFeed();
                      }}
                      className={`cursor-pointer inline-flex items-center gap-1 font-semibold ${
                        post.likedByMe ? 'text-[var(--brand)]' : 'text-[var(--mute)]'
                      }`}
                    >
                      <Heart className="h-3.5 w-3.5" /> {post.likesCount}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (openCommentsId === post.id) {
                          setOpenCommentsId(null);
                          return;
                        }
                        const res = await api.getPostComments(post.id);
                        setCommentsMap((prev) => ({ ...prev, [post.id]: res.comments }));
                        setOpenCommentsId(post.id);
                      }}
                      className="cursor-pointer inline-flex items-center gap-1 font-semibold text-[var(--mute)] hover:text-[var(--text)]"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> {post.commentsCount} Comments
                    </button>
                  </div>

                  {user && user.id !== post.userId && (
                    <div className="flex items-center gap-3 text-[var(--mute)]">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api.followUser(post.userId);
                          onToast(
                            res.following
                              ? `Following ${post.authorName}`
                              : `Unfollowed ${post.authorName}`
                          );
                        }}
                        className="cursor-pointer inline-flex items-center gap-1 hover:text-[var(--text)]"
                      >
                        <UserPlus className="h-3.5 w-3.5" /> Follow
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.blockUser(post.userId);
                          onToast(`Blocked ${post.authorName}`);
                          await loadFeed();
                        }}
                        className="cursor-pointer inline-flex items-center gap-1 hover:text-[var(--err)]"
                      >
                        <ShieldBan className="h-3.5 w-3.5" /> Block
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.reportContent(
                            'post',
                            post.id,
                            'Abuse or misleading financial claim'
                          );
                          onToast('Report logged for moderation review');
                        }}
                        className="cursor-pointer inline-flex items-center gap-1 hover:text-[var(--err)]"
                      >
                        <Flag className="h-3.5 w-3.5" /> Report
                      </button>
                    </div>
                  )}
                </div>

                {openCommentsId === post.id && (
                  <div className="mt-3 space-y-2 border-t border-[var(--line)] pt-3">
                    {(commentsMap[post.id] || []).map((c) => (
                      <div key={c.id} className="text-xs">
                        <span className="font-bold text-[var(--text)]">{c.authorName}: </span>
                        <span className="text-[var(--mute)]">{c.body}</span>
                      </div>
                    ))}
                    {user && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          placeholder="Add a comment…"
                          className="flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!commentDraft.trim()) return;
                            const res = await api.addPostComment(post.id, commentDraft);
                            setCommentsMap((prev) => ({
                              ...prev,
                              [post.id]: [...(prev[post.id] || []), res.comment],
                            }));
                            setCommentDraft('');
                            await loadFeed();
                          }}
                          className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {/* Transparent Paper Leaderboard Sidebar */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-5">
            <h2 className="font-display text-lg font-bold text-[var(--text)]">
              Transparent Leaderboard
            </h2>
            <p className="mt-1 text-xs text-[var(--mute)]">
              Verified paper-portfolio returns &amp; RR Markets monthly evaluation rankings.
            </p>
            <table className="mt-4 w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--mute)]">
                  <th className="py-2 font-semibold">#</th>
                  <th className="py-2 font-semibold">Trader</th>
                  <th className="py-2 font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">Return</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {leaderboard.map((r, idx) => (
                  <tr key={`${r.name}-${idx}`} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 font-mono text-[var(--mute)]">{idx + 1}</td>
                    <td className="py-2.5 font-semibold text-[var(--text)]">
                      {r.name}
                      {r.isPlatformTrader && (
                        <span className="ml-1 text-[10px] text-[var(--mute)]">(Paper)</span>
                      )}
                    </td>
                    <td className="py-2.5 font-mono text-[var(--mute)]">{r.region}</td>
                    <td
                      className={`py-2.5 text-right font-mono font-bold ${
                        r.returnPct >= 0 ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                      }`}
                    >
                      {r.returnPct >= 0 ? '+' : ''}
                      {r.returnPct.toFixed(1)}%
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
