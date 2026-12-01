import crypto from 'crypto';
import { ASSET_CATALOG, getAssetDefinition } from '../../shared/assets';
import { calculateEMA, calculateRSI } from '../../shared/indicators';
import type {
  AssetDefinition,
  MarketQuote,
  NewsTradeSuggestion,
} from '../../shared/types';
import { marketDataService } from '../providers/marketDataService';

interface KeywordRule {
  keywords: string[];
  symbols: string[];
  baseBiasForBullish?: 'BUY' | 'SELL';
  usdInverseSymbols?: string[];
  label: string;
}

const NEWS_PAIR_RULES: KeywordRule[] = [
  {
    keywords: ['fed', 'fomc', 'powell', 'nonfarm', 'nfp', 'payrolls', 'cpi', 'inflation', 'treasury', 'usd', 'dollar'],
    symbols: ['EURUSD', 'USDJPY', 'XAUUSD', 'GBPUSD', 'MNQ', 'MES'],
    usdInverseSymbols: ['EURUSD', 'XAUUSD', 'GBPUSD', 'AUDUSD', 'MNQ', 'MES'],
    label: 'USD Macro & Rates Catalyst',
  },
  {
    keywords: ['ecb', 'eurozone', 'lagarde', 'euro', 'eur', 'germany', 'pmi'],
    symbols: ['EURUSD', 'GER40'],
    label: 'Eurozone Policy & Growth Catalyst',
  },
  {
    keywords: ['boe', 'bank of england', 'uk', 'gbp', 'pound', 'sterling', 'ftse'],
    symbols: ['GBPUSD', 'GBPJPY', 'UK100'],
    label: 'UK / Sterling Rate Catalyst',
  },
  {
    keywords: ['boj', 'bank of japan', 'yen', 'jpy', 'tokyo', 'ueda'],
    symbols: ['USDJPY', 'GBPJPY'],
    usdInverseSymbols: ['USDJPY', 'GBPJPY'], // Strong JPY -> USDJPY/GBPJPY DOWN
    label: 'Bank of Japan & Yen Catalyst',
  },
  {
    keywords: ['gold', 'bullion', 'safe haven', 'geopolitical', 'xau', 'silver'],
    symbols: ['XAUUSD', 'MGC', 'GC', 'XAGUSD'],
    label: 'Precious Metals & Safe-Haven Flow',
  },
  {
    keywords: ['oil', 'opec', 'crude', 'wti', 'barrel', 'energy', 'supply cut'],
    symbols: ['WTI', 'CL', 'USDCAD'],
    usdInverseSymbols: ['USDCAD'], // Higher oil -> stronger CAD -> USDCAD DOWN
    label: 'Energy Supply & Petro-Currency Catalyst',
  },
  {
    keywords: ['bitcoin', 'btc', 'crypto', 'etf inflow', 'ethereum', 'eth', 'solana', 'sol'],
    symbols: ['BTCUSD', 'ETHUSD', 'SOLUSD'],
    label: 'Digital Asset Liquidity Catalyst',
  },
  {
    keywords: ['ai', 'chip', 'semiconductor', 'nvidia', 'nvda', 'apple', 'aapl', 'microsoft', 'msft', 'nasdaq', 'tech', 's&p', 'earnings'],
    symbols: ['NVDA', 'AAPL', 'MSFT', 'QQQ', 'NQ', 'MNQ', 'ES'],
    label: 'US Tech & Equity Momentum Catalyst',
  },
];

const BULLISH_WORDS = [
  'cut',
  'dovish',
  'rally',
  'surge',
  'beat',
  'beats',
  'strong',
  'higher',
  'inflow',
  'demand',
  'bullish',
  'rebound',
  'upgrade',
  'supply cut',
  'breakout',
  'cooling inflation',
];

const BEARISH_WORDS = [
  'hike',
  'hawkish',
  'hotter',
  'hot inflation',
  'drop',
  'fall',
  'miss',
  'misses',
  'weak',
  'slowdown',
  'recession',
  'bearish',
  'downgrade',
  'selloff',
  'tariff',
];

function detectHeadlineTone(text: string): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of BULLISH_WORDS) {
    if (lower.includes(w)) score += 1;
  }
  for (const w of BEARISH_WORDS) {
    if (lower.includes(w)) score -= 1;
  }
  if (score > 0) return 'BULLISH';
  if (score < 0) return 'BEARISH';
  return 'NEUTRAL';
}

