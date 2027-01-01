package com.ras.simulator.core.infrastructure.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ras.simulator.core.application.usecase.HandleEngineEventsUseCase;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.infrastructure.messaging.dto.AlertTriggeredPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.EventAppliedPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.RunCompletedPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.TelemetryTickBatchPayload;
import com.ras.simulator.core.infrastructure.observability.RabbitListenerObservation;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Consumidores RabbitMQ responsáveis por receber eventos do motor de simulação,
 * validar/desserializar o JSON explicitamente, aplicar retry em falhas transitórias
 * e encaminhar payloads inválidos ou falhas esgotadas para as respectivas DLQs.
 */
@Component
public class RabbitEventListeners {

    private final HandleEngineEventsUseCase handleEngineEventsUseCase;
    private final RabbitListenerObservation listenerObservation;

    public RabbitEventListeners(
            ObjectMapper objectMapper,
            HandleEngineEventsUseCase handleEngineEventsUseCase
    ) {
        this(handleEngineEventsUseCase, new RabbitListenerObservation(objectMapper, null));
    }

    @Autowired
    public RabbitEventListeners(
            HandleEngineEventsUseCase handleEngineEventsUseCase,
            RabbitListenerObservation listenerObservation
    ) {
        this.handleEngineEventsUseCase = Objects.requireNonNull(
                handleEngineEventsUseCase,
                "handleEngineEventsUseCase must not be null"
        );
        this.listenerObservation = Objects.requireNonNull(
                listenerObservation,
                "listenerObservation must not be null"
        );
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS)
    public void onTelemetryTick(Message message) {
        listenerObservation.observe(
                message,
                TelemetryTickBatchPayload.class,
                TelemetryTickBatchPayload::runId,
                false,
                payload -> {
                    requireNonNullField(payload.eventId(), "eventId");
                    requireNonNullField(payload.runId(), "runId");
                    requireNonNullField(payload.occurredAt(), "occurredAt");
                    if (payload.points() == null) {
                        throw new IllegalArgumentException("Campo 'points' ausente");
                    }
                    List<TelemetryPoint> points = payload.points().stream()
                            .map(point -> toDomainTelemetryPoint(payload.runId(), point))
                            .toList();
                    handleEngineEventsUseCase.handleTelemetryTick(payload.runId(), points);
                }
        );
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_ALERTS_TRIGGERED)
    public void onAlertTriggered(Message message) {
        listenerObservation.observe(
                message,
                AlertTriggeredPayload.class,
                AlertTriggeredPayload::runId,
                false,
                payload -> {
                    requireNonNullField(payload.eventId(), "eventId");
                    requireNonNullField(payload.runId(), "runId");
                    requireNonNullField(payload.occurredAt(), "occurredAt");
                    requireNonBlankField(payload.severity(), "severity");
                    requireNonBlankField(payload.alertType(), "alertType");
                    requireNonBlankField(payload.metric(), "metric");
                    requireNonBlankField(payload.message(), "message");

                    RunAlert alert = new RunAlert(
                            UUID.randomUUID(),
                            payload.eventId(),
                            payload.runId(),
                            payload.simulatedMinute(),
                            payload.severity(),
                            payload.alertType(),
                            payload.metric(),
                            payload.value(),
                            payload.threshold(),
                            payload.message(),
                            payload.occurredAt()
                    );
                    handleEngineEventsUseCase.handleAlertTriggered(alert);
                }
        );
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_EVENTS_APPLIED)
    public void onEventApplied(Message message) {
        listenerObservation.observe(
                message,
                EventAppliedPayload.class,
                EventAppliedPayload::runId,
                false,
                payload -> {
                    requireNonNullField(payload.eventId(), "eventId");
                    requireNonNullField(payload.runId(), "runId");
                    requireNonNullField(payload.occurredAt(), "occurredAt");
                    requireNonBlankField(payload.kind(), "kind");
                    requireNonBlankField(payload.action(), "action");
                    requireNonBlankField(payload.status(), "status");

                    RunEvent event = new RunEvent(
                            UUID.randomUUID(),
                            payload.eventId(),
                            payload.runId(),
                            payload.simulatedMinute(),
                            payload.kind(),
                            payload.action(),
                            payload.targetEventId(),
                            payload.status(),
                            payload.reason(),
                            payload.details(),
                            payload.occurredAt()
                    );
                    handleEngineEventsUseCase.handleEventApplied(event);
                }
        );
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_RUNS_COMPLETED)
    public void onRunCompleted(Message message) {
        listenerObservation.observe(
                message,
                RunCompletedPayload.class,
                RunCompletedPayload::runId,
                true,
                payload -> {
                    requireNonNullField(payload.eventId(), "eventId");
                    requireNonNullField(payload.runId(), "runId");
                    requireNonNullField(payload.occurredAt(), "occurredAt");
                    requireNonBlankField(payload.finalStatus(), "finalStatus");

                    RunStatus finalStatus = RunStatus.valueOf(payload.finalStatus());
                    SummaryMetrics metrics = toDomainSummaryMetrics(payload.summaryMetrics());

                    handleEngineEventsUseCase.handleRunCompleted(
                            payload.runId(),
                            finalStatus,
                            payload.totalSimulatedMinutes(),
                            metrics,
                            payload.failureReason(),
                            payload.eventId(),
                            payload.occurredAt()
                    );
                }
        );
    }

    private static TelemetryPoint toDomainTelemetryPoint(UUID runId, TelemetryTickBatchPayload.PointPayload point) {
        if (point == null) {
            throw new IllegalArgumentException("Ponto de telemetria nulo no lote");
        }
        return new TelemetryPoint(
                runId,
                point.simulatedMinute(),
                point.odMgL(),
                point.odSatPct(),
                point.tempC(),
                point.ph(),
                point.tanMgL(),
                point.nh3MgL(),
                point.no2MgL(),
                point.co2MgL(),
                point.alkalinityMgLCaCO3(),
                point.livingFishCount(),
                point.avgWeightGrams(),
                point.biomassKg(),
                point.survivalPct(),
                point.fcr(),
                point.cumulativeFeedKg()
        );
    }

    private static SummaryMetrics toDomainSummaryMetrics(RunCompletedPayload.SummaryMetricsPayload payload) {
        if (payload == null) {
            return null;
        }
        return new SummaryMetrics(
                payload.minOdMgL(),
                payload.maxNh3MgL(),
                payload.maxCo2MgL(),
                payload.maxNo2MgL(),
                payload.finalBiomassKg(),
                payload.finalSurvivalPct(),
                payload.finalFcr(),
                payload.totalAlertsCount(),
                payload.criticalAlertsCount()
        );
    }

    private static void requireNonNullField(Object value, String fieldName) {
        if (value == null) {
            throw new IllegalArgumentException("Campo obrigatório ausente: " + fieldName);
        }
    }

    private static void requireNonBlankField(String value, String fieldName) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Campo obrigatório vazio ou ausente: " + fieldName);
        }
    }
}
