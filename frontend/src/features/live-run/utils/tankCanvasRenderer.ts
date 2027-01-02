import type { TankVisualState } from './tankSceneModel';

export interface FishParticle {
  angle: number;
  radiusRatio: number;
  depthRatio: number;
  speedFactor: number;
  size: number;
}

export interface BubbleParticle {
  xOffset: number;
  progress: number;
  speed: number;
  radius: number;
}

export interface FeedParticle {
  xOffset: number;
  depthRatio: number;
  speed: number;
  size: number;
}

export interface TankParticlePool {
  fish: FishParticle[];
  bubbles: BubbleParticle[];
  feed: FeedParticle[];
  phase: number;
}

const MAX_BUBBLES = 32;
const MAX_NORMAL_FEED = 8;
const MAX_FEED = 22;

function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createTankParticlePool(): TankParticlePool {
  return { fish: [], bubbles: [], feed: [], phase: 0 };
}

function syncFishPool(pool: TankParticlePool, targetCount: number): void {
  while (pool.fish.length < targetCount) {
    const idx = pool.fish.length + 1;
    pool.fish.push({
      angle: pseudoRandom(idx) * Math.PI * 2,
      radiusRatio: 0.25 + pseudoRandom(idx * 3) * 0.62,
      depthRatio: 0.2 + pseudoRandom(idx * 5) * 0.65,
      speedFactor: 0.75 + pseudoRandom(idx * 7) * 0.5,
      size: 4.5 + pseudoRandom(idx * 11) * 2.5,
    });
  }
  if (pool.fish.length > targetCount) {
    pool.fish.length = targetCount;
  }
}

function syncBubblePool(pool: TankParticlePool, aerationOn: boolean): void {
  const target = aerationOn ? MAX_BUBBLES : 0;
  while (pool.bubbles.length < target) {
    const idx = pool.bubbles.length + 1;
    pool.bubbles.push({
      xOffset: (pseudoRandom(idx * 13) - 0.5) * 0.55,
      progress: pseudoRandom(idx * 17),
      speed: 0.35 + pseudoRandom(idx * 19) * 0.45,
      radius: 1.3 + pseudoRandom(idx * 23) * 1.6,
    });
  }
  if (pool.bubbles.length > target) {
    pool.bubbles.length = target;
  }
}

function syncFeedPool(
  pool: TankParticlePool,
  overfeedActive: boolean,
  normalFeedActive: boolean
): void {
  const target = overfeedActive ? MAX_FEED : normalFeedActive ? MAX_NORMAL_FEED : 0;
  while (pool.feed.length < target) {
    const idx = pool.feed.length + 1;
    pool.feed.push({
      xOffset: (pseudoRandom(idx * 29) - 0.5) * 0.72,
      depthRatio: pseudoRandom(idx * 31) * 0.9,
      speed: 0.22 + pseudoRandom(idx * 37) * 0.25,
      size: 1.6 + pseudoRandom(idx * 41) * 1.2,
    });
  }
  if (pool.feed.length > target) {
    pool.feed.length = target;
  }
}

export function stepTankParticles(
  pool: TankParticlePool,
  state: TankVisualState,
  dtSeconds: number
): void {
  const dt = Math.min(Math.max(dtSeconds, 0), 0.05);
  pool.phase += dt * (1.2 + state.flowIntensity * 1.4);

  syncFishPool(pool, state.fishVisualCount);
  syncBubblePool(pool, state.aerationOn);
  syncFeedPool(pool, state.overfeedActive, state.normalFeedActive);

  for (const fish of pool.fish) {
    fish.angle += dt * state.swimSpeed * fish.speedFactor * 0.95;
    const targetDepth = Math.max(
      0.08,
      Math.min(0.88, 1 - state.surfaceBias - (fish.radiusRatio - 0.5) * 0.2)
    );
    fish.depthRatio += (targetDepth - fish.depthRatio) * Math.min(1, dt * 2.5);
  }

  for (const bubble of pool.bubbles) {
    bubble.progress = (bubble.progress + dt * bubble.speed) % 1;
  }

  const maxFeedDepth = state.overfeedActive ? 1 : 0.5;
  for (const flake of pool.feed) {
    flake.depthRatio = (flake.depthRatio + dt * flake.speed) % maxFeedDepth;
  }
}

