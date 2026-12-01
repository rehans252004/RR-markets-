import type {
  AssetClass,
  AssetDefinition,
  HistoricalDataResult,
  MarketQuote,
  OHLCVCandle,
  Timeframe,
} from '../../shared/types';
import { recordServerError } from '../security/audit';
import {
  getAssetMarketStatus,
  getTimeframeSeconds,
  type IMarketDataProvider,
} from './types';

interface YahooChartResponse {
  chart?: {
    result?: {
      meta?: {
        symbol?: string;
        currency?: string;
        exchangeName?: string;
        fullExchangeName?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketOpen?: number;
        regularMarketVolume?: number;
        regularMarketTime?: number;
        regularMarketChangePercent?: number;
        exchangeDataDelayedBy?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: {
          open?: (number | null)[];
          high?: (number | null)[];
          low?: (number | null)[];
          close?: (number | null)[];
          volume?: (number | null)[];
        }[];
      };
    }[];
  };
}

export class YahooFinancePublicProvider implements IMarketDataProvider {
  readonly id = 'yahoo-finance';
  readonly name = 'Yahoo Finance Market Feed';
  readonly attribution = 'Live & exchange-timed market quotes and OHLCV bars via Yahoo Finance';
  readonly supportsWebSocket = false;
  readonly dataQuality = 'REALTIME' as const;
  readonly assetClasses: AssetClass[] = [
    'STOCK',
    'ETF',
    'FOREX',
    'CRYPTO',
    'INDEX',
    'COMMODITY',
    'FUTURES',
  ];

  private latestQuotes = new Map<string, MarketQuote>();
  private pollTimer: NodeJS.Timeout | null = null;
  private pollCursor = 0;
  private stopped = false;
  private pollInFlight = false;

  isConfigured(): boolean {
    return true;
  }

  supportsAsset(asset: AssetDefinition): boolean {
    return Boolean(asset.providerSymbols?.yahoo);
  }

