import type {
  AssetClass,
  AssetDefinition,
  DataQuality,
  HistoricalDataResult,
  MarketQuote,
  MarketSessionInfo,
  MarketStatus,
  NewsArticle,
  Timeframe,
} from '../../shared/types';

export interface IMarketDataProvider {
  readonly id: string;
  readonly name: string;
  readonly attribution: string;
  readonly supportsWebSocket: boolean;
  readonly dataQuality: DataQuality;
  readonly assetClasses: AssetClass[];

  isConfigured(): boolean;
  supportsAsset(asset: AssetDefinition): boolean;
  getQuote(asset: AssetDefinition): Promise<MarketQuote | null>;
  getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit?: number
  ): Promise<HistoricalDataResult | null>;
  getMarketNews?(symbol?: string): Promise<NewsArticle[]>;
  startLiveStream?(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void;
  stopLiveStream?(): void;
}

export function getTimeframeSeconds(timeframe: Timeframe): number {
  switch (timeframe) {
    case '1m':
      return 60;
    case '5m':
      return 300;
    case '15m':
      return 900;
    case '1h':
      return 3600;
    case '4h':
      return 14400;
    case '1D':
      return 86400;
    case '1W':
      return 604800;
    case 'MAX':
      return 86400;
  }
}

export function getAssetMarketStatus(
  asset: AssetDefinition,
  now = new Date()
): { status: MarketStatus; session: string } {
  if (asset.assetClass === 'CRYPTO') {
    return { status: 'OPEN', session: '24/7 Continuous' };
  }

  const utcDay = now.getUTCDay(); // 0 = Sun, 6 = Sat
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();

  if (asset.assetClass === 'FOREX' || asset.assetClass === 'COMMODITY') {
    // FX & OTC Metals: Sunday 22:00 UTC to Friday 22:00 UTC
    const isClosedWeekend =
      utcDay === 6 ||
      (utcDay === 0 && utcMinutes < 22 * 60) ||
      (utcDay === 5 && utcMinutes >= 22 * 60);
    if (isClosedWeekend) {
      return { status: 'CLOSED', session: 'Weekend Close' };
    }
    if (utcMinutes >= 7 * 60 && utcMinutes < 16 * 60) {
      return { status: 'OPEN', session: 'London / NY Overlap' };
    }
    if (utcMinutes >= 13 * 60 && utcMinutes < 21 * 60) {
      return { status: 'OPEN', session: 'New York Session' };
    }
    return { status: 'OPEN', session: 'Asia / Sydney Session' };
  }

  if (asset.assetClass === 'FUTURES') {
    const isClosedWeekend =
      utcDay === 6 ||
      (utcDay === 0 && utcMinutes < 23 * 60) ||
      (utcDay === 5 && utcMinutes >= 22 * 60);
    const dailyMaintenance = utcMinutes >= 22 * 60 && utcMinutes < 23 * 60;
    if (isClosedWeekend || dailyMaintenance) {
      return { status: 'CLOSED', session: 'CME Maintenance / Weekend' };
    }
    return { status: 'OPEN', session: 'CME Globex Electronic' };
  }

  // US Equities, ETFs, Indices (Approximate UTC: Regular 14:30-21:00 UTC, Pre 09:00-14:30, After 21:00-01:00)
  if (asset.region === 'EU' || asset.region === 'UK') {
    if (utcDay === 0 || utcDay === 6) {
      return { status: 'CLOSED', session: 'Weekend Close' };
    }
    if (utcMinutes >= 8 * 60 && utcMinutes < 16 * 60 + 30) {
      return { status: 'OPEN', session: 'European Cash Session' };
    }
    return { status: 'CLOSED', session: 'After Hours' };
  }

  if (utcDay === 0 || utcDay === 6) {
    return { status: 'CLOSED', session: 'Weekend Close' };
  }
  if (utcMinutes >= 14 * 60 + 30 && utcMinutes < 21 * 60) {
    return { status: 'OPEN', session: 'Regular US Session' };
  }
  if (utcMinutes >= 9 * 60 && utcMinutes < 14 * 60 + 30) {
    return { status: 'PRE_MARKET', session: 'US Pre-Market' };
  }
  if (utcMinutes >= 21 * 60 || utcMinutes < 1 * 60) {
    return { status: 'AFTER_HOURS', session: 'US After-Hours' };
  }
  return { status: 'CLOSED', session: 'Overnight Closed' };
}

