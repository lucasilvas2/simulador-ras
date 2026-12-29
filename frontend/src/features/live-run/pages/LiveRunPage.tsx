import { useParams } from 'react-router-dom';
import {
  classifyDissolvedOxygen,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import type { RunEvent, RunStatus } from '../../../shared/api/types';
import {
  TelemetryCharts,
  type FaultWindow,
} from '../../../shared/charts/TelemetryCharts';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';
import { ActionTimelineCard } from '../components/ActionTimelineCard';
import { AnalogKpiStrip } from '../components/AnalogKpiStrip';
import { InterventionPanel } from '../components/InterventionPanel';
import { LiveTopHud } from '../components/LiveTopHud';
import { TankSchematicCard } from '../components/TankSchematicCard';
import { useRunStream } from '../hooks/useRunStream';
import {
  deriveActionTimeline,
  deriveEventMarkers,
  formatSimClock,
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

function semioticCardBorder(status: RasStatus | null): string {
  if (status === 'CRITICAL') {
    return 'border-status-critical-fg/60';
  }
  if (status === 'WARNING') {
    return 'border-status-warning-fg/50';
  }
  return '';
}

function deriveFaultWindows(
  events: RunEvent[],
  currentMinute: number
): FaultWindow[] {
  const windows: FaultWindow[] = [];
  let openAerationStart: number | null = null;
  let openAerationDuration: number | null = null;

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    const isAerationStart =
      ev.kind === 'AERATION_OFF' ||
      (ev.kind === 'FAULT_STARTED' && ev.action === 'AERATION_OFF');
    const isAerationEnd =
      ev.action === 'RESTORE_AERATION' ||
      ev.kind === 'RESTORE_AERATION' ||
      (ev.kind === 'FAULT_ENDED' && ev.action === 'AERATION_OFF');

    if (isAerationStart) {
      openAerationStart = ev.simulatedMinute;
      openAerationDuration =
        typeof ev.details.durationMinutes === 'number'
          ? ev.details.durationMinutes
          : null;
    } else if (isAerationEnd && openAerationStart !== null) {
      windows.push({
        startMinute: openAerationStart,
        endMinute: Math.max(openAerationStart + 1, ev.simulatedMinute),
        label: '⚡ Queda de Energia',
      });
      openAerationStart = null;
      openAerationDuration = null;
    }
  }

  if (openAerationStart !== null) {
    const endMinute =
      openAerationDuration !== null
        ? Math.min(
            Math.max(currentMinute, openAerationStart + 1),
            openAerationStart + openAerationDuration
          )
        : Math.max(currentMinute, openAerationStart + 1);
    windows.push({
      startMinute: openAerationStart,
      endMinute,
      label: '⚡ Queda de Energia',
    });
  }

  return windows;
}

export function LiveRunPage() {
  const { runId = '' } = useParams<{ runId: string }>();
  const {
    snapshot,
    points,
    events,
    alerts,
    status,
    speedMultiplier,
    isReconnecting,
    error,
    applyControlUpdate,
  } = useRunStream(runId);

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const currentMinute = latestPoint?.simulatedMinute ?? 0;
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
    snapshot?.config.scheduledFaults ?? [],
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
  const nextScheduled = nextScheduledItem
    ? { minute: nextScheduledItem.minute, title: nextScheduledItem.title }
    : null;

  const eventMarkers = deriveEventMarkers(events);
  const faultWindows = deriveFaultWindows(events, currentMinute);
  const recentAlerts = [...alerts].reverse().slice(0, 5);
  const latestCancelRejectionEvent = [...events]
    .reverse()
    .find(
      (ev) =>
        (ev.action === 'CANCEL_SCHEDULED' ||
          ev.kind === 'CANCEL_SCHEDULED' ||
          ev.action === 'CANCEL_NEXT_MEAL') &&
        ev.status === 'REJECTED'
    );
  const latestCancelRejection = latestCancelRejectionEvent
    ? latestCancelRejectionEvent.reason ||
      'Não foi possível cancelar a ação agendada.'
    : null;

  const title = snapshot?.tank
    ? snapshot.tank.name.includes('m³')
      ? snapshot.tank.name
      : `${snapshot.tank.name} (${snapshot.tank.volumeM3} m³)`
    : 'Painel Ao Vivo';

  return (
    <PageShell
      wide
      className="flex flex-col gap-3 py-3"
    >
      <LiveTopHud
        runId={runId}
        title={title}
        topBarStatus={topBarStatus}
        topBarLabel={topBarLabel}
        verb={statusMeta?.verb ?? 'Simulando'}
        currentMinute={currentMinute}
        plannedMinutes={plannedMinutes}
        speedMultiplier={speedMultiplier}
        nextScheduled={nextScheduled}
        status={status}
        error={error}
        isReconnecting={isReconnecting}
        isFinished={isFinished}
        onControlSuccess={applyControlUpdate}
      />

      <AnalogKpiStrip
        latestPoint={latestPoint}
        volumeM3={snapshot?.tank?.volumeM3 ?? null}
      />

      <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col gap-3 lg:col-span-3">
          <TankSchematicCard
            latestPoint={latestPoint}
            tank={snapshot?.tank ?? null}
            events={events}
            currentMinute={currentMinute}
            feedMealsPerDay={snapshot?.config.batch?.feedMealsPerDay}
            className="lg:h-[296px]"
          />
          <ActionTimelineCard
            runId={runId}
            items={timelineItems}
            rejectionError={latestCancelRejection}
            className="min-h-0 flex-1"
          />
        </div>

        <div className="min-h-0 overflow-y-auto pr-1 lg:col-span-6">
          <TelemetryCharts
            points={points}
            syncId="ras-live"
            faultWindows={faultWindows}
            eventMarkers={eventMarkers}
            compact
          />
        </div>

        <div className="flex min-h-0 flex-col gap-3 lg:col-span-3">
          <InterventionPanel
            runId={runId}
            runStatus={status}
            events={events}
            className="lg:min-h-[296px]"
          />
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
                      <p className="text-xs text-text-primary">
                        {alert.message}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
