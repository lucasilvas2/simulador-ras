import {
  createTankParticlePool,
  drawTankScene,
  stepTankParticles,
} from '../utils/tankCanvasRenderer';
import type { TankVisualState } from '../utils/tankSceneModel';

export type TankWorkerInMessage =
  | {
      type: 'init';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      dpr: number;
      state: TankVisualState;
      isPaused: boolean;
    }
  | {
      type: 'resize';
      width: number;
      height: number;
      dpr: number;
    }
  | {
      type: 'state';
      state: TankVisualState;
      isPaused: boolean;
    }
  | {
      type: 'stop';
    };

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvasRef: OffscreenCanvas | null = null;
let logicalWidth = 300;
let logicalHeight = 168;
let currentState: TankVisualState | null = null;
let paused = false;
let rafId: number | null = null;
let lastTime = 0;

const pool = createTankParticlePool();

function applySize(width: number, height: number, dpr: number): void {
  if (!canvasRef || !ctx) return;
  logicalWidth = width;
  logicalHeight = height;
  canvasRef.width = Math.round(width * dpr);
  canvasRef.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function renderFrame(dtSeconds: number): void {
  if (!ctx || !currentState) return;
  stepTankParticles(pool, currentState, dtSeconds);
  drawTankScene(
    ctx as unknown as CanvasRenderingContext2D,
    logicalWidth,
    logicalHeight,
    currentState,
    pool
  );
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function startLoop(): void {
  stopLoop();
  if (paused || !ctx || !currentState) {
    renderFrame(0);
    return;
  }
  lastTime = performance.now();
  const tick = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    renderFrame(dt);
    if (!paused) {
      rafId = requestAnimationFrame(tick);
    }
  };
  rafId = requestAnimationFrame(tick);
}

self.onmessage = (event: MessageEvent<TankWorkerInMessage>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    canvasRef = msg.canvas;
    ctx = msg.canvas.getContext('2d');
    currentState = msg.state;
    paused = msg.isPaused;
    applySize(msg.width, msg.height, msg.dpr);
    startLoop();
  } else if (msg.type === 'resize') {
    applySize(msg.width, msg.height, msg.dpr);
    if (paused) {
      renderFrame(0);
    }
  } else if (msg.type === 'state') {
    const wasPaused = paused;
    currentState = msg.state;
    paused = msg.isPaused;
    if (paused) {
      stopLoop();
      renderFrame(0);
    } else if (wasPaused || rafId === null) {
      startLoop();
    }
  } else if (msg.type === 'stop') {
    stopLoop();
    ctx = null;
    canvasRef = null;
  }
};