function flipBias(bias: 'BUY' | 'SELL' | 'WATCH'): 'BUY' | 'SELL' | 'WATCH' {
  if (bias === 'BUY') return 'SELL';
  if (bias === 'SELL') return 'BUY';
  return 'WATCH';
}

async function buildSuggestionForSymbol(params: {
  asset: AssetDefinition;
  quote: MarketQuote;
  catalystTitle: string;
  catalystSource: string;
  catalystType: 'NEWS' | 'CALENDAR' | 'BREAKING';
  rawBias: 'BUY' | 'SELL' | 'WATCH';
  catalystReason: string;
}): Promise<NewsTradeSuggestion> {
  const { asset, quote, catalystTitle, catalystSource, catalystType, rawBias, catalystReason } =
    params;

  let rsi14: number | null = null;
  let emaAligned = 0; // +1 bullish, -1 bearish, 0 flat

  try {
    const hist = await marketDataService.getHistoricalCandles(asset.symbol, '1h', 60);
    if (hist.candles.length >= 25) {
      const rsiArr = calculateRSI(hist.candles, 14);
      if (rsiArr.length > 0) {
        rsi14 = Number(rsiArr[rsiArr.length - 1].value.toFixed(1));
      }
      const ema9 = calculateEMA(hist.candles, 9);
      const ema21 = calculateEMA(hist.candles, 21);
      if (ema9.length > 0 && ema21.length > 0) {
        emaAligned =
          ema9[ema9.length - 1].value >= ema21[ema21.length - 1].value ? 1 : -1;
      }
    }
  } catch {
    // Fallback strictly to quote momentum if historical bars unavailable
  }

  let bias: 'BUY' | 'SELL' | 'WATCH' = rawBias;
  if (bias === 'WATCH') {
    if (emaAligned > 0 && quote.changePercent >= 0) bias = 'BUY';
    else if (emaAligned < 0 && quote.changePercent < 0) bias = 'SELL';
  }

  const reasons: string[] = [catalystReason];
  let confidence = 62;

  if (rawBias !== 'WATCH') confidence += 10;
  if (
    (bias === 'BUY' && emaAligned > 0) ||
    (bias === 'SELL' && emaAligned < 0)
  ) {
    confidence += 10;
    reasons.push('1H EMA 9/21 trend confirms direction');
  }
  if (rsi14 !== null) {
    if (bias === 'BUY' && rsi14 >= 48 && rsi14 <= 68) {
      confidence += 7;
      reasons.push(`RSI(14) at ${rsi14} shows healthy bullish room`);
    } else if (bias === 'SELL' && rsi14 <= 52 && rsi14 >= 32) {
      confidence += 7;
      reasons.push(`RSI(14) at ${rsi14} confirms bearish momentum`);
    } else {
      reasons.push(`RSI(14) currently at ${rsi14}`);
    }
  }
  if (
    (bias === 'BUY' && quote.changePercent > 0.1) ||
    (bias === 'SELL' && quote.changePercent < -0.1)
  ) {
    confidence += 5;
  }

  confidence = Math.min(92, Math.max(54, confidence));

  const stopDist = Math.max(
    asset.tickSize * 6,
    quote.price * Math.max(0.003, asset.volatility * 1.6)
  );
  const entry = quote.price;
  const stopLoss = Number(
    (bias === 'SELL' ? entry + stopDist : entry - stopDist).toFixed(asset.decimals)
  );
  const takeProfit = Number(
    (bias === 'SELL' ? entry - stopDist * 2 : entry + stopDist * 2).toFixed(
      asset.decimals
    )
  );

  return {
    id: crypto
      .createHash('sha1')
      .update(`${asset.symbol}:${catalystTitle}:${catalystType}`)
      .digest('hex')
      .slice(0, 12),
    symbol: asset.symbol,
    name: asset.name,
    assetClass: asset.assetClass,
    bias,
    confidence,
    catalystTitle,
    catalystSource,
    catalystType,
    timeframe: '1h',
    entryPrice: Number(entry.toFixed(asset.decimals)),
    stopLoss,
    takeProfit,
    riskReward: '1 : 2.0',
    reasons: reasons.slice(0, 3),
    rsi14,
    changePercent24h: quote.changePercent,
  };
}

