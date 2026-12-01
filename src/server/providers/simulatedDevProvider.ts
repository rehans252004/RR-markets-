import type {
  AssetClass,
  AssetDefinition,
  HistoricalDataResult,
  MarketQuote,
  OHLCVCandle,
  Timeframe,
} from '../../shared/types';
import { serverConfig } from '../config';
import {
  getAssetMarketStatus,
  getTimeframeSeconds,
  type IMarketDataProvider,
} from './types';

export class SimulatedDevProvider implements IMarketDataProvider {
  readonly id = 'rr-dev-simulator';
  readonly name = 'RR Local Dev Simulator';
  readonly attribution = 'Simulated development feed — not live exchange data';
  readonly supportsWebSocket = true;
  readonly dataQuality = 'SIMULATED' as const;
  readonly assetClasses: AssetClass[] = [
    'STOCK',
    'ETF',
    'FOREX',
    'CRYPTO',
    'INDEX',
    'COMMODITY',
    'FUTURES',
  ];

  private state = new Map<
    string,
    {
      price: number;
      open: number;
      high: number;
      low: number;
      volume: number;
      candles: Map<Timeframe, OHLCVCandle[]>;
    }
  >();
  private timer: NodeJS.Timeout | null = null;

  isConfigured(): boolean {
    if (serverConfig.isProduction && serverConfig.marketDataMode === 'live') {
      return false;
    }
    return serverConfig.marketDataMode !== 'live';
  }

  supportsAsset(_asset: AssetDefinition): boolean {
    return this.isConfigured();
  }

  private ensureState(asset: AssetDefinition) {
    let entry = this.state.get(asset.symbol);
    if (!entry) {
      // Deterministic slight initial variance around basePrice
      const seedOffset =
        ((asset.symbol.charCodeAt(0) + asset.symbol.charCodeAt(asset.symbol.length - 1)) % 11 - 5) *
        0.0012;
      const open = Number((asset.basePrice * (1 - seedOffset)).toFixed(asset.decimals));
      const price = asset.basePrice;
      entry = {
        price,
        open,
        high: Math.max(price, open) * 1.002,
        low: Math.min(price, open) * 0.998,
        volume: asset.assetClass === 'CRYPTO' ? 18500 : 1420000,
        candles: new Map(),
      };
      this.state.set(asset.symbol, entry);
    }
    return entry;
  }

  async getQuote(asset: AssetDefinition): Promise<MarketQuote | null> {
    if (!this.isConfigured()) return null;
    const st = this.ensureState(asset);
    const spread = Math.max(asset.tickSize, st.price * 0.00025);
    const { status, session } = getAssetMarketStatus(asset);
    const change = st.price - st.open;
    const changePercent = st.open > 0 ? (change / st.open) * 100 : 0;

    return {
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
      exchange: asset.exchange,
      region: asset.region,
      currency: asset.currency,
      price: Number(st.price.toFixed(asset.decimals)),
      bid: Number((st.price - spread / 2).toFixed(asset.decimals)),
      ask: Number((st.price + spread / 2).toFixed(asset.decimals)),
      open: Number(st.open.toFixed(asset.decimals)),
      high: Number(st.high.toFixed(asset.decimals)),
      low: Number(st.low.toFixed(asset.decimals)),
      previousClose: Number(st.open.toFixed(asset.decimals)),
      volume: Math.round(st.volume),
      change: Number(change.toFixed(asset.decimals)),
      changePercent: Number(changePercent.toFixed(2)),
      marketStatus: status,
      tradingSession: session,
      dataQuality: 'SIMULATED',
      provider: this.name,
      updatedAt: new Date().toISOString(),
      decimals: asset.decimals,
    };
  }

