package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunComparison;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.port.RunRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class CompareRunsUseCaseTest {

    private static SimulationRun completedRun(UUID id, SummaryMetrics metrics) {
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        SimulationRun run = SimulationRun.createPending(id, "STABLE", UUID.randomUUID(), config, Instant.now());
        run.complete(RunStatus.COMPLETED, 720, metrics, null, UUID.randomUUID(), Instant.now());
        return run;
    }

    @Test
    void computesComparisonDeltasBetweenTwoCompletedRuns() {
        UUID runAId = UUID.randomUUID();
        UUID runBId = UUID.randomUUID();

        SummaryMetrics metricsA = new SummaryMetrics(6.0, 0.010, 8.0, 0.10, 620.0, 100.0, 1.15, 0, 0);
        SummaryMetrics metricsB = new SummaryMetrics(3.5, 0.025, 14.0, 0.25, 590.0, 94.0, 1.35, 3, 1);

        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        runRepo.save(completedRun(runAId, metricsA));
        runRepo.save(completedRun(runBId, metricsB));

        CompareRunsUseCase useCase = new CompareRunsUseCase(runRepo);
        RunComparison comparison = useCase.execute(runAId, runBId);

        assertThat(comparison.deltas().minOdMgL()).isCloseTo(-2.5, within(1e-6));
        assertThat(comparison.deltas().finalSurvivalPct()).isCloseTo(-6.0, within(1e-6));
        assertThat(comparison.deltas().finalFcr()).isCloseTo(0.20, within(1e-6));
        assertThat(comparison.deltas().maxCo2MgL()).isCloseTo(6.0, within(1e-6));
        assertThat(comparison.deltas().maxNh3MgL()).isCloseTo(0.015, within(1e-6));
    }

    @Test
    void throwsConflictWhenRunLacksSummaryMetricsAndNotFoundWhenMissing() {
        UUID runAId = UUID.randomUUID();
        UUID runBId = UUID.randomUUID();

        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        runRepo.save(completedRun(runAId, new SummaryMetrics(6.0, 0.01, 8.0, 0.1, 620.0, 100.0, 1.15, 0, 0)));
        runRepo.save(SimulationRun.createPending(runBId, "STABLE", UUID.randomUUID(), config, Instant.now()));

        CompareRunsUseCase useCase = new CompareRunsUseCase(runRepo);

        assertThatThrownBy(() -> useCase.execute(runAId, runBId))
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> useCase.execute(runAId, UUID.randomUUID()))
                .isInstanceOf(NotFoundException.class);
    }

    private static final class InMemoryRunRepository implements RunRepository {
        private final Map<UUID, SimulationRun> storage = new LinkedHashMap<>();

        @Override
        public SimulationRun save(SimulationRun run) {
            storage.put(run.getId(), run);
            return run;
        }

        @Override
        public Optional<SimulationRun> findById(UUID id) {
            return Optional.ofNullable(storage.get(id));
        }

        @Override
        public List<SimulationRun> findAllOrderByCreatedAtDesc() {
            return List.copyOf(storage.values());
        }

        @Override
        public List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit) {
            return storage.values().stream()
                    .filter(run -> status == null || run.getStatus() == status)
                    .limit(limit)
                    .toList();
        }
    }
}
