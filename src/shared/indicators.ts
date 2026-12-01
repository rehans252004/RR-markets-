import type { OHLCVCandle } from './types';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface BollingerPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

export interface MACDPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface SupportResistanceLevel {
  price: number;
  type: 'support' | 'resistance';
  touches: number;
}

export function calculateSMA(candles: OHLCVCandle[], period: number): IndicatorPoint[] {
  if (period <= 0 || candles.length < period) return [];
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({ time: candles[i].time, value: sum / period });
    }
  }
  return result;
}

export function calculateEMA(candles: OHLCVCandle[], period: number): IndicatorPoint[] {
  if (period <= 0 || candles.length < period) return [];
  const k = 2 / (period + 1);
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let ema = sum / period;
  result.push({ time: candles[period - 1].time, value: ema });
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({ time: candles[i].time, value: ema });
  }
  return result;
}

export function calculateRSI(candles: OHLCVCandle[], period = 14): IndicatorPoint[] {
  if (period <= 0 || candles.length <= period) return [];
  const result: IndicatorPoint[] = [];
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  const firstRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push({
    time: candles[period].time,
    value: avgLoss === 0 ? 100 : 100 - 100 / (1 + firstRs),
  });

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: candles[i].time, value: rsi });
  }
  return result;
}

export function calculateMACD(
  candles: OHLCVCandle[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDPoint[] {
  const fast = calculateEMA(candles, fastPeriod);
  const slow = calculateEMA(candles, slowPeriod);
  if (fast.length === 0 || slow.length === 0) return [];

  const fastMap = new Map(fast.map((p) => [p.time, p.value]));
  const macdLine: IndicatorPoint[] = [];
  for (const s of slow) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdLine.push({ time: s.time, value: f - s.value });
    }
  }
  if (macdLine.length < signalPeriod) return [];

  const k = 2 / (signalPeriod + 1);
  let sum = 0;
  for (let i = 0; i < signalPeriod; i++) sum += macdLine[i].value;
  let signal = sum / signalPeriod;

  const result: MACDPoint[] = [
    {
      time: macdLine[signalPeriod - 1].time,
      macd: macdLine[signalPeriod - 1].value,
      signal,
      histogram: macdLine[signalPeriod - 1].value - signal,
    },
  ];

  for (let i = signalPeriod; i < macdLine.length; i++) {
    signal = macdLine[i].value * k + signal * (1 - k);
    result.push({
      time: macdLine[i].time,
      macd: macdLine[i].value,
      signal,
      histogram: macdLine[i].value - signal,
    });
  }
  return result;
}

export function calculateBollingerBands(
  candles: OHLCVCandle[],
  period = 20,
  stdDevMultiplier = 2
): BollingerPoint[] {
  if (candles.length < period) return [];
  const result: BollingerPoint[] = [];
  for (let i = period - 1; i < candles.length; i++) {
    const slice = candles.slice(i - period + 1, i + 1);
    const mean = slice.reduce((acc, c) => acc + c.close, 0) / period;
    const variance =
      slice.reduce((acc, c) => acc + Math.pow(c.close - mean, 2), 0) / period;
    const std = Math.sqrt(variance);
    result.push({
      time: candles[i].time,
      upper: mean + stdDevMultiplier * std,
      middle: mean,
      lower: mean - stdDevMultiplier * std,
    });
  }
  return result;
}

export function calculateVWAP(candles: OHLCVCandle[]): IndicatorPoint[] {
  let cumulativeTPV = 0;
  let cumulativeVol = 0;
  let lastDay = '';
  return candles.map((c) => {
    const day = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (day !== lastDay) {
      cumulativeTPV = 0;
      cumulativeVol = 0;
      lastDay = day;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const vol = Math.max(c.volume, 1);
    cumulativeTPV += typical * vol;
    cumulativeVol += vol;
    return {
      time: c.time,
      value: cumulativeTPV / cumulativeVol,
    };
  });
}

export function calculateSupportResistance(
  candles: OHLCVCandle[],
  lookback = 5
): SupportResistanceLevel[] {
  if (candles.length < lookback * 2 + 1) return [];
  const pivots: { price: number; type: 'support' | 'resistance' }[] = [];

  for (let i = lookback; i < candles.length - lookback; i++) {
    const window = candles.slice(i - lookback, i + lookback + 1);
    const current = candles[i];
    const isHigh = window.every((c) => current.high >= c.high);
    const isLow = window.every((c) => current.low <= c.low);
    if (isHigh) pivots.push({ price: current.high, type: 'resistance' });
    if (isLow) pivots.push({ price: current.low, type: 'support' });
  }

  // Cluster pivots within 0.4% tolerance
  const clustered: SupportResistanceLevel[] = [];
  for (const p of pivots) {
    const existing = clustered.find(
      (c) => c.type === p.type && Math.abs(c.price - p.price) / p.price < 0.004
    );
    if (existing) {
      existing.price = (existing.price * existing.touches + p.price) / (existing.touches + 1);
      existing.touches += 1;
    } else {
      clustered.push({ price: p.price, type: p.type, touches: 1 });
    }
  }

  return clustered
    .sort((a, b) => b.touches - a.touches)
    .slice(0, 4);
}
