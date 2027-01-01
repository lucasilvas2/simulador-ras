package com.ras.simulator.core.infrastructure.persistence;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.PresetRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TankRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Teste de integração para os adaptadores JPA de Tank, SimulationPreset e SimulationRun.
 */
@SpringBootTest(properties = "spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.amqp.RabbitAutoConfiguration")
@Testcontainers
class JpaRunRepositoryAdapterIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    private static final UUID DEFAULT_TANK_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @Autowired
    TankRepository tankRepository;

    @Autowired
    PresetRepository presetRepository;

    @Autowired
    RunRepository runRepository;

    @Test
    void readsSeededTankAndCanonicalPresets() {
        List<Tank> tanks = tankRepository.findAll();
        assertThat(tanks).hasSize(1);

        Tank tank = tankRepository.findById(DEFAULT_TANK_ID).orElseThrow();
        assertThat(tank.name()).isEqualTo("Tanque Experimental 10 m³");
        assertThat(tank.volumeM3()).isEqualTo(10.0);
        assertThat(tank.maxDensityKgM3()).isEqualTo(100.0);

        List<SimulationPreset> presets = presetRepository.findAll();
        assertThat(presets).hasSize(5);

        SimulationPreset powerOutage = presetRepository.findById("POWER_OUTAGE").orElseThrow();
        assertThat(powerOutage.defaultTankId()).isEqualTo(DEFAULT_TANK_ID);
        assertThat(powerOutage.durationSimulatedMinutes()).isEqualTo(720);
        assertThat(powerOutage.batchConfig().fishCount()).isEqualTo(1000);
        assertThat(powerOutage.scheduledFaults()).hasSize(1);
        assertThat(powerOutage.scheduledFaults().getFirst().type()).isEqualTo("AERATION_OFF");
    }

    @Test
    void persistsSimulationRunWithJsonbConfigAndUpdatesCompletionIdempotently() {
        UUID runId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-12-28T12:00:00Z");

        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                2,
                List.of(new ScheduledFault(
                        UUID.randomUUID(),
                        "OVERFEEDING",
                        60,
                        120,
                        Map.of("extraFeedKg", 18.0)
                ))
        );

        SimulationRun pending = SimulationRun.createPending(runId, "OVERFEEDING", DEFAULT_TANK_ID, config, createdAt);
        runRepository.save(pending);

        SimulationRun loaded = runRepository.findById(runId).orElseThrow();
        assertThat(loaded.getStatus()).isEqualTo(RunStatus.PENDING);
        assertThat(loaded.getSpeedMultiplier()).isEqualTo(2);
        assertThat(loaded.getConfigSnapshot().batch().fishCount()).isEqualTo(1000);
        assertThat(loaded.getConfigSnapshot().scheduledFaults()).hasSize(1);
        assertThat(loaded.getConfigSnapshot().scheduledFaults().getFirst().params())
                .containsEntry("extraFeedKg", 18.0);

        Instant startedAt = createdAt.plusSeconds(5);
        loaded.markStarted(startedAt);
        loaded.applyControl("SET_SPEED", 5);
        runRepository.save(loaded);

        UUID firstCompletionEventId = UUID.randomUUID();
        Instant finishedAt = createdAt.plusSeconds(120);
        SummaryMetrics metrics = new SummaryMetrics(4.5, 0.04, 18.2, 0.8, 610.0, 98.5, 1.45, 2, 1);

        SimulationRun running = runRepository.findById(runId).orElseThrow();
        assertThat(running.getStatus()).isEqualTo(RunStatus.RUNNING);
        assertThat(running.getSpeedMultiplier()).isEqualTo(5);

        running.complete(RunStatus.COMPLETED, 720, metrics, null, firstCompletionEventId, finishedAt);
        runRepository.save(running);

        // Segunda chamada de conclusão com outro eventId deve ser idempotente e preservar os dados originais
        SimulationRun completed = runRepository.findById(runId).orElseThrow();
        completed.complete(
                RunStatus.STOPPED,
                300,
                new SummaryMetrics(1.0, 0.5, 40.0, 3.0, 200.0, 50.0, 2.5, 10, 5),
                "duplicate event",
                UUID.randomUUID(),
                finishedAt.plusSeconds(30)
        );
        runRepository.save(completed);

        SimulationRun reloadedAfterDuplicate = runRepository.findById(runId).orElseThrow();
        assertThat(reloadedAfterDuplicate.getStatus()).isEqualTo(RunStatus.COMPLETED);
        assertThat(reloadedAfterDuplicate.getTotalSimulatedMinutes()).isEqualTo(720);
        assertThat(reloadedAfterDuplicate.getCompletionEventId()).isEqualTo(firstCompletionEventId);
        assertThat(reloadedAfterDuplicate.getFailureReason()).isNull();
        assertThat(reloadedAfterDuplicate.getSummaryMetrics()).isEqualTo(metrics);
    }

    @Test
    void listsRunsOrderedByCreatedAtDesc() {
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );

        UUID olderId = UUID.randomUUID();
        UUID newerId = UUID.randomUUID();
        Instant baseTime = Instant.parse("2026-12-28T10:00:00Z");

        runRepository.save(SimulationRun.createPending(olderId, "STABLE", DEFAULT_TANK_ID, config, baseTime));
        runRepository.save(SimulationRun.createPending(newerId, "STABLE", DEFAULT_TANK_ID, config, baseTime.plusSeconds(60)));

        List<SimulationRun> runs = runRepository.findAllOrderByCreatedAtDesc();
        assertThat(runs).extracting(SimulationRun::getId).containsSubsequence(newerId, olderId);

        List<SimulationRun> limitedRuns = runRepository.findOrderByCreatedAtDesc(RunStatus.PENDING, 1);
        assertThat(limitedRuns).hasSize(1);
        assertThat(limitedRuns.getFirst().getId()).isEqualTo(newerId);
    }
}
