package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunConfig;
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
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class HandleEngineEventsUseCaseTest {

    private static SimulationRun pendingRun(UUID runId) {
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        return SimulationRun.createPending(runId, "STABLE", UUID.randomUUID(), config, Instant.parse("2026-12-28T10:00:00Z"));
    }

    @Test
    void handlesLifecycleControlTelemetryAlertAndCompletionEvents() {
        UUID runId = UUID.randomUUID();
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        runRepo.save(pendingRun(runId));
        InMemoryTelemetryRepository telemetryRepo = new InMemoryTelemetryRepository();
        InMemoryAlertRepository alertRepo = new InMemoryAlertRepository();
        InMemoryEventRepository eventRepo = new InMemoryEventRepository();
        FakeStreamPublisher streamPublisher = new FakeStreamPublisher();

        HandleEngineEventsUseCase useCase = new HandleEngineEventsUseCase(
                runRepo, telemetryRepo, alertRepo, eventRepo, streamPublisher
        );

        Instant t1 = Instant.parse("2026-12-28T10:00:01Z");
        RunEvent startedEvent = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 0,
                "RUN_STARTED", "START", null, "APPLIED", null, Map.of(), t1
        );
        useCase.handleEventApplied(startedEvent);

        assertThat(runRepo.findById(runId).orElseThrow().getStatus()).isEqualTo(RunStatus.RUNNING);
        assertThat(eventRepo.events).hasSize(1);
        assertThat(streamPublisher.publishedEvents).hasSize(1);

        RunEvent pauseEvent = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 15,
                "CONTROL", "PAUSE", null, "APPLIED", null, Map.of(), t1.plusSeconds(5)
        );
        useCase.handleEventApplied(pauseEvent);
        assertThat(runRepo.findById(runId).orElseThrow().getStatus()).isEqualTo(RunStatus.PAUSED);

        RunEvent speedEvent = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 15,
                "CONTROL", "SET_SPEED", null, "APPLIED", null, Map.of("speedMultiplier", 10), t1.plusSeconds(6)
        );
        useCase.handleEventApplied(speedEvent);
        assertThat(runRepo.findById(runId).orElseThrow().getSpeedMultiplier()).isEqualTo(10);

        RunEvent resumeEvent = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 16,
                "CONTROL", "RESUME", null, "APPLIED", null, Map.of(), t1.plusSeconds(7)
        );
        useCase.handleEventApplied(resumeEvent);
        assertThat(runRepo.findById(runId).orElseThrow().getStatus()).isEqualTo(RunStatus.RUNNING);

        TelemetryPoint point = new TelemetryPoint(
                runId, 1, 7.1, 90.0, 27.0, 7.2, 0.3, 0.004, 0.05, 8.2, 89.5,
                1000, 600.2, 600.2, 100.0, 1.15, 0.5
        );
        useCase.handleTelemetryTick(runId, List.of(point));
        assertThat(telemetryRepo.points).containsExactly(point);
        assertThat(streamPublisher.publishedTelemetry).containsExactly(point);

        RunAlert alert = new RunAlert(
                UUID.randomUUID(), UUID.randomUUID(), runId, 120,
                "CRITICAL", "LOW_OD", "od_mg_l", 2.8, 4.0, "Oxigênio dissolvido crítico", t1.plusSeconds(20)
        );
        useCase.handleAlertTriggered(alert);
        assertThat(alertRepo.alerts).containsExactly(alert);
        assertThat(streamPublisher.publishedAlerts).containsExactly(alert);

        SummaryMetrics metrics = new SummaryMetrics(2.8, 0.015, 11.2, 0.22, 615.0, 98.5, 1.24, 1, 1);
        UUID completionEventId = UUID.randomUUID();
        useCase.handleRunCompleted(runId, RunStatus.COMPLETED, 720, metrics, null, completionEventId, t1.plusSeconds(60));

        SimulationRun completed = runRepo.findById(runId).orElseThrow();
        assertThat(completed.getStatus()).isEqualTo(RunStatus.COMPLETED);
        assertThat(completed.getTotalSimulatedMinutes()).isEqualTo(720);
        assertThat(completed.getSummaryMetrics()).isEqualTo(metrics);
        assertThat(streamPublisher.completedRuns).containsEntry(runId, 720);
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

    private static final class InMemoryTelemetryRepository implements TelemetryRepository {
        final List<TelemetryPoint> points = new ArrayList<>();

        @Override
        public void saveBatchIgnoreDuplicates(List<TelemetryPoint> points) {
            this.points.addAll(points);
        }

        @Override
        public List<TelemetryPoint> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return points.stream()
                    .filter(p -> p.runId().equals(runId) && p.simulatedMinute() > afterMinute)
                    .toList();
        }
    }

    private static final class InMemoryAlertRepository implements AlertRepository {
        final List<RunAlert> alerts = new ArrayList<>();

        @Override
        public void saveIgnoreDuplicate(RunAlert alert) {
            alerts.add(alert);
        }

        @Override
        public List<RunAlert> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return alerts.stream()
                    .filter(a -> a.runId().equals(runId) && a.simulatedMinute() > afterMinute)
                    .toList();
        }
    }

    private static final class InMemoryEventRepository implements EventRepository {
        final List<RunEvent> events = new ArrayList<>();

        @Override
        public void saveIgnoreDuplicate(RunEvent event) {
            events.add(event);
        }

        @Override
        public List<RunEvent> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return events.stream()
                    .filter(e -> e.runId().equals(runId) && e.simulatedMinute() > afterMinute)
                    .toList();
        }
    }

    private static final class FakeStreamPublisher implements StreamPublisher {
        final List<TelemetryPoint> publishedTelemetry = new ArrayList<>();
        final List<RunAlert> publishedAlerts = new ArrayList<>();
        final List<RunEvent> publishedEvents = new ArrayList<>();
        final Map<UUID, Integer> completedRuns = new LinkedHashMap<>();

        @Override
        public void publishTelemetry(UUID runId, List<TelemetryPoint> points) {
            publishedTelemetry.addAll(points);
        }

        @Override
        public void publishAlert(UUID runId, RunAlert alert) {
            publishedAlerts.add(alert);
        }

        @Override
        public void publishEventApplied(UUID runId, RunEvent event) {
            publishedEvents.add(event);
        }

        @Override
        public void completeRun(UUID runId, int totalSimulatedMinutes) {
            completedRuns.put(runId, totalSimulatedMinutes);
        }
    }
}