export async function generateLiveNewsSuggestions(
  assetClassFilter = 'ALL'
): Promise<NewsTradeSuggestion[]> {
  const [articles, events, quotes] = await Promise.all([
    marketDataService.getNews({}),
    Promise.resolve(marketDataService.getEconomicCalendar()),
    marketDataService.getAllQuotes(),
  ]);

  const quoteMap = new Map(quotes.map((q) => [q.symbol, q]));
  const picked = new Map<
    string,
    {
      symbol: string;
      catalystTitle: string;
      catalystSource: string;
      catalystType: 'NEWS' | 'CALENDAR';
      rawBias: 'BUY' | 'SELL' | 'WATCH';
      reason: string;
    }
  >();

  // 1. Evaluate News Articles
  for (const article of articles.slice(0, 12)) {
    const text = `${article.title} ${article.summary}`;
    const tone =
      article.sentiment === 'Bullish'
        ? 'BULLISH'
        : article.sentiment === 'Bearish'
          ? 'BEARISH'
          : detectHeadlineTone(text);

    const matchedRule = NEWS_PAIR_RULES.find((r) =>
      r.keywords.some((kw) => text.toLowerCase().includes(kw))
    );

    const candidateSymbols = [
      ...article.symbols,
      ...(matchedRule?.symbols || []),
    ].filter((s, idx, arr) => arr.indexOf(s) === idx);

    for (const sym of candidateSymbols.slice(0, 2)) {
      if (picked.has(sym)) continue;
      let rawBias: 'BUY' | 'SELL' | 'WATCH' =
        tone === 'BULLISH' ? 'BUY' : tone === 'BEARISH' ? 'SELL' : 'WATCH';
      if (
        matchedRule?.usdInverseSymbols?.includes(sym) &&
        (article.title.toLowerCase().includes('fed') ||
          article.title.toLowerCase().includes('usd') ||
          article.title.toLowerCase().includes('rate') ||
          article.title.toLowerCase().includes('inflation'))
      ) {
        // Hawkish Fed / higher USD rates pushes EURUSD/XAUUSD down, Dovish Fed pushes them up
        if (article.title.toLowerCase().includes('cuts') || article.title.toLowerCase().includes('dovish')) {
          rawBias = 'BUY';
        }
      }

      picked.set(sym, {
        symbol: sym,
        catalystTitle: article.title,
        catalystSource: article.source,
        catalystType: 'NEWS',
        rawBias,
        reason: matchedRule
          ? `${matchedRule.label} (${article.sentiment || tone.toLowerCase()})`
          : `Active news coverage on ${sym}`,
      });
    }
  }

  // 2. Evaluate High-Impact Economic Calendar Events
  for (const ev of events.filter((e) => e.impact === 'High')) {
    const ccy = ev.currency.toUpperCase();
    const pairMap: Record<string, string[]> = {
      USD: ['EURUSD', 'USDJPY', 'XAUUSD', 'ES'],
      EUR: ['EURUSD', 'GER40'],
      GBP: ['GBPUSD', 'GBPJPY'],
      JPY: ['USDJPY', 'GBPJPY'],
    };
    for (const sym of pairMap[ccy] || []) {
      if (picked.has(sym)) continue;
      picked.set(sym, {
        symbol: sym,
        catalystTitle: `${ev.title} (${ev.country} · Forecast ${ev.forecast})`,
        catalystSource: 'Economic Calendar',
        catalystType: 'CALENDAR',
        rawBias: 'WATCH',
        reason: `High-impact ${ccy} scheduled release — monitor volatility`,
      });
    }
  }

  const results: NewsTradeSuggestion[] = [];
  for (const candidate of picked.values()) {
    const asset = getAssetDefinition(candidate.symbol);
    const quote = quoteMap.get(candidate.symbol);
    if (!asset || !quote) continue;
    if (
      assetClassFilter !== 'ALL' &&
      asset.assetClass !== assetClassFilter.toUpperCase()
    ) {
      continue;
    }
    const suggestion = await buildSuggestionForSymbol({
      asset,
      quote,
      catalystTitle: candidate.catalystTitle,
      catalystSource: candidate.catalystSource,
      catalystType: candidate.catalystType,
      rawBias: candidate.rawBias,
      catalystReason: candidate.reason,
    });
    results.push(suggestion);
  }

  return results.sort((a, b) => b.confidence - a.confidence).slice(0, 10);
}

