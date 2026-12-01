interface Change24hLabelProps {
  changePercent?: number | null;
  showPrefix?: boolean;
  size?: 'xs' | 'sm';
  className?: string;
}

export function format24hChangeText(changePercent: number): string {
  const rounded = Number(changePercent.toFixed(2));
  const normalized = Math.abs(rounded) < 0.005 ? 0 : rounded;
  const sign = normalized > 0 ? '+' : '';
  return `${sign}${normalized.toFixed(2)}%`;
}

export function Change24hLabel({
  changePercent,
  showPrefix = true,
  size = 'xs',
  className = '',
}: Change24hLabelProps) {
  if (changePercent == null || Number.isNaN(changePercent)) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface-alt)] px-1.5 py-0.5 font-mono tabular-nums font-semibold text-[var(--mute)] whitespace-nowrap shrink-0 ${
          size === 'sm' ? 'text-xs' : 'text-[11px]'
        } ${className}`}
      >
        {showPrefix && (
          <span className="font-sans text-[10px] font-medium opacity-75">24h</span>
        )}
        <span>—</span>
      </span>
    );
  }

  const rounded = Number(changePercent.toFixed(2));
  const isPositive = rounded > 0;
  const isNegative = rounded < 0;
  const formatted = format24hChangeText(changePercent);

  const toneClass = isPositive
    ? 'border-emerald-600/25 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-400'
    : isNegative
      ? 'border-red-600/25 bg-red-500/12 text-red-700 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-400'
      : 'border-[var(--line)] bg-[var(--surface-alt)] text-[var(--mute)]';

  const arrow = isPositive ? '▲' : isNegative ? '▼' : '–';

  return (
    <span
      title={`24-hour price change: ${formatted}`}
      aria-label={`24-hour change ${formatted}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${
        size === 'sm' ? 'text-xs' : 'text-[11px]'
      } ${toneClass} ${className}`}
    >
      {showPrefix && (
        <span className="font-sans text-[10px] font-medium opacity-80">24h</span>
      )}
      <span aria-hidden="true" className="text-[9px] leading-none">
        {arrow}
      </span>
      <span>{formatted}</span>
    </span>
  );
}
