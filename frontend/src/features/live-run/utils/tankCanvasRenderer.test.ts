import { describe, expect, it, vi } from 'vitest';
import type { TankVisualState } from './tankSceneModel';
import {
  createTankParticlePool,
  drawTankScene,
  stepTankParticles,
} from './tankCanvasRenderer';

const baseState: TankVisualState = {
  hasTelemetry: true,
  aerationOn: true,
  odBand: 'ideal',
  thermalBand: 'normal',
  fishVisualCount: 12,
  surfaceBias: 0.15,
  swimSpeed: 1.0,
  flowIntensity: 0.5,
  normalFeedActive: false,
  overfeedActive: false,
};

function createMockCtx(): CanvasRenderingContext2D {
  return {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    ellipse: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('tankCanvasRenderer', () => {
  it('syncs particle pool caps for fish, bubbles and feed', () => {
    const pool = createTankParticlePool();

    stepTankParticles(pool, baseState, 0.016);
    expect(pool.fish).toHaveLength(12);
    expect(pool.bubbles.length).toBeGreaterThan(0);
    expect(pool.bubbles.length).toBeLessThanOrEqual(36);
    expect(pool.feed).toHaveLength(0);

    stepTankParticles(
      pool,
      { ...baseState, normalFeedActive: true, overfeedActive: false },
      0.016
    );
    expect(pool.feed).toHaveLength(8);

    stepTankParticles(
      pool,
      { ...baseState, aerationOn: false, overfeedActive: true, fishVisualCount: 24 },
      0.016
    );
    expect(pool.fish).toHaveLength(24);
    expect(pool.bubbles).toHaveLength(0);
    expect(pool.feed.length).toBeGreaterThan(8);
    expect(pool.feed.length).toBeLessThanOrEqual(25);
  });

  it('draws isometric tank scene without throwing on valid context', () => {
    const pool = createTankParticlePool();
    stepTankParticles(pool, baseState, 0.016);
    const ctx = createMockCtx();

    expect(() => drawTankScene(ctx, 320, 180, baseState, pool)).not.toThrow();
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 320, 180);
    expect(ctx.ellipse).toHaveBeenCalled();
  });
});
