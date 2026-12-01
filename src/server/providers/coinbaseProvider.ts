import WebSocket from 'ws';
import type {
  AssetClass,
  AssetDefinition,
  HistoricalDataResult,
  MarketQuote,
  OHLCVCandle,
  Timeframe,
} from '../../shared/types';
import { serverConfig } from '../config';
import { recordServerError } from '../security/audit';
import {
  getAssetMarketStatus,
  getTimeframeSeconds,
  type IMarketDataProvider,
} from './types';

export class CoinbasePublicProvider implements IMarketDataProvider {
  readonly id = 'coinbase-public';
  readonly name = 'Coinbase Exchange Public Feed';
  readonly attribution = 'Live cryptocurrency market data via Coinbase Exchange Public API';
  readonly supportsWebSocket = true;
  readonly dataQuality = 'REALTIME' as const;
  readonly assetClasses: AssetClass[] = ['CRYPTO'];

  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private stopped = false;
  private latestQuotes = new Map<string, MarketQuote>();

  isConfigured(): boolean {
    return serverConfig.cryptoWsEnabled;
  }

  supportsAsset(asset: AssetDefinition): boolean {
    return asset.assetClass === 'CRYPTO' && Boolean(asset.providerSymbols?.coinbase);
  }

  async getQuote(asset: AssetDefinition): Promise<MarketQuote | null> {
    const existing = this.latestQuotes.get(asset.symbol);
    if (existing && Date.now() - new Date(existing.updatedAt).getTime() < 15000) {
      return existing;
    }

    const pair = asset.providerSymbols?.coinbase;
    if (!pair) return null;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://api.exchange.coinbase.com/products/${encodeURIComponent(pair)}/ticker`,
        {
          headers: { 'User-Agent': 'RRMarkets/1.0' },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        price?: string;
        bid?: string;
        ask?: string;
        volume?: string;
        time?: string;
      };
      const price = Number(data.price);
      if (!Number.isFinite(price) || price <= 0) return null;
      const bid = Number(data.bid) || price * 0.9998;
      const ask = Number(data.ask) || price * 1.0002;
      const prev = existing?.previousClose || asset.basePrice;
      const change = price - prev;
      const changePercent = prev > 0 ? (change / prev) * 100 : 0;
      const { status, session } = getAssetMarketStatus(asset);

      const quote: MarketQuote = {
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: asset.exchange,
        region: asset.region,
        currency: asset.currency,
        price,
        bid,
        ask,
        open: prev,
        high: Math.max(existing?.high || price, price),
        low: Math.min(existing?.low || price, price),
        previousClose: prev,
        volume: Number(data.volume) || 0,
        change,
        changePercent,
        marketStatus: status,
        tradingSession: session,
        dataQuality: 'REALTIME',
        provider: this.name,
        updatedAt: data.time || new Date().toISOString(),
        decimals: asset.decimals,
      };
      this.latestQuotes.set(asset.symbol, quote);
      return quote;
    } catch {
      return null;
    }
  }

  async getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit = 200
  ): Promise<HistoricalDataResult | null> {
    const pair = asset.providerSymbols?.coinbase;
    if (!pair) return null;

    const granularityMap: Record<Timeframe, number> = {
      '1m': 60,
      '5m': 300,
      '15m': 900,
      '1h': 3600,
      '4h': 21600,
      '1D': 86400,
      '1W': 86400,
      MAX: 86400,
    };
    const granularity = granularityMap[timeframe] || getTimeframeSeconds(timeframe);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://api.exchange.coinbase.com/products/${encodeURIComponent(
          pair
        )}/candles?granularity=${granularity}`,
        {
          headers: { 'User-Agent': 'RRMarkets/1.0' },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return null;

      // Coinbase returns [ time, low, high, open, close, volume ] newest-first
      const raw = (await res.json()) as number[][];
      if (!Array.isArray(raw) || raw.length === 0) return null;

      const candles: OHLCVCandle[] = raw
        .slice(0, limit)
        .reverse()
        .map((row) => ({
          time: Number(row[0]),
          low: Number(row[1]),
          high: Number(row[2]),
          open: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((c) => Number.isFinite(c.time) && Number.isFinite(c.close));

      if (candles.length === 0) return null;

      return {
        symbol: asset.symbol,
        timeframe,
        candles,
        dataQuality: 'REALTIME',
        provider: this.name,
        attribution: this.attribution,
      };
    } catch {
      return null;
    }
  }

  startLiveStream(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void {
    if (!this.isConfigured()) return;
    const cryptoAssets = assets.filter((a) => this.supportsAsset(a));
    if (cryptoAssets.length === 0) return;

    this.stopped = false;
    const pairToAsset = new Map(
      cryptoAssets.map((a) => [a.providerSymbols!.coinbase!, a])
    );

    const connect = () => {
      if (this.stopped) return;
      try {
        const ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
        this.ws = ws;

        ws.on('open', () => {
          this.reconnectAttempts = 0;
          ws.send(
            JSON.stringify({
              type: 'subscribe',
              product_ids: Array.from(pairToAsset.keys()),
              channels: ['ticker'],
            })
          );
        });

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as {
              type?: string;
              product_id?: string;
              price?: string;
              best_bid?: string;
              best_ask?: string;
              open_24h?: string;
              high_24h?: string;
              low_24h?: string;
              volume_24h?: string;
              time?: string;
            };
            if (msg.type !== 'ticker' || !msg.product_id || !msg.price) return;
            const asset = pairToAsset.get(msg.product_id);
            if (!asset) return;

            const price = Number(msg.price);
            if (!Number.isFinite(price) || price <= 0) return;
            const open = Number(msg.open_24h) || asset.basePrice;
            const change = price - open;
            const changePercent = open > 0 ? (change / open) * 100 : 0;
            const { status, session } = getAssetMarketStatus(asset);

            const quote: MarketQuote = {
              symbol: asset.symbol,
              name: asset.name,
              assetClass: asset.assetClass,
              exchange: asset.exchange,
              region: asset.region,
              currency: asset.currency,
              price,
              bid: Number(msg.best_bid) || price * 0.9998,
              ask: Number(msg.best_ask) || price * 1.0002,
              open,
              high: Number(msg.high_24h) || price,
              low: Number(msg.low_24h) || price,
              previousClose: open,
              volume: Number(msg.volume_24h) || 0,
              change,
              changePercent,
              marketStatus: status,
              tradingSession: session,
              dataQuality: 'REALTIME',
              provider: this.name,
              updatedAt: msg.time || new Date().toISOString(),
              decimals: asset.decimals,
            };

            this.latestQuotes.set(asset.symbol, quote);
            onTick(quote);
          } catch {
            // ignore malformed tick
          }
        });

        ws.on('error', (err) => {
          recordServerError('coinbase_ws', err);
        });

        ws.on('close', () => {
          if (this.stopped) return;
          const delay = Math.min(30000, 1500 * Math.pow(2, this.reconnectAttempts));
          this.reconnectAttempts += 1;
          this.reconnectTimer = setTimeout(connect, delay);
          this.reconnectTimer.unref();
        });
      } catch (err) {
        recordServerError('coinbase_ws_connect', err);
      }
    };

    connect();
  }

  stopLiveStream(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
