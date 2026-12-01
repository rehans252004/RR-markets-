import type {
  AssetDefinition,
  EconomicEvent,
  HistoricalDataResult,
  MarketQuote,
  NewsArticle,
  ProviderStatusInfo,
  Timeframe,
} from '../../shared/types';
import { ASSET_CATALOG, getAssetDefinition } from '../../shared/assets';
import { serverConfig } from '../config';
import { recordServerError } from '../security/audit';
import { CoinbasePublicProvider } from './coinbaseProvider';
import { FinnhubProvider } from './finnhubProvider';
import { SimulatedDevProvider } from './simulatedDevProvider';
import { TwelveDataProvider } from './twelveDataProvider';
import type { IMarketDataProvider } from './types';
import { YahooFinancePublicProvider } from './yahooProvider';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

export class MarketDataService {
  private readonly twelveData = new TwelveDataProvider();
  private readonly finnhub = new FinnhubProvider();
  private readonly coinbase = new CoinbasePublicProvider();
  private readonly yahoo = new YahooFinancePublicProvider();
  private readonly simulator = new SimulatedDevProvider();

  private readonly liveQuotes = new Map<string, MarketQuote>();
  private readonly quoteCache = new Map<string, CacheEntry<MarketQuote>>();
  private readonly candleCache = new Map<string, CacheEntry<HistoricalDataResult>>();
  private newsCache: CacheEntry<NewsArticle[]> | null = null;
  private sparklineCache: CacheEntry<Record<string, number[]>> | null = null;
  private tickListeners = new Set<(quote: MarketQuote) => void>();
  private started = false;

  private getOrderedProviders(asset: AssetDefinition): IMarketDataProvider[] {
    const list: IMarketDataProvider[] = [];
    if (this.twelveData.isConfigured() && this.twelveData.supportsAsset(asset)) {
      list.push(this.twelveData);
    }
    if (this.finnhub.isConfigured() && this.finnhub.supportsAsset(asset)) {
      list.push(this.finnhub);
    }
    if (this.coinbase.isConfigured() && this.coinbase.supportsAsset(asset)) {
      list.push(this.coinbase);
    }
    if (this.yahoo.isConfigured() && this.yahoo.supportsAsset(asset)) {
      list.push(this.yahoo);
    }
    if (this.simulator.isConfigured() && this.simulator.supportsAsset(asset)) {
      list.push(this.simulator);
    }
    return list;
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    const dispatchTick = (quote: MarketQuote) => {
      this.liveQuotes.set(quote.symbol, quote);
      this.quoteCache.set(quote.symbol, {
        data: quote,
        expiresAt: Date.now() + 5000,
      });
      for (const listener of this.tickListeners) {
        try {
          listener(quote);
        } catch (err) {
          recordServerError('market_tick_listener', err);
        }
      }
    };

    // Start real WebSocket & live polling feeds across all asset classes
    if (this.twelveData.isConfigured()) {
      this.twelveData.startLiveStream(ASSET_CATALOG, dispatchTick);
    }
    if (this.finnhub.isConfigured()) {
      this.finnhub.startLiveStream(ASSET_CATALOG, dispatchTick);
    }
    if (this.coinbase.isConfigured()) {
      this.coinbase.startLiveStream(ASSET_CATALOG, dispatchTick);
    }

    // Live polling via Yahoo Finance for non-crypto instruments (and any crypto without Coinbase)
    const yahooPollAssets = ASSET_CATALOG.filter(
      (asset) =>
        this.yahoo.supportsAsset(asset) &&
        !(this.coinbase.isConfigured() && this.coinbase.supportsAsset(asset))
    );
    this.yahoo.startLiveStream(yahooPollAssets, dispatchTick);

    // Start local dev simulator ONLY if explicit simulated mode is requested or no live provider covers an asset
    if (serverConfig.marketDataMode === 'simulated' && this.simulator.isConfigured()) {
      this.simulator.startLiveStream(ASSET_CATALOG, dispatchTick);
    }
  }

  stop(): void {
    this.started = false;
    this.twelveData.stopLiveStream();
    this.finnhub.stopLiveStream();
    this.coinbase.stopLiveStream();
    this.yahoo.stopLiveStream();
    this.simulator.stopLiveStream();
  }

