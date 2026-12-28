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
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Consumidores RabbitMQ responsáveis por receber eventos do motor de simulação,
 * validar/desserializar o JSON explicitamente, aplicar retry em falhas transitórias
 * e encaminhar payloads inválidos ou falhas esgotadas para as respectivas DLQs.
 */
@Component
public class RabbitEventListeners {

    private final ObjectMapper objectMapper;
    private final HandleEngineEventsUseCase handleEngineEventsUseCase;
    private final RetryTemplate retryTemplate;

    public RabbitEventListeners(
            ObjectMapper objectMapper,
            HandleEngineEventsUseCase handleEngineEventsUseCase
    ) {
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper must not be null");
        this.handleEngineEventsUseCase = Objects.requireNonNull(
                handleEngineEventsUseCase,
                "handleEngineEventsUseCase must not be null"
        );
        this.retryTemplate = RetryTemplate.builder()
                .maxAttempts(3)
                .exponentialBackoff(100, 2.0, 1000)
                .build();
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS)
    public void onTelemetryTick(Message message) {
        processMessage(message, TelemetryTickBatchPayload.class, payload -> {
            requireNonNullField(payload.eventId(), "eventId");
            requireNonNullField(payload.runId(), "runId");
            requireNonNullField(payload.occurredAt(), "occurredAt");
            if (payload.points() == null) {
                throw new IllegalArgumentException("Campo 'points' ausente");
            }
            List<TelemetryPoint> points = payload.points().stream()
                    .map(point -> toDomainTelemetryPoint(payload.runId(), point))
                    .toList();
            executeWithRetry(() -> handleEngineEventsUseCase.handleTelemetryTick(payload.runId(), points));
        });
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_ALERTS_TRIGGERED)
    public void onAlertTriggered(Message message) {
        processMessage(message, AlertTriggeredPayload.class, payload -> {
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
            executeWithRetry(() -> handleEngineEventsUseCase.handleAlertTriggered(alert));
        });
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_EVENTS_APPLIED)
    public void onEventApplied(Message message) {
        processMessage(message, EventAppliedPayload.class, payload -> {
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
            executeWithRetry(() -> handleEngineEventsUseCase.handleEventApplied(event));
        });
    }

    @RabbitListener(queues = RabbitTopologyConfig.QUEUE_RUNS_COMPLETED)
    public void onRunCompleted(Message message) {
        processMessage(message, RunCompletedPayload.class, payload -> {
            requireNonNullField(payload.eventId(), "eventId");
            requireNonNullField(payload.runId(), "runId");
            requireNonNullField(payload.occurredAt(), "occurredAt");
            requireNonBlankField(payload.finalStatus(), "finalStatus");

            RunStatus finalStatus = RunStatus.valueOf(payload.finalStatus());
            SummaryMetrics metrics = toDomainSummaryMetrics(payload.summaryMetrics());

            executeWithRetry(() -> handleEngineEventsUseCase.handleRunCompleted(
                    payload.runId(),
                    finalStatus,
                    payload.totalSimulatedMinutes(),
                    metrics,
                    payload.failureReason(),
                    payload.eventId(),
                    payload.occurredAt()
            ));
        });
    }

    private <T> void processMessage(Message message, Class<T> payloadType, Consumer<T> handler) {
        T payload = deserializePayload(message, payloadType);
        try {
            handler.accept(payload);
        } catch (AmqpRejectAndDontRequeueException ex) {
            throw ex;
        } catch (IllegalArgumentException ex) {
            // Campos obrigatórios ausentes ou inválidos devem ir diretamente para a DLQ.
            throw new AmqpRejectAndDontRequeueException("Payload inválido para " + payloadType.getSimpleName(), ex);
        }
    }

    private <T> T deserializePayload(Message message, Class<T> payloadType) {
        if (message == null || message.getBody() == null || message.getBody().length == 0) {
            throw new AmqpRejectAndDontRequeueException("Mensagem vazia ou nula recebida para " + payloadType.getSimpleName());
        }
        try {
            T payload = objectMapper.readValue(message.getBody(), payloadType);
            if (payload == null) {
                throw new AmqpRejectAndDontRequeueException("Payload JSON nulo para " + payloadType.getSimpleName());
            }
            return payload;
        } catch (IOException ex) {
            throw new AmqpRejectAndDontRequeueException("Falha ao desserializar JSON para " + payloadType.getSimpleName(), ex);
        }
    }

    private void executeWithRetry(Runnable action) {
        try {
            retryTemplate.execute(context -> {
                action.run();
                return null;
            });
        } catch (RuntimeException ex) {
            // Após esgotar as 3 tentativas de retry com backoff exponencial, encaminha para a DLQ.
            throw new AmqpRejectAndDontRequeueException("Falha ao processar evento após tentativas de retry", ex);
        }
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
