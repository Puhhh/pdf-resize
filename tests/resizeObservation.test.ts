import { describe, expect, it, vi } from 'vitest';

import { ResizeObservation } from '../src/resizeObservation';

describe('ResizeObservation', () => {
  it('keeps the layout root observed while embed targets change', () => {
    const observe = vi.fn();
    const unobserve = vi.fn();
    const observer = {
      observe,
      unobserve,
    } as unknown as ResizeObserver;
    const root = document.createElement('div');
    const first = document.createElement('div');
    const second = document.createElement('div');
    const observation = new ResizeObservation(observer, root);

    observation.sync([first]);
    observation.sync([second]);
    observation.sync([]);

    expect(observe.mock.calls).toEqual([[root], [first], [second]]);
    expect(unobserve.mock.calls).toEqual([[first], [second]]);
    expect(unobserve.mock.calls.some(([element]) => element === root)).toBe(false);
  });

  it('is a no-op when ResizeObserver is unavailable', () => {
    const observation = new ResizeObservation(
      null,
      document.createElement('div'),
    );

    expect(() => observation.sync([document.createElement('div')])).not.toThrow();
    expect(() => observation.clear()).not.toThrow();
  });
});
