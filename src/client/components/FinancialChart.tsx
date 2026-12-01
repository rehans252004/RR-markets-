import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  calculateSupportResistance,
  calculateVWAP,
} from '../../shared/indicators';
import type {
  ChartDrawing,
  ChartIndicatorConfig,
  ChartType,
  DataQuality,
  OHLCVCandle,
  Timeframe,
} from '../../shared/types';

export interface ChartOpenPosition {
  id: string;
  accountKind: 'paper' | 'prop';
  accountLabel: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  sizeLabel: string;
  entryPrice: number;
  livePrice: number;
  unrealizedPnl: number;
  decimals: number;
}

interface FinancialChartProps {
  symbol: string;
  candles: OHLCVCandle[];
  compareCandles?: OHLCVCandle[];
  compareSymbol?: string | null;
  timeframe: Timeframe;
  chartType: ChartType;
  indicators: ChartIndicatorConfig;
  drawings: ChartDrawing[];
  openPositions?: ChartOpenPosition[];
  closingPositionId?: string | null;
  dataQuality: DataQuality;
  provider: string;
  attribution: string;
  unavailableReason?: string;
  loading?: boolean;
  isDark: boolean;
  onAddDrawing: (drawing: ChartDrawing) => void;
  onClearDrawings: () => void;
  onClosePosition?: (pos: ChartOpenPosition) => void;
  onCloseAllPositions?: () => void;
}

type DrawingTool = 'none' | 'horizontal' | 'trendline';

