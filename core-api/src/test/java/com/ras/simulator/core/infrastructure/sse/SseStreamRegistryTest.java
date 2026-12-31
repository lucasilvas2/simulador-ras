package com.ras.simulator.core.infrastructure.sse;

import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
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
import com.ras.simulator.core.domain.port.TelemetryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Testes unitários puros para {@link SseStreamRegistry}.
 */
class SseStreamRegistryTest {

    private InMemoryRunRepository runRepository;
    private InMemoryTelemetryRepository telemetryRepository;
    private InMemoryAlertRepository alertRepository;
    private InMemoryEventRepository eventRepository;
    private List<RecordingSseEmitter> createdEmitters;
    private SseStreamRegistry registry;

    @BeforeEach
    void setUp() {
        runRepository = new InMemoryRunRepository();
        telemetryRepository = new InMemoryTelemetryRepository();
        alertRepository = new InMemoryAlertRepository();
        eventRepository = new InMemoryEventRepository();
        createdEmitters = new CopyOnWriteArrayList<>();
        registry = new SseStreamRegistry(
                runRepository,
                telemetryRepository,
                alertRepository,
                eventRepository,
                () -> {
                    RecordingSseEmitter emitter = new RecordingSseEmitter();
                    createdEmitters.add(emitter);
                    return emitter;
                }
        );
    }

