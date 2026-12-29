package com.ras.simulator.core.infrastructure.persistence;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.AlertRepository;
import com.ras.simulator.core.domain.port.EventRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TelemetryRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/**
 * Teste de integração para validar inserção em lote e idempotência (ON CONFLICT DO NOTHING)
 * dos repositórios JDBC de telemetria, alertas e eventos.
 */
@SpringBootTest(properties = "spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.amqp.RabbitAutoConfiguration")
@Testcontainers
class JdbcIdempotencyIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    private static final UUID DEFAULT_TANK_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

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

    @Test
    void savesOverlappingTelemetryBatchesIdempotentlyAndQueriesFromMinuteZero() {
        UUID runId = createAndSavePendingRun();

        List<TelemetryPoint> firstBatch = new ArrayList<>();
        for (int minute = 0; minute < 10; minute++) {
            firstBatch.add(telemetryPoint(runId, minute, 7.5 - minute * 0.05));
        }
        telemetryRepository.saveBatchIgnoreDuplicates(firstBatch);

        // Reenvio com minutos sobrepostos (8..9) com valor distinto e novos minutos (10..12)
        List<TelemetryPoint> overlappingBatch = new ArrayList<>();
        for (int minute = 8; minute <= 12; minute++) {
            overlappingBatch.add(telemetryPoint(runId, minute, minute < 10 ? 99.9 : 6.0));
        }

        assertThatCode(() -> telemetryRepository.saveBatchIgnoreDuplicates(overlappingBatch))
                .doesNotThrowAnyException();

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM telemetry_points WHERE run_id = ?",
                Integer.class,
                runId
        );
        assertThat(count).isEqualTo(13);

        // afterMinute = -1 deve retornar desde o minuto 0 em ordem crescente
        List<TelemetryPoint> allPoints = telemetryRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(allPoints).hasSize(13);
        assertThat(allPoints.getFirst().simulatedMinute()).isEqualTo(0);
        assertThat(allPoints.getLast().simulatedMinute()).isEqualTo(12);
        // Minutos 8 e 9 devem preservar o valor original (ON CONFLICT DO NOTHING)
        assertThat(allPoints.get(8).odMgL()).isEqualTo(7.5 - 8 * 0.05);
        assertThat(allPoints.get(9).odMgL()).isEqualTo(7.5 - 9 * 0.05);
        assertThat(allPoints.get(10).odMgL()).isEqualTo(6.0);

        // Consulta incremental após minuto 9 retorna apenas 10..12
        List<TelemetryPoint> tailPoints = telemetryRepository.findByRunIdAfterMinute(runId, 9);
        assertThat(tailPoints).extracting(TelemetryPoint::simulatedMinute).containsExactly(10, 11, 12);
    }

    @Test
    void ignoresDuplicateAlertEventIdWithoutException() {
        UUID runId = createAndSavePendingRun();
        UUID sharedEventId = UUID.randomUUID();
        Instant occurredAt = Instant.parse("2026-12-28T12:15:00Z");

        RunAlert first = new RunAlert(
                UUID.randomUUID(),
                sharedEventId,
                runId,
                15,
                "CRITICAL",
                "LOW_OXYGEN",
                "od_mg_l",
                3.2,
                4.0,
                "Oxigênio dissolvido abaixo do limiar crítico",
                occurredAt
        );
        RunAlert redelivered = new RunAlert(
                UUID.randomUUID(),
                sharedEventId,
                runId,
                15,
                "WARNING",
                "LOW_OXYGEN",
                "od_mg_l",
                9.9,
                4.0,
                "Mensagem duplicada",
                occurredAt.plusSeconds(5)
        );

        alertRepository.saveIgnoreDuplicate(first);
        assertThatCode(() -> alertRepository.saveIgnoreDuplicate(redelivered))
                .doesNotThrowAnyException();

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM run_alerts WHERE run_id = ?",
                Integer.class,
                runId
        );
        assertThat(count).isEqualTo(1);

        List<RunAlert> alerts = alertRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(alerts).hasSize(1);
        assertThat(alerts.getFirst().id()).isEqualTo(first.id());
        assertThat(alerts.getFirst().severity()).isEqualTo("CRITICAL");
        assertThat(alerts.getFirst().value()).isEqualTo(3.2);
    }

    @Test
    void ignoresDuplicateRunEventIdWithoutException() {
        UUID runId = createAndSavePendingRun();
        UUID sharedEventId = UUID.randomUUID();
        UUID targetEventId = UUID.randomUUID();
        Instant occurredAt = Instant.parse("2026-12-28T12:20:00Z");

        RunEvent first = new RunEvent(
                UUID.randomUUID(),
                sharedEventId,
                runId,
                20,
                "INTERVENTION",
                "ADJUST_TEMP",
                targetEventId,
                "APPLIED",
                null,
                Map.of("targetTempCelsius", 26.5),
                occurredAt
        );
        RunEvent redelivered = new RunEvent(
                UUID.randomUUID(),
                sharedEventId,
                runId,
                20,
                "INTERVENTION",
                "ADJUST_TEMP",
                null,
                "REJECTED",
                "Duplicado",
                Map.of("targetTempCelsius", 30.0),
                occurredAt.plusSeconds(10)
        );

        eventRepository.saveIgnoreDuplicate(first);
        assertThatCode(() -> eventRepository.saveIgnoreDuplicate(redelivered))
                .doesNotThrowAnyException();

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM run_events WHERE run_id = ?",
                Integer.class,
                runId
        );
        assertThat(count).isEqualTo(1);

        List<RunEvent> events = eventRepository.findByRunIdAfterMinute(runId, -1);
        assertThat(events).hasSize(1);
        assertThat(events.getFirst().id()).isEqualTo(first.id());
        assertThat(events.getFirst().status()).isEqualTo("APPLIED");
        assertThat(events.getFirst().targetEventId()).isEqualTo(targetEventId);
        assertThat(events.getFirst().details()).containsEntry("targetTempCelsius", 26.5);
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
                Instant.parse("2026-12-28T12:00:00Z")
        );
        runRepository.save(run);
        return runId;
    }

    private static TelemetryPoint telemetryPoint(UUID runId, int minute, double odMgL) {
        return new TelemetryPoint(
                runId,
                minute,
                odMgL,
                92.0,
                27.0,
                7.2,
                0.45,
                0.012,
                0.05,
                12.5,
                90.0,
                1000,
                600.0 + minute * 0.1,
                600.0 + minute * 0.1,
                100.0,
                1.35,
                minute * 0.02
        );
    }
}
