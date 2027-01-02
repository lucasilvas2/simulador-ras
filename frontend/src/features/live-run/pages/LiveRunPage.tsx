import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import {
  classifyDissolvedOxygen,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import type {
  RunEvent,
  RunStatus,
  ScheduledFault,
} from '../../../shared/api/types';
import { TelemetryCharts } from '../../../shared/charts/TelemetryCharts';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';
import { ActionTimelineCard } from '../components/ActionTimelineCard';
import { AnalogKpiStrip } from '../components/AnalogKpiStrip';
import { InterventionPanel } from '../components/InterventionPanel';
import { LiveTopHud } from '../components/LiveTopHud';
import { TankSchematicCard } from '../components/TankSchematicCard';
import {
  RunStreamProvider,
  useRunControlUpdate,
  useRunSlice,
} from '../hooks/RunStreamContext';
import type { RunStreamState } from '../hooks/runStreamStore';
import { useRunStream } from '../hooks/useRunStream';
import {
  deriveActionTimeline,
  formatSimClock,
  type ActionTimelineItem,
} from '../utils/deriveActionTimeline';

const RUN_STATUS_META: Record<
  RunStatus,
  { rasStatus: RasStatus; label: string; verb: string }
> = {
  PENDING: { rasStatus: 'WARNING', label: 'Aguardando', verb: 'Aguardando' },
  RUNNING: { rasStatus: 'STABLE', label: 'Em execução', verb: 'Simulando' },
  PAUSED: { rasStatus: 'WARNING', label: 'Pausada', verb: 'Pausado' },
  COMPLETED: { rasStatus: 'STABLE', label: 'Concluída', verb: 'Concluído' },
  STOPPED: { rasStatus: 'WARNING', label: 'Interrompida', verb: 'Interrompido' },
  FAILED: { rasStatus: 'CRITICAL', label: 'Falhou', verb: 'Falhou' },
};

const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);
const EMPTY_FAULTS: ScheduledFault[] = [];

function semioticCardBorder(status: RasStatus | null): string {
  if (status === 'CRITICAL') {
    return 'border-status-critical-fg/60';
  }
  if (status === 'WARNING') {
    return 'border-status-warning-fg/50';
  }
  return '';
}

function getLatestCancelRejection(events: RunEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    if (
      (ev.action === 'CANCEL_SCHEDULED' ||
        ev.kind === 'CANCEL_SCHEDULED' ||
        ev.action === 'CANCEL_NEXT_MEAL') &&
      ev.status === 'REJECTED'
    ) {
      return ev.reason || 'Não foi possível cancelar a ação agendada.';
    }
  }
  return null;
}

interface TopHudSlice {
  title: string;
  topBarStatus: RasStatus | null;
  topBarLabel: string | null;
  verb: string;
  currentMinute: number;
  plannedMinutes: number;
  speedMultiplier: number;
  nextScheduled: { minute: number; title: string } | null;
  status: RunStatus | null;
  error: string | null;
  isReconnecting: boolean;
  isFinished: boolean;
}

function selectTopHudSlice(state: RunStreamState): TopHudSlice {
  const { snapshot, latestPoint, currentMinute, events, status } = state;
  const plannedMinutes = snapshot?.config.durationSimulatedMinutes ?? 0;
  const statusMeta = status ? RUN_STATUS_META[status] : null;
  const isTerminal = status ? TERMINAL_STATUSES.has(status) : false;
  const isFinished = status === 'COMPLETED' || status === 'STOPPED';
  const odStatus = latestPoint ? classifyDissolvedOxygen(latestPoint.odMgL) : null;

  const topBarStatus: RasStatus | null =
    odStatus === 'CRITICAL'
      ? 'CRITICAL'
      : statusMeta
        ? statusMeta.rasStatus
        : null;
  const topBarLabel: string | null =
    odStatus === 'CRITICAL'
      ? 'Crítico'
      : statusMeta
        ? statusMeta.label
        : null;

  const timelineItems = deriveActionTimeline(
    snapshot?.config.scheduledFaults ?? EMPTY_FAULTS,
    events,
    currentMinute,
    isTerminal,
    {
      batch: snapshot?.config.batch,
      durationSimulatedMinutes: snapshot?.config.durationSimulatedMinutes,
    }
  );
  const nextScheduledItem =
    timelineItems.find((item) => item.status === 'SCHEDULED') ?? null;

  const title = snapshot?.tank
    ? snapshot.tank.name.includes('m³')
      ? snapshot.tank.name
      : `${snapshot.tank.name} (${snapshot.tank.volumeM3} m³)`
    : 'Painel Ao Vivo';

  return {
    title,
    topBarStatus,
    topBarLabel,
    verb: statusMeta?.verb ?? 'Simulando',
    currentMinute,
    plannedMinutes,
    speedMultiplier: state.speedMultiplier,
    nextScheduled: nextScheduledItem
      ? { minute: nextScheduledItem.minute, title: nextScheduledItem.title }
      : null,
    status,
    error: state.error,
    isReconnecting: state.isReconnecting,
    isFinished,
  };
}

