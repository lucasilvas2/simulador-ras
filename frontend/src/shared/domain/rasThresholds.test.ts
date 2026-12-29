import { describe, it, expect } from 'vitest';
import { classifyDissolvedOxygen, classifyFeedConversion } from './rasThresholds';

describe('rasThresholds', () => {
  it('classifies dissolved oxygen using canonical RAS limits', () => {
    expect(classifyDissolvedOxygen(5.0)).toBe('STABLE');
    expect(classifyDissolvedOxygen(4.9)).toBe('WARNING');
    expect(classifyDissolvedOxygen(3.0)).toBe('WARNING');
    expect(classifyDissolvedOxygen(2.99)).toBe('CRITICAL');
  });

  it('classifies feed conversion ratio', () => {
    expect(classifyFeedConversion(1.15)).toBe('STABLE');
    expect(classifyFeedConversion(1.35)).toBe('WARNING');
    expect(classifyFeedConversion(1.6)).toBe('CRITICAL');
  });
});