  onTick(listener: (quote: MarketQuote) => void): () => void {
    this.tickListeners.add(listener);
    return () => {
      this.tickListeners.delete(listener);
    };
  }

  async getQuote(symbol: string): Promise<MarketQuote | null> {
    const asset = getAssetDefinition(symbol);
    if (!asset) return null;

    const live = this.liveQuotes.get(asset.symbol);
    if (live && Date.now() - new Date(live.updatedAt).getTime() < 8000) {
      return live;
    }

    const cached = this.quoteCache.get(asset.symbol);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const providers = this.getOrderedProviders(asset);
    for (const provider of providers) {
      const quote = await provider.getQuote(asset);
      if (quote) {
        this.liveQuotes.set(asset.symbol, quote);
        this.quoteCache.set(asset.symbol, {
          data: quote,
          expiresAt: Date.now() + 5000,
        });
        return quote;
      }
    }

    return live || null;
  }

  async getAllQuotes(): Promise<MarketQuote[]> {
    const results = await Promise.all(
      ASSET_CATALOG.map((asset) => this.getQuote(asset.symbol))
    );
    return results.filter((q): q is MarketQuote => q !== null);
  }

  async getHistoricalCandles(
    symbol: string,
    timeframe: Timeframe,
    limit = 160
  ): Promise<HistoricalDataResult> {
    const asset = getAssetDefinition(symbol);
    if (!asset) {
      return {
        symbol,
        timeframe,
        candles: [],
        dataQuality: 'SIMULATED',
        provider: 'Unavailable',
        attribution: 'Symbol not found in catalog',
        unavailableReason: `Unknown symbol "${symbol}".`,
      };
    }

    const cacheKey = `${asset.symbol}:${timeframe}:${limit}`;
    const cached = this.candleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const providers = this.getOrderedProviders(asset);
    for (const provider of providers) {
      const result = await provider.getHistoricalCandles(asset, timeframe, limit);
      if (result && result.candles.length > 0) {
        this.candleCache.set(cacheKey, {
          data: result,
          expiresAt: Date.now() + (timeframe === '1m' ? 15000 : 45000),
        });
        return result;
      }
    }

    return {
      symbol: asset.symbol,
      timeframe,
      candles: [],
      dataQuality: serverConfig.marketDataMode === 'live' ? 'DELAYED' : 'SIMULATED',
      provider: 'Unavailable',
      attribution: 'Configure a licensed market data provider API key for historical bars.',
      unavailableReason: `Historical data is currently unavailable for ${asset.symbol} (${timeframe}).`,
    };
  }