function areTopHudSlicesEqual(a: TopHudSlice, b: TopHudSlice): boolean {
  return (
    a.title === b.title &&
    a.topBarStatus === b.topBarStatus &&
    a.topBarLabel === b.topBarLabel &&
    a.verb === b.verb &&
    a.currentMinute === b.currentMinute &&
    a.plannedMinutes === b.plannedMinutes &&
    a.speedMultiplier === b.speedMultiplier &&
    a.status === b.status &&
    a.error === b.error &&
    a.isReconnecting === b.isReconnecting &&
    a.isFinished === b.isFinished &&
    a.nextScheduled?.minute === b.nextScheduled?.minute &&
    a.nextScheduled?.title === b.nextScheduled?.title
  );
}

function LiveTopHudSection({ runId }: { runId: string }) {
  const slice = useRunSlice(selectTopHudSlice, areTopHudSlicesEqual);
  const applyControlUpdate = useRunControlUpdate();

  return (
    <LiveTopHud
      runId={runId}
      title={slice.title}
      topBarStatus={slice.topBarStatus}
      topBarLabel={slice.topBarLabel}
      verb={slice.verb}
      currentMinute={slice.currentMinute}
      plannedMinutes={slice.plannedMinutes}
      speedMultiplier={slice.speedMultiplier}
      nextScheduled={slice.nextScheduled}
      status={slice.status}
      error={slice.error}
      isReconnecting={slice.isReconnecting}
      isFinished={slice.isFinished}
      onControlSuccess={applyControlUpdate}
    />
  );
}

function LiveKpiSection() {
  const slice = useRunSlice(
    (state) => ({
      latestPoint: state.latestPoint,
      volumeM3: state.snapshot?.tank?.volumeM3 ?? null,
    }),
    (a, b) => a.latestPoint === b.latestPoint && a.volumeM3 === b.volumeM3
  );

  return (
    <AnalogKpiStrip
      latestPoint={slice.latestPoint}
      volumeM3={slice.volumeM3}
    />
  );
}

function LiveTankSection() {
  const slice = useRunSlice(
    (state) => ({
      latestPoint: state.latestPoint,
      tank: state.snapshot?.tank ?? null,
      events: state.events,
      currentMinute: state.currentMinute,
      feedMealsPerDay: state.snapshot?.config.batch?.feedMealsPerDay,
      isPaused: state.status !== 'RUNNING',
    }),
    (a, b) =>
      a.latestPoint === b.latestPoint &&
      a.tank === b.tank &&
      a.events === b.events &&
      a.currentMinute === b.currentMinute &&
      a.feedMealsPerDay === b.feedMealsPerDay &&
      a.isPaused === b.isPaused
  );

  return (
    <TankSchematicCard
      latestPoint={slice.latestPoint}
      tank={slice.tank}
      events={slice.events}
      currentMinute={slice.currentMinute}
      feedMealsPerDay={slice.feedMealsPerDay}
      isPaused={slice.isPaused}
      className="lg:h-[296px]"
    />
  );
}

interface ActionTimelineSlice {
  items: ActionTimelineItem[];
  rejectionError: string | null;
}

function selectActionTimelineSlice(state: RunStreamState): ActionTimelineSlice {
  const isTerminal = state.status ? TERMINAL_STATUSES.has(state.status) : false;
  return {
    items: deriveActionTimeline(
      state.snapshot?.config.scheduledFaults ?? EMPTY_FAULTS,
      state.events,
      state.currentMinute,
      isTerminal,
      {
        batch: state.snapshot?.config.batch,
        durationSimulatedMinutes: state.snapshot?.config.durationSimulatedMinutes,
      }
    ),
    rejectionError: getLatestCancelRejection(state.events),
  };
}