function getWaterPalette(state: TankVisualState) {
  if (state.odBand === 'critical') {
    return {
      top: 'rgba(148, 163, 184, 0.34)',
      bottom: 'rgba(71, 85, 105, 0.36)',
      rim: 'rgba(100, 116, 139, 0.55)',
    };
  }
  if (state.thermalBand === 'warm') {
    return {
      top: 'rgba(56, 189, 248, 0.24)',
      bottom: 'rgba(245, 158, 11, 0.22)',
      rim: 'rgba(14, 165, 233, 0.5)',
    };
  }
  if (state.thermalBand === 'cold') {
    return {
      top: 'rgba(34, 211, 238, 0.24)',
      bottom: 'rgba(2, 132, 199, 0.32)',
      rim: 'rgba(6, 182, 212, 0.55)',
    };
  }
  return {
    top: 'rgba(125, 211, 252, 0.28)',
    bottom: 'rgba(14, 165, 233, 0.26)',
    rim: 'rgba(56, 189, 248, 0.52)',
  };
}

export function drawTankScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: TankVisualState,
  pool: TankParticlePool
): void {
  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  const cx = width * 0.5;
  const rx = Math.min(width * 0.36, 124);
  const ry = Math.max(12, rx * 0.22);
  const topY = Math.max(ry + 28, height * 0.31);
  const tankHeight = Math.min(height * 0.36, 68);
  const bottomY = topY + tankHeight;
  const palette = getWaterPalette(state);

  // Cylinder body gradient
  const grad = ctx.createLinearGradient(cx, topY, cx, bottomY + ry);
  grad.addColorStop(0, palette.top);
  grad.addColorStop(1, palette.bottom);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - rx, topY);
  ctx.lineTo(cx - rx, bottomY);
  ctx.ellipse(cx, bottomY, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(cx + rx, topY);
  ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Bottom diffuser ring
  ctx.beginPath();
  ctx.ellipse(cx, bottomY, rx * 0.34, ry * 0.34, 0, 0, Math.PI * 2);
  ctx.strokeStyle = state.aerationOn
    ? 'rgba(16, 185, 129, 0.6)'
    : 'rgba(239, 68, 68, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Top water surface ellipse
  ctx.beginPath();
  ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.top;
  ctx.fill();
  ctx.strokeStyle = palette.rim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Aeration surface ripples
  if (state.aerationOn) {
    const rippleScale = 0.2 + ((pool.phase * 0.35) % 0.7);
    ctx.beginPath();
    ctx.ellipse(cx, topY, rx * rippleScale, ry * rippleScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 * (1 - rippleScale)})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Fish school
  for (const fish of pool.fish) {
    const fx = cx + Math.cos(fish.angle) * (rx * 0.76 * fish.radiusRatio);
    const fy =
      topY +
      tankHeight * fish.depthRatio +
      Math.sin(fish.angle) * (ry * 0.65 * fish.radiusRatio);
    const dir = -Math.sin(fish.angle) >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(dir, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, fish.size, fish.size * 0.48, 0, 0, Math.PI * 2);
    ctx.moveTo(-fish.size * 0.85, 0);
    ctx.lineTo(-fish.size * 1.35, -fish.size * 0.42);
    ctx.lineTo(-fish.size * 1.35, fish.size * 0.42);
    ctx.closePath();
    ctx.fillStyle =
      state.odBand === 'critical'
        ? 'rgba(15, 118, 110, 0.52)'
        : 'rgba(13, 148, 136, 0.72)';
    ctx.fill();
    ctx.restore();
  }

  // Rising aeration bubbles
  for (const bubble of pool.bubbles) {
    const bx = cx + bubble.xOffset * rx;
    const by = bottomY - bubble.progress * tankHeight;
    ctx.beginPath();
    ctx.arc(bx, by, bubble.radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fill();
  }

  // Feed pellets (normal meal: mid-water consumption; overfeeding: heavy sink)
  for (const flake of pool.feed) {
    const px = cx + flake.xOffset * rx;
    const py = topY + flake.depthRatio * tankHeight;
    ctx.beginPath();
    ctx.arc(
      px,
      py,
      state.overfeedActive ? flake.size : flake.size * 0.75,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = state.overfeedActive
      ? 'rgba(180, 83, 9, 0.65)'
      : 'rgba(217, 119, 6, 0.55)';
    ctx.fill();
  }

  ctx.restore();
}
