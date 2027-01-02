import { useEffect, useRef } from 'react';
import { cn } from '../../../shared/ui/cn';
import {
  createTankParticlePool,
  drawTankScene,
  stepTankParticles,
} from '../utils/tankCanvasRenderer';
import type { TankVisualState } from '../utils/tankSceneModel';
import type { TankWorkerInMessage } from '../workers/tankCanvasWorker';

export interface TankIsometricCanvasProps {
  visualState: TankVisualState;
  isPaused?: boolean;
  className?: string;
}

const FALLBACK_WIDTH = 300;
const FALLBACK_HEIGHT = 168;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isSameVisualState(a: TankVisualState, b: TankVisualState): boolean {
  return (
    a.hasTelemetry === b.hasTelemetry &&
    a.aerationOn === b.aerationOn &&
    a.odBand === b.odBand &&
    a.thermalBand === b.thermalBand &&
    a.fishVisualCount === b.fishVisualCount &&
    a.surfaceBias === b.surfaceBias &&
    a.swimSpeed === b.swimSpeed &&
    a.flowIntensity === b.flowIntensity &&
    a.normalFeedActive === b.normalFeedActive &&
    a.overfeedActive === b.overfeedActive
  );
}

export function TankIsometricCanvas({
  visualState,
  isPaused = false,
  className,
}: TankIsometricCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const poolRef = useRef(createTankParticlePool());
  const stateRef = useRef(visualState);
  const lastDispatchedRef = useRef<{
    state: TankVisualState;
    paused: boolean;
  } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const renderTargetRef = useRef<{
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
  } | null>(null);

  const effectivePaused = isPaused || prefersReducedMotion();
  const effectivePausedRef = useRef(effectivePaused);

  useEffect(() => {
    effectivePausedRef.current = effectivePaused;
    const prev = lastDispatchedRef.current;
    if (
      prev &&
      prev.paused === effectivePaused &&
      isSameVisualState(prev.state, visualState)
    ) {
      return;
    }

    stateRef.current = visualState;
    lastDispatchedRef.current = { state: visualState, paused: effectivePaused };

    if (workerRef.current) {
      const msg: TankWorkerInMessage = {
        type: 'state',
        state: visualState,
        isPaused: effectivePaused,
      };
      workerRef.current.postMessage(msg);
      return;
    }

    const target = renderTargetRef.current;
    if (target && effectivePaused) {
      stepTankParticles(poolRef.current, visualState, 0);
      drawTankScene(
        target.ctx,
        target.width,
        target.height,
        visualState,
        poolRef.current
      );
    }
  }, [effectivePaused, visualState]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'h-full w-full block';
    container.appendChild(canvas);

    const getMetrics = () => ({
      width: container.clientWidth || FALLBACK_WIDTH,
      height: container.clientHeight || FALLBACK_HEIGHT,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    });

    const canUseOffscreen =
      typeof canvas.transferControlToOffscreen === 'function' &&
      typeof Worker !== 'undefined';

    if (canUseOffscreen) {
      try {
        const offscreen = canvas.transferControlToOffscreen();
        const worker = new Worker(
          new URL('../workers/tankCanvasWorker.ts', import.meta.url),
          { type: 'module' }
        );
        workerRef.current = worker;

        const { width, height, dpr } = getMetrics();
        const initMsg: TankWorkerInMessage = {
          type: 'init',
          canvas: offscreen,
          width,
          height,
          dpr,
          state: stateRef.current,
          isPaused: effectivePausedRef.current,
        };
        worker.postMessage(initMsg, [offscreen]);
        lastDispatchedRef.current = {
          state: stateRef.current,
          paused: effectivePausedRef.current,
        };

        let observer: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            const next = getMetrics();
            const resizeMsg: TankWorkerInMessage = {
              type: 'resize',
              width: next.width,
              height: next.height,
              dpr: next.dpr,
            };
            worker.postMessage(resizeMsg);
          });
          observer.observe(container);
        }

        return () => {
          observer?.disconnect();
          const stopMsg: TankWorkerInMessage = { type: 'stop' };
          worker.postMessage(stopMsg);
          worker.terminate();
          workerRef.current = null;
          canvas.remove();
        };
      } catch {
        // Fallback para main thread se Worker/OffscreenCanvas falhar
        workerRef.current = null;
      }
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return () => {
        canvas.remove();
      };
    }

    let logicalWidth = FALLBACK_WIDTH;
    let logicalHeight = FALLBACK_HEIGHT;

    const syncCanvasSize = () => {
      const { width, height, dpr } = getMetrics();
      logicalWidth = width;
      logicalHeight = height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform?.(dpr, 0, 0, dpr, 0, 0);
      renderTargetRef.current = { ctx, width, height };
    };

    syncCanvasSize();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        syncCanvasSize();
        drawTankScene(
          ctx,
          logicalWidth,
          logicalHeight,
          stateRef.current,
          poolRef.current
        );
      });
      observer.observe(container);
    }

    if (effectivePausedRef.current) {
      stepTankParticles(poolRef.current, stateRef.current, 0);
      drawTankScene(
        ctx,
        logicalWidth,
        logicalHeight,
        stateRef.current,
        poolRef.current
      );
    }

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (!effectivePausedRef.current) {
        const dt = (now - lastTime) / 1000;
        lastTime = now;
        stepTankParticles(poolRef.current, stateRef.current, dt);
        drawTankScene(
          ctx,
          logicalWidth,
          logicalHeight,
          stateRef.current,
          poolRef.current
        );
      } else {
        lastTime = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      renderTargetRef.current = null;
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      canvas.remove();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={cn(
        'pointer-events-none absolute inset-0 h-full w-full',
        className
      )}
    />
  );
}