export async function analyzeBreakingNewsHeadline(
  headline: string
): Promise<NewsTradeSuggestion[]> {
  const clean = headline.trim();
  if (!clean) return [];

  const lower = clean.toLowerCase();
  const tone = detectHeadlineTone(clean);
  const quotes = await marketDataService.getAllQuotes();
  const quoteMap = new Map(quotes.map((q) => [q.symbol, q]));

  const matchedSymbols = new Set<string>();
  let matchedRule: KeywordRule | undefined;

  // Match explicit symbol mentions first
  for (const asset of ASSET_CATALOG) {
    if (
      lower.includes(asset.symbol.toLowerCase()) ||
      lower.includes(asset.name.toLowerCase())
    ) {
      matchedSymbols.add(asset.symbol);
    }
  }

  // Match macro/currency/sector rules
  for (const rule of NEWS_PAIR_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      if (!matchedRule) matchedRule = rule;
      for (const s of rule.symbols) matchedSymbols.add(s);
    }
  }

  // Sensible broad macro fallback if general breaking news keywords entered
  if (matchedSymbols.size === 0) {
    ['EURUSD', 'XAUUSD', 'BTCUSD', 'MES'].forEach((s) => matchedSymbols.add(s));
  }

  const usdMacroNews =
    lower.includes('fed') ||
    lower.includes('powell') ||
    lower.includes('cpi') ||
    lower.includes('nfp') ||
    lower.includes('payroll') ||
    lower.includes('usd') ||
    lower.includes('dollar');

  const suggestions: NewsTradeSuggestion[] = [];
  for (const sym of Array.from(matchedSymbols).slice(0, 6)) {
    const asset = getAssetDefinition(sym);
    const quote = quoteMap.get(sym);
    if (!asset || !quote) continue;

    let rawBias: 'BUY' | 'SELL' | 'WATCH' =
      tone === 'BULLISH' ? 'BUY' : tone === 'BEARISH' ? 'SELL' : 'WATCH';

    // Handle USD currency mechanics:
    // "Fed cuts / dovish USD" -> USD weakens -> EURUSD / XAUUSD BUY, USDJPY SELL.
    // "Hot CPI / Fed hikes / hawkish USD" -> USD strengthens -> USDJPY BUY, EURUSD / XAUUSD SELL.
    if (usdMacroNews) {
      const usdStrengthSignal =
        lower.includes('hike') ||
        lower.includes('hawkish') ||
        lower.includes('hot') ||
        lower.includes('strong') ||
        lower.includes('beat') ||
        lower.includes('higher');
      const usdWeakSignal =
        lower.includes('cut') ||
        lower.includes('dovish') ||
        lower.includes('cool') ||
        lower.includes('miss') ||
        lower.includes('weak');

      if (usdStrengthSignal) {
        rawBias = sym === 'USDJPY' || sym === 'USDCAD' ? 'BUY' : 'SELL';
      } else if (usdWeakSignal) {
        rawBias = sym === 'USDJPY' || sym === 'USDCAD' ? 'SELL' : 'BUY';
      }
    } else if (matchedRule?.usdInverseSymbols?.includes(sym) && rawBias !== 'WATCH') {
      // e.g. Strong JPY or Strong Oil -> inverse for USDJPY / USDCAD
      if (lower.includes('strong') || lower.includes('hike') || lower.includes('cut supply')) {
        rawBias = flipBias(rawBias);
      }
    }

    const suggestion = await buildSuggestionForSymbol({
      asset,
      quote,
      catalystTitle: clean,
      catalystSource: 'Breaking News Analyzer',
      catalystType: 'BREAKING',
      rawBias,
      catalystReason: matchedRule
        ? `${matchedRule.label} matched "${clean.slice(0, 48)}${clean.length > 48 ? '…' : ''}"`
        : 'Headline matched active instrument momentum',
    });
    suggestions.push(suggestion);
  }

  return suggestions.sort((a, b) => b.confidence - a.confidence);
}
