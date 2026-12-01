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
import { getAssetMarketStatus, type IMarketDataProvider } from './types';

export class TwelveDataProvider implements IMarketDataProvider {
  readonly id = 'twelve-data';
  readonly name = 'Twelve Data';
  readonly attribution = 'Market data provided by Twelve Data';
  readonly supportsWebSocket = true;
  readonly dataQuality = 'REALTIME' as const;
  readonly assetClasses: AssetClass[] = [
    'STOCK',
    'ETF',
    'FOREX',
    'CRYPTO',
    'INDEX',
    'COMMODITY',
  ];

  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private stopped = false;

  isConfigured(): boolean {
    return Boolean(serverConfig.twelveDataApiKey);
  }

  supportsAsset(asset: AssetDefinition): boolean {
    return Boolean(asset.providerSymbols?.twelveData);
  }

  async getQuote(asset: AssetDefinition): Promise<MarketQuote | null> {
    if (!this.isConfigured()) return null;
    const mapped = asset.providerSymbols?.twelveData;
    if (!mapped) return null;

    try {
      const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
        mapped
      )}&apikey=${encodeURIComponent(serverConfig.twelveDataApiKey)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as Record<string, string>;
      if (data.status === 'error' || !data.close) return null;

      const price = Number(data.close);
      if (!Number.isFinite(price) || price <= 0) return null;
      const prevClose = Number(data.previous_close) || price;
      const change = Number(data.change) || price - prevClose;
      const changePercent =
        Number(data.percent_change) || (prevClose > 0 ? (change / prevClose) * 100 : 0);
      const spread = Math.max(asset.tickSize, price * 0.0002);
      const { status, session } = getAssetMarketStatus(asset);

      return {
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: data.exchange || asset.exchange,
        region: asset.region,
        currency: data.currency || asset.currency,
        price,
        bid: Number((price - spread / 2).toFixed(asset.decimals)),
        ask: Number((price + spread / 2).toFixed(asset.decimals)),
        open: Number(data.open) || prevClose,
        high: Number(data.high) || price,
        low: Number(data.low) || price,
        previousClose: prevClose,
        volume: Number(data.volume) || 0,
        change,
        changePercent,
        marketStatus: status,
        tradingSession: session,
        dataQuality: 'REALTIME',
        provider: this.name,
        updatedAt: new Date().toISOString(),
        decimals: asset.decimals,
      };
    } catch (err) {
      recordServerError('twelvedata_quote', err);
      return null;
    }
  }

  async getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit = 200
  ): Promise<HistoricalDataResult | null> {
    if (!this.isConfigured()) return null;
    const mapped = asset.providerSymbols?.twelveData;
    if (!mapped) return null;

    const intervalMap: Record<Timeframe, string> = {
      '1m': '1min',
      '5m': '5min',
      '15m': '15min',
      '1h': '1h',
      '4h': '4h',
      '1D': '1day',
      '1W': '1week',
      MAX: '1month',
    };

    try {
      const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
        mapped
      )}&interval=${intervalMap[timeframe]}&outputsize=${limit}&apikey=${encodeURIComponent(
        serverConfig.twelveDataApiKey
      )}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        status?: string;
        values?: {
          datetime: string;
          open: string;
          high: string;
          low: string;
          close: string;
          volume?: string;
        }[];
      };
      if (data.status === 'error' || !Array.isArray(data.values)) return null;

      const candles: OHLCVCandle[] = data.values
        .slice()
        .reverse()
        .map((v) => ({
          time: Math.floor(new Date(v.datetime).getTime() / 1000),
          open: Number(v.open),
          high: Number(v.high),
          low: Number(v.low),
          close: Number(v.close),
          volume: Number(v.volume || 0),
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
    } catch (err) {
      recordServerError('twelvedata_history', err);
      return null;
    }
  }

  startLiveStream(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void {
    if (!this.isConfigured()) return;
    const supported = assets.filter((a) => this.supportsAsset(a)).slice(0, 8);
    if (supported.length === 0) return;

    this.stopped = false;
    const byMapped = new Map(
      supported.map((a) => [a.providerSymbols!.twelveData!, a])
    );

    const connect = () => {
      if (this.stopped) return;
      try {
        const ws = new WebSocket(
          `wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(
            serverConfig.twelveDataApiKey
          )}`
        );
        this.ws = ws;

        ws.on('open', () => {
          this.reconnectAttempts = 0;
          ws.send(
            JSON.stringify({
              action: 'subscribe',
              params: { symbols: Array.from(byMapped.keys()).join(',') },
            })
          );
        });

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as {
              event?: string;
              symbol?: string;
              price?: number;
              day_volume?: number;
              timestamp?: number;
            };
            if (msg.event !== 'price' || !msg.symbol || !msg.price) return;
            const asset = byMapped.get(msg.symbol);
            if (!asset) return;
            const price = Number(msg.price);
            if (!Number.isFinite(price) || price <= 0) return;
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
              volume: Number(msg.day_volume || 0),
              change,
              changePercent: (change / asset.basePrice) * 100,
              marketStatus: status,
              tradingSession: session,
              dataQuality: 'REALTIME',
              provider: this.name,
              updatedAt: msg.timestamp
                ? new Date(msg.timestamp * 1000).toISOString()
                : new Date().toISOString(),
              decimals: asset.decimals,
            });
          } catch {
            // ignore
          }
        });

        ws.on('error', (err) => recordServerError('twelvedata_ws', err));
        ws.on('close', () => {
          if (this.stopped) return;
          const delay = Math.min(30000, 2000 * Math.pow(2, this.reconnectAttempts));
          this.reconnectAttempts += 1;
          this.reconnectTimer = setTimeout(connect, delay);
          this.reconnectTimer.unref();
        });
      } catch (err) {
        recordServerError('twelvedata_ws_connect', err);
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
