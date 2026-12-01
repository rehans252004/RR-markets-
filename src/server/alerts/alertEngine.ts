import crypto from 'crypto';
import type { Database } from 'better-sqlite3';
import type {
  AlertConditionType,
  MarketQuote,
  MarketStatus,
  NewsArticle,
  NotificationItem,
} from '../../shared/types';
import { calculateEMA, calculateRSI } from '../../shared/indicators';
import { marketDataService } from '../providers/marketDataService';
import { recordServerError } from '../security/audit';

interface AlertDbRow {
  id: string;
  user_id: string;
  symbol: string;
  condition_type: AlertConditionType;
  threshold_value: number;
  keyword: string | null;
  channels_json: string;
  cooldown_minutes: number;
  active: number;
  last_triggered_at: string | null;
  trigger_count: number;
}

export class AlertEngine {
  private lastMarketStatus = new Map<string, MarketStatus>();
  private lastVolume = new Map<string, number>();
  private indicatorCheckStamp = new Map<string, number>();

  async evaluateQuoteTick(
    db: Database,
    quote: MarketQuote,
    onNotification: (userId: string, item: NotificationItem) => void
  ): Promise<void> {
    const prevStatus = this.lastMarketStatus.get(quote.symbol);
    this.lastMarketStatus.set(quote.symbol, quote.marketStatus);

    const prevVol = this.lastVolume.get(quote.symbol) || quote.volume;
    this.lastVolume.set(quote.symbol, quote.volume);

    const rows = db
      .prepare(
        `SELECT * FROM alerts WHERE active = 1 AND (symbol = ? OR symbol = '*')`
      )
      .all(quote.symbol) as AlertDbRow[];

    if (rows.length === 0) return;

    const nowMs = Date.now();

    for (const alert of rows) {
      // Enforce cooldown to prevent duplicate alerts
      if (alert.last_triggered_at) {
        const elapsedMs = nowMs - new Date(alert.last_triggered_at).getTime();
        if (elapsedMs < alert.cooldown_minutes * 60 * 1000) {
          continue;
        }
      }

      let triggeredTitle = '';
      let triggeredMsg = '';

      switch (alert.condition_type) {
        case 'PRICE_ABOVE':
          if (quote.price >= alert.threshold_value) {
            triggeredTitle = `${quote.symbol} Price Alert`;
            triggeredMsg = `${quote.symbol} reached ${quote.price.toFixed(
              quote.decimals
            )} (above ${alert.threshold_value}).`;
          }
          break;
        case 'PRICE_BELOW':
          if (quote.price <= alert.threshold_value) {
            triggeredTitle = `${quote.symbol} Price Alert`;
            triggeredMsg = `${quote.symbol} fell to ${quote.price.toFixed(
              quote.decimals
            )} (below ${alert.threshold_value}).`;
          }
          break;
        case 'PCT_CHANGE_ABOVE':
          if (quote.changePercent >= alert.threshold_value) {
            triggeredTitle = `${quote.symbol} Surge Alert`;
            triggeredMsg = `${quote.symbol} moved +${quote.changePercent.toFixed(
              2
            )}% (threshold +${alert.threshold_value}%).`;
          }
          break;
        case 'PCT_CHANGE_BELOW':
          if (quote.changePercent <= -Math.abs(alert.threshold_value)) {
            triggeredTitle = `${quote.symbol} Drop Alert`;
            triggeredMsg = `${quote.symbol} moved ${quote.changePercent.toFixed(
              2
            )}% (threshold -${Math.abs(alert.threshold_value)}%).`;
          }
          break;
        case 'VOLUME_SPIKE':
          if (prevVol > 0 && quote.volume > prevVol * (1 + alert.threshold_value / 100)) {
            triggeredTitle = `${quote.symbol} Volume Spike`;
            triggeredMsg = `${quote.symbol} volume jumped above ${alert.threshold_value}% baseline.`;
          }
          break;
        case 'MARKET_OPEN':
          if (prevStatus && prevStatus !== 'OPEN' && quote.marketStatus === 'OPEN') {
            triggeredTitle = `${quote.symbol} Market Open`;
            triggeredMsg = `${quote.symbol} (${quote.exchange}) session is now OPEN.`;
          }
          break;
        case 'MARKET_CLOSE':
          if (prevStatus && prevStatus === 'OPEN' && quote.marketStatus === 'CLOSED') {
            triggeredTitle = `${quote.symbol} Market Closed`;
            triggeredMsg = `${quote.symbol} (${quote.exchange}) session has CLOSED.`;
          }
          break;
        case 'RSI_OVERBOUGHT':
        case 'RSI_OVERSOLD':
        case 'EMA_CROSS_ABOVE': {
          const checkKey = `${alert.id}`;
          const lastCheck = this.indicatorCheckStamp.get(checkKey) || 0;
          if (nowMs - lastCheck < 30000) break;
          this.indicatorCheckStamp.set(checkKey, nowMs);

          const hist = await marketDataService.getHistoricalCandles(quote.symbol, '1h', 60);
          if (hist.candles.length >= 25) {
            if (alert.condition_type === 'RSI_OVERBOUGHT') {
              const rsi = calculateRSI(hist.candles, 14);
              const lastRsi = rsi[rsi.length - 1]?.value;
              if (lastRsi !== undefined && lastRsi >= (alert.threshold_value || 70)) {
                triggeredTitle = `${quote.symbol} RSI Overbought`;
                triggeredMsg = `${quote.symbol} 1h RSI(14) is ${lastRsi.toFixed(
                  1
                )} (≥ ${alert.threshold_value || 70}).`;
              }
            } else if (alert.condition_type === 'RSI_OVERSOLD') {
              const rsi = calculateRSI(hist.candles, 14);
              const lastRsi = rsi[rsi.length - 1]?.value;
              if (lastRsi !== undefined && lastRsi <= (alert.threshold_value || 30)) {
                triggeredTitle = `${quote.symbol} RSI Oversold`;
                triggeredMsg = `${quote.symbol} 1h RSI(14) is ${lastRsi.toFixed(
                  1
                )} (≤ ${alert.threshold_value || 30}).`;
              }
            } else if (alert.condition_type === 'EMA_CROSS_ABOVE') {
              const ema = calculateEMA(hist.candles, Math.max(5, alert.threshold_value || 21));
              const lastEma = ema[ema.length - 1]?.value;
              if (lastEma !== undefined && quote.price > lastEma) {
                triggeredTitle = `${quote.symbol} EMA Crossover`;
                triggeredMsg = `${quote.symbol} crossed above EMA(${
                  alert.threshold_value || 21
                }) at ${quote.price.toFixed(quote.decimals)}.`;
              }
            }
          }
          break;
        }
        default:
          break;
      }

      if (triggeredTitle) {
        this.recordAndNotify(db, alert, triggeredTitle, triggeredMsg, onNotification);
      }
    }
  }

