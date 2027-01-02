import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type {
  ControlAction,
  RunAlert,
  RunEvent,
  RunSnapshotResponse,
  RunStatus,
  TelemetryPoint,
} from '../../../shared/api/types';
import {
  createRunStreamStore,
  type RunStreamState,
  type RunStreamStore,
} from './runStreamStore';

export interface UseRunStreamResult {
  snapshot: RunSnapshotResponse | null;
  points: TelemetryPoint[];
  events: RunEvent[];
  alerts: RunAlert[];
  status: RunStatus | null;
  speedMultiplier: number;
  isReconnecting: boolean;
  error: string | null;
  applyControlUpdate: (action: ControlAction, nextSpeed?: number) => void;
  store?: RunStreamStore;
}

export interface UseRunStreamOptions {
  subscribeToState?: boolean;
}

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
const getStaticEmptyState = () => STATIC_EMPTY_STATE;

export function useRunStream(
  runId: string,
  options?: UseRunStreamOptions
): UseRunStreamResult {
  const subscribeToState = options?.subscribeToState ?? true;

  const store = useMemo(() => createRunStreamStore(runId), [runId]);

  useEffect(() => {
    store.start();
    return () => {
      store.destroy();
    };
  }, [store]);

  const state = useSyncExternalStore(
    subscribeToState ? store.subscribe : noopSubscribe,
    subscribeToState ? store.getSnapshot : getStaticEmptyState
  );

  return {
    snapshot: state.snapshot,
    points: state.points,
    events: state.events,
    alerts: state.alerts,
    status: state.status,
    speedMultiplier: state.speedMultiplier,
    isReconnecting: state.isReconnecting,
    error: state.error,
    applyControlUpdate: store.applyControlUpdate,
    store,
  };
}
