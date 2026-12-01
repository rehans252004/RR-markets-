export type AssetClass =
  | 'STOCK'
  | 'ETF'
  | 'FOREX'
  | 'CRYPTO'
  | 'INDEX'
  | 'COMMODITY'
  | 'FUTURES';

export type DataQuality = 'REALTIME' | 'DELAYED' | 'SIMULATED';

export type MarketStatus = 'OPEN' | 'CLOSED' | 'PRE_MARKET' | 'AFTER_HOURS';

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1D' | '1W' | 'MAX';

export type ChartType = 'candlestick' | 'line' | 'area' | 'bar';

export interface AssetDefinition {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  region: 'US' | 'EU' | 'UK' | 'APAC' | 'GLOBAL';
  currency: string;
  decimals: number;
  tickSize: number;
  contractMultiplier: number;
  lotLabel: 'Shares' | 'Lots' | 'Contracts' | 'Units';
  basePrice: number;
  volatility: number;
  providerSymbols?: {
    twelveData?: string;
    finnhub?: string;
    coinbase?: string;
    yahoo?: string;
    alphaVantage?: string;
  };
}

export interface MarketQuote {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  region: string;
  currency: string;
  price: number;
  bid: number;
  ask: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  change: number;
  changePercent: number;
  marketStatus: MarketStatus;
  tradingSession: string;
  dataQuality: DataQuality;
  provider: string;
  updatedAt: string;
  decimals: number;
}

export interface OHLCVCandle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HistoricalDataResult {
  symbol: string;
  timeframe: Timeframe;
  candles: OHLCVCandle[];
  dataQuality: DataQuality;
  provider: string;
  attribution: string;
  unavailableReason?: string;
}

export interface MarketSessionInfo {
  id: string;
  name: string;
  region: string;
  timezone: string;
  status: MarketStatus;
  sessionLabel: string;
  localTime: string;
  hoursLabel: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  symbols: string[];
  region: 'US' | 'EU' | 'UK' | 'APAC' | 'GLOBAL';
  category: 'Macro' | 'Equities' | 'Forex' | 'Crypto' | 'Commodities' | 'Futures';
  sentiment?: 'Bullish' | 'Bearish' | 'Neutral';
  sentimentSource?: string;
}

export interface EconomicEvent {
  id: string;
  title: string;
  country: string;
  currency: string;
  impact: 'High' | 'Medium' | 'Low';
  scheduledAt: string;
  forecast: string;
  previous: string;
  actual?: string;
}

export interface UserPreferences {
  theme: 'light' | 'dark' | 'system';
  timezone: string;
  currency: 'USD' | 'EUR' | 'GBP' | 'INR' | 'AED';
  notifications: {
    inApp: boolean;
    email: boolean;
    browserPush: boolean;
    audio: boolean;
  };
  recentlyViewed: string[];
  favorites: string[];
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  country: string;
  role: 'trader' | 'admin';
  isVerifiedTrader: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
  isDefault: boolean;
  updatedAt: string;
}

export interface ChartDrawing {
  id: string;
  type: 'horizontal' | 'trendline';
  price1: number;
  time1?: number;
  price2?: number;
  time2?: number;
  label?: string;
  color?: string;
}

export interface ChartIndicatorConfig {
  volume: boolean;
  sma20: boolean;
  sma50: boolean;
  ema9: boolean;
  ema21: boolean;
  bollinger: boolean;
  vwap: boolean;
  rsi: boolean;
  macd: boolean;
  supportResistance: boolean;
}

export interface ChartLayout {
  id: string;
  name: string;
  symbol: string;
  timeframe: Timeframe;
  chartType: ChartType;
  indicators: ChartIndicatorConfig;
  drawings: ChartDrawing[];
  compareSymbol: string | null;
  updatedAt: string;
}

export type AlertConditionType =
  | 'PRICE_ABOVE'
  | 'PRICE_BELOW'
  | 'PCT_CHANGE_ABOVE'
  | 'PCT_CHANGE_BELOW'
  | 'VOLUME_SPIKE'
  | 'RSI_OVERBOUGHT'
  | 'RSI_OVERSOLD'
  | 'EMA_CROSS_ABOVE'
  | 'MARKET_OPEN'
  | 'MARKET_CLOSE'
  | 'NEWS_KEYWORD';

export type AlertSoundTone = 'auto' | 'profit' | 'stoploss' | 'chime';

export interface AlertRule {
  id: string;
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
  active: boolean;
  lastTriggeredAt: string | null;
  triggerCount: number;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  alertId: string | null;
  title: string;
  message: string;
  category: 'alert' | 'order' | 'system' | 'prop';
  channel: 'in_app' | 'email' | 'push';
  read: boolean;
  createdAt: string;
  soundTone?: 'profit' | 'stoploss' | 'neutral';
  playAudio?: boolean;
}

