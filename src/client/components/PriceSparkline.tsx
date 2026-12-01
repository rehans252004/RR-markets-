import { area, curveMonotoneX, extent, line, scaleLinear } from 'd3';
import { useId, useMemo } from 'react';

interface PriceSparklineProps {
  data?: number[];
  currentPrice?: number;
  changePercent?: number;
  width?: number;
  height?: number;
  symbol: string;
  className?: string;
}

export function PriceSparkline({
  data,
  currentPrice,
  changePercent = 0,
  width = 92,
  height = 28,
  symbol,
  className = '',
}: PriceSparklineProps) {
  const gradId = useId().replace(/:/g, '');

  const points = useMemo(() => {
    if (!data || data.length === 0) return [];
    const base = data.filter((n) => Number.isFinite(n));
    if (base.length === 0) return [];
    if (typeof currentPrice === 'number' && Number.isFinite(currentPrice)) {
      const next = [...base];
      next[next.length - 1] = currentPrice;
      return next;
    }
    return base;
  }, [data, currentPrice]);

  const computed = useMemo(() => {
    if (points.length < 2) return null;

    const padX = 2;
    const padY = 3;
    const [rawMin, rawMax] = extent(points) as [number, number];
    const span = rawMax - rawMin || Math.abs(rawMax) * 0.002 || 1;
    const min = rawMin - span * 0.08;
    const max = rawMax + span * 0.08;

    const xScale = scaleLinear()
      .domain([0, points.length - 1])
      .range([padX, width - padX]);

    const yScale = scaleLinear()
      .domain([min, max])
      .range([height - padY, padY]);

    const lineGen = line<number>()
      .x((_, i) => xScale(i))
      .y((d) => yScale(d))
      .curve(curveMonotoneX);

    const areaGen = area<number>()
      .x((_, i) => xScale(i))
      .y0(height - padY)
      .y1((d) => yScale(d))
      .curve(curveMonotoneX);

    const linePath = lineGen(points) || '';
    const areaPath = areaGen(points) || '';
    const lastX = xScale(points.length - 1);
    const lastY = yScale(points[points.length - 1]);
    const baselineY = yScale(points[0]);

    return { linePath, areaPath, lastX, lastY, baselineY };
  }, [points, width, height]);

  const isPositive =
    points.length >= 2
      ? points[points.length - 1] >= points[0] || changePercent >= 0
      : changePercent >= 0;
  const strokeColor = isPositive ? 'var(--ok)' : 'var(--err)';

  if (!computed) {
    return (
      <div
        aria-hidden="true"
        style={{ width, height }}
        className={`inline-flex items-center justify-center ${className}`}
      >
        <div className="h-[2px] w-full rounded-full bg-[var(--line)] opacity-60" />
      </div>
    );
  }

  const directionText = isPositive ? 'upward' : 'downward';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${symbol} 24h ${directionText} price trend`}
      className={`inline-block shrink-0 overflow-visible ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
          <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
        </linearGradient>
      </defs>
      <line
        x1={2}
        x2={width - 2}
        y1={computed.baselineY}
        y2={computed.baselineY}
        stroke="var(--mute)"
        strokeOpacity={0.22}
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      <path d={computed.areaPath} fill={`url(#${gradId})`} />
      <path
        d={computed.linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={computed.lastX}
        cy={computed.lastY}
        r={2.1}
        fill={strokeColor}
      />
    </svg>
  );
}