    @Test
    void subscribeThrowsNotFoundWhenRunDoesNotExist() {
        UUID missingRunId = UUID.randomUUID();

        assertThatThrownBy(() -> registry.subscribe(missingRunId, -1))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void subscribeForRunningRunSendsOrderedReplayAndKeepsEmitterOpenForLiveEvents() {
        UUID runId = UUID.randomUUID();
        SimulationRun run = createRun(runId, RunStatus.RUNNING, null);
        runRepository.save(run);

        telemetryRepository.saveBatchIgnoreDuplicates(List.of(
                point(runId, 2),
                point(runId, 0)
        ));
        eventRepository.saveIgnoreDuplicate(event(runId, 1, "RUN_STARTED", "START"));
        alertRepository.saveIgnoreDuplicate(alert(runId, 3, "OD"));

        SseEmitter emitter = registry.subscribe(runId, -1);
        RecordingSseEmitter recording = (RecordingSseEmitter) emitter;

        assertThat(recording.isCompleted()).isFalse();
        assertThat(recording.events())
                .extracting(CapturedSseEvent::name, CapturedSseEvent::id)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("telemetry", "0"),
                        org.assertj.core.groups.Tuple.tuple("event_applied", "1"),
                        org.assertj.core.groups.Tuple.tuple("telemetry", "2"),
                        org.assertj.core.groups.Tuple.tuple("alert", "3")
                );

        // Eventos ao vivo após a inscrição continuam sendo entregues
        registry.publishTelemetry(runId, List.of(point(runId, 4)));
        registry.publishAlert(runId, alert(runId, 5, "NH3"));
        registry.publishEventApplied(runId, event(runId, 6, "INTERVENTION", "RESTORE_AERATION"));

        assertThat(recording.events())
                .extracting(CapturedSseEvent::name, CapturedSseEvent::id)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("telemetry", "0"),
                        org.assertj.core.groups.Tuple.tuple("event_applied", "1"),
                        org.assertj.core.groups.Tuple.tuple("telemetry", "2"),
                        org.assertj.core.groups.Tuple.tuple("alert", "3"),
                        org.assertj.core.groups.Tuple.tuple("telemetry", "4"),
                        org.assertj.core.groups.Tuple.tuple("alert", "5"),
                        org.assertj.core.groups.Tuple.tuple("event_applied", "6")
                );
    }

    @Test
    void subscribeForCompletedRunFiltersAfterMinuteEmitsRunCompletedAndClosesImmediately() {
        UUID runId = UUID.randomUUID();
        SummaryMetrics metrics = new SummaryMetrics(5.2, 0.01, 10.0, 0.1, 610.0, 99.5, 1.25, 1, 0);
        SimulationRun run = createRun(runId, RunStatus.COMPLETED, metrics);
        run.complete(RunStatus.COMPLETED, 20, metrics, null, UUID.randomUUID(), Instant.now());
        runRepository.save(run);

        telemetryRepository.saveBatchIgnoreDuplicates(List.of(
                point(runId, 5),
                point(runId, 10),
                point(runId, 12)
        ));
        eventRepository.saveIgnoreDuplicate(event(runId, 10, "CONTROL", "SET_SPEED"));
        eventRepository.saveIgnoreDuplicate(event(runId, 15, "INTERVENTION", "ADJUST_TEMP"));
        alertRepository.saveIgnoreDuplicate(alert(runId, 9, "OD"));
        alertRepository.saveIgnoreDuplicate(alert(runId, 18, "CO2"));

        RecordingSseEmitter recording = (RecordingSseEmitter) registry.subscribe(runId, 10);

        assertThat(recording.isCompleted()).isTrue();
        assertThat(recording.events())
                .extracting(CapturedSseEvent::name, CapturedSseEvent::id)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("telemetry", "12"),
                        org.assertj.core.groups.Tuple.tuple("event_applied", "15"),
                        org.assertj.core.groups.Tuple.tuple("alert", "18"),
                        org.assertj.core.groups.Tuple.tuple("run_completed", "20")
                );

        // Não deve permanecer registrado para futuros broadcasts
        registry.publishTelemetry(runId, List.of(point(runId, 21)));
        assertThat(recording.events()).hasSize(4);
    }

    @Test
    void completeRunWaitsForDrainageWindowBeforeClosingEmitters() throws Exception {
        UUID runId = UUID.randomUUID();
        SummaryMetrics metrics = new SummaryMetrics(4.5, 0.02, 12.0, 0.2, 600.0, 98.0, 1.3, 0, 0);
        SimulationRun run = createRun(runId, RunStatus.RUNNING, null);
        runRepository.save(run);

        RecordingSseEmitter recording = (RecordingSseEmitter) registry.subscribe(runId, -1);

        // Emite telemetria até o minuto 9, enquanto totalSimulatedMinutes será 10
        registry.publishTelemetry(runId, List.of(point(runId, 9)));
        run.complete(RunStatus.COMPLETED, 10, metrics, null, UUID.randomUUID(), Instant.now());
        runRepository.save(run);

        CompletableFuture<Void> completionFuture = CompletableFuture.runAsync(() -> registry.completeRun(runId, 10));

        // Simula o tick final chegando pouco depois pela fila separada de telemetria
        Thread.sleep(60);
        registry.publishTelemetry(runId, List.of(point(runId, 10)));

        completionFuture.get(2, TimeUnit.SECONDS);

        assertThat(recording.isCompleted()).isTrue();
        assertThat(recording.events())
                .extracting(CapturedSseEvent::name, CapturedSseEvent::id)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("telemetry", "9"),
                        org.assertj.core.groups.Tuple.tuple("telemetry", "10"),
                        org.assertj.core.groups.Tuple.tuple("run_completed", "10")
                );
    }

    @Test
    void sendHeartbeatBroadcastsToActiveEmittersAndRemovesCompletedOnes() {
        UUID runId = UUID.randomUUID();
        runRepository.save(createRun(runId, RunStatus.RUNNING, null));

        RecordingSseEmitter active = (RecordingSseEmitter) registry.subscribe(runId, -1);
        RecordingSseEmitter closed = (RecordingSseEmitter) registry.subscribe(runId, -1);
        closed.triggerCompletion();

        registry.sendHeartbeat();

        assertThat(active.events())
                .extracting(CapturedSseEvent::name)
                .containsExactly("heartbeat");
        assertThat(closed.events()).isEmpty();
    }

    @Test
    void subscribeThrowsConflictWhenActiveEmittersExceedLimit() {
        UUID runId = UUID.randomUUID();
        runRepository.save(createRun(runId, RunStatus.RUNNING, null));

        for (int i = 0; i < 10; i++) {
            registry.subscribe(runId, -1);
        }

        assertThatThrownBy(() -> registry.subscribe(runId, -1))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void subscribeThrowsConflictWhenGlobalActiveEmittersExceedLimit() {
        for (int r = 0; r < 10; r++) {
            UUID runId = UUID.randomUUID();
            runRepository.save(createRun(runId, RunStatus.RUNNING, null));
            for (int i = 0; i < 10; i++) {
                registry.subscribe(runId, -1);
            }
        }

        UUID eleventhRunId = UUID.randomUUID();
        runRepository.save(createRun(eleventhRunId, RunStatus.RUNNING, null));

        assertThatThrownBy(() -> registry.subscribe(eleventhRunId, -1))
                .isInstanceOf(ConflictException.class);
    }

    private static SimulationRun createRun(UUID runId, RunStatus status, SummaryMetrics metrics) {
        RunConfig config = new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of()
        );
        return new SimulationRun(
                runId,
                "STABLE",
                UUID.randomUUID(),
                status,
                1,
                status.isTerminal() ? 20 : null,
                config,
                metrics,
                null,
                null,
                Instant.now(),
                Instant.now(),
                status.isTerminal() ? Instant.now() : null
        );
    }

    private static TelemetryPoint point(UUID runId, int minute) {
        return new TelemetryPoint(runId, minute, 6.5, 82.0, 27.0, 7.2, 0.2, 0.004, 0.05, 10.0, 90.0, 1000, 600.0, 600.0, 100.0, 1.2, 1.0);
    }

    private static RunAlert alert(UUID runId, int minute, String metric) {
        return new RunAlert(
                UUID.randomUUID(),
                UUID.randomUUID(),
                runId,
                minute,
                "WARNING",
                "ThresholdExceeded",
                metric,
                3.5,
                4.0,
                "Alerta no minuto " + minute,
                Instant.now()
        );
    }

    private static RunEvent event(UUID runId, int minute, String kind, String action) {
        return new RunEvent(
                UUID.randomUUID(),
                UUID.randomUUID(),
                runId,
                minute,
                kind,
                action,
                null,
                "APPLIED",
                null,
                Map.of(),
                Instant.now()
        );
    }

    private record CapturedSseEvent(String name, String id, Object data) {
    }

    private static final class RecordingSseEmitter extends SseEmitter {

        private final List<CapturedSseEvent> captured = new CopyOnWriteArrayList<>();
        private final List<Runnable> completionCallbacks = new CopyOnWriteArrayList<>();
        private boolean completed;

        RecordingSseEmitter() {
            super(0L);
        }

        @Override
        public void send(SseEventBuilder builder) {
            Set<ResponseBodyEmitter.DataWithMediaType> parts = builder.build();
            String name = null;
            String id = null;
            Object data = null;

            for (ResponseBodyEmitter.DataWithMediaType part : parts) {
                Object raw = part.getData();
                if (raw instanceof String text) {
                    if (text.contains("event:")) {
                        name = extractHeader(text, "event:");
                    }
                    if (text.contains("id:")) {
                        id = extractHeader(text, "id:");
                    }
                    if (name == null && id == null && !text.isBlank()) {
                        data = text;
                    }
                } else {
                    data = raw;
                }
            }
            captured.add(new CapturedSseEvent(name, id, data));
        }

        @Override
        public void complete() {
            this.completed = true;
        }

        @Override
        public void onCompletion(Runnable callback) {
            completionCallbacks.add(callback);
        }

        void triggerCompletion() {
            this.completed = true;
            completionCallbacks.forEach(Runnable::run);
        }

        boolean isCompleted() {
            return completed;
        }

        List<CapturedSseEvent> events() {
            return List.copyOf(captured);
        }

        private static String extractHeader(String block, String prefix) {
            for (String line : block.split("\n")) {
                if (line.startsWith(prefix)) {
                    return line.substring(prefix.length()).trim();
                }
            }
            return null;
        }
    }

    private static final class InMemoryRunRepository implements RunRepository {
        private final Map<UUID, SimulationRun> store = new ConcurrentHashMap<>();

        @Override
        public SimulationRun save(SimulationRun run) {
            store.put(run.getId(), run);
            return run;
        }

        @Override
        public Optional<SimulationRun> findById(UUID id) {
            return Optional.ofNullable(store.get(id));
        }

        @Override
        public List<SimulationRun> findAllOrderByCreatedAtDesc() {
            return new ArrayList<>(store.values());
        }

        @Override
        public List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit) {
            return store.values().stream()
                    .filter(run -> status == null || run.getStatus() == status)
                    .limit(limit)
                    .toList();
        }
    }

    private static final class InMemoryTelemetryRepository implements TelemetryRepository {
        private final List<TelemetryPoint> store = new CopyOnWriteArrayList<>();

        @Override
        public void saveBatchIgnoreDuplicates(List<TelemetryPoint> points) {
            store.addAll(points);
        }

        @Override
        public List<TelemetryPoint> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return store.stream()
                    .filter(p -> p.runId().equals(runId) && p.simulatedMinute() > afterMinute)
                    .sorted(Comparator.comparingInt(TelemetryPoint::simulatedMinute))
                    .toList();
        }
    }

    private static final class InMemoryAlertRepository implements AlertRepository {
        private final List<RunAlert> store = new CopyOnWriteArrayList<>();

        @Override
        public void saveIgnoreDuplicate(RunAlert alert) {
            store.add(alert);
        }

        @Override
        public List<RunAlert> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return store.stream()
                    .filter(a -> a.runId().equals(runId) && a.simulatedMinute() > afterMinute)
                    .sorted(Comparator.comparingInt(RunAlert::simulatedMinute))
                    .toList();
        }
    }

    private static final class InMemoryEventRepository implements EventRepository {
        private final List<RunEvent> store = new CopyOnWriteArrayList<>();

        @Override
        public void saveIgnoreDuplicate(RunEvent event) {
            store.add(event);
        }

        @Override
        public List<RunEvent> findByRunIdAfterMinute(UUID runId, int afterMinute) {
            return store.stream()
                    .filter(e -> e.runId().equals(runId) && e.simulatedMinute() > afterMinute)
                    .sorted(Comparator.comparingInt(RunEvent::simulatedMinute))
                    .toList();
        }
    }
}