export function getGlobalMarketSessions(now = new Date()): MarketSessionInfo[] {
  const formatTz = (tz: string) => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
    } catch {
      return now.toISOString().slice(11, 16);
    }
  };

  const utcDay = now.getUTCDay();
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const weekday = utcDay >= 1 && utcDay <= 5;

  const nyStatus: MarketStatus = !weekday
    ? 'CLOSED'
    : utcMinutes >= 14 * 60 + 30 && utcMinutes < 21 * 60
      ? 'OPEN'
      : utcMinutes >= 9 * 60 && utcMinutes < 14 * 60 + 30
        ? 'PRE_MARKET'
        : utcMinutes >= 21 * 60
          ? 'AFTER_HOURS'
          : 'CLOSED';

  const ldnStatus: MarketStatus =
    weekday && utcMinutes >= 8 * 60 && utcMinutes < 16 * 60 + 30 ? 'OPEN' : 'CLOSED';

  const fraStatus: MarketStatus =
    weekday && utcMinutes >= 8 * 60 && utcMinutes < 16 * 60 + 30 ? 'OPEN' : 'CLOSED';

  const tyoStatus: MarketStatus =
    weekday && utcMinutes >= 0 && utcMinutes < 6 * 60 ? 'OPEN' : 'CLOSED';

  const cmeClosed =
    utcDay === 6 ||
    (utcDay === 0 && utcMinutes < 23 * 60) ||
    (utcDay === 5 && utcMinutes >= 22 * 60) ||
    (utcMinutes >= 22 * 60 && utcMinutes < 23 * 60);

  return [
    {
      id: 'nyse',
      name: 'NYSE / NASDAQ',
      region: 'US',
      timezone: 'America/New_York',
      status: nyStatus,
      sessionLabel:
        nyStatus === 'OPEN'
          ? 'Regular Trading'
          : nyStatus === 'PRE_MARKET'
            ? 'Pre-Market'
            : nyStatus === 'AFTER_HOURS'
              ? 'After-Hours'
              : 'Closed',
      localTime: formatTz('America/New_York'),
      hoursLabel: '09:30 - 16:00 ET',
    },
    {
      id: 'lse',
      name: 'London Stock Exchange',
      region: 'UK',
      timezone: 'Europe/London',
      status: ldnStatus,
      sessionLabel: ldnStatus === 'OPEN' ? 'Continuous Trading' : 'Closed',
      localTime: formatTz('Europe/London'),
      hoursLabel: '08:00 - 16:30 GMT',
    },
    {
      id: 'xetra',
      name: 'Frankfurt / XETRA',
      region: 'EU',
      timezone: 'Europe/Berlin',
      status: fraStatus,
      sessionLabel: fraStatus === 'OPEN' ? 'Continuous Trading' : 'Closed',
      localTime: formatTz('Europe/Berlin'),
      hoursLabel: '09:00 - 17:30 CET',
    },
    {
      id: 'tse',
      name: 'Tokyo Stock Exchange',
      region: 'APAC',
      timezone: 'Asia/Tokyo',
      status: tyoStatus,
      sessionLabel: tyoStatus === 'OPEN' ? 'TSE Session' : 'Closed',
      localTime: formatTz('Asia/Tokyo'),
      hoursLabel: '09:00 - 15:00 JST',
    },
    {
      id: 'cme',
      name: 'CME Globex Futures',
      region: 'US',
      timezone: 'America/Chicago',
      status: cmeClosed ? 'CLOSED' : 'OPEN',
      sessionLabel: cmeClosed ? 'Maintenance / Weekend' : '23h Globex',
      localTime: formatTz('America/Chicago'),
      hoursLabel: '17:00 - 16:00 CT',
    },
    {
      id: 'crypto',
      name: 'Global Crypto Spot',
      region: 'GLOBAL',
      timezone: 'UTC',
      status: 'OPEN',
      sessionLabel: '24/7 Continuous',
      localTime: formatTz('UTC'),
      hoursLabel: '24/7 UTC',
    },
  ];
}