function areActionTimelineSlicesEqual(
  a: ActionTimelineSlice,
  b: ActionTimelineSlice
): boolean {
  if (
    a.rejectionError !== b.rejectionError ||
    a.items.length !== b.items.length
  ) {
    return false;
  }
  for (let i = 0; i < a.items.length; i += 1) {
    const itemA = a.items[i];
    const itemB = b.items[i];
    if (
      itemA.id !== itemB.id ||
      itemA.faultEventId !== itemB.faultEventId ||
      itemA.kind !== itemB.kind ||
      itemA.category !== itemB.category ||
      itemA.title !== itemB.title ||
      itemA.subtitle !== itemB.subtitle ||
      itemA.minute !== itemB.minute ||
      itemA.status !== itemB.status ||
      itemA.reversible !== itemB.reversible ||
      itemA.canCancel !== itemB.canCancel ||
      itemA.cancelAction !== itemB.cancelAction ||
      itemA.isHypoxiaWarning !== itemB.isHypoxiaWarning ||
      itemA.isCancelConfirmed !== itemB.isCancelConfirmed
    ) {
      return false;
    }
  }
  return true;
}

function LiveActionTimelineSection({ runId }: { runId: string }) {
  const slice = useRunSlice(
    selectActionTimelineSlice,
    areActionTimelineSlicesEqual
  );

  return (
    <ActionTimelineCard
      runId={runId}
      items={slice.items}
      rejectionError={slice.rejectionError}
      className="min-h-0 flex-1"
    />
  );
}

function LiveTelemetryChartsSection() {
  const slice = useRunSlice(
    (state) => ({
      points: state.points,
      events: state.events,
      currentMinute: state.currentMinute,
    }),
    (a, b) =>
      a.points === b.points &&
      a.events === b.events &&
      a.currentMinute === b.currentMinute
  );

  return (
    <TelemetryCharts
      points={slice.points}
      syncId="ras-live"
      events={slice.events}
      currentMinute={slice.currentMinute}
      allowToggleMarkers
      compact
    />
  );
}

function LiveInterventionSection({ runId }: { runId: string }) {
  const slice = useRunSlice(
    (state) => ({
      runStatus: state.status,
      events: state.events,
    }),
    (a, b) => a.runStatus === b.runStatus && a.events === b.events
  );

  return (
    <InterventionPanel
      runId={runId}
      runStatus={slice.runStatus}
      events={slice.events}
      className="lg:min-h-[296px]"
    />
  );
}

function LiveAlertsSection() {
  const alerts = useRunSlice((state) => state.alerts);
  const recentAlerts = useMemo(() => [...alerts].reverse().slice(0, 5), [alerts]);

  return (
    <Card className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <h2 className="text-sm font-semibold text-text-primary">
        Alertas Ativos
      </h2>

      {recentAlerts.length === 0 ? (
        <p className="text-xs text-text-muted">
          Nenhum alerta emitido até o momento.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {recentAlerts.map((alert) => {
            const badgeStatus: RasStatus =
              alert.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
            return (
              <li
                key={alert.eventId || alert.id}
                className={cn(
                  'space-y-1.5 rounded-lg border bg-bg-surface p-3',
                  semioticCardBorder(badgeStatus)
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={badgeStatus} />
                  <span className="font-mono text-xs text-text-muted">
                    {formatSimClock(alert.simulatedMinute)} simulado
                  </span>
                </div>
                <p className="text-xs text-text-primary">{alert.message}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function LiveRunPage() {
  const { runId = '' } = useParams<{ runId: string }>();
  const stream = useRunStream(runId, { subscribeToState: false });

  return (
    <RunStreamProvider
      store={stream.store ?? null}
      fallbackResult={stream.store ? undefined : stream}
      applyControlUpdate={stream.applyControlUpdate}
    >
      <PageShell wide className="flex flex-col gap-3 py-3">
        <LiveTopHudSection runId={runId} />

        <LiveKpiSection />

        <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
          <div className="flex min-h-0 flex-col gap-3 lg:col-span-3">
            <LiveTankSection />
            <LiveActionTimelineSection runId={runId} />
          </div>

          <div className="min-h-0 overflow-y-auto pr-1 lg:col-span-6">
            <LiveTelemetryChartsSection />
          </div>

          <div className="flex min-h-0 flex-col gap-3 lg:col-span-3">
            <LiveInterventionSection runId={runId} />
            <LiveAlertsSection />
          </div>
        </div>
      </PageShell>
    </RunStreamProvider>
  );
}
