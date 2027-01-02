import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TankVisualState } from '../utils/tankSceneModel';
import { TankIsometricCanvas } from './TankIsometricCanvas';

const sampleState: TankVisualState = {
  hasTelemetry: true,
  aerationOn: true,
  odBand: 'ideal',
  thermalBand: 'normal',
  fishVisualCount: 10,
  surfaceBias: 0.15,
  swimSpeed: 1,
  flowIntensity: 0.5,
  normalFeedActive: false,
  overfeedActive: false,
};

describe('TankIsometricCanvas', () => {
  it('renders an aria-hidden canvas and degrades safely without 2d context', () => {
    const { container } = render(
      <TankIsometricCanvas visualState={sampleState} isPaused={false} />
    );

    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute('aria-hidden', 'true');
  });
});