  private async fetchChart(
    yahooSymbol: string,
    interval: string,
    range: string
  ): Promise<YahooChartResponse | null> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        yahooSymbol
      )}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) return null;
      return (await res.json()) as YahooChartResponse;
    } catch {
      return null;
    }
  }

  async getQuote(asset: AssetDefinition): Promise<MarketQuote | null> {
    const existing = this.latestQuotes.get(asset.symbol);
    if (existing && Date.now() - new Date(existing.updatedAt).getTime() < 7000) {
      return existing;
    }

    const yahooSym = asset.providerSymbols?.yahoo;
    if (!yahooSym) return null;

    const payload = await this.fetchChart(yahooSym, '1m', '1d');
    const result = payload?.chart?.result?.[0];
    const meta = result?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!meta || !Number.isFinite(price) || price <= 0) return null;

    const prevClose =
      Number(meta.chartPreviousClose) ||
      Number(meta.previousClose) ||
      existing?.previousClose ||
      asset.basePrice;
    const change = price - prevClose;
    const changePercent =
      Number.isFinite(meta.regularMarketChangePercent)
        ? Number(meta.regularMarketChangePercent)
        : prevClose > 0
          ? (change / prevClose) * 100
          : 0;

    const spread = Math.max(asset.tickSize, price * 0.00018);
    const { status, session } = getAssetMarketStatus(asset);
    const delayedBy = Number(meta.exchangeDataDelayedBy || 0);
    const dataQuality = delayedBy > 0 ? ('DELAYED' as const) : ('REALTIME' as const);

    const quote: MarketQuote = {
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
      exchange: meta.fullExchangeName || meta.exchangeName || asset.exchange,
      region: asset.region,
      currency: meta.currency || asset.currency,
      price: Number(price.toFixed(asset.decimals)),
      bid: Number((price - spread / 2).toFixed(asset.decimals)),
      ask: Number((price + spread / 2).toFixed(asset.decimals)),
      open: Number((Number(meta.regularMarketOpen) || prevClose).toFixed(asset.decimals)),
      high: Number((Number(meta.regularMarketDayHigh) || price).toFixed(asset.decimals)),
      low: Number((Number(meta.regularMarketDayLow) || price).toFixed(asset.decimals)),
      previousClose: Number(prevClose.toFixed(asset.decimals)),
      volume: Number(meta.regularMarketVolume) || existing?.volume || 0,
      change: Number(change.toFixed(asset.decimals)),
      changePercent: Number(changePercent.toFixed(2)),
      marketStatus: status,
      tradingSession: session,
      dataQuality,
      provider: this.name,
      updatedAt: meta.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : new Date().toISOString(),
      decimals: asset.decimals,
    };

    this.latestQuotes.set(asset.symbol, quote);
    return quote;
  }

  async getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit = 200
  ): Promise<HistoricalDataResult | null> {
    const yahooSym = asset.providerSymbols?.yahoo;
    if (!yahooSym) return null;

    const tfParams: Record<Timeframe, { interval: string; range: string }> = {
      '1m': { interval: '1m', range: '2d' },
      '5m': { interval: '5m', range: '5d' },
      '15m': { interval: '15m', range: '1mo' },
      '1h': { interval: '1h', range: '1mo' },
      '4h': { interval: '1h', range: '3mo' },
      '1D': { interval: '1d', range: '1y' },
      '1W': { interval: '1wk', range: '5y' },
      MAX: { interval: '1mo', range: 'max' },
    };

    const { interval, range } = tfParams[timeframe] || tfParams['1h'];
    const payload = await this.fetchChart(yahooSym, interval, range);
    const result = payload?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const q = result?.indicators?.quote?.[0];
    if (!result || !Array.isArray(timestamps) || !q) return null;

    const rawCandles: OHLCVCandle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = Number(timestamps[i]);
      const close = Number(q.close?.[i]);
      if (!Number.isFinite(t) || !Number.isFinite(close) || close <= 0) continue;
      const open = Number(q.open?.[i]);
      const high = Number(q.high?.[i]);
      const low = Number(q.low?.[i]);
      const vol = Number(q.volume?.[i]);
      rawCandles.push({
        time: t,
        open: Number((Number.isFinite(open) && open > 0 ? open : close).toFixed(asset.decimals)),
        high: Number((Number.isFinite(high) && high > 0 ? high : close).toFixed(asset.decimals)),
        low: Number((Number.isFinite(low) && low > 0 ? low : close).toFixed(asset.decimals)),
        close: Number(close.toFixed(asset.decimals)),
        volume: Number.isFinite(vol) && vol >= 0 ? Math.round(vol) : 0,
      });
    }

    if (rawCandles.length === 0) return null;

    // Aggregate 1h bars into 4h bars cleanly when timeframe === '4h'
    let candles = rawCandles;
    if (timeframe === '4h') {
      const step = getTimeframeSeconds('4h');
      const bucketMap = new Map<number, OHLCVCandle>();
      for (const bar of rawCandles) {
        const bucket = bar.time - (bar.time % step);
        const existing = bucketMap.get(bucket);
        if (!existing) {
          bucketMap.set(bucket, { ...bar, time: bucket });
        } else {
          existing.high = Math.max(existing.high, bar.high);
          existing.low = Math.min(existing.low, bar.low);
          existing.close = bar.close;
          existing.volume += bar.volume;
        }
      }
      candles = Array.from(bucketMap.values());
    }

    // Deduplicate & ensure strictly ascending timestamps for Lightweight Charts
    const deduped = new Map<number, OHLCVCandle>();
    for (const c of candles) {
      deduped.set(c.time, c);
    }
    const sorted = Array.from(deduped.values())
      .sort((a, b) => a.time - b.time)
      .slice(-limit);

    if (sorted.length === 0) return null;

    const delayedBy = Number(result.meta?.exchangeDataDelayedBy || 0);
    return {
      symbol: asset.symbol,
      timeframe,
      candles: sorted,
      dataQuality: delayedBy > 0 ? 'DELAYED' : 'REALTIME',
      provider: this.name,
      attribution: this.attribution,
    };
  }

  startLiveStream(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void {
    const supported = assets.filter((a) => this.supportsAsset(a));
    if (supported.length === 0) return;

    this.stopped = false;
    if (this.pollTimer) clearInterval(this.pollTimer);

    const pollBatch = async () => {
      if (this.stopped || this.pollInFlight) return;
      this.pollInFlight = true;
      try {
        const batchSize = 5;
        const batch: AssetDefinition[] = [];
        for (let i = 0; i < Math.min(batchSize, supported.length); i++) {
          const idx = (this.pollCursor + i) % supported.length;
          batch.push(supported[idx]);
        }
        this.pollCursor = (this.pollCursor + batch.length) % supported.length;

        await Promise.all(
          batch.map(async (asset) => {
            try {
              // Bypass 7s cache when streaming next refresh
              this.latestQuotes.delete(asset.symbol);
              const q = await this.getQuote(asset);
              if (q) onTick(q);
            } catch (err) {
              recordServerError('yahoo_poll_tick', err);
            }
          })
        );
      } finally {
        this.pollInFlight = false;
      }
    };

    // Initial stagger + regular 3s batch refresh across all non-crypto instruments
    void pollBatch();
    this.pollTimer = setInterval(() => {
      void pollBatch();
    }, 3000);
    this.pollTimer.unref();
  }

  stopLiveStream(): void {
    this.stopped = true;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
