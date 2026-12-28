package com.ras.simulator.core.infrastructure.messaging;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.AlertRepository;
import com.ras.simulator.core.domain.port.EventRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TelemetryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Teste de integração dos consumidores RabbitMQ ({@link RabbitEventListeners}),
 * validando persistência idempotente no PostgreSQL e roteamento de payload inválido para DLQ.
 */
@SpringBootTest
@Testcontainers
class RabbitEventListenersIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    @ServiceConnection
    static RabbitMQContainer rabbitmq = new RabbitMQContainer("rabbitmq:3-management-alpine");

    private static final UUID DEFAULT_TANK_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @Autowired
    RabbitTemplate rabbitTemplate;

    @Autowired
    AmqpAdmin amqpAdmin;

    @Autowired
    RunRepository runRepository;

    @Autowired
    TelemetryRepository telemetryRepository;

    @Autowired
    AlertRepository alertRepository;

    @Autowired
    EventRepository eventRepository;

    @Autowired
    JdbcTemplate jdbcTemplate;

    @BeforeEach
    void purgeDeadLetterQueues() {
        amqpAdmin.purgeQueue(RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS_DLQ, false);
        amqpAdmin.purgeQueue(RabbitTopologyConfig.QUEUE_ALERTS_TRIGGERED_DLQ, false);
        amqpAdmin.purgeQueue(RabbitTopologyConfig.QUEUE_EVENTS_APPLIED_DLQ, false);
        amqpAdmin.purgeQueue(RabbitTopologyConfig.QUEUE_RUNS_COMPLETED_DLQ, false);
    }

    @Test
    void consumesEngineEventsIdempotentlyAndPersistsStateInPostgres() throws Exception {
        UUID runId = createAndSavePendingRun();

        // 1. event.applied (RUN_STARTED) + duplicata
        UUID startedEventId = UUID.randomUUID();
        String eventAppliedJson = """
                {
                  "eventId": "%s",
                  "runId": "%s",
                  "occurredAt": "2026-12-28T15:00:01Z",
                  "schemaVersion": "1.0",
                  "simulatedMinute": 0,
                  "kind": "RUN_STARTED",
                  "action": "START",
                  "targetEventId": null,
                  "status": "APPLIED",
                  "reason": null,
                  "details": {
                    "speedMultiplier": 1
                  }
                }
                """.formatted(startedEventId, runId);

        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_EVENT_APPLIED, eventAppliedJson);
        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_EVENT_APPLIED, eventAppliedJson);

        awaitCondition(Duration.ofSeconds(10), () -> {
            SimulationRun run = runRepository.findById(runId).orElse(null);
            return run != null && run.getStatus() == RunStatus.RUNNING;
        });

        List<RunEvent> events = eventRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(events).hasSize(1);
        assertThat(events.getFirst().eventId()).isEqualTo(startedEventId);
        assertThat(events.getFirst().kind()).isEqualTo("RUN_STARTED");

        // 2. telemetry.tick (lote duplicado com ponto sobreposto)
        String telemetryBatch1 = """
                {
                  "eventId": "%s",
                  "runId": "%s",
                  "occurredAt": "2026-12-28T15:00:02Z",
                  "schemaVersion": "1.0",
                  "speedMultiplier": 1,
                  "points": [
                    {
                      "simulatedMinute": 1,
                      "odMgL": 6.50,
                      "odSatPct": 82.0,
                      "tempC": 27.0,
                      "ph": 7.20,
                      "tanMgL": 0.30,
                      "nh3MgL": 0.004,
                      "no2MgL": 0.08,
                      "co2MgL": 11.0,
                      "alkalinityMgLCaCO3": 90.0,
                      "livingFishCount": 1000,
                      "avgWeightGrams": 600.1,
                      "biomassKg": 600.1,
                      "survivalPct": 100.0,
                      "fcr": 1.24,
                      "cumulativeFeedKg": 0.02
                    }
                  ]
                }
                """.formatted(UUID.randomUUID(), runId);

        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_TELEMETRY_TICK, telemetryBatch1);
        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_TELEMETRY_TICK, telemetryBatch1);

        awaitCondition(Duration.ofSeconds(10), () ->
                telemetryRepository.findByRunIdAfterMinute(runId, -1).size() == 1
        );

        Integer telemetryCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM telemetry_points WHERE run_id = ?",
                Integer.class,
                runId
        );
        assertThat(telemetryCount).isEqualTo(1);
        List<TelemetryPoint> points = telemetryRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(points.getFirst().simulatedMinute()).isEqualTo(1);
        assertThat(points.getFirst().odMgL()).isEqualTo(6.50);

        // 3. alert.triggered + duplicata com mesmo eventId
        UUID alertEventId = UUID.randomUUID();
        String alertJson = """
                {
                  "eventId": "%s",
                  "runId": "%s",
                  "occurredAt": "2026-12-28T15:01:00Z",
                  "schemaVersion": "1.0",
                  "simulatedMinute": 140,
                  "severity": "CRITICAL",
                  "alertType": "DOBelowCriticalThreshold",
                  "metric": "OD",
                  "value": 2.4,
                  "threshold": 3.0,
                  "message": "OD crítico (2,40 mg/L)"
                }
                """.formatted(alertEventId, runId);

        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_ALERT_TRIGGERED, alertJson);
        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_ALERT_TRIGGERED, alertJson);

        awaitCondition(Duration.ofSeconds(10), () ->
                alertRepository.findByRunIdAfterMinute(runId, -1).size() == 1
        );

        Integer alertCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM run_alerts WHERE run_id = ?",
                Integer.class,
                runId
        );
        assertThat(alertCount).isEqualTo(1);
        List<RunAlert> alerts = alertRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(alerts.getFirst().eventId()).isEqualTo(alertEventId);
        assertThat(alerts.getFirst().severity()).isEqualTo("CRITICAL");

        // 4. run.completed + duplicata
        UUID completionEventId = UUID.randomUUID();
        String completedJson = """
                {
                  "eventId": "%s",
                  "runId": "%s",
                  "occurredAt": "2026-12-28T15:05:00Z",
                  "schemaVersion": "1.0",
                  "finalStatus": "COMPLETED",
                  "totalSimulatedMinutes": 720,
                  "summaryMetrics": {
                    "minOdMgL": 1.4,
                    "maxNh3MgL": 0.038,
                    "maxCo2MgL": 23.6,
                    "maxNo2MgL": 0.35,
                    "finalBiomassKg": 559.2,
                    "finalSurvivalPct": 93.2,
                    "finalFcr": 1.38,
                    "totalAlertsCount": 4,
                    "criticalAlertsCount": 2
                  },
                  "failureReason": null
                }
                """.formatted(completionEventId, runId);

        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_RUN_COMPLETED, completedJson);
        publishRawJson(RabbitTopologyConfig.ROUTING_KEY_RUN_COMPLETED, completedJson);

        awaitCondition(Duration.ofSeconds(10), () -> {
            SimulationRun run = runRepository.findById(runId).orElse(null);
            return run != null && run.getStatus() == RunStatus.COMPLETED;
        });

        SimulationRun completedRun = runRepository.findById(runId).orElseThrow();
        assertThat(completedRun.getTotalSimulatedMinutes()).isEqualTo(720);
        assertThat(completedRun.getCompletionEventId()).isEqualTo(completionEventId);
        assertThat(completedRun.getSummaryMetrics()).isNotNull();
        assertThat(completedRun.getSummaryMetrics().minOdMgL()).isEqualTo(1.4);
        assertThat(completedRun.getSummaryMetrics().finalSurvivalPct()).isEqualTo(93.2);
    }

    @Test
    void routesMalformedTelemetryJsonToDeadLetterQueue() {
        String malformedJson = "{ invalid-json ::: ";
        Message rawMessage = MessageBuilder.withBody(malformedJson.getBytes(StandardCharsets.UTF_8))
                .setContentType(MessageProperties.CONTENT_TYPE_JSON)
                .build();

        rabbitTemplate.send(
                RabbitTopologyConfig.EVENTS_EXCHANGE,
                RabbitTopologyConfig.ROUTING_KEY_TELEMETRY_TICK,
                rawMessage
        );

        Message dlqMessage = rabbitTemplate.receive(RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS_DLQ, 5000);
        assertThat(dlqMessage).isNotNull();
        assertThat(new String(dlqMessage.getBody(), StandardCharsets.UTF_8)).isEqualTo(malformedJson);
    }

    private void publishRawJson(String routingKey, String json) {
        Message message = MessageBuilder.withBody(json.getBytes(StandardCharsets.UTF_8))
                .setContentType(MessageProperties.CONTENT_TYPE_JSON)
                .build();
        rabbitTemplate.send(RabbitTopologyConfig.EVENTS_EXCHANGE, routingKey, message);
    }

    private UUID createAndSavePendingRun() {
        UUID runId = UUID.randomUUID();
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        SimulationRun run = SimulationRun.createPending(
                runId,
                "STABLE",
                DEFAULT_TANK_ID,
                config,
                Instant.parse("2026-12-28T15:00:00Z")
        );
        runRepository.save(run);
        return runId;
    }

    private static void awaitCondition(Duration timeout, BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeout.toMillis();
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) {
                return;
            }
            Thread.sleep(50);
        }
        assertThat(condition.getAsBoolean())
                .as("Condição não satisfeita dentro de %s", timeout)
                .isTrue();
    }
}
