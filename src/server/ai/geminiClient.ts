import { GoogleGenAI } from '@google/genai';

export type GeminiChatModelId =
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export type GeminiRoleId =
  | 'market_analyst'
  | 'prop_coach'
  | 'quant_strategist'
  | 'mt5_specialist';

export const GEMINI_CHAT_MODELS: {
  id: GeminiChatModelId;
  label: string;
  tier: 'Standard' | 'Paid Key Recommended';
  bestFor: string;
}[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tier: 'Standard',
    bestFor: 'General trading Q&A, news summaries, and everyday market analysis',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    tier: 'Standard',
    bestFor: 'Ultra-fast definitions, quick ticker checks, and low-latency replies',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    tier: 'Paid Key Recommended',
    bestFor: 'Complex interactive multi-step trade planning & scenario analysis',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    tier: 'Paid Key Recommended',
    bestFor: 'Deep reasoning, risk architecture, and cross-market macro diagnostics',
  },
];

export const GEMINI_ROLE_PRESETS: Record<
  GeminiRoleId,
  { id: GeminiRoleId; label: string; systemInstruction: string }
> = {
  market_analyst: {
    id: 'market_analyst',
    label: 'Global Markets Analyst',
    systemInstruction:
      'You are an institutional multi-asset markets analyst inside RR Markets covering Forex, CME Futures, Stocks, Indices, Commodities, and Crypto. Explain macro catalysts, price structure, and risk clearly and concisely. Include a brief reminder that outputs are educational and analytical only, not personalized financial advice.',
  },
  prop_coach: {
    id: 'prop_coach',
    label: 'Prop Firm Risk Coach',
    systemInstruction:
      'You are a funded prop-trading risk coach for RR Markets (covering 2-Step Stellar, 1-Step Express, Zero Instant, Futures Flex EOD, Futures Standard, and Futures Rapid). Help traders calculate lot/contract risk, protect daily loss limits, and manage trailing drawdown floors without over-leveraging. Keep explanations practical and numbers-first.',
  },
  quant_strategist: {
    id: 'quant_strategist',
    label: 'Technical & Quant Strategist',
    systemInstruction:
      'You are a quantitative technical strategist inside RR Markets. Analyze EMA/SMA crossovers, RSI divergence, MACD momentum, VWAP mean-reversion, Bollinger squeezes, and key support/resistance levels. Emphasize defined risk-to-reward ratios and invalidation levels.',
  },
  mt5_specialist: {
    id: 'mt5_specialist',
    label: 'MT5 & Platform Specialist',
    systemInstruction:
      'You are a trading platform & MetaTrader 5 integration specialist for RR Markets. Guide traders through connecting external MT5 accounts worldwide using the RRMarkets_Global_Bridge.mq5 EA, configuring WebRequest permissions, or trading on the RRMarkets-Demo-Global company server.',
  },
};

export const GEMINI_VOICES = ['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir'] as const;

export class GeminiConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'GeminiConfigError';
    this.statusCode = statusCode;
  }
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiConfigError(
      'GEMINI_API_KEY is not configured. Please add a valid Gemini API key in Settings > Secrets.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractGeminiErrorMessage(err: unknown): string {
  let msg = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  // Unwrap nested JSON error strings returned by @google/genai SDK (up to 3 layers)
  for (let depth = 0; depth < 3; depth++) {
    const trimmed = msg.trim();
    if (!trimmed.startsWith('{')) break;
    try {
      const parsed = JSON.parse(trimmed) as {
        message?: string;
        error?: { message?: string; status?: string };
      };
      const inner = parsed?.error?.message || parsed?.message;
      if (typeof inner === 'string' && inner.trim().length > 0 && inner !== msg) {
        msg = inner;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return msg.trim();
}

export function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const extracted = extractGeminiErrorMessage(err);
  const combined = `${raw} ${extracted}`.toUpperCase();
  return (
    combined.includes('503') ||
    combined.includes('UNAVAILABLE') ||
    combined.includes('SERVICE UNAVAILABLE') ||
    combined.includes('HIGH DEMAND') ||
    combined.includes('OVERLOADED') ||
    combined.includes('ECONNRESET') ||
    combined.includes('ETIMEDOUT')
  );
}

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 650
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries || !isTransientGeminiError(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 180);
      const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof GeminiConfigError) {
    return { status: err.statusCode, message: err.message };
  }

  const raw = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  const readable = extractGeminiErrorMessage(err);
  const upper = `${raw} ${readable}`.toUpperCase();

  if (
    upper.includes('503') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('SERVICE UNAVAILABLE') ||
    upper.includes('HIGH DEMAND')
  ) {
    return {
      status: 503,
      message:
        'This Gemini model is currently experiencing high demand (503 Service Unavailable). Spikes are usually temporary—please retry in a moment or switch to Gemini 3.1 Flash Lite.',
    };
  }
  if (upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API permission denied (403). Verify GEMINI_API_KEY in Settings > Secrets or select a billing-enabled API key for paid models.',
    };
  }
  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('INVALID ARGUMENT') ||
    upper.includes('400')
  ) {
    return {
      status: 400,
      message: `Gemini API request rejected: ${readable}. Check GEMINI_API_KEY and model inputs in Settings > Secrets.`,
    };
  }
  if (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('429') ||
    upper.includes('QUOTA')
  ) {
    return {
      status: 429,
      message:
        'Quota exhausted or paid API key required (429). Upgrade or select a billing-enabled Gemini API key in Settings > Secrets to use paid-tier models.',
    };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model was not found or unavailable: ${readable}`,
    };
  }

  return { status: 502, message: readable || 'Upstream Gemini service error.' };
}
