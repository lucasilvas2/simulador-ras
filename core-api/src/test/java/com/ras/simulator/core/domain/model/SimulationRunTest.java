package com.ras.simulator.core.domain.model;

import com.ras.simulator.core.domain.exception.ConflictException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class SimulationRunTest {

    private static RunConfig sampleConfig() {
        return new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
    }

    @Test
    void transitionsPendingToRunningPausedAndCompleted() {
        Instant t0 = Instant.parse("2026-12-28T10:00:00Z");
        SimulationRun run = SimulationRun.createPending(
                UUID.randomUUID(),
                "STABLE",
                UUID.randomUUID(),
                sampleConfig(),
                t0
        );

        assertThat(run.getStatus()).isEqualTo(RunStatus.PENDING);
        assertThat(run.getSpeedMultiplier()).isEqualTo(1);

        run.markStarted(t0.plusSeconds(1));
        assertThat(run.getStatus()).isEqualTo(RunStatus.RUNNING);
        assertThat(run.getStartedAt()).isEqualTo(t0.plusSeconds(1));

        run.applyControl("PAUSE", null);
        assertThat(run.getStatus()).isEqualTo(RunStatus.PAUSED);

        run.applyControl("SET_SPEED", 5);
        assertThat(run.getSpeedMultiplier()).isEqualTo(5);

        run.applyControl("RESUME", null);
        assertThat(run.getStatus()).isEqualTo(RunStatus.RUNNING);

        SummaryMetrics metrics = new SummaryMetrics(5.2, 0.005, 8.1, 0.12, 620.0, 100.0, 1.18, 0, 0);
        UUID completionId = UUID.randomUUID();
        run.complete(RunStatus.COMPLETED, 720, metrics, null, completionId, t0.plusSeconds(60));

        assertThat(run.getStatus()).isEqualTo(RunStatus.COMPLETED);
        assertThat(run.getTotalSimulatedMinutes()).isEqualTo(720);
        assertThat(run.getCompletionEventId()).isEqualTo(completionId);
        assertThat(run.getFinishedAt()).isEqualTo(t0.plusSeconds(60));
        assertThatThrownBy(run::ensureNotTerminal).isInstanceOf(ConflictException.class);
    }

    @Test
    void comparesTwoCompletedRunsAndRejectsRunWithoutMetrics() {
        Instant t0 = Instant.parse("2026-12-28T10:00:00Z");
        SimulationRun runA = SimulationRun.createPending(UUID.randomUUID(), "STABLE", UUID.randomUUID(), sampleConfig(), t0);
        runA.complete(
                RunStatus.COMPLETED,
                720,
                new SummaryMetrics(5.4, 0.006, 9.0, 0.10, 625.0, 100.0, 1.15, 0, 0),
                null,
                UUID.randomUUID(),
                t0.plusSeconds(60)
        );

        SimulationRun runB = SimulationRun.createPending(UUID.randomUUID(), "POWER_OUTAGE", UUID.randomUUID(), sampleConfig(), t0);
        assertThatThrownBy(() -> RunComparison.between(runA, runB))
                .isInstanceOf(ConflictException.class);

        runB.complete(
                RunStatus.COMPLETED,
                720,
                new SummaryMetrics(1.4, 0.038, 23.6, 0.35, 559.2, 93.2, 1.38, 4, 2),
                null,
                UUID.randomUUID(),
                t0.plusSeconds(60)
        );

        RunComparison comparison = RunComparison.between(runA, runB);
        assertThat(comparison.deltas().minOdMgL()).isCloseTo(-4.0, within(1e-6));
        assertThat(comparison.deltas().finalSurvivalPct()).isCloseTo(-6.8, within(1e-6));
        assertThat(comparison.deltas().finalFcr()).isCloseTo(0.23, within(1e-6));
        assertThat(comparison.deltas().maxCo2MgL()).isCloseTo(14.6, within(1e-6));
        assertThat(comparison.deltas().maxNh3MgL()).isCloseTo(0.032, within(1e-6));
    }
}
