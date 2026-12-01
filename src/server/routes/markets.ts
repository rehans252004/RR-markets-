import { Router } from 'express';
import type { Timeframe } from '../../shared/types';
import { ASSET_CATALOG, getAssetDefinition } from '../../shared/assets';
import { marketDataService } from '../providers/marketDataService';
import {
  analyzeBreakingNewsHeadline,
  generateLiveNewsSuggestions,
} from '../markets/newsSuggestionEngine';
import { getGlobalMarketSessions } from '../providers/types';
import { sanitizeSymbol, sanitizeText } from '../security/sanitize';

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', 'MAX'];

export function createMarketsRouter(): Router {
  const router = Router();

  router.get('/overview', async (_req, res) => {
    try {
      const quotes = await marketDataService.getAllQuotes();
      const sortedByGain = [...quotes].sort((a, b) => b.changePercent - a.changePercent);
      const sortedByVolume = [...quotes].sort((a, b) => b.volume - a.volume);
      const indicesAndFutures = quotes.filter(
        (q) => q.assetClass === 'INDEX' || q.assetClass === 'FUTURES'
      );

      res.json({
        quotes,
        indicesAndFutures,
        topGainers: sortedByGain.slice(0, 5),
        topLosers: [...sortedByGain].reverse().slice(0, 5),
        mostActive: sortedByVolume.slice(0, 5),
        trending: quotes.filter((q) =>
          ['BTCUSD', 'NVDA', 'EURUSD', 'XAUUSD', 'ES', 'SPY'].includes(q.symbol)
        ),
        sessions: getGlobalMarketSessions(),
        providerStatus: marketDataService.getProviderStatus(),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load market overview.' });
    }
  });

  router.get('/sparklines', async (_req, res) => {
    try {
      const sparklines = await marketDataService.getSparklines24h();
      res.json({ sparklines });
    } catch {
      res.status(500).json({ error: 'Failed to load 24h market sparklines.' });
    }
  });

  router.get('/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const assetClass =
      typeof req.query.assetClass === 'string' ? req.query.assetClass : 'ALL';
    const matches = marketDataService.searchAssets(q, assetClass);
    const enriched = await Promise.all(
      matches.map(async (asset) => {
        const quote = await marketDataService.getQuote(asset.symbol);
        return { asset, quote };
      })
    );
    res.json({ results: enriched });
  });

  router.get('/quote/:symbol', async (req, res) => {
    const symbol = sanitizeSymbol(req.params.symbol);
    const asset = getAssetDefinition(symbol);
    if (!asset) {
      res.status(404).json({ error: `Symbol "${symbol}" is not supported.` });
      return;
    }
    const quote = await marketDataService.getQuote(symbol);
    if (!quote) {
      res.status(503).json({ error: `Quote unavailable for ${symbol}.` });
      return;
    }
    res.json({ asset, quote });
  });

  router.get('/history/:symbol', async (req, res) => {
    const symbol = sanitizeSymbol(req.params.symbol);
    const tfParam = String(req.query.timeframe || '1h') as Timeframe;
    const timeframe = VALID_TIMEFRAMES.includes(tfParam) ? tfParam : '1h';
    const limit = Math.min(300, Math.max(20, Number(req.query.limit) || 160));

    const asset = getAssetDefinition(symbol);
    if (!asset) {
      res.status(404).json({ error: `Symbol "${symbol}" is not supported.` });
      return;
    }

    const result = await marketDataService.getHistoricalCandles(symbol, timeframe, limit);
    res.json(result);
  });

  router.get('/news', async (req, res) => {
    const symbol =
      typeof req.query.symbol === 'string' && req.query.symbol.trim()
        ? sanitizeSymbol(req.query.symbol)
        : undefined;
    const region = typeof req.query.region === 'string' ? req.query.region : 'ALL';
    const category =
      typeof req.query.category === 'string' ? req.query.category : 'ALL';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;

    const articles = await marketDataService.getNews({ symbol, region, category, q });
    res.json({
      articles,
      disclaimer:
        'News and market commentary are provided for informational and educational purposes only, not financial advice.',
    });
  });

  router.get('/calendar', (_req, res) => {
    res.json({
      events: marketDataService.getEconomicCalendar(),
    });
  });

  router.get('/providers', (_req, res) => {
    res.json(marketDataService.getProviderStatus());
  });

  router.get('/catalog', (_req, res) => {
    res.json({ assets: ASSET_CATALOG });
  });

  router.get('/suggestions', async (req, res) => {
    try {
      const assetClass =
        typeof req.query.assetClass === 'string' ? req.query.assetClass : 'ALL';
      const suggestions = await generateLiveNewsSuggestions(assetClass);
      res.json({
        suggestions,
        updatedAt: new Date().toISOString(),
        disclaimer:
          'News-driven pair suggestions combine headline/macro catalysts with technical momentum for educational & analytical screening only — not financial advice.',
      });
    } catch {
      res.status(500).json({ error: 'Failed to generate news pair suggestions.' });
    }
  });

  router.post('/analyze-news', async (req, res) => {
    try {
      const headline = sanitizeText(req.body?.headline || '', 280);
      if (!headline) {
        res.status(400).json({ error: 'Enter a breaking news headline or macro keyword.' });
        return;
      }
      const suggestions = await analyzeBreakingNewsHeadline(headline);
      res.json({
        headline,
        suggestions,
        disclaimer:
          'Educational news-to-pair screening only — confirm risk limits before executing any trade.',
      });
    } catch {
      res.status(500).json({ error: 'Failed to analyze news headline.' });
    }
  });

  return router;
}
