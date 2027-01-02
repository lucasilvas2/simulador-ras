import type uPlot from 'uplot';
import type { FaultWindow, TelemetryEventMarker } from './telemetryMarkers';

export interface ResolvedEventMarker extends TelemetryEventMarker {
  displayLabel: string;
  isCrowded: boolean;
}

export interface RasOverlayPluginOptions {
  showOdBands?: boolean;
  faultWindows: FaultWindow[];
  eventMarkers: TelemetryEventMarker[];
  totalSpanMinutes: number;
  yScaleKey?: string;
}

export interface TooltipPluginOptions {
  seriesKeys?: string[];
}

/**
 * Formats simulated minutes into `HHhMM` clock notation.
 */
export function formatHourTick(minute: number): string {
  const safeMinute = Math.max(0, Math.floor(minute));
  const hours = Math.floor(safeMinute / 60);
  const mins = safeMinute % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

/**
 * Collapses crowded meal marker labels to `🍽️` when > 4 meals exist or adjacent gaps are < 12% of span.
 */
export function resolveMealMarkerCrowding(
  markers: TelemetryEventMarker[],
  totalSpanMinutes: number
): ResolvedEventMarker[] {
  const mealMinutes: number[] = [];
  for (const m of markers) {
    if (m.kind === 'MEAL_FEED' || m.kind === 'MEAL_FEED_HYPOXIA') {
      mealMinutes.push(m.minute);
    }
  }

  const minGap = totalSpanMinutes * 0.12;
  const tooManyMeals = mealMinutes.length > 4;
  let mealIdx = 0;

  return markers.map((marker) => {
    const isMeal =
      marker.kind === 'MEAL_FEED' || marker.kind === 'MEAL_FEED_HYPOXIA';

    if (!isMeal) {
      return {
        ...marker,
        displayLabel: marker.label,
        isCrowded: false,
      };
    }

    const prevGap =
      mealIdx > 0 ? Math.abs(marker.minute - mealMinutes[mealIdx - 1]) : Infinity;
    const nextGap =
      mealIdx + 1 < mealMinutes.length
        ? Math.abs(mealMinutes[mealIdx + 1] - marker.minute)
        : Infinity;
    mealIdx += 1;

    const isCrowded = tooManyMeals || prevGap < minGap || nextGap < minGap;
    return {
      ...marker,
      displayLabel: isCrowded ? '🍽️' : marker.label,
      isCrowded,
    };
  });
}

function readCssToken(
  styles: CSSStyleDeclaration | null,
  token: string,
  fallback: string
): string {
  const value = styles?.getPropertyValue(token).trim();
  return value || fallback;
}

/**
 * Creates a uPlot Canvas plugin that renders OD bands/thresholds, fault windows, and event markers.
 */
export function createRasOverlayPlugin(
  options: RasOverlayPluginOptions | (() => RasOverlayPluginOptions)
): uPlot.Plugin {
  return {
    hooks: {
      draw: (u: uPlot) => {
        const resolved = typeof options === 'function' ? options() : options;
        const {
          showOdBands = false,
          faultWindows,
          eventMarkers,
          totalSpanMinutes,
          yScaleKey = 'y',
        } = resolved;

        const { ctx, bbox } = u;
        const styles =
          typeof getComputedStyle === 'function' ? getComputedStyle(u.root) : null;

        const criticalBg = readCssToken(
          styles,
          '--status-critical-bg',
          'rgba(239, 68, 68, 0.14)'
        );
        const criticalFg = readCssToken(styles, '--status-critical-fg', '#b91c1c');
        const stableFg = readCssToken(styles, '--status-stable-fg', '#15803d');
        const warningBg = readCssToken(
          styles,
          '--status-warning-bg',
          'rgba(245, 158, 11, 0.18)'
        );
        const warningFg = readCssToken(styles, '--status-warning-fg', '#b45309');
        const brandPrimary = readCssToken(styles, '--brand-primary', '#0f766e');

        ctx.save();
        ctx.beginPath();
        ctx.rect(bbox.left, bbox.top, bbox.width, bbox.height);
        ctx.clip();

        // 1. Event markers (drawn behind fault windows and threshold labels)
        const resolvedMarkers = resolveMealMarkerCrowding(
          eventMarkers,
          totalSpanMinutes
        );
        const mealMarkerCount = resolvedMarkers.filter(
          (m) => m.kind === 'MEAL_FEED' || m.kind === 'MEAL_FEED_HYPOXIA'
        ).length;
        let lastDrawnMealX = -Infinity;
        for (const marker of resolvedMarkers) {
          const x = u.valToPos(marker.minute, 'x', true);
          const isMeal =
            marker.kind === 'MEAL_FEED' || marker.kind === 'MEAL_FEED_HYPOXIA';

          if (marker.kind === 'MEAL_FEED' && x - lastDrawnMealX < 22) {
            continue;
          }

          ctx.save();
          ctx.beginPath();
          if (isMeal) {
            lastDrawnMealX = x;
            const stroke =
              marker.kind === 'MEAL_FEED_HYPOXIA' ? warningFg : '#0284c7';
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1;
            if (mealMarkerCount > 24 && marker.kind === 'MEAL_FEED') {
              ctx.globalAlpha = 0.35;
            }
            ctx.setLineDash([4, 3]);
            ctx.moveTo(x, bbox.top);
            ctx.lineTo(x, bbox.top + bbox.height);
            ctx.stroke();

            if (mealMarkerCount <= 24 || marker.kind === 'MEAL_FEED_HYPOXIA') {
              ctx.setLineDash([]);
              ctx.fillStyle = stroke;
              ctx.font = '10px sans-serif';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillText(marker.displayLabel, x + 4, bbox.top + 4);
            }
          } else {
            ctx.strokeStyle = brandPrimary;
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.moveTo(x, bbox.top);
            ctx.lineTo(x, bbox.top + bbox.height);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2. OD critical band & ideal/critical threshold lines
        if (showOdBands) {
          const y3 = u.valToPos(3, yScaleKey, true);
          const y0 = u.valToPos(0, yScaleKey, true);
          const bandTop = Math.min(y3, y0);
          const bandHeight = Math.abs(y0 - y3);

          ctx.save();
          ctx.fillStyle = criticalBg;
          ctx.globalAlpha = 0.75;
          ctx.fillRect(bbox.left, bandTop, bbox.width, bandHeight);
          ctx.restore();

          const y5 = u.valToPos(5, yScaleKey, true);
          ctx.save();
          ctx.strokeStyle = stableFg;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(bbox.left, y5);
          ctx.lineTo(bbox.left + bbox.width, y5);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = stableFg;
          ctx.font = '11px sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText('Limiar Ideal (5,0 mg/L)', bbox.left + 6, y5 - 4);
          ctx.restore();

          ctx.save();
          ctx.strokeStyle = criticalFg;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(bbox.left, y3);
          ctx.lineTo(bbox.left + bbox.width, y3);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = criticalFg;
          ctx.font = '11px sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText('Limiar Crítico (3,0 mg/L)', bbox.left + 6, y3 + 4);
          ctx.restore();
        }

        // 3. Fault windows
        for (let idx = 0; idx < faultWindows.length; idx += 1) {
          const win = faultWindows[idx];
          const x1 = u.valToPos(win.startMinute, 'x', true);
          const x2 = u.valToPos(win.endMinute, 'x', true);
          const width = Math.max(1, x2 - x1);
          const isLatest = idx === faultWindows.length - 1;
          const widthRatio =
            totalSpanMinutes > 0
              ? (win.endMinute - win.startMinute) / totalSpanMinutes
              : 1;
          const displayLabel = isLatest && widthRatio >= 0.1 ? win.label : '⚡';

          ctx.save();
          ctx.fillStyle = warningBg;
          ctx.globalAlpha = 0.75;
          ctx.fillRect(x1, bbox.top, width, bbox.height);
          ctx.globalAlpha = 1;
          ctx.fillStyle = warningFg;
          ctx.font = '600 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(displayLabel, x1 + width / 2, bbox.top + 6);
          ctx.restore();
        }

        ctx.restore();
      },
    },
  };
}

function formatSeriesTooltipValue(value: number, seriesKey?: string): string {
  const decimals = seriesKey === 'nh3MgL' ? 3 : 2;
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Creates a uPlot plugin that renders a floating HTML tooltip formatted in `HHhMM` and `pt-BR`.
 */
export function createTooltipPlugin(
  options: TooltipPluginOptions = {}
): uPlot.Plugin {
  let tooltipEl: HTMLDivElement | null = null;

  return {
    hooks: {
      init: (u: uPlot) => {
        const el = document.createElement('div');
        el.setAttribute('data-testid', 'uplot-tooltip');
        el.style.position = 'absolute';
        el.style.pointerEvents = 'none';
        el.style.zIndex = '10';
        el.style.display = 'none';
        el.style.padding = '6px 8px';
        el.style.borderRadius = '6px';
        el.style.border = '1px solid var(--border-default, #cbd5e1)';
        el.style.backgroundColor = 'var(--bg-surface, #ffffff)';
        el.style.color = 'var(--text-primary, #0f172a)';
        el.style.fontSize = '12px';
        el.style.lineHeight = '1.4';
        el.style.boxShadow = '0 4px 12px rgba(15, 23, 42, 0.08)';
        el.style.whiteSpace = 'nowrap';

        u.over.appendChild(el);
        tooltipEl = el;
      },
      setCursor: (u: uPlot) => {
        if (!tooltipEl) return;

        const idx = u.cursor.idx;
        const xData = u.data[0];
        if (idx == null || idx < 0 || !xData || xData[idx] == null) {
          tooltipEl.style.display = 'none';
          return;
        }

        const minute = Number(xData[idx]);
        const lines: string[] = [
          `<div style="font-weight:600;margin-bottom:2px">Tempo simulado: ${formatHourTick(minute)}</div>`,
        ];

        for (let sIdx = 1; sIdx < u.series.length; sIdx += 1) {
          const series = u.series[sIdx];
          if (series.show === false) continue;
          const raw = u.data[sIdx]?.[idx];
          if (raw == null || !Number.isFinite(Number(raw))) continue;

          const label =
            typeof series.label === 'string' ? series.label : `Série ${sIdx}`;
          const formatted = formatSeriesTooltipValue(
            Number(raw),
            options.seriesKeys?.[sIdx - 1]
          );
          const color =
            typeof series.stroke === 'string' ? series.stroke : 'currentColor';
          lines.push(
            `<div style="display:flex;align-items:center;gap:6px">` +
              `<span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${color}"></span>` +
              `<span>${label}: <strong>${formatted}</strong></span>` +
              `</div>`
          );
        }

        tooltipEl.innerHTML = lines.join('');
        tooltipEl.style.display = 'block';

        const left = u.cursor.left ?? 0;
        const top = u.cursor.top ?? 0;
        const overWidth = u.over.clientWidth || 400;
        const tooltipWidth = tooltipEl.offsetWidth || 140;
        const clampedLeft =
          left + tooltipWidth + 16 > overWidth
            ? Math.max(4, left - tooltipWidth - 12)
            : left + 12;

        tooltipEl.style.left = `${clampedLeft}px`;
        tooltipEl.style.top = `${Math.max(4, top - 12)}px`;
      },
      destroy: () => {
        if (tooltipEl) {
          tooltipEl.remove();
          tooltipEl = null;
        }
      },
    },
  };
}