  async getHistoricalCandles(
    asset: AssetDefinition,
    timeframe: Timeframe,
    limit = 160
  ): Promise<HistoricalDataResult | null> {
    if (!this.isConfigured()) return null;
    const st = this.ensureState(asset);
    let series = st.candles.get(timeframe);
    if (!series) {
      series = this.generateHistoricalSeries(asset, timeframe, limit, st.price);
      st.candles.set(timeframe, series);
    }

    return {
      symbol: asset.symbol,
      timeframe,
      candles: series.slice(-limit),
      dataQuality: 'SIMULATED',
      provider: this.name,
      attribution: this.attribution,
    };
  }

  private generateHistoricalSeries(
    asset: AssetDefinition,
    timeframe: Timeframe,
    count: number,
    endPrice: number
  ): OHLCVCandle[] {
    const step = getTimeframeSeconds(timeframe);
    const nowSec = Math.floor(Date.now() / 1000);
    const alignedEnd = nowSec - (nowSec % step);
    const candles: OHLCVCandle[] = [];
    const volScale = asset.volatility * Math.sqrt(step / 60);

    // Build backward then normalize end price smoothly
    let price = endPrice;
    const closes: number[] = [price];
    for (let i = 1; i < count; i++) {
      const wave = Math.sin(i * 0.23) * volScale * 0.35;
      const pseudo = Math.sin(i * 12.9898 + asset.symbol.charCodeAt(0)) * 43758.5453;
      const rand = (pseudo - Math.floor(pseudo)) - 0.5;
      price = Math.max(asset.tickSize * 10, price / (1 + rand * volScale + wave));
      closes.unshift(price);
    }

    let prevClose = closes[0];
    for (let i = 0; i < count; i++) {
      const time = alignedEnd - (count - 1 - i) * step;
      const close = Number(closes[i].toFixed(asset.decimals));
      const open = Number(prevClose.toFixed(asset.decimals));
      const wick = Math.max(asset.tickSize, Math.abs(close - open) * 0.7 + close * volScale * 0.4);
      const high = Number((Math.max(open, close) + wick).toFixed(asset.decimals));
      const low = Number(Math.max(asset.tickSize, Math.min(open, close) - wick).toFixed(asset.decimals));
      const volume = Math.round(
        (asset.assetClass === 'CRYPTO' ? 420 : 32000) * (0.6 + Math.abs(Math.sin(i * 0.7)))
      );
      candles.push({ time, open, high, low, close, volume });
      prevClose = close;
    }

    return candles;
  }

  startLiveStream(
    assets: AssetDefinition[],
    onTick: (quote: MarketQuote) => void
  ): void {
    if (!this.isConfigured()) return;
    if (this.timer) clearInterval(this.timer);

    this.timer = setInterval(async () => {
      for (const asset of assets) {
        const st = this.ensureState(asset);
        const deltaPct = (Math.random() - 0.498) * asset.volatility * 1.4;
        st.price = Math.max(asset.tickSize * 10, st.price * (1 + deltaPct));
        st.high = Math.max(st.high, st.price);
        st.low = Math.min(st.low, st.price);
        st.volume += Math.round(Math.random() * 120);

        // Update latest simulated candle if cached
        for (const [tf, series] of st.candles.entries()) {
          if (series.length > 0) {
            const step = getTimeframeSeconds(tf);
            const nowSec = Math.floor(Date.now() / 1000);
            const barTime = nowSec - (nowSec % step);
            const last = series[series.length - 1];
            const rounded = Number(st.price.toFixed(asset.decimals));
            if (last.time === barTime) {
              last.close = rounded;
              last.high = Math.max(last.high, rounded);
              last.low = Math.min(last.low, rounded);
              last.volume += 5;
            } else if (barTime > last.time) {
              series.push({
                time: barTime,
                open: last.close,
                high: Math.max(last.close, rounded),
                low: Math.min(last.close, rounded),
                close: rounded,
                volume: 10,
              });
              if (series.length > 300) series.shift();
            }
          }
        }

        const q = await this.getQuote(asset);
        if (q) onTick(q);
      }
    }, 1500);
    this.timer.unref();
  }

  stopLiveStream(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
