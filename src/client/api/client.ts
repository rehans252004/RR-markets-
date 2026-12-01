import type {
  AlertConditionType,
  AlertRule,
  AlertSoundTone,
  AssetDefinition,
  AuditLogEntry,
  AuthUser,
  BrokerConnection,
  BrokerOrderPreview,
  ChartLayout,
  CommunityComment,
  CommunityPost,
  EconomicEvent,
  HistoricalDataResult,
  MarketQuote,
  MarketSessionInfo,
  Mt5AccountMode,
  Mt5AccountRecord,
  NewsArticle,
  NewsTradeSuggestion,
  NotificationItem,
  PaperPortfolioSummary,
  PropAccountState,
  PropPayoutCycle,
  PropPayoutRecord,
  PropPlanType,
  ProviderStatusInfo,
  Timeframe,
  UserPreferences,
  Watchlist,
} from '../../shared/types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Markets
  getMarketOverview: () =>
    request<{
      quotes: MarketQuote[];
      indicesAndFutures: MarketQuote[];
      topGainers: MarketQuote[];
      topLosers: MarketQuote[];
      mostActive: MarketQuote[];
      trending: MarketQuote[];
      sessions: MarketSessionInfo[];
      providerStatus: ProviderStatusInfo;
    }>('/api/markets/overview'),

  searchMarkets: (q: string, assetClass = 'ALL') =>
    request<{ results: { asset: AssetDefinition; quote: MarketQuote | null }[] }>(
      `/api/markets/search?q=${encodeURIComponent(q)}&assetClass=${encodeURIComponent(
        assetClass
      )}`
    ),

  getQuote: (symbol: string) =>
    request<{ asset: AssetDefinition; quote: MarketQuote }>(
      `/api/markets/quote/${encodeURIComponent(symbol)}`
    ),

  getHistory: (symbol: string, timeframe: Timeframe, limit = 160) =>
    request<HistoricalDataResult>(
      `/api/markets/history/${encodeURIComponent(
        symbol
      )}?timeframe=${encodeURIComponent(timeframe)}&limit=${limit}`
    ),

  getSparklines: () =>
    request<{ sparklines: Record<string, number[]> }>('/api/markets/sparklines'),

  getNews: (params?: {
    symbol?: string;
    region?: string;
    category?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.symbol) qs.set('symbol', params.symbol);
    if (params?.region) qs.set('region', params.region);
    if (params?.category) qs.set('category', params.category);
    if (params?.q) qs.set('q', params.q);
    return request<{ articles: NewsArticle[]; disclaimer: string }>(
      `/api/markets/news?${qs.toString()}`
    );
  },

  getCalendar: () =>
    request<{ events: EconomicEvent[] }>('/api/markets/calendar'),

  getCatalog: () =>
    request<{ assets: AssetDefinition[] }>('/api/markets/catalog'),

  getNewsSuggestions: (assetClass = 'ALL') =>
    request<{
      suggestions: NewsTradeSuggestion[];
      updatedAt: string;
      disclaimer: string;
    }>(`/api/markets/suggestions?assetClass=${encodeURIComponent(assetClass)}`),

  analyzeNewsHeadline: (headline: string) =>
    request<{
      headline: string;
      suggestions: NewsTradeSuggestion[];
      disclaimer: string;
    }>('/api/markets/analyze-news', {
      method: 'POST',
      body: JSON.stringify({ headline }),
    }),

  // Auth
  register: (payload: {
    name: string;
    email: string;
    country: string;
    password: string;
  }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser | null }>('/api/auth/me'),

  updatePreferences: (prefs: Partial<UserPreferences>) =>
    request<{ user: AuthUser }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    }),

  getMyStoredData: () =>
    request<{
      storage: {
        engine: string;
        location: string;
        browserCache: string;
        security: string;
      };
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
    }>('/api/auth/my-data'),

  // Workspace
  getWatchlists: () =>
    request<{ watchlists: Watchlist[] }>('/api/workspace/watchlists'),

  createWatchlist: (name: string, symbols: string[]) =>
    request<{ watchlist: Watchlist }>('/api/workspace/watchlists', {
      method: 'POST',
      body: JSON.stringify({ name, symbols }),
    }),

  updateWatchlist: (id: string, payload: { name?: string; symbols?: string[] }) =>
    request<{ watchlist: Watchlist }>(`/api/workspace/watchlists/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteWatchlist: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/watchlists/${id}`, {
      method: 'DELETE',
    }),

  getLayouts: () =>
    request<{ layouts: ChartLayout[] }>('/api/workspace/layouts'),

  saveLayout: (payload: Omit<ChartLayout, 'id' | 'updatedAt'>) =>
    request<{ layout: ChartLayout }>('/api/workspace/layouts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteLayout: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/layouts/${id}`, {
      method: 'DELETE',
    }),

  getAlertsAndNotifications: () =>
    request<{ alerts: AlertRule[]; notifications: NotificationItem[] }>(
      '/api/workspace/alerts'
    ),

  createAlert: (payload: {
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
  }) =>
    request<{ alert: AlertRule }>('/api/workspace/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleAlert: (id: string, active: boolean) =>
    request<{ ok: boolean }>(`/api/workspace/alerts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),

  deleteAlert: (id: string) =>
    request<{ ok: boolean }>(`/api/workspace/alerts/${id}`, {
      method: 'DELETE',
    }),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/api/workspace/notifications/read-all', {
      method: 'POST',
    }),

  // Paper Trading
  getPaperPortfolio: () =>
    request<{ portfolio: PaperPortfolioSummary }>('/api/paper/portfolio'),

  placePaperOrder: (payload: {
    symbol: string;
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT';
    quantity: number;
    limitPrice?: number;
  }) =>
    request<{
      status: string;
      orderId: string;
      filledPrice?: number;
      fee?: number;
      portfolio: PaperPortfolioSummary;
    }>('/api/paper/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelPaperOrder: (id: string) =>
    request<{ portfolio: PaperPortfolioSummary }>(`/api/paper/orders/${id}`, {
      method: 'DELETE',
    }),

  resetPaperPortfolio: () =>
    request<{ portfolio: PaperPortfolioSummary }>('/api/paper/reset', {
      method: 'POST',
    }),

  // Prop Firm
  getPropAccount: () =>
    request<{ account: PropAccountState; payouts: PropPayoutRecord[] }>(
      '/api/prop/account'
    ),

  getCheckoutConfig: () =>
    request<{ stripeConfigured: boolean }>('/api/prop/checkout-config'),

  checkoutPropChallenge: (payload: {
    planType: PropPlanType;
    planSize: number;
    couponCode?: string;
    payoutCycle?: PropPayoutCycle;
    splitUpgrade?: boolean;
  }) =>
    request<{
      mode: 'stripe' | 'direct';
      checkoutUrl?: string;
      sessionId?: string;
      orderId?: string;
      account?: PropAccountState;
    }>('/api/prop/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyStripeCheckout: (sessionId: string) =>
    request<{ verified: boolean; account: PropAccountState }>(
      '/api/prop/checkout/verify',
      {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      }
    ),

  updatePropSettings: (payoutCycle: PropPayoutCycle) =>
    request<{ account: PropAccountState }>('/api/prop/settings', {
      method: 'PATCH',
      body: JSON.stringify({ payoutCycle }),
    }),

  openPropPosition: (payload: {
    symbol: string;
    direction: 1 | -1;
    lots: number;
  }) =>
    request<{ account: PropAccountState }>('/api/prop/positions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  closePropPosition: (id: string) =>
    request<{ account: PropAccountState }>(`/api/prop/positions/${id}/close`, {
      method: 'POST',
    }),

  advancePropPhase: () =>
    request<{ account: PropAccountState }>('/api/prop/advance', {
      method: 'POST',
    }),

  resetPropAccount: () =>
    request<{ account: PropAccountState }>('/api/prop/reset', {
      method: 'POST',
    }),

  requestPropPayout: (payload: { method: string; destination: string; amount?: number }) =>
    request<{ account: PropAccountState; payouts: PropPayoutRecord[] }>(
      '/api/prop/payout',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  submitPropKyc: (docName: string) =>
    request<{ account: PropAccountState }>('/api/prop/kyc', {
      method: 'POST',
      body: JSON.stringify({ docName }),
    }),

  verifyAdminPasscode: (passcode: string) =>
    request<{ ok: boolean }>('/api/prop/admin/verify-passcode', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  getAdminOverview: () =>
    request<{
      tradersCount: number;
      challengeRevenue: number;
      paidOut: number;
      pendingPayoutsTotal: number;
      kycRequired: boolean;
      canManage: boolean;
      pendingKyc: {
        user_id: string;
        name: string;
        email: string;
        kyc_doc_name: string;
      }[];
      recentPayouts: (PropPayoutRecord & {
        userName?: string;
        userEmail?: string;
      })[];
      launchChecklist: {
        persistentEncryptionKey: boolean;
        stripeConfigured: boolean;
        stripeWebhookConfigured: boolean;
        adminPasscodeConfigured: boolean;
        liveMarketFeedsActive: boolean;
        smtpConfigured: boolean;
      } | null;
    }>('/api/prop/admin/overview'),

  processAdminPayout: (
    id: string,
    status: 'Processing' | 'Paid' | 'Rejected',
    txRef?: string
  ) =>
    request<{ ok: boolean }>(`/api/prop/admin/payouts/${encodeURIComponent(id)}`, {
      method: 'POST',
      body: JSON.stringify({ status, txRef }),
    }),

  updateAdminSettings: (kycRequired: boolean) =>
    request<{ kycRequired: boolean }>('/api/prop/admin/settings', {
      method: 'POST',
      body: JSON.stringify({ kycRequired }),
    }),

  reviewKyc: (userId: string, decision: 'approved' | 'rejected') =>
    request<{ ok: boolean }>(`/api/prop/admin/kyc/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),

  // Broker Architecture
  getBrokerStatus: () =>
    request<{
      tradingEnabled: boolean;
      supportedBrokers: {
        provider: 'alpaca' | 'ibkr' | 'tradier';
        name: string;
        oauthSupported: boolean;
        defaultScopes: string[];
        oauthConfigured: boolean;
        description: string;
      }[];
      connections: BrokerConnection[];
      auditLogs: AuditLogEntry[];
    }>('/api/broker/status'),

  connectBroker: (provider: 'alpaca' | 'ibkr' | 'tradier', authorizeReadOnlySandbox = false) =>
    request<{
      mode: string;
      authorizeUrl?: string;
      connection?: BrokerConnection;
    }>('/api/broker/connect', {
      method: 'POST',
      body: JSON.stringify({ provider, authorizeReadOnlySandbox }),
    }),

  disconnectBroker: (provider: string) =>
    request<{ connections: BrokerConnection[] }>('/api/broker/disconnect', {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),

  previewBrokerOrder: (payload: {
    provider: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    orderType: 'MARKET' | 'LIMIT';
    quantity: number;
  }) =>
    request<{ preview: BrokerOrderPreview }>('/api/broker/preview-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // MT5 Worldwide Bridge & Company Demo Server
  getMt5Accounts: () =>
    request<{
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
    }>('/api/mt5/accounts'),

  connectMt5Account: (payload: {
    accountMode: Mt5AccountMode;
    loginId?: string;
    serverName?: string;
    brokerCompany?: string;
    currency?: string;
    leverage?: number;
    initialBalance?: number;
    bridgeToken?: string;
    metaApiAccountId?: string;
  }) =>
    request<{ account: Mt5AccountRecord; eaBridgeKey: string; syncMessage?: string }>(
      '/api/mt5/connect',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  rotateMt5Key: (id: string) =>
    request<{ eaBridgeKey: string }>(`/api/mt5/rotate-key/${encodeURIComponent(id)}`, {
      method: 'POST',
    }),

  disconnectMt5Account: (id: string) =>
    request<{ accounts: Mt5AccountRecord[] }>(
      `/api/mt5/accounts/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  syncMt5Account: (id: string) =>
    request<{ account: Mt5AccountRecord; syncedLive: boolean; message: string }>(
      `/api/mt5/accounts/${encodeURIComponent(id)}/sync`,
      { method: 'POST' }
    ),

  requestMt5Payout: (payload: {
    mt5AccountId: string;
    amount?: number;
    method: string;
    destination: string;
  }) =>
    request<{
      mt5Accounts: Mt5AccountRecord[];
      payouts: PropPayoutRecord[];
      payout: PropPayoutRecord;
    }>('/api/mt5/payout', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchMt5EaScript: async (id: string): Promise<string> => {
    const headers = new Headers();
    if (inMemoryAuthToken) {
      headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
    }
    const res = await fetch(`/api/mt5/ea-script/${encodeURIComponent(id)}`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to generate MQL5 bridge script.');
    return res.text();
  },

  // Community
  getCommunityPosts: (symbol?: string) =>
    request<{ posts: CommunityPost[]; disclaimer: string }>(
      `/api/community/posts${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`
    ),

  createCommunityPost: (payload: {
    symbol: string;
    timeframe: Timeframe;
    bias: 'Bullish' | 'Bearish' | 'Neutral';
    title: string;
    analysis: string;
    entryPrice?: number;
    targetPrice?: number;
    stopPrice?: number;
  }) =>
    request<{ id: string }>('/api/community/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPostComments: (postId: string) =>
    request<{ comments: CommunityComment[] }>(
      `/api/community/posts/${postId}/comments`
    ),

  addPostComment: (postId: string, body: string) =>
    request<{ comment: CommunityComment }>(
      `/api/community/posts/${postId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ body }),
      }
    ),

  togglePostReaction: (postId: string) =>
    request<{ liked: boolean; likesCount: number }>(
      `/api/community/posts/${postId}/react`,
      { method: 'POST' }
    ),

  followUser: (userId: string) =>
    request<{ following: boolean }>('/api/community/follow', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  blockUser: (userId: string) =>
    request<{ blocked: boolean }>('/api/community/block', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  reportContent: (targetType: string, targetId: string, reason: string) =>
    request<{ id: string }>('/api/community/report', {
      method: 'POST',
      body: JSON.stringify({ targetType, targetId, reason }),
    }),

  getLeaderboard: () =>
    request<{
      leaderboard: {
        name: string;
        region: string;
        returnPct: number;
        isPlatformTrader: boolean;
        userId?: string;
      }[];
    }>('/api/community/leaderboard'),

  // Gemini AI Workspace
  getAiCatalog: () =>
    request<{
      configured: boolean;
      models: { id: string; label: string; tier: string; bestFor: string }[];
      roles: { id: string; label: string; systemInstruction: string }[];
      voices: string[];
      liveModel: string;
      videoModel: string;
    }>('/api/ai/catalog'),

  streamAiChat: async (
    payload: {
      model: string;
      roleId: string;
      customSystemInstruction?: string;
      messages: { role: 'user' | 'model'; text: string }[];
    },
    onDelta: (delta: string) => void,
    onMeta?: (meta: { model?: string; fallbackFrom?: string }) => void
  ): Promise<void> => {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (inMemoryAuthToken) {
      headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
    }
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !res.body || contentType.includes('application/json')) {
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;
      throw new Error(data?.error || `AI chat request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        let parsed: {
          delta?: string;
          error?: string;
          done?: boolean;
          meta?: { model?: string; fallbackFrom?: string };
        };
        try {
          parsed = JSON.parse(jsonStr);
        } catch {
          continue;
        }
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.meta && onMeta) {
          onMeta(parsed.meta);
        }
        if (parsed.delta) {
          onDelta(parsed.delta);
        }
      }
    }
  },

  animateImageToVideo: (payload: {
    imageBase64: string;
    mimeType: string;
    prompt: string;
    aspectRatio: '16:9' | '9:16';
  }) =>
    request<{
      model: string;
      aspectRatio: '16:9' | '9:16';
      mimeType: string;
      dataBase64: string | null;
      uri: string | null;
    }>('/api/ai/animate-video', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
