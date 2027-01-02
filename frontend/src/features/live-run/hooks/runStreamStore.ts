import { useMemo, useSyncExternalStore } from 'react';
import { runsApi } from '../../../shared/api/runsApi';
import type {
  ControlAction,
  RunAlert,
  RunEvent,
  RunSnapshotResponse,
  RunStatus,
  SummaryMetrics,
  TelemetryPoint,
} from '../../../shared/api/types';

interface TelemetrySsePayload {
  runId: string;
  speedMultiplier: number;
  points: TelemetryPoint[];
}

interface RunCompletedSsePayload {
  finalStatus: RunStatus;
  totalSimulatedMinutes: number;
  summaryMetrics: SummaryMetrics | null;
  failureReason: string | null;
}

export interface RunStreamState {
  snapshot: RunSnapshotResponse | null;
  points: TelemetryPoint[];
  latestPoint: TelemetryPoint | null;
  currentMinute: number;
  events: RunEvent[];
  alerts: RunAlert[];
  status: RunStatus | null;
  speedMultiplier: number;
  isReconnecting: boolean;
  error: string | null;
}

export interface RunStreamStore {
  readonly runId: string;
  getSnapshot: () => RunStreamState;
  subscribe: (listener: () => void) => () => void;
  start: () => void;
  destroy: () => void;
  appendPoints: (incoming: TelemetryPoint[]) => void;
  setEvents: (events: RunEvent[]) => void;
  applyControlUpdate: (action: ControlAction, nextSpeed?: number) => void;
}

const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);
const TELEMETRY_FLUSH_INTERVAL_MS = 250;

function isStrictlyOrderedAfter(
  existing: TelemetryPoint[],
  incoming: TelemetryPoint[]
): boolean {
  let prevMinute =
    existing.length > 0 ? existing[existing.length - 1].simulatedMinute : -Infinity;
  for (const point of incoming) {
    if (point.simulatedMinute <= prevMinute) {
      return false;
    }
    prevMinute = point.simulatedMinute;
  }
  return true;
}

export function mergeTelemetryPoints(
  existing: TelemetryPoint[],
  incoming: TelemetryPoint[]
): TelemetryPoint[] {
  if (incoming.length === 0) {
    return existing;
  }
  if (isStrictlyOrderedAfter(existing, incoming)) {
    return existing.length === 0 ? [...incoming] : [...existing, ...incoming];
  }
  const byMinute = new Map<number, TelemetryPoint>();
  for (const point of existing) {
    byMinute.set(point.simulatedMinute, point);
  }
  for (const point of incoming) {
    if (!byMinute.has(point.simulatedMinute)) {
      byMinute.set(point.simulatedMinute, point);
    }
  }
  return Array.from(byMinute.values()).sort(
    (a, b) => a.simulatedMinute - b.simulatedMinute
  );
}

export function appendUniqueByKey<T extends { id: string; eventId: string }>(
  existing: T[],
  incoming: T
): T[] {
  const key = incoming.eventId || incoming.id;
  if (existing.some((item) => (item.eventId || item.id) === key)) {
    return existing;
  }
  return [...existing, incoming];
}