export interface PaperOrder {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  limitPrice: number | null;
  filledPrice: number | null;
  fee: number;
  status: 'PENDING' | 'FILLED' | 'CANCELLED' | 'REJECTED';
  createdAt: string;
  filledAt: string | null;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  quantity: number; // positive = long, negative = short
  avgEntryPrice: number;
  realizedPnl: number;
  updatedAt: string;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  fee: number;
  realizedPnl: number;
  executedAt: string;
}

export interface PaperPortfolioSummary {
  id: string;
  name: string;
  cashBalance: number;
  initialBalance: number;
  equity: number;
  unrealizedPnl: number;
  realizedPnl: number;
  totalFees: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  winRatePct: number;
  grossExposure: number;
  positions: (PaperPosition & {
    currentPrice: number;
    marketValue: number;
    unrealizedPnl: number;
    unrealizedPnlPct: number;
  })[];
  orders: PaperOrder[];
  trades: PaperTrade[];
  equityCurve: { time: string; equity: number }[];
}

export type PropPlanType =
  | 'one'
  | 'two'
  | 'ins'
  | 'fut'
  | 'fut_flex'
  | 'fut_pro'
  | 'fut_drop';

export type PropPayoutCycle = 'tuesday' | 'biweekly' | 'on_demand';

export interface PropOpenPosition {
  id: string;
  symbol: string;
  direction: 1 | -1;
  lots: number;
  entryPrice: number;
  openedAt: string;
}

export interface PropClosedTrade {
  id: string;
  symbol: string;
  direction: 1 | -1;
  lots: number;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  closedAt: string;
}

export interface PropAccountState {
  planType: PropPlanType;
  planSize: number;
  couponApplied: number;
  paid: boolean;
  phase: number | 'F';
  profit: number;
  highWaterMark: number;
  dayStartEquity: number;
  failed: boolean;
  positions: PropOpenPosition[];
  kycRequired: boolean;
  kycStatus: 'none' | 'pending' | 'approved';
  kycDocName: string;
  payoutCycle: PropPayoutCycle;
  splitUpgrade: boolean;
  challengeBonusEarned: number;
  tradingDays: number;
  isFreeTrial: boolean;
  tradeHistory: PropClosedTrade[];
}

export interface PropPayoutRecord {
  id: string;
  date: string;
  method: string;
  destination: string;
  amount: number;
  status: 'Paid' | 'Pending' | 'Processing' | 'Rejected';
  sourceType?: 'prop' | 'mt5';
  txRef?: string | null;
  reviewedAt?: string | null;
}

export interface BrokerConnection {
  id: string;
  provider: 'alpaca' | 'ibkr' | 'tradier';
  providerName: string;
  accountLabel: string;
  status: 'DISCONNECTED' | 'CONNECTED_READONLY' | 'ERROR';
  scopes: string[];
  lastSyncAt: string | null;
  tradingEnabled: boolean;
}

export interface BrokerOrderPreview {
  provider: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  quantity: number;
  estimatedPrice: number;
  estimatedNotional: number;
  estimatedFee: number;
  tradingAllowed: boolean;
  blockReason?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  userId: string;
  authorName: string;
  authorVerified: boolean;
  symbol: string;
  timeframe: Timeframe;
  bias: 'Bullish' | 'Bearish' | 'Neutral';
  title: string;
  analysis: string;
  entryPrice?: number;
  targetPrice?: number;
  stopPrice?: number;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  authorPaperReturnPct: number | null;
  createdAt: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  userId: string;
  authorName: string;
  authorVerified: boolean;
  body: string;
  createdAt: string;
}

export interface ProviderStatusInfo {
  mode: 'live' | 'hybrid' | 'simulated';
  tradingEnabled: boolean;
  providers: {
    id: string;
    name: string;
    configured: boolean;
    supportsWebSocket: boolean;
    assetClasses: AssetClass[];
    attribution: string;
    status: 'active' | 'standby' | 'disabled';
  }[];
}

export type Mt5AccountMode = 'company_demo' | 'mt5_demo' | 'mt5_eval' | 'mt5_live';

export interface Mt5Position {
  ticket: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  volume: number;
  openPrice: number;
  currentPrice: number;
  profit: number;
}

export interface Mt5AccountRecord {
  id: string;
  loginId: string;
  serverName: string;
  brokerCompany: string;
  accountMode: Mt5AccountMode;
  currency: string;
  leverage: number;
  balance: number;
  equity: number;
  marginFree: number;
  status: 'CONNECTED' | 'SYNCED' | 'PENDING_EA' | 'DISCONNECTED';
  hasEaKey: boolean;
  hasBridgeToken: boolean;
  positions: Mt5Position[];
  lastSyncAt: string | null;
  createdAt: string;
}

export interface NewsTradeSuggestion {
  id: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  bias: 'BUY' | 'SELL' | 'WATCH';
  confidence: number;
  catalystTitle: string;
  catalystSource: string;
  catalystType: 'NEWS' | 'CALENDAR' | 'BREAKING';
  timeframe: Timeframe;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: string;
  reasons: string[];
  rsi14: number | null;
  changePercent24h: number;
}

