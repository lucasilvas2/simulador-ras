import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { formatHourTick } from './uplotPlugins';

export interface UPlotChartProps {
  data: uPlot.AlignedData;
  series: uPlot.Series[];
  axes?: uPlot.Axis[];
  scales?: uPlot.Scales;
  plugins?: uPlot.Plugin[];
  syncId?: string;
  height?: number;
  className?: string;
}

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 224;
const LEGEND_HEIGHT_PX = 30;

function resolveCssColor(
  value: unknown,
  styles: CSSStyleDeclaration | null
): unknown {
  if (typeof value !== 'string' || !styles) return value;
  const match = /^var\((--[^)]+)\)$/.exec(value.trim());
  if (!match) return value;
  const resolved = styles.getPropertyValue(match[1]).trim();
  return resolved || value;
}

function resolveSeriesColors(
  series: uPlot.Series[],
  styles: CSSStyleDeclaration | null
): uPlot.Series[] {
  return series.map((s) => ({
    ...s,
    ...(s.stroke !== undefined
      ? { stroke: resolveCssColor(s.stroke, styles) as uPlot.Series['stroke'] }
      : {}),
    ...(s.fill !== undefined
      ? { fill: resolveCssColor(s.fill, styles) as uPlot.Series['fill'] }
      : {}),
  }));
}

function resolveAxesColors(
  axes: uPlot.Axis[],
  styles: CSSStyleDeclaration | null
): uPlot.Axis[] {
  return axes.map((a) => ({
    ...a,
    ...(a.stroke !== undefined
      ? { stroke: resolveCssColor(a.stroke, styles) as uPlot.Axis['stroke'] }
      : {}),
    ...(a.grid
      ? {
          grid: {
            ...a.grid,
            ...(a.grid.stroke !== undefined
              ? {
                  stroke: resolveCssColor(
                    a.grid.stroke,
                    styles
                  ) as NonNullable<uPlot.Axis['grid']>['stroke'],
                }
              : {}),
          },
        }
      : {}),
  }));
}

/**
 * React wrapper for uPlot Canvas 2D charts with ResizeObserver, cursor sync, and incremental setData updates.
 */
export function UPlotChart({
  data,
  series,
  axes,
  scales,
  plugins,
  syncId,
  height = DEFAULT_HEIGHT,
  className,
}: UPlotChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<uPlot | null>(null);
  const initialDataRef = useRef<uPlot.AlignedData>(data);

  useEffect(() => {
    initialDataRef.current = data;
  }, [data]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialWidth = container.clientWidth || DEFAULT_WIDTH;
    const containerHeight = container.clientHeight || height;
    const initialPlotHeight = Math.max(96, containerHeight - LEGEND_HEIGHT_PX);
    const styles =
      typeof getComputedStyle === 'function' ? getComputedStyle(container) : null;

    const resolvedAxes: uPlot.Axis[] = resolveAxesColors(
      axes ?? [
        {
          scale: 'x',
          values: (_u, splits) => splits.map((v) => formatHourTick(v)),
          stroke: '#64748b',
          font: '12px sans-serif',
        },
        {
          scale: 'y',
          stroke: '#64748b',
          font: '12px sans-serif',
        },
      ],
      styles
    );

    const opts: uPlot.Options = {
      width: initialWidth,
      height: initialPlotHeight,
      legend: { live: false },
      series: resolveSeriesColors(series, styles),
      scales: {
        x: { time: false },
        ...scales,
      },
      axes: resolvedAxes,
      cursor: {
        drag: { x: false, y: false },
        ...(syncId ? { sync: { key: syncId } } : {}),
      },
      plugins,
    };

    if (syncId) {
      uPlot.sync(syncId);
    }

    const testCanvas = document.createElement('canvas');
    let has2dContext = false;
    try {
      has2dContext = Boolean(testCanvas.getContext?.('2d'));
    } catch {
      has2dContext = false;
    }
    if (!has2dContext) {
      chartRef.current = null;
      return;
    }

    let instance: uPlot | null = null;
    try {
      instance = new uPlot(opts, initialDataRef.current, container);
      chartRef.current = instance;
    } catch {
      // Guard for jsdom environments where canvas.getContext('2d') returns null.
      chartRef.current = null;
      return;
    }

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !chartRef.current) return;
        const nextWidth = Math.floor(entry.contentRect.width);
        const nextContainerHeight = Math.floor(entry.contentRect.height) || height;
        const nextPlotHeight = Math.max(96, nextContainerHeight - LEGEND_HEIGHT_PX);
        if (nextWidth > 0 && nextPlotHeight > 0) {
          chartRef.current.setSize({ width: nextWidth, height: nextPlotHeight });
        }
      });
      observer.observe(container);
    }

    return () => {
      observer?.disconnect();
      instance?.destroy();
      chartRef.current = null;
    };
  }, [axes, height, plugins, scales, series, syncId]);

  useEffect(() => {
    chartRef.current?.setData(data, true);
  }, [data]);

  return (
    <div
      ref={containerRef}
      className={className ?? 'h-full w-full overflow-hidden'}
    />
  );
}