function createInitialState(): RunStreamState {
  return {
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
}

export function createRunStreamStore(runId: string): RunStreamStore {
  let state: RunStreamState = createInitialState();
  const listeners = new Set<() => void>();

  let cancelled = false;
  let eventSource: EventSource | null = null;
  let pendingPoints: TelemetryPoint[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFlushAt = 0;

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const setState = (updater: (prev: RunStreamState) => RunStreamState) => {
    const next = updater(state);
    if (next === state) {
      return;
    }
    state = next;
    notify();
  };

  const appendPoints = (incoming: TelemetryPoint[]) => {
    if (incoming.length === 0) {
      return;
    }
    setState((prev) => {
      const nextPoints = mergeTelemetryPoints(prev.points, incoming);
      if (nextPoints === prev.points) {
        return prev;
      }
      const latestPoint =
        nextPoints.length > 0 ? nextPoints[nextPoints.length - 1] : null;
      const nextStatus =
        prev.status === 'PENDING' || prev.status === null
          ? 'RUNNING'
          : prev.status;
      return {
        ...prev,
        points: nextPoints,
        latestPoint,
        currentMinute: latestPoint ? latestPoint.simulatedMinute : 0,
        status: nextStatus,
      };
    });
  };

  const setEvents = (events: RunEvent[]) => {
    setState((prev) => {
      if (prev.events === events) {
        return prev;
      }
      return {
        ...prev,
        events,
      };
    });
  };

  const applyControlUpdate = (action: ControlAction, nextSpeed?: number) => {
    if (action === 'SET_SPEED' && typeof nextSpeed === 'number') {
      setState((prev) =>
        prev.speedMultiplier === nextSpeed
          ? prev
          : { ...prev, speedMultiplier: nextSpeed }
      );
    } else if (action === 'PAUSE') {
      setState((prev) =>
        prev.status === 'PAUSED' ? prev : { ...prev, status: 'PAUSED' }
      );
    } else if (action === 'RESUME') {
      setState((prev) =>
        prev.status === 'RUNNING' ? prev : { ...prev, status: 'RUNNING' }
      );
    } else if (action === 'STOP') {
      setState((prev) =>
        prev.status === 'STOPPED' ? prev : { ...prev, status: 'STOPPED' }
      );
    }
  };

  const flushPendingPoints = () => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (cancelled || pendingPoints.length === 0) {
      pendingPoints = [];
      return;
    }
    lastFlushAt = Date.now();
    const batch = pendingPoints;
    pendingPoints = [];
    appendPoints(batch);
  };

  const destroy = () => {
    cancelled = true;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    pendingPoints = [];
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };

  const start = () => {
    if (!runId) {
      return;
    }
    destroy();
    cancelled = false;
    lastFlushAt = 0;

    async function hydrateAndSubscribe() {
      try {
        const data = await runsApi.getSnapshot(runId);
        if (cancelled) {
          return;
        }

        const sortedPoints = mergeTelemetryPoints([], data.telemetryPoints ?? []);
        const latestPoint =
          sortedPoints.length > 0 ? sortedPoints[sortedPoints.length - 1] : null;

        setState(() => ({
          snapshot: data,
          points: sortedPoints,
          latestPoint,
          currentMinute: latestPoint ? latestPoint.simulatedMinute : 0,
          events: data.events ?? [],
          alerts: data.alerts ?? [],
          status: data.run.status,
          speedMultiplier: data.run.speedMultiplier ?? 1,
          isReconnecting: false,
          error: null,
        }));

        if (TERMINAL_STATUSES.has(data.run.status)) {
          return;
        }

        const lastMinute = latestPoint ? latestPoint.simulatedMinute : -1;
        const streamUrl = `/api/runs/${encodeURIComponent(runId)}/stream?afterMinute=${lastMinute}`;
        const es = new EventSource(streamUrl);
        eventSource = es;

        es.onopen = () => {
          if (!cancelled) {
            setState((prev) =>
              prev.isReconnecting ? { ...prev, isReconnecting: false } : prev
            );
          }
        };

        es.onerror = () => {
          if (!cancelled) {
            setState((prev) =>
              prev.isReconnecting ? prev : { ...prev, isReconnecting: true }
            );
          }
        };

        es.addEventListener('telemetry', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(rawEvent.data) as TelemetrySsePayload;
            if (typeof payload.speedMultiplier === 'number') {
              setState((prev) =>
                prev.speedMultiplier === payload.speedMultiplier
                  ? prev
                  : { ...prev, speedMultiplier: payload.speedMultiplier }
              );
            }
            if (Array.isArray(payload.points) && payload.points.length > 0) {
              pendingPoints.push(...payload.points);
              const elapsed = Date.now() - lastFlushAt;
              if (elapsed >= TELEMETRY_FLUSH_INTERVAL_MS) {
                flushPendingPoints();
              } else if (flushTimer === null) {
                flushTimer = setTimeout(
                  flushPendingPoints,
                  TELEMETRY_FLUSH_INTERVAL_MS - elapsed
                );
              }
            }
            setState((prev) =>
              prev.isReconnecting ? { ...prev, isReconnecting: false } : prev
            );
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('alert', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const alert = JSON.parse(rawEvent.data) as RunAlert;
            setState((prev) => {
              const nextAlerts = appendUniqueByKey(prev.alerts, alert);
              return nextAlerts === prev.alerts
                ? prev
                : { ...prev, alerts: nextAlerts };
            });
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('event_applied', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const runEvent = JSON.parse(rawEvent.data) as RunEvent;
            if (runEvent.action === 'PAUSE') {
              flushPendingPoints();
            }
            setState((prev) => {
              const nextEvents = appendUniqueByKey(prev.events, runEvent);
              const nextStatus =
                runEvent.action === 'PAUSE'
                  ? 'PAUSED'
                  : runEvent.action === 'RESUME'
                    ? 'RUNNING'
                    : prev.status;
              if (nextEvents === prev.events && nextStatus === prev.status) {
                return prev;
              }
              return {
                ...prev,
                events: nextEvents,
                status: nextStatus,
              };
            });
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('heartbeat', () => {
          if (!cancelled) {
            setState((prev) =>
              prev.isReconnecting ? { ...prev, isReconnecting: false } : prev
            );
          }
        });

        es.addEventListener('run_completed', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(rawEvent.data) as RunCompletedSsePayload;
            flushPendingPoints();
            setState((prev) => ({
              ...prev,
              status: payload.finalStatus,
              isReconnecting: false,
              snapshot: prev.snapshot
                ? {
                    ...prev.snapshot,
                    run: {
                      ...prev.snapshot.run,
                      status: payload.finalStatus,
                      totalSimulatedMinutes: payload.totalSimulatedMinutes,
                      summaryMetrics: payload.summaryMetrics,
                      failureReason: payload.failureReason,
                    },
                    summaryMetrics: payload.summaryMetrics,
                  }
                : prev.snapshot,
            }));
          } catch {
            // Ignora payload malformado
          } finally {
            setState((prev) =>
              prev.isReconnecting ? { ...prev, isReconnecting: false } : prev
            );
            es.close();
          }
        });
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar os dados da simulação.';
          setState((prev) => ({ ...prev, error: message }));
        }
      }
    }

    void hydrateAndSubscribe();
  };

  return {
    runId,
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    destroy,
    appendPoints,
    setEvents,
    applyControlUpdate,
  };
}

function createSelectorCache<T>(store: RunStreamStore) {
  let prevState: RunStreamState | null = null;
  let prevSlice: T | undefined;
  let hasSlice = false;

  return {
    getSnapshot(
      nextSelector: (s: RunStreamState) => T,
      nextIsEqual: (a: T, b: T) => boolean
    ): T {
      const state = store.getSnapshot();
      if (hasSlice && state === prevState) {
        return prevSlice as T;
      }
      const nextSlice = nextSelector(state);
      if (hasSlice && nextIsEqual(nextSlice, prevSlice as T)) {
        prevState = state;
        return prevSlice as T;
      }
      prevState = state;
      prevSlice = nextSlice;
      hasSlice = true;
      return nextSlice;
    },
  };
}

export function useRunStreamSelector<T>(
  store: RunStreamStore,
  selector: (s: RunStreamState) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const cache = useMemo(() => createSelectorCache<T>(store), [store]);

  return useSyncExternalStore(store.subscribe, () =>
    cache.getSnapshot(selector, isEqual)
  );
}