  async getSparklines24h(): Promise<Record<string, number[]>> {
    if (this.sparklineCache && this.sparklineCache.expiresAt > Date.now()) {
      return this.sparklineCache.data;
    }

    const result: Record<string, number[]> = {};
    const batchSize = 6;

    for (let i = 0; i < ASSET_CATALOG.length; i += batchSize) {
      const slice = ASSET_CATALOG.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (asset) => {
          try {
            const hist = await this.getHistoricalCandles(asset.symbol, '1h', 24);
            if (hist.candles.length >= 2) {
              result[asset.symbol] = hist.candles
                .slice(-24)
                .map((c) => Number(c.close.toFixed(asset.decimals)));
              return;
            }
          } catch {
            // fallback below
          }
          const q = this.liveQuotes.get(asset.symbol) || (await this.getQuote(asset.symbol));
          if (q) {
            result[asset.symbol] = [q.previousClose, q.open, q.price];
          }
        })
      );
    }

    this.sparklineCache = {
      data: result,
      expiresAt: Date.now() + 120000,
    };
    return result;
  }

  searchAssets(query: string, assetClass?: string): AssetDefinition[] {
    const q = query.trim().toUpperCase();
    return ASSET_CATALOG.filter((asset) => {
      if (assetClass && assetClass !== 'ALL' && asset.assetClass !== assetClass) {
        return false;
      }
      if (!q) return true;
      return (
        asset.symbol.includes(q) ||
        asset.name.toUpperCase().includes(q) ||
        asset.exchange.toUpperCase().includes(q) ||
        asset.assetClass.includes(q)
      );
    }).slice(0, 20);
  }

  async getNews(filters?: {
    symbol?: string;
    region?: string;
    category?: string;
    q?: string;
  }): Promise<NewsArticle[]> {
    let articles: NewsArticle[] = [];

    if (this.finnhub.isConfigured()) {
      if (!this.newsCache || this.newsCache.expiresAt <= Date.now()) {
        const liveNews = await this.finnhub.getMarketNews(filters?.symbol);
        if (liveNews.length > 0) {
          this.newsCache = {
            data: liveNews,
            expiresAt: Date.now() + 180000,
          };
        }
      }
      if (this.newsCache) {
        articles = this.newsCache.data;
      }
    }

    if (articles.length === 0) {
      articles = getReferenceMarketBriefs();
    }

    return articles.filter((item) => {
      if (filters?.symbol && !item.symbols.includes(filters.symbol.toUpperCase())) {
        return false;
      }
      if (filters?.region && filters.region !== 'ALL' && item.region !== filters.region) {
        return false;
      }
      if (
        filters?.category &&
        filters.category !== 'ALL' &&
        item.category !== filters.category
      ) {
        return false;
      }
      if (filters?.q) {
        const q = filters.q.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.symbols.some((s) => s.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }

  getEconomicCalendar(): EconomicEvent[] {
    const baseDay = new Date();
    const atOffset = (hoursOffset: number) =>
      new Date(baseDay.getTime() + hoursOffset * 3600000).toISOString();

    return [
      {
        id: 'econ-1',
        title: 'US Core PCE Price Index (MoM)',
        country: 'United States',
        currency: 'USD',
        impact: 'High',
        scheduledAt: atOffset(4),
        forecast: '0.3%',
        previous: '0.3%',
      },
      {
        id: 'econ-2',
        title: 'FOMC Monetary Policy Minutes',
        country: 'United States',
        currency: 'USD',
        impact: 'High',
        scheduledAt: atOffset(8),
        forecast: '—',
        previous: '—',
      },
      {
        id: 'econ-3',
        title: 'Eurozone Harmonized CPI Flash (YoY)',
        country: 'Euro Area',
        currency: 'EUR',
        impact: 'High',
        scheduledAt: atOffset(18),
        forecast: '2.2%',
        previous: '2.0%',
      },
      {
        id: 'econ-4',
        title: 'UK S&P Global Services PMI',
        country: 'United Kingdom',
        currency: 'GBP',
        impact: 'Medium',
        scheduledAt: atOffset(22),
        forecast: '52.0',
        previous: '52.0',
      },
      {
        id: 'econ-5',
        title: 'US EIA Crude Oil Inventories',
        country: 'United States',
        currency: 'USD',
        impact: 'Medium',
        scheduledAt: atOffset(28),
        forecast: '-1.2M',
        previous: '0.5M',
      },
      {
        id: 'econ-6',
        title: 'Bank of Japan Policy Rate Decision',
        country: 'Japan',
        currency: 'JPY',
        impact: 'High',
        scheduledAt: atOffset(36),
        forecast: '0.25%',
        previous: '0.25%',
      },
    ];
  }

  getProviderStatus(): ProviderStatusInfo {
    const hasTwelveData = this.twelveData.isConfigured();
    const hasFinnhub = this.finnhub.isConfigured();
    const hasCoinbase = this.coinbase.isConfigured();
    const hasYahoo = this.yahoo.isConfigured();
    const hasSim = this.simulator.isConfigured();

    const mode: ProviderStatusInfo['mode'] =
      serverConfig.marketDataMode === 'simulated'
        ? 'simulated'
        : hasTwelveData || hasFinnhub || hasYahoo || hasCoinbase
          ? 'live'
          : 'simulated';

    return {
      mode,
      tradingEnabled: serverConfig.brokerTradingEnabled,
      providers: [
        {
          id: this.yahoo.id,
          name: this.yahoo.name,
          configured: hasYahoo,
          supportsWebSocket: false,
          assetClasses: this.yahoo.assetClasses,
          attribution: this.yahoo.attribution,
          status: hasYahoo ? 'active' : 'standby',
        },
        {
          id: this.coinbase.id,
          name: this.coinbase.name,
          configured: hasCoinbase,
          supportsWebSocket: true,
          assetClasses: this.coinbase.assetClasses,
          attribution: this.coinbase.attribution,
          status: hasCoinbase ? 'active' : 'disabled',
        },
        {
          id: this.twelveData.id,
          name: this.twelveData.name,
          configured: hasTwelveData,
          supportsWebSocket: true,
          assetClasses: this.twelveData.assetClasses,
          attribution: this.twelveData.attribution,
          status: hasTwelveData ? 'active' : 'standby',
        },
        {
          id: this.finnhub.id,
          name: this.finnhub.name,
          configured: hasFinnhub,
          supportsWebSocket: true,
          assetClasses: this.finnhub.assetClasses,
          attribution: this.finnhub.attribution,
          status: hasFinnhub ? 'active' : 'standby',
        },
        {
          id: this.simulator.id,
          name: this.simulator.name,
          configured: hasSim,
          supportsWebSocket: true,
          assetClasses: this.simulator.assetClasses,
          attribution: this.simulator.attribution,
          status: serverConfig.marketDataMode === 'simulated' ? 'active' : 'standby',
        },
      ],
    };
  }
}

function getReferenceMarketBriefs(): NewsArticle[] {
  const now = Date.now();
  return [
    {
      id: 'brief-1',
      title: 'US Equity Futures Steady Ahead of Core Inflation and Treasury Auctions',
      summary:
        'S&P 500 and Nasdaq-100 E-mini contracts held tight ranges during early electronic trade as fixed-income desks priced upcoming PCE data.',
      source: 'RR Markets Wire',
      url: 'https://www.reuters.com/markets/',
      publishedAt: new Date(now - 25 * 60000).toISOString(),
      symbols: ['ES', 'NQ', 'SPY', 'QQQ'],
      region: 'US',
      category: 'Futures',
    },
    {
      id: 'brief-2',
      title: 'Bitcoin & Ethereum Liquidity Concentrates Near Key Institutional Levels',
      summary:
        'Spot order books across major regulated venues showed balanced bid depth while perpetual funding normalized across BTCUSD and ETHUSD.',
      source: 'RR Markets Wire',
      url: 'https://www.coindesk.com/markets/',
      publishedAt: new Date(now - 75 * 60000).toISOString(),
      symbols: ['BTCUSD', 'ETHUSD', 'SOLUSD'],
      region: 'GLOBAL',
      category: 'Crypto',
    },
    {
      id: 'brief-3',
      title: 'EUR/USD Consolidates Near 1.0850 as Sovereign Yield Spreads Narrow',
      summary:
        'European session currency turnover centered on Euro-Dollar and Sterling ahead of flash Eurozone inflation figures.',
      source: 'RR Markets Wire',
      url: 'https://www.ecb.europa.eu/home/html/index.en.html',
      publishedAt: new Date(now - 140 * 60000).toISOString(),
      symbols: ['EURUSD', 'GBPUSD', 'GER40'],
      region: 'EU',
      category: 'Forex',
    },
    {
      id: 'brief-4',
      title: 'Gold Holds Above $2,640/oz While WTI Crude Tracks Supply Guidance',
      summary:
        'Precious metals remained supported by central bank reserve allocations, whereas energy traders focused on weekly inventory draws.',
      source: 'RR Markets Wire',
      url: 'https://www.cmegroup.com/markets/metals.html',
      publishedAt: new Date(now - 220 * 60000).toISOString(),
      symbols: ['XAUUSD', 'GC', 'WTI', 'CL'],
      region: 'GLOBAL',
      category: 'Commodities',
    },
    {
      id: 'brief-5',
      title: 'Semiconductor & Mega-Cap Tech Volumes Lead Pre-Market Activity',
      summary:
        'NVDA, AAPL, and MSFT accounted for the highest notional pre-market turnover among NASDAQ-100 constituents.',
      source: 'RR Markets Wire',
      url: 'https://www.nasdaq.com/market-activity',
      publishedAt: new Date(now - 310 * 60000).toISOString(),
      symbols: ['NVDA', 'AAPL', 'MSFT', 'TSLA'],
      region: 'US',
      category: 'Equities',
    },
  ];
}

export const marketDataService = new MarketDataService();