  evaluateNewsKeywords(
    db: Database,
    articles: NewsArticle[],
    onNotification: (userId: string, item: NotificationItem) => void
  ): void {
    const rows = db
      .prepare(
        `SELECT * FROM alerts WHERE active = 1 AND condition_type = 'NEWS_KEYWORD' AND keyword IS NOT NULL`
      )
      .all() as AlertDbRow[];
    if (rows.length === 0) return;

    for (const alert of rows) {
      const kw = (alert.keyword || '').trim().toLowerCase();
      if (!kw) continue;
      const match = articles.find(
        (a) =>
          (alert.symbol === '*' || a.symbols.includes(alert.symbol)) &&
          (a.title.toLowerCase().includes(kw) || a.summary.toLowerCase().includes(kw))
      );
      if (match) {
        const dedupeKey = `news:${alert.id}:${match.id}`;
        this.recordAndNotify(
          db,
          alert,
          `News Keyword: "${alert.keyword}"`,
          `${match.title} (${match.source})`,
          onNotification,
          dedupeKey
        );
      }
    }
  }

  private recordAndNotify(
    db: Database,
    alert: AlertDbRow,
    title: string,
    message: string,
    onNotification: (userId: string, item: NotificationItem) => void,
    explicitDedupeKey?: string
  ): void {
    const now = new Date().toISOString();
    const bucketMinute = Math.floor(Date.now() / (Math.max(1, alert.cooldown_minutes) * 60000));
    const dedupeKey = explicitDedupeKey || `alert:${alert.id}:${bucketMinute}`;
    const notifId = crypto.randomUUID();

    try {
      let playAudio = true;
      let soundTone: 'profit' | 'stoploss' | 'neutral' = 'neutral';
      try {
        const channels = JSON.parse(alert.channels_json || '{}') as {
          audio?: boolean;
          soundTone?: string;
        };
        playAudio = channels.audio !== false;
        if (channels.soundTone === 'profit') {
          soundTone = 'profit';
        } else if (channels.soundTone === 'stoploss') {
          soundTone = 'stoploss';
        } else if (channels.soundTone === 'chime') {
          soundTone = 'neutral';
        } else {
          if (
            alert.condition_type === 'PRICE_ABOVE' ||
            alert.condition_type === 'PCT_CHANGE_ABOVE' ||
            alert.condition_type === 'EMA_CROSS_ABOVE' ||
            alert.condition_type === 'RSI_OVERSOLD'
          ) {
            soundTone = 'profit';
          } else if (
            alert.condition_type === 'PRICE_BELOW' ||
            alert.condition_type === 'PCT_CHANGE_BELOW' ||
            alert.condition_type === 'RSI_OVERBOUGHT'
          ) {
            soundTone = 'stoploss';
          } else {
            soundTone = 'neutral';
          }
        }
      } catch {
        // default to profit/stoploss auto inference
      }

      const insert = db.prepare(
        `INSERT OR IGNORE INTO notifications (id, user_id, alert_id, title, message, category, channel, read, dedupe_key, created_at)
         VALUES (?, ?, ?, ?, ?, 'alert', 'in_app', 0, ?, ?)`
      );
      const result = insert.run(
        notifId,
        alert.user_id,
        alert.id,
        title,
        message,
        dedupeKey,
        now
      );
      if (result.changes === 0) return; // Deduplicated

      db.prepare(
        `UPDATE alerts SET last_triggered_at = ?, trigger_count = trigger_count + 1 WHERE id = ?`
      ).run(now, alert.id);

      onNotification(alert.user_id, {
        id: notifId,
        alertId: alert.id,
        title,
        message,
        category: 'alert',
        channel: 'in_app',
        read: false,
        createdAt: now,
        soundTone,
        playAudio,
      });
    } catch (err) {
      recordServerError('alert_notify', err);
    }
  }
}

export const alertEngine = new AlertEngine();
