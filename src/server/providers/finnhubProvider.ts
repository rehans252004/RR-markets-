import WebSocket from 'ws';
import type {
  AssetClass,
  AssetDefinition,
  HistoricalDataResult,
  MarketQuote,
  NewsArticle,
  OHLCVCandle,
  Timeframe,
} from '../../shared/types';
import { serverConfig } from '../config';
import { recordServerError } from '../security/audit';
import { isSafeHttpUrl } from '../security/sanitize';
import {
  getAssetMarketStatus,
  getTimeframeSeconds,
  type IMarketDataProvider,
} from './types';

export class FinnhubProvider implements IMarketDataProvider {
  readonly id = 'finnhub';
  readonly name = 'Finnhub Market Data';
  readonly attribution = 'Market data & news powered by Finnhub';
  readonly supportsWebSocket = true;
  readonly dataQuality = 'REALTIME' as const;
  readonly assetClasses: AssetClass[] = ['STOCK', 'ETF', 'FOREX', 'CRYPTO', 'COMMODITY'];

  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private stopped = false;

  isConfigured(): boolean {
    return Boolean(serverConfig.finnhubApiKey);
  }

  supportsAsset(asset: AssetDefinition): boolean {
    return Boolean(asset.providerSymbols?.finnhub);
  }

  async getQuote(asset: AssetDefinition): Promise<MarketQuote | null> {
    if (!this.isConfigured()) return null;
    const mapped = asset.providerSymbols?.finnhub;
    if (!mapped) return null;

    try {
      const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(
        mapped
      )}&token=${encodeURIComponent(serverConfig.finnhubApiKey)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        c?: number;
        d?: number;
        dp?: number;
        h?: number;
        l?: number;
        o?: number;
        pc?: number;
        t?: number;
      };
      if (!data.c || data.c <= 0) return null;
      const price = data.c;
      const spread = Math.max(asset.tickSize, price * 0.0002);
      const { status, session } = getAssetMarketStatus(asset);

      return {
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: asset.exchange,
        region: asset.region,
        currency: asset.currency,
        price,
        bid: Number((price - spread / 2).toFixed(asset.decimals)),
        ask: Number((price + spread / 2).toFixed(asset.decimals)),
        open: data.o || price,
        high: data.h || price,
        low: data.l || price,
        previousClose: data.pc || price,
        volume: 0,
        change: data.d ?? price - (data.pc || price),
        changePercent: data.dp ?? 0,
        marketStatus: status,
        tradingSession: session,
        dataQuality: 'REALTIME',
        provider: this.name,
        updatedAt: data.t
          ? new Date(data.t * 1000).toISOString()
          : new Date().toISOString(),
        decimals: asset.decimals,
      };
    } catch (err) {
      recordServerError('finnhub_quote', err);
      return null;
    }
  }

  async getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit = 200
  ): Promise<HistoricalDataResult | null> {
    if (!this.isConfigured()) return null;
    if (asset.assetClass !== 'STOCK' && asset.assetClass !== 'ETF') return null;
    const mapped = asset.providerSymbols?.finnhub;
    if (!mapped) return null;

    const resMap: Record<Timeframe, string> = {
      '1m': '1',
      '5m': '5',
      '15m': '15',
      '1h': '60',
      '4h': '60',
      '1D': 'D',
      '1W': 'W',
      MAX: 'M',
    };
    const to = Math.floor(Date.now() / 1000);
    const from = to - getTimeframeSeconds(timeframe) * limit;

    try {
      const url = `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(
        mapped
      )}&resolution=${resMap[timeframe]}&from=${from}&to=${to}&token=${encodeURIComponent(
        serverConfig.finnhubApiKey
      )}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        s?: string;
        t?: number[];
        o?: number[];
        h?: number[];
        l?: number[];
        c?: number[];
        v?: number[];
      };
      if (data.s !== 'ok' || !data.t || !data.c) return null;

      const candles: OHLCVCandle[] = data.t.map((t, i) => ({
        time: t,
        open: data.o![i],
        high: data.h![i],
        low: data.l![i],
        close: data.c![i],
        volume: data.v?.[i] || 0,
      }));

      return {
        symbol: asset.symbol,
        timeframe,
        candles,
        dataQuality: 'REALTIME',
        provider: this.name,
        attribution: this.attribution,
      };
    } catch (err) {
      recordServerError('finnhub_candles', err);
      return null;
    }
  }

  async getMarketNews(symbol?: string): Promise<NewsArticle[]> {
    if (!this.isConfigured()) return [];
    try {
      const today = new Date().toISOString().slice(0, 10);
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      const url = symbol
        ? `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(
            symbol
          )}&from=${weekAgo}&to=${today}&token=${encodeURIComponent(
            serverConfig.finnhubApiKey
          )}`
        : `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(
            serverConfig.finnhubApiKey
          )}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const items = (await res.json()) as {
        id: number;
        headline: string;
        summary: string;
        source: string;
        url: string;
        datetime: number;
        category?: string;
        related?: string;
      }[];
      if (!Array.isArray(items)) return [];

      return items
        .slice(0, 20)
        .filter((item) => isSafeHttpUrl(item.url))
        .map((item) => ({
          id: `finnhub-${item.id}`,
          title: item.headline,
          summary: item.summary || '',
          source: item.source || 'Finnhub Wire',
          url: item.url,
          publishedAt: new Date(item.datetime * 1000).toISOString(),
          symbols: item.related ? item.related.split(',').slice(0, 4) : symbol ? [symbol] : [],
          region: 'US' as const,
          category: 'Equities' as const,
        }));
    } catch (err) {
      recordServerError('finnhub_news', err);
      return [];
    }
  }

  startLiveStream(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void {
    if (!this.isConfigured()) return;
    const supported = assets.filter((a) => this.supportsAsset(a));
    if (supported.length === 0) return;

    this.stopped = false;
    const byMapped = new Map(supported.map((a) => [a.providerSymbols!.finnhub!, a]));

    const connect = () => {
      if (this.stopped) return;
      try {
        const ws = new WebSocket(
          `wss://ws.finnhub.io?token=${encodeURIComponent(serverConfig.finnhubApiKey)}`
        );
        this.ws = ws;

        ws.on('open', () => {
          this.reconnectAttempts = 0;
          for (const mapped of byMapped.keys()) {
            ws.send(JSON.stringify({ type: 'subscribe', symbol: mapped }));
          }
        });

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as {
              type?: string;
              data?: { s: string; p: number; v: number; t: number }[];
            };
            if (msg.type !== 'trade' || !Array.isArray(msg.data)) return;
            for (const trade of msg.data) {
              const asset = byMapped.get(trade.s);
              if (!asset || !Number.isFinite(trade.p)) continue;
              const price = trade.p;
              const spread = Math.max(asset.tickSize, price * 0.0002);
              const { status, session } = getAssetMarketStatus(asset);
              const change = price - asset.basePrice;
              onTick({
                symbol: asset.symbol,
                name: asset.name,
                assetClass: asset.assetClass,
                exchange: asset.exchange,
                region: asset.region,
                currency: asset.currency,
                price,
                bid: Number((price - spread / 2).toFixed(asset.decimals)),
                ask: Number((price + spread / 2).toFixed(asset.decimals)),
                open: asset.basePrice,
                high: Math.max(asset.basePrice, price),
                low: Math.min(asset.basePrice, price),
                previousClose: asset.basePrice,
                volume: trade.v || 0,
                change,
                changePercent: (change / asset.basePrice) * 100,
                marketStatus: status,
                tradingSession: session,
                dataQuality: 'REALTIME',
                provider: this.name,
                updatedAt: new Date(trade.t).toISOString(),
                decimals: asset.decimals,
              });
            }
          } catch {
            // ignore
          }
        });

        ws.on('error', (err) => recordServerError('finnhub_ws', err));
        ws.on('close', () => {
          if (this.stopped) return;
          const delay = Math.min(30000, 2000 * Math.pow(2, this.reconnectAttempts));
          this.reconnectAttempts += 1;
          this.reconnectTimer = setTimeout(connect, delay);
          this.reconnectTimer.unref();
        });
      } catch (err) {
        recordServerError('finnhub_ws_connect', err);
      }
    };

    connect();
  }

  stopLiveStream(): void {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) this.ws.close();
  }
}
