import type { AlertConditionType, AlertSoundTone } from '../../shared/types';

export type ResolvedSoundTone = 'profit' | 'stoploss' | 'neutral';

let sharedAudioCtx: AudioContext | null = null;
let unlockBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function initAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;

  const unlock = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function resolveAlertSoundTone(
  conditionType: AlertConditionType,
  configuredTone?: AlertSoundTone
): ResolvedSoundTone {
  if (configuredTone === 'profit') return 'profit';
  if (configuredTone === 'stoploss') return 'stoploss';
  if (configuredTone === 'chime') return 'neutral';

  switch (conditionType) {
    case 'PRICE_ABOVE':
    case 'PCT_CHANGE_ABOVE':
    case 'EMA_CROSS_ABOVE':
    case 'RSI_OVERSOLD':
      return 'profit';
    case 'PRICE_BELOW':
    case 'PCT_CHANGE_BELOW':
    case 'RSI_OVERBOUGHT':
      return 'stoploss';
    default:
      return 'neutral';
  }
}

function scheduleTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    startOffset: number;
    duration: number;
    peakGain: number;
    type: OscillatorType;
    filterCutoff?: number;
  }
): void {
  const start = ctx.currentTime + opts.startOffset;
  const end = start + opts.duration;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(opts.peakGain, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  if (opts.filterCutoff) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterCutoff, start);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

/**
 * Plays a subtle, refined trading-desk audio chime via Web Audio API:
 * - 'profit': ascending crisp C5 -> G5 bell interval
 * - 'stoploss': warm muted descending E4 -> B3 interval
 * - 'neutral': single soft A5 studio ping
 */
export function playAlertSound(
  tone: ResolvedSoundTone = 'neutral',
  volume = 0.12
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    const safeVol = Math.max(0.02, Math.min(0.28, volume));
    if (tone === 'profit') {
      // Warm ascending major-fifth institutional chime
      scheduleTone(ctx, {
        freq: 523.25, // C5
        startOffset: 0,
        duration: 0.16,
        peakGain: safeVol * 0.85,
        type: 'sine',
      });
      scheduleTone(ctx, {
        freq: 783.99, // G5
        startOffset: 0.085,
        duration: 0.24,
        peakGain: safeVol,
        type: 'sine',
      });
      scheduleTone(ctx, {
        freq: 1567.98, // soft G6 shimmer
        startOffset: 0.085,
        duration: 0.18,
        peakGain: safeVol * 0.2,
        type: 'sine',
      });
      return;
    }

    if (tone === 'stoploss') {
      // Calm, muted descending fifth warning tone (softened via low-pass filter)
      scheduleTone(ctx, {
        freq: 329.63, // E4
        startOffset: 0,
        duration: 0.15,
        peakGain: safeVol * 0.85,
        type: 'triangle',
        filterCutoff: 880,
      });
      scheduleTone(ctx, {
        freq: 246.94, // B3
        startOffset: 0.095,
        duration: 0.24,
        peakGain: safeVol * 0.95,
        type: 'triangle',
        filterCutoff: 760,
      });
      return;
    }

    // Neutral studio ping
    scheduleTone(ctx, {
      freq: 880, // A5
      startOffset: 0,
      duration: 0.15,
      peakGain: safeVol * 0.72,
      type: 'sine',
    });
  };

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(trigger)
      .catch(() => {});
  } else {
    trigger();
  }
}
