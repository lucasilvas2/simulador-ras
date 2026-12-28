package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.AlertRepository;
import com.ras.simulator.core.domain.port.EventRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.StreamPublisher;
import com.ras.simulator.core.domain.port.TelemetryRepository;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso responsável por processar eventos recebidos do motor de simulação,
 * persistindo de forma idempotente e notificando o stream em tempo real.
 */
public class HandleEngineEventsUseCase {

    private final RunRepository runRepository;
    private final TelemetryRepository telemetryRepository;
    private final AlertRepository alertRepository;
    private final EventRepository eventRepository;
    private final StreamPublisher streamPublisher;

    public HandleEngineEventsUseCase(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository,
            StreamPublisher streamPublisher
    ) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.telemetryRepository = Objects.requireNonNull(telemetryRepository, "telemetryRepository must not be null");
        this.alertRepository = Objects.requireNonNull(alertRepository, "alertRepository must not be null");
        this.eventRepository = Objects.requireNonNull(eventRepository, "eventRepository must not be null");
        this.streamPublisher = Objects.requireNonNull(streamPublisher, "streamPublisher must not be null");
    }

    public void handleEventApplied(RunEvent event) {
        Objects.requireNonNull(event, "event must not be null");
        eventRepository.saveIgnoreDuplicate(event);

        runRepository.findById(event.runId()).ifPresent(run -> {
            if ("RUN_STARTED".equals(event.kind())) {
                run.markStarted(event.occurredAt());
                runRepository.save(run);
            } else if ("CONTROL".equals(event.kind())
                    && "APPLIED".equals(event.status())
                    && !run.getStatus().isTerminal()) {
                Integer speedMultiplier = extractSpeedMultiplier(event);
                run.applyControl(event.action(), speedMultiplier);
                runRepository.save(run);
            }
        });

        streamPublisher.publishEventApplied(event.runId(), event);
    }

    public void handleTelemetryTick(UUID runId, List<TelemetryPoint> points) {
        Objects.requireNonNull(runId, "runId must not be null");
        if (points == null || points.isEmpty()) {
            return;
        }
        telemetryRepository.saveBatchIgnoreDuplicates(points);
        streamPublisher.publishTelemetry(runId, points);
    }

    public void handleAlertTriggered(RunAlert alert) {
        Objects.requireNonNull(alert, "alert must not be null");
        alertRepository.saveIgnoreDuplicate(alert);
        streamPublisher.publishAlert(alert.runId(), alert);
    }

    public void handleRunCompleted(
            UUID runId,
            RunStatus finalStatus,
            int totalSimulatedMinutes,
            SummaryMetrics metrics,
            String failureReason,
            UUID completionEventId,
            Instant finishedAt
    ) {
        Objects.requireNonNull(runId, "runId must not be null");
        runRepository.findById(runId).ifPresent(run -> {
            run.complete(finalStatus, totalSimulatedMinutes, metrics, failureReason, completionEventId, finishedAt);
            runRepository.save(run);
        });
        streamPublisher.completeRun(runId, totalSimulatedMinutes);
    }

    private static Integer extractSpeedMultiplier(RunEvent event) {
        Object raw = event.details().get("speedMultiplier");
        if (raw instanceof Number number) {
            return number.intValue();
        }
        return null;
    }
}
