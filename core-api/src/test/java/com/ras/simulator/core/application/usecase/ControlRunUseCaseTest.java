package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.RunRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ControlRunUseCaseTest {

    private static SimulationRun runningRun(UUID runId) {
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        Instant now = Instant.parse("2026-12-29T10:00:00Z");
        SimulationRun run = SimulationRun.createPending(runId, "STABLE", UUID.randomUUID(), config, now);
        run.markStarted(now.plusSeconds(1));
        return run;
    }

    @Test
    void appliesAndPersistsSetSpeedAndPublishesControl() {
        UUID runId = UUID.randomUUID();
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        runRepo.save(runningRun(runId));
        runRepo.saveCalls = 0;
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        ControlRunUseCase useCase = new ControlRunUseCase(runRepo, commandPublisher);
        useCase.execute(runId, "SET_SPEED", 5);

        SimulationRun persisted = runRepo.findById(runId).orElseThrow();
        assertThat(persisted.getSpeedMultiplier()).isEqualTo(5);
        assertThat(runRepo.saveCalls).isEqualTo(1);
        assertThat(commandPublisher.publishedControls)
                .containsExactly(new PublishedControl(runId, "SET_SPEED", 5));
    }

    @Test
    void appliesAndPersistsPauseAndResumeAndPublishesControl() {
        UUID runId = UUID.randomUUID();
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        runRepo.save(runningRun(runId));
        runRepo.saveCalls = 0;
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        ControlRunUseCase useCase = new ControlRunUseCase(runRepo, commandPublisher);

        useCase.execute(runId, "PAUSE", null);
        assertThat(runRepo.findById(runId).orElseThrow().getStatus()).isEqualTo(RunStatus.PAUSED);
        assertThat(runRepo.saveCalls).isEqualTo(1);

        useCase.execute(runId, "RESUME", null);
        assertThat(runRepo.findById(runId).orElseThrow().getStatus()).isEqualTo(RunStatus.RUNNING);
        assertThat(runRepo.saveCalls).isEqualTo(2);

        assertThat(commandPublisher.publishedControls).containsExactly(
                new PublishedControl(runId, "PAUSE", null),
                new PublishedControl(runId, "RESUME", null)
        );
    }

    private record PublishedControl(UUID runId, String action, Integer speedMultiplier) {
    }

    private static final class InMemoryRunRepository implements RunRepository {
        private final Map<UUID, SimulationRun> storage = new LinkedHashMap<>();
        int saveCalls = 0;

        @Override
        public SimulationRun save(SimulationRun run) {
            saveCalls++;
            storage.put(run.getId(), run);
            return run;
        }

        @Override
        public Optional<SimulationRun> findById(UUID id) {
            return Optional.ofNullable(storage.get(id));
        }

        @Override
        public List<SimulationRun> findAllOrderByCreatedAtDesc() {
            return new ArrayList<>(storage.values());
        }

        @Override
        public List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit) {
            return storage.values().stream()
                    .filter(run -> status == null || run.getStatus() == status)
                    .limit(limit)
                    .toList();
        }
    }

    private static final class FakeCommandPublisher implements CommandPublisher {
        final List<PublishedControl> publishedControls = new ArrayList<>();

        @Override
        public void publishStart(SimulationRun run, com.ras.simulator.core.domain.model.Tank tank) {
        }

        @Override
        public void publishControl(UUID runId, String action, Integer speedMultiplier) {
            publishedControls.add(new PublishedControl(runId, action, speedMultiplier));
        }

        @Override
        public void publishIntervene(UUID runId, String action, String eventType, UUID targetEventId, Map<String, Object> params) {
        }
    }
}
