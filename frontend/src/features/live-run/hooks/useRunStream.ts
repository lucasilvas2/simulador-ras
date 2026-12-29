import { useEffect, useRef, useState } from 'react';
import { runsApi } from '../../../shared/api/runsApi';
import type {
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

export interface UseRunStreamResult {
  snapshot: RunSnapshotResponse | null;
  points: TelemetryPoint[];
  events: RunEvent[];
  alerts: RunAlert[];
  status: RunStatus | null;
  speedMultiplier: number;
  isReconnecting: boolean;
  error: string | null;
  applyControlUpdate: (
    action: 'PAUSE' | 'RESUME' | 'SET_SPEED' | 'FAST_FORWARD' | 'STOP',
    nextSpeed?: number
  ) => void;
}

const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);

function mergeTelemetryPoints(
  existing: TelemetryPoint[],
  incoming: TelemetryPoint[]
): TelemetryPoint[] {
  if (incoming.length === 0) {
    return existing;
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

function appendUniqueByKey<T extends { id: string; eventId: string }>(
  existing: T[],
  incoming: T
): T[] {
  const key = incoming.eventId || incoming.id;
  if (existing.some((item) => (item.eventId || item.id) === key)) {
    return existing;
  }
  return [...existing, incoming];
}

export function useRunStream(runId: string): UseRunStreamResult {
  const [snapshot, setSnapshot] = useState<RunSnapshotResponse | null>(null);
  const [points, setPoints] = useState<TelemetryPoint[]>([]);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [alerts, setAlerts] = useState<RunAlert[]>([]);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!runId) {
      return;
    }

    let cancelled = false;

    async function hydrateAndSubscribe() {
      try {
        const data = await runsApi.getSnapshot(runId);
        if (cancelled) {
          return;
        }

        const sortedPoints = mergeTelemetryPoints([], data.telemetryPoints ?? []);
        setError(null);
        setIsReconnecting(false);
        setSnapshot(data);
        setPoints(sortedPoints);
        setEvents(data.events ?? []);
        setAlerts(data.alerts ?? []);
        setStatus(data.run.status);
        setSpeedMultiplier(data.run.speedMultiplier ?? 1);

        if (TERMINAL_STATUSES.has(data.run.status)) {
          return;
        }

        const lastMinute =
          sortedPoints.length > 0
            ? sortedPoints[sortedPoints.length - 1].simulatedMinute
            : -1;

        const streamUrl = `/api/runs/${encodeURIComponent(runId)}/stream?afterMinute=${lastMinute}`;
        const es = new EventSource(streamUrl);
        eventSourceRef.current = es;

        es.onopen = () => {
          if (!cancelled) {
            setIsReconnecting(false);
          }
        };

        es.onerror = () => {
          if (!cancelled) {
            setIsReconnecting(true);
          }
        };

        es.addEventListener('telemetry', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(rawEvent.data) as TelemetrySsePayload;
            if (typeof payload.speedMultiplier === 'number') {
              setSpeedMultiplier(payload.speedMultiplier);
            }
            if (Array.isArray(payload.points)) {
              setPoints((prev) => mergeTelemetryPoints(prev, payload.points));
            }
            setIsReconnecting(false);
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('alert', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const alert = JSON.parse(rawEvent.data) as RunAlert;
            setAlerts((prev) => appendUniqueByKey(prev, alert));
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('event_applied', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const runEvent = JSON.parse(rawEvent.data) as RunEvent;
            setEvents((prev) => appendUniqueByKey(prev, runEvent));
            if (runEvent.action === 'PAUSE') {
              setStatus('PAUSED');
            } else if (runEvent.action === 'RESUME') {
              setStatus('RUNNING');
            }
          } catch {
            // Ignora payload malformado
          }
        });

        es.addEventListener('heartbeat', () => {
          if (!cancelled) {
            setIsReconnecting(false);
          }
        });

        es.addEventListener('run_completed', (rawEvent: MessageEvent) => {
          if (cancelled) return;
          try {
            const payload = JSON.parse(rawEvent.data) as RunCompletedSsePayload;
            setStatus(payload.finalStatus);
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    run: {
                      ...prev.run,
                      status: payload.finalStatus,
                      totalSimulatedMinutes: payload.totalSimulatedMinutes,
                      summaryMetrics: payload.summaryMetrics,
                      failureReason: payload.failureReason,
                    },
                    summaryMetrics: payload.summaryMetrics,
                  }
                : prev
            );
          } catch {
            // Ignora payload malformado
          } finally {
            setIsReconnecting(false);
            es.close();
          }
        });
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar os dados da simulação.'
          );
        }
      }
    }

    hydrateAndSubscribe();

    return () => {
      cancelled = true;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [runId]);

  function applyControlUpdate(
    action: 'PAUSE' | 'RESUME' | 'SET_SPEED' | 'FAST_FORWARD' | 'STOP',
    nextSpeed?: number
  ) {
    if (action === 'SET_SPEED' && typeof nextSpeed === 'number') {
      setSpeedMultiplier(nextSpeed);
    } else if (action === 'PAUSE') {
      setStatus('PAUSED');
    } else if (action === 'RESUME') {
      setStatus('RUNNING');
    } else if (action === 'STOP') {
      setStatus('STOPPED');
    }
  }

  return {
    snapshot,
    points,
    events,
    alerts,
    status,
    speedMultiplier,
    isReconnecting,
    error,
    applyControlUpdate,
  };
}