export function FinancialChart({
  symbol,
  candles,
  compareCandles,
  compareSymbol,
  timeframe,
  chartType,
  indicators,
  drawings,
  openPositions = [],
  closingPositionId = null,
  dataQuality,
  provider,
  attribution,
  unavailableReason,
  loading,
  isDark,
  onAddDrawing,
  onClearDrawings,
  onClosePosition,
  onCloseAllPositions,
}: FinancialChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartWrapperRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const volSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const managedSeriesRef = useRef<ISeriesApi<any>[]>([]);
  const staticLinesRef = useRef<any[]>([]);
  const positionLinesRef = useRef<any[]>([]);

  const [tool, setTool] = useState<DrawingTool>('none');
  const [pendingPoint, setPendingPoint] = useState<{ time: number; price: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverOhlc, setHoverOhlc] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);
  const [overlayLines, setOverlayLines] = useState<
    { id: string; x1: number; y1: number; x2: number; y2: number }[]
  >([]);

  // Refs for latest callbacks & interactive tool state so chart never resets on click/tick
  const toolRef = useRef<DrawingTool>(tool);
  const pendingPointRef = useRef(pendingPoint);
  const drawingsRef = useRef(drawings);
  const chartTypeRef = useRef(chartType);
  const onAddDrawingRef = useRef(onAddDrawing);
  const lastFittedKeyRef = useRef<string>('');
  const candleMapRef = useRef<Map<number, OHLCVCandle>>(new Map());

  toolRef.current = tool;
  pendingPointRef.current = pendingPoint;
  drawingsRef.current = drawings;
  chartTypeRef.current = chartType;
  onAddDrawingRef.current = onAddDrawing;

  useEffect(() => {
    const map = new Map<number, OHLCVCandle>();
    for (const c of candles) map.set(c.time, c);
    candleMapRef.current = map;
  }, [candles]);

  const hasChartData = !loading && candles.length > 0 && !unavailableReason;
  const chartHeight = isFullscreen
    ? Math.max(460, window.innerHeight - 160)
    : Math.max(360, (indicators.rsi ? 110 : 0) + (indicators.macd ? 110 : 0) + 340);

  // Structural identity of history (only changes on symbol/timeframe/bar count/first bar, NOT on live close ticks)
  const historyBaseKey = `${symbol}|${timeframe}|${candles.length}|${candles[0]?.time ?? 0}|${
    candles[Math.max(0, candles.length - 2)]?.time ?? 0
  }`;
  const indicatorsKey = JSON.stringify(indicators);
  const compareKey = `${compareSymbol || ''}:${compareCandles?.length || 0}:${
    compareCandles?.[0]?.time ?? 0
  }`;

  const computed = useMemo(() => {
    if (candles.length === 0) return null;
    return {
      sma20: indicators.sma20 ? calculateSMA(candles, 20) : [],
      sma50: indicators.sma50 ? calculateSMA(candles, 50) : [],
      ema9: indicators.ema9 ? calculateEMA(candles, 9) : [],
      ema21: indicators.ema21 ? calculateEMA(candles, 21) : [],
      bollinger: indicators.bollinger ? calculateBollingerBands(candles, 20, 2) : [],
      vwap: indicators.vwap ? calculateVWAP(candles) : [],
      rsi: indicators.rsi ? calculateRSI(candles, 14) : [],
      macd: indicators.macd ? calculateMACD(candles, 12, 26, 9) : [],
      sr: indicators.supportResistance ? calculateSupportResistance(candles, 5) : [],
    };
    // Recompute full historical overlays only when structural dataset or indicators change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyBaseKey, indicatorsKey]);

  const syncOverlayLines = () => {
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    if (!chart || !series) {
      setOverlayLines([]);
      return;
    }
    const ts = chart.timeScale();
    const lines: { id: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    for (const d of drawingsRef.current) {
      if (d.type === 'trendline' && d.time1 && d.time2 && d.price2 !== undefined) {
        const x1 = ts.timeToCoordinate(d.time1 as Time);
        const x2 = ts.timeToCoordinate(d.time2 as Time);
        const y1 = series.priceToCoordinate(d.price1);
        const y2 = series.priceToCoordinate(d.price2);
        if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
          lines.push({ id: d.id, x1, y1, x2, y2 });
        }
      }
    }
    setOverlayLines(lines);
  };

  // 1. Mount Chart ONCE when container becomes available (never torn down on ticks/tools/drawings!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !hasChartData) return;

    const bgColor = isDark ? '#131722' : '#ffffff';
    const textColor = isDark ? '#94a3b8' : '#5b6478';
    const gridColor = isDark ? 'rgba(35, 42, 59, 0.72)' : 'rgba(226, 230, 240, 0.8)';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
        fontFamily: 'IBM Plex Mono, monospace',
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#232a3b' : '#0f1424',
        },
        horzLine: {
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#232a3b' : '#0f1424',
        },
      },
      rightPriceScale: { borderColor: gridColor },
      timeScale: {
        borderColor: gridColor,
        timeVisible: true,
        secondsVisible: timeframe === '1m',
      },
    });
    chartRef.current = chart;

    chart.timeScale().subscribeVisibleTimeRangeChange(syncOverlayLines);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.point) {
        setHoverOhlc(null);
        return;
      }
      const bar = candleMapRef.current.get(Number(param.time));
      if (bar) {
        setHoverOhlc({
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        });
      }
    });

    chart.subscribeClick((param) => {
      const series = mainSeriesRef.current;
      if (!series || !param.point || !param.time) return;
      const price = series.coordinateToPrice(param.point.y);
      if (price === null) return;
      const timeNum = Number(param.time);

      if (toolRef.current === 'horizontal') {
        onAddDrawingRef.current({
          id: `${Date.now()}`,
          type: 'horizontal',
          price1: Number(price),
          label: 'S/R',
        });
        setTool('none');
      } else if (toolRef.current === 'trendline') {
        if (!pendingPointRef.current) {
          setPendingPoint({ time: timeNum, price: Number(price) });
        } else {
          onAddDrawingRef.current({
            id: `${Date.now()}`,
            type: 'trendline',
            time1: pendingPointRef.current.time,
            price1: pendingPointRef.current.price,
            time2: timeNum,
            price2: Number(price),
          });
          setPendingPoint(null);
          setTool('none');
        }
      }
    });

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
        syncOverlayLines();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      managedSeriesRef.current = [];
      staticLinesRef.current = [];
      positionLinesRef.current = [];
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      volSeriesRef.current = null;
      lastFittedKeyRef.current = '';
    };
    // Intentionally mount/unmount only with container visibility
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasChartData]);

  // 2. Seamlessly apply theme, height, and timeframe options without recreating chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const bgColor = isDark ? '#131722' : '#ffffff';
    const textColor = isDark ? '#94a3b8' : '#5b6478';
    const gridColor = isDark ? 'rgba(35, 42, 59, 0.72)' : 'rgba(226, 230, 240, 0.8)';

    chart.applyOptions({
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      crosshair: {
        vertLine: { labelBackgroundColor: isDark ? '#232a3b' : '#0f1424' },
        horzLine: { labelBackgroundColor: isDark ? '#232a3b' : '#0f1424' },
      },
      rightPriceScale: { borderColor: gridColor },
      timeScale: {
        borderColor: gridColor,
        secondsVisible: timeframe === '1m',
      },
    });
  }, [isDark, chartHeight, timeframe]);

  // 3. Build series & populate historical bars when symbol/timeframe/chartType/indicators/base history changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !hasChartData) return;

    // Remove previous managed series cleanly on the live chart instance
    for (const s of managedSeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore if already removed
      }
    }
    managedSeriesRef.current = [];
    staticLinesRef.current = [];
    positionLinesRef.current = [];
    mainSeriesRef.current = null;
    volSeriesRef.current = null;

    const upColor = isDark ? '#22c55e' : '#059669';
    const downColor = isDark ? '#f43f5e' : '#e11d48';
    const gridColor = isDark ? 'rgba(35, 42, 59, 0.72)' : 'rgba(226, 230, 240, 0.8)';

    let mainSeries: ISeriesApi<any>;
    if (chartType === 'candlestick') {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderVisible: false,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
      mainSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else if (chartType === 'bar') {
      mainSeries = chart.addSeries(BarSeries, {
        upColor,
        downColor,
      });
      mainSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else if (chartType === 'area') {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: downColor,
        topColor: isDark ? 'rgba(244, 63, 94, 0.28)' : 'rgba(225, 29, 72, 0.28)',
        bottomColor: isDark ? 'rgba(244, 63, 94, 0.02)' : 'rgba(225, 29, 72, 0.02)',
        lineWidth: 2,
      });
      mainSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
    } else {
      mainSeries = chart.addSeries(LineSeries, {
        color: downColor,
        lineWidth: 2,
      });
      mainSeries.setData(candles.map((c) => ({ time: c.time as Time, value: c.close })));
    }
    mainSeriesRef.current = mainSeries;
    managedSeriesRef.current.push(mainSeries);

    // Volume histogram overlay at bottom of main pane
    if (indicators.volume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(225, 29, 72, 0.35)',
        }))
      );
      volSeriesRef.current = volSeries;
      managedSeriesRef.current.push(volSeries);
    }

    // Technical Overlays
    if (computed?.sma20.length) {
      const s = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, title: 'SMA 20' });
      s.setData(computed.sma20.map((p) => ({ time: p.time as Time, value: p.value })));
      managedSeriesRef.current.push(s);
    }
    if (computed?.sma50.length) {
      const s = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 1, title: 'SMA 50' });
      s.setData(computed.sma50.map((p) => ({ time: p.time as Time, value: p.value })));
      managedSeriesRef.current.push(s);
    }
    if (computed?.ema9.length) {
      const s = chart.addSeries(LineSeries, { color: '#06b6d4', lineWidth: 1, title: 'EMA 9' });
      s.setData(computed.ema9.map((p) => ({ time: p.time as Time, value: p.value })));
      managedSeriesRef.current.push(s);
    }
    if (computed?.ema21.length) {
      const s = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 1, title: 'EMA 21' });
      s.setData(computed.ema21.map((p) => ({ time: p.time as Time, value: p.value })));
      managedSeriesRef.current.push(s);
    }
    if (computed?.vwap.length) {
      const s = chart.addSeries(LineSeries, {
        color: '#eab308',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        title: 'VWAP',
      });
      s.setData(computed.vwap.map((p) => ({ time: p.time as Time, value: p.value })));
      managedSeriesRef.current.push(s);
    }
    if (computed?.bollinger.length) {
      const upper = chart.addSeries(LineSeries, {
        color: 'rgba(124, 58, 237, 0.7)',
        lineWidth: 1,
        title: 'BB Upper',
      });
      const lower = chart.addSeries(LineSeries, {
        color: 'rgba(124, 58, 237, 0.7)',
        lineWidth: 1,
        title: 'BB Lower',
      });
      upper.setData(computed.bollinger.map((b) => ({ time: b.time as Time, value: b.upper })));
      lower.setData(computed.bollinger.map((b) => ({ time: b.time as Time, value: b.lower })));
      managedSeriesRef.current.push(upper, lower);
    }

    // Comparison asset overlay
    if (compareCandles && compareCandles.length > 0 && compareSymbol) {
      const compSeries = chart.addSeries(LineSeries, {
        color: '#8b5cf6',
        lineWidth: 2,
        priceScaleId: 'left',
        title: compareSymbol,
      });
      chart.priceScale('left').applyOptions({ visible: true, borderColor: gridColor });
      compSeries.setData(
        compareCandles.map((c) => ({ time: c.time as Time, value: c.close }))
      );
      managedSeriesRef.current.push(compSeries);
    } else {
      chart.priceScale('left').applyOptions({ visible: false });
    }

    // Auto Support / Resistance lines
    if (computed?.sr.length) {
      for (const level of computed.sr) {
        const line = mainSeries.createPriceLine({
          price: level.price,
          color: level.type === 'resistance' ? '#f97316' : '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: level.type === 'resistance' ? 'R' : 'S',
        });
        staticLinesRef.current.push(line);
      }
    }

    // Sub-pane 1: RSI
    let nextPane = 1;
    if (indicators.rsi && computed?.rsi.length) {
      const rsiSeries = chart.addSeries(
        LineSeries,
        { color: '#ec4899', lineWidth: 2, title: 'RSI(14)' },
        nextPane
      );
      rsiSeries.setData(computed.rsi.map((p) => ({ time: p.time as Time, value: p.value })));
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(225,29,72,0.5)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '70',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(16,185,129,0.5)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '30',
      });
      managedSeriesRef.current.push(rsiSeries);
      nextPane += 1;
    }

    // Sub-pane 2: MACD
    if (indicators.macd && computed?.macd.length) {
      const hist = chart.addSeries(
        HistogramSeries,
        { title: 'MACD Hist' },
        nextPane
      );
      hist.setData(
        computed.macd.map((m) => ({
          time: m.time as Time,
          value: m.histogram,
          color: m.histogram >= 0 ? 'rgba(16,185,129,0.55)' : 'rgba(225,29,72,0.55)',
        }))
      );
      const macdLine = chart.addSeries(
        LineSeries,
        { color: '#3b82f6', lineWidth: 1, title: 'MACD' },
        nextPane
      );
      macdLine.setData(computed.macd.map((m) => ({ time: m.time as Time, value: m.macd })));
      const sigLine = chart.addSeries(
        LineSeries,
        { color: '#f59e0b', lineWidth: 1, title: 'Signal' },
        nextPane
      );
      sigLine.setData(computed.macd.map((m) => ({ time: m.time as Time, value: m.signal })));
      managedSeriesRef.current.push(hist, macdLine, sigLine);
    }

    // Fit content ONLY when switching symbol or timeframe so zoom & crosshair stay untouched during live ticks!
    const fitKey = `${symbol}|${timeframe}`;
    if (lastFittedKeyRef.current !== fitKey) {
      chart.timeScale().fitContent();
      lastFittedKeyRef.current = fitKey;
    }
    syncOverlayLines();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasChartData, historyBaseKey, chartType, indicatorsKey, compareKey, isDark]);

  // 4. Live tick incremental bar update via series.update() — ZERO canvas rebuild, ZERO crosshair blinking!
  const lastCandle = candles[candles.length - 1];
  const lastCandleKey = lastCandle
    ? `${lastCandle.time}:${lastCandle.open}:${lastCandle.high}:${lastCandle.low}:${lastCandle.close}:${lastCandle.volume}`
    : '';

  useEffect(() => {
    const mainSeries = mainSeriesRef.current;
    if (!mainSeries || !lastCandle) return;

    try {
      if (chartTypeRef.current === 'candlestick' || chartTypeRef.current === 'bar') {
        mainSeries.update({
          time: lastCandle.time as Time,
          open: lastCandle.open,
          high: lastCandle.high,
          low: lastCandle.low,
          close: lastCandle.close,
        });
      } else {
        mainSeries.update({
          time: lastCandle.time as Time,
          value: lastCandle.close,
        });
      }
      if (volSeriesRef.current) {
        volSeriesRef.current.update({
          time: lastCandle.time as Time,
          value: lastCandle.volume,
          color:
            lastCandle.close >= lastCandle.open
              ? 'rgba(16, 185, 129, 0.35)'
              : 'rgba(225, 29, 72, 0.35)',
        });
      }
    } catch {
      // Ignore if series transitioned concurrently
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastCandleKey]);

  // 5. User Horizontal & Trendline Drawings without resetting chart or crosshair
  const drawingsKey = JSON.stringify(drawings);
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const prev of staticLinesRef.current) {
      try {
        series.removePriceLine(prev);
      } catch {
        // ignore
      }
    }
    staticLinesRef.current = [];

    if (computed?.sr.length) {
      for (const level of computed.sr) {
        staticLinesRef.current.push(
          series.createPriceLine({
            price: level.price,
            color: level.type === 'resistance' ? '#f97316' : '#10b981',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: level.type === 'resistance' ? 'R' : 'S',
          })
        );
      }
    }

    for (const d of drawings) {
      if (d.type === 'horizontal') {
        staticLinesRef.current.push(
          series.createPriceLine({
            price: d.price1,
            color: d.color || '#7c3aed',
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: d.label || 'Level',
          })
        );
      }
    }
    syncOverlayLines();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawingsKey, historyBaseKey, chartType, indicatorsKey, isDark]);

  // 6. Open Paper & Prop Position Entry Lines without resetting zoom or crosshair
  const openPositionsSignature = openPositions
    .map((p) => `${p.id}:${p.accountKind}:${p.side}:${p.entryPrice}`)
    .join('|');

  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;

    for (const prevLine of positionLinesRef.current) {
      try {
        series.removePriceLine(prevLine);
      } catch {
        // ignore if series recreated
      }
    }
    positionLinesRef.current = [];

    for (const pos of openPositions) {
      const lineColor =
        pos.accountKind === 'paper'
          ? '#0ea5e9'
          : pos.side === 'BUY'
            ? '#22c55e'
            : '#f59e0b';
      const created = series.createPriceLine({
        price: pos.entryPrice,
        color: lineColor,
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${pos.accountKind === 'paper' ? 'PAPER' : 'PROP'} ${pos.side} ${pos.sizeLabel}`,
      });
      positionLinesRef.current.push(created);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPositionsSignature, historyBaseKey, chartType, indicatorsKey, isDark]);

  const toggleFullscreen = async () => {
    const wrapper = chartWrapperRef.current;
    if (!wrapper) return;
    if (!document.fullscreenElement) {
      try {
        await wrapper.requestFullscreen();
        setIsFullscreen(true);
      } catch {
        setIsFullscreen((v) => !v);
      }
    } else {
      await document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={chartWrapperRef}
      className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      {/* Drawing, Live OHLC Crosshair Readout & Fullscreen Toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPendingPoint(null);
              setTool(tool === 'horizontal' ? 'none' : 'horizontal');
            }}
            className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tool === 'horizontal'
                ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
            }`}
          >
            {tool === 'horizontal' ? 'Click Chart for Horizontal Line' : '+ Horizontal S/R'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingPoint(null);
              setTool(tool === 'trendline' ? 'none' : 'trendline');
            }}
            className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tool === 'trendline'
                ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
            }`}
          >
            {tool === 'trendline'
              ? pendingPoint
                ? 'Click 2nd Point'
                : 'Click 1st Point'
              : '+ Trendline'}
          </button>
          {drawings.length > 0 && (
            <button
              type="button"
              onClick={onClearDrawings}
              className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--mute)] hover:text-[var(--text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear ({drawings.length})
            </button>
          )}
          {hoverOhlc && (
            <div className="hidden xl:flex items-center gap-2 pl-2 font-mono tabular-nums text-[11px] text-[var(--mute)]">
              <span>O {hoverOhlc.open}</span>
              <span>H {hoverOhlc.high}</span>
              <span>L {hoverOhlc.low}</span>
              <span className="font-semibold text-[var(--text)]">C {hoverOhlc.close}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-[var(--mute)]">
          <span
            className={`font-semibold ${
              dataQuality === 'REALTIME'
                ? 'text-[var(--ok)]'
                : dataQuality === 'DELAYED'
                  ? 'text-[var(--warn)]'
                  : 'text-[var(--brand2)]'
            }`}
          >
            {dataQuality === 'REALTIME'
              ? 'Real-Time Data'
              : dataQuality === 'DELAYED'
                ? 'Delayed Data'
                : 'Reference Feed'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{provider}</span>
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen Chart"
            className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Chart Area */}
      {loading ? (
        <div className="flex h-[380px] items-center justify-center rounded-lg bg-[var(--surface-alt)]">
          <div className="text-sm text-[var(--mute)]">Loading historical market bars…</div>
        </div>
      ) : candles.length === 0 || unavailableReason ? (
        <div className="flex h-[380px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] p-6 text-center">
          <p className="font-display text-base font-semibold text-[var(--text)]">
            Historical chart data unavailable
          </p>
          <p className="mt-1 max-w-md text-sm text-[var(--mute)]">
            {unavailableReason ||
              `No OHLCV bars returned for ${symbol} (${timeframe}). Try another timeframe or verify provider credentials.`}
          </p>
        </div>
      ) : (
        <div className="relative w-full overflow-hidden">
          <div ref={containerRef} className="w-full" />

          {/* Interactive On-Chart Active Position Overlay with 1-Click Close */}
          {openPositions.length > 0 && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex max-w-[calc(100%-80px)] flex-col gap-1.5">
              {openPositions.map((pos) => {
                const pnlPositive = pos.unrealizedPnl >= 0;
                const isPaper = pos.accountKind === 'paper';
                const isBusy = closingPositionId === pos.id;
                return (
                  <div
                    key={`${pos.accountKind}-${pos.id}`}
                    className={`pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs backdrop-blur-md ${
                      isPaper
                        ? 'border-sky-500/45 bg-[var(--card)]/90'
                        : 'border-amber-500/45 bg-[var(--card)]/90'
                    }`}
                  >
                    <span
                      className={`font-bold ${
                        isPaper ? 'text-sky-500' : 'text-amber-500'
                      }`}
                    >
                      {isPaper ? 'PAPER' : 'PROP'}
                    </span>
                    <span className="text-[var(--mute)]">·</span>
                    <span
                      className={`font-bold ${
                        pos.side === 'BUY' ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                      }`}
                    >
                      {pos.side}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[var(--text)]">
                      {pos.sizeLabel}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--mute)]">
                      @ {pos.entryPrice.toFixed(pos.decimals)}
                    </span>
                    <span
                      className={`font-mono tabular-nums font-extrabold ${
                        pnlPositive ? 'text-[var(--ok)]' : 'text-[var(--err)]'
                      }`}
                    >
                      {pnlPositive ? '+' : '-'}$
                      {Math.abs(pos.unrealizedPnl).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    {onClosePosition && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onClosePosition(pos)}
                        className="cursor-pointer rounded border border-[var(--err)]/60 bg-[var(--err)]/15 px-2 py-0.5 font-semibold text-[var(--err)] transition-colors hover:bg-[var(--err)] hover:text-white disabled:opacity-50"
                      >
                        {isBusy ? 'Closing…' : 'Close'}
                      </button>
                    )}
                  </div>
                );
              })}

              {openPositions.length > 1 && onCloseAllPositions && (
                <button
                  type="button"
                  onClick={onCloseAllPositions}
                  className="pointer-events-auto w-fit cursor-pointer rounded-md border border-[var(--err)]/60 bg-[var(--card)]/90 px-2.5 py-1 text-[11px] font-bold text-[var(--err)] backdrop-blur-md hover:bg-[var(--err)] hover:text-white"
                >
                  Close All {symbol} Positions ({openPositions.length})
                </button>
              )}
            </div>
          )}

          {/* SVG Trendline Overlay */}
          {overlayLines.length > 0 && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              {overlayLines.map((l) => (
                <line
                  key={l.id}
                  x1={l.x1}
                  y1={l.y1}
                  x2={l.x2}
                  y2={l.y2}
                  stroke="#f43f5e"
                  strokeWidth={2}
                />
              ))}
            </svg>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
        <span>{attribution}</span>
        <span>Educational &amp; analytical display only · Not financial advice</span>
      </div>
    </div>
  );
}
