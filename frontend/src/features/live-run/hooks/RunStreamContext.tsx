import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ControlAction } from '../../../shared/api/types';
import {
  useRunStreamSelector,
  type RunStreamState,
  type RunStreamStore,
} from './runStreamStore';
import type { UseRunStreamResult } from './useRunStream';

interface RunStreamContextValue {
  store: RunStreamStore | null;
  fallbackState: RunStreamState | null;
  applyControlUpdate: (action: ControlAction, nextSpeed?: number) => void;
}

const RunStreamContext = createContext<RunStreamContextValue | null>(null);

const STATIC_EMPTY_STATE: RunStreamState = {
  snapshot: null,
  points: [],
  latestPoint: null,
  currentMinute: 0,
  events: [],
  alerts: [],
  status: null,
  speedMultiplier: 1,
  isReconnecting: false,
  error: null,
};

const noopSubscribe = () => () => {};
const noop = () => {};

const NOOP_STORE: RunStreamStore = {
  runId: '',
  getSnapshot: () => STATIC_EMPTY_STATE,
  subscribe: noopSubscribe,
  start: noop,
  destroy: noop,
  appendPoints: noop,
  setEvents: noop,
  applyControlUpdate: noop,
};

export interface RunStreamProviderProps {
  store: RunStreamStore | null;
  fallbackResult?: UseRunStreamResult;
  applyControlUpdate: (action: ControlAction, nextSpeed?: number) => void;
  children: ReactNode;
}

export function RunStreamProvider({
  store,
  fallbackResult,
  applyControlUpdate,
  children,
}: RunStreamProviderProps) {
  const fallbackState = useMemo<RunStreamState | null>(() => {
    if (store || !fallbackResult) {
      return null;
    }
    const points = fallbackResult.points;
    const latestPoint = points.length > 0 ? points[points.length - 1] : null;
    return {
      snapshot: fallbackResult.snapshot,
      points,
      latestPoint,
      currentMinute: latestPoint ? latestPoint.simulatedMinute : 0,
      events: fallbackResult.events,
      alerts: fallbackResult.alerts,
      status: fallbackResult.status,
      speedMultiplier: fallbackResult.speedMultiplier,
      isReconnecting: fallbackResult.isReconnecting,
      error: fallbackResult.error,
    };
  }, [store, fallbackResult]);

  const value = useMemo<RunStreamContextValue>(
    () => ({
      store,
      fallbackState,
      applyControlUpdate,
    }),
    [store, fallbackState, applyControlUpdate]
  );

  return (
    <RunStreamContext.Provider value={value}>
      {children}
    </RunStreamContext.Provider>
  );
}

export function useRunSlice<T>(
  selector: (state: RunStreamState) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const ctx = useContext(RunStreamContext);
  const storeSlice = useRunStreamSelector(
    ctx?.store ?? NOOP_STORE,
    selector,
    isEqual
  );

  if (!ctx) {
    throw new Error('useRunSlice must be used within a RunStreamProvider');
  }

  if (ctx.store) {
    return storeSlice;
  }

  return selector(ctx.fallbackState ?? STATIC_EMPTY_STATE);
}

export function useRunControlUpdate(): (
  action: ControlAction,
  nextSpeed?: number
) => void {
  const ctx = useContext(RunStreamContext);
  if (!ctx) {
    throw new Error(
      'useRunControlUpdate must be used within a RunStreamProvider'
    );
  }
  return ctx.applyControlUpdate;
}
