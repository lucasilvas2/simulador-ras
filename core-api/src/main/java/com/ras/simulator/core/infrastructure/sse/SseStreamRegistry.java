package com.ras.simulator.core.infrastructure.sse;

import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.RunAlert;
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
import com.ras.simulator.core.infrastructure.observability.RunMdc;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

/**
 * Registro em memória de conexões SSE por execução de simulação, atuando como
 * ponte entre os eventos do motor e os clientes conectados, com suporte a replay
 * via PostgreSQL, heartbeat periódico e janela de drenagem no encerramento.
 */
@Component
public class SseStreamRegistry implements StreamPublisher {

    private static final long DRAIN_TIMEOUT_MS = 300L;
    private static final long DRAIN_POLL_INTERVAL_MS = 20L;
    private static final long SSE_TIMEOUT_MS = 1_800_000L;
    private static final int MAX_EMITTERS_PER_RUN = 10;
    private static final int MAX_GLOBAL_EMITTERS = 100;

    private final RunRepository runRepository;
    private final TelemetryRepository telemetryRepository;
    private final AlertRepository alertRepository;
    private final EventRepository eventRepository;
    private final Supplier<SseEmitter> emitterFactory;

    private final ConcurrentHashMap<UUID, CopyOnWriteArrayList<SseEmitter>> emittersByRun = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, AtomicInteger> lastEmittedTelemetryMinuteByRun = new ConcurrentHashMap<>();

    @Autowired
    public SseStreamRegistry(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository,
            ObjectProvider<MeterRegistry> meterRegistryProvider
    ) {
        this(
                runRepository,
                telemetryRepository,
                alertRepository,
                eventRepository,
                () -> new SseEmitter(SSE_TIMEOUT_MS),
                meterRegistryProvider != null ? meterRegistryProvider.getIfAvailable() : null
        );
    }

    public SseStreamRegistry(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository
    ) {
        this(
                runRepository,
                telemetryRepository,
                alertRepository,
                eventRepository,
                () -> new SseEmitter(SSE_TIMEOUT_MS),
                null
        );
    }

    SseStreamRegistry(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository,
            Supplier<SseEmitter> emitterFactory
    ) {
        this(runRepository, telemetryRepository, alertRepository, eventRepository, emitterFactory, null);
    }

    SseStreamRegistry(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository,
            Supplier<SseEmitter> emitterFactory,
            MeterRegistry meterRegistry
    ) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.telemetryRepository = Objects.requireNonNull(telemetryRepository, "telemetryRepository must not be null");
        this.alertRepository = Objects.requireNonNull(alertRepository, "alertRepository must not be null");
        this.eventRepository = Objects.requireNonNull(eventRepository, "eventRepository must not be null");
        this.emitterFactory = Objects.requireNonNull(emitterFactory, "emitterFactory must not be null");
        if (meterRegistry != null) {
            Gauge.builder("ras_core_sse_active_connections", this, SseStreamRegistry::countActiveConnections)
                    .description("Number of active SSE connections")
                    .register(meterRegistry);
        }
    }

    /**
     * Inscreve um cliente no stream SSE de uma execução, enviando o replay ordenado
     * dos itens com {@code simulatedMinute > afterMinute}. Caso a execução já esteja
     * em estado terminal, emite {@code run_completed} e encerra o emitter imediatamente.
     */
    public SseEmitter subscribe(UUID runId, int afterMinute) {
        Objects.requireNonNull(runId, "runId must not be null");
        try (RunMdc.Scope ignored = RunMdc.scope(runId)) {
            SimulationRun run = runRepository.findById(runId)
                    .orElseThrow(() -> new NotFoundException("Simulation run not found: " + runId));

            SseEmitter emitter = emitterFactory.get();
            List<ReplayItem> replayItems = loadOrderedReplay(runId, afterMinute);

            if (run.getStatus().isTerminal()) {
                sendReplay(emitter, run, replayItems);
                int totalMinutes = run.getTotalSimulatedMinutes() != null ? run.getTotalSimulatedMinutes() : 0;
                sendRunCompleted(emitter, run, totalMinutes);
                emitter.complete();
                return emitter;
            }

            if (countActiveConnections() >= MAX_GLOBAL_EMITTERS) {
                throw new ConflictException("Limite máximo global de conexões SSE simultâneas atingido");
            }

            CopyOnWriteArrayList<SseEmitter> activeEmitters = emittersByRun.computeIfAbsent(
                    runId,
                    key -> new CopyOnWriteArrayList<>()
            );
            if (activeEmitters.size() >= MAX_EMITTERS_PER_RUN) {
                throw new ConflictException("Limite máximo de conexões SSE simultâneas atingido para esta execução");
            }

            registerLifecycleCallbacks(runId, emitter);
            activeEmitters.add(emitter);

            if (!sendReplay(emitter, run, replayItems)) {
                removeEmitter(runId, emitter);
            }
            return emitter;
        }
    }

    @Override
    public void publishTelemetry(UUID runId, List<TelemetryPoint> points) {
        Objects.requireNonNull(runId, "runId must not be null");
        if (points == null || points.isEmpty()) {
            return;
        }
        int maxMinute = points.stream()
                .mapToInt(TelemetryPoint::simulatedMinute)
                .max()
                .orElse(-1);
        updateLastEmittedTelemetryMinute(runId, maxMinute);

        int speedMultiplier = runRepository.findById(runId)
                .map(SimulationRun::getSpeedMultiplier)
                .orElse(1);

        TelemetrySsePayload payload = new TelemetrySsePayload(runId, speedMultiplier, points);
        broadcast(runId, "telemetry", String.valueOf(maxMinute), payload);
    }

    @Override
    public void publishAlert(UUID runId, RunAlert alert) {
        Objects.requireNonNull(runId, "runId must not be null");
        Objects.requireNonNull(alert, "alert must not be null");
        broadcast(runId, "alert", String.valueOf(alert.simulatedMinute()), alert);
    }

    @Override
    public void publishEventApplied(UUID runId, RunEvent event) {
        Objects.requireNonNull(runId, "runId must not be null");
        Objects.requireNonNull(event, "event must not be null");
        broadcast(runId, "event_applied", String.valueOf(event.simulatedMinute()), event);
    }

    @Override
    public void completeRun(UUID runId, int totalSimulatedMinutes) {
        Objects.requireNonNull(runId, "runId must not be null");
        CopyOnWriteArrayList<SseEmitter> emitters = emittersByRun.get(runId);
        if (emitters != null && !emitters.isEmpty() && totalSimulatedMinutes > 0) {
            waitForTelemetryDrain(runId, totalSimulatedMinutes);
        }

        SimulationRun run = runRepository.findById(runId).orElse(null);
        List<SseEmitter> activeEmitters = emittersByRun.remove(runId);
        lastEmittedTelemetryMinuteByRun.remove(runId);

        if (activeEmitters == null || activeEmitters.isEmpty()) {
            return;
        }

        for (SseEmitter emitter : activeEmitters) {
            if (sendRunCompleted(emitter, run, totalSimulatedMinutes)) {
                emitter.complete();
            }
        }
    }

    /**
     * Envia evento periódico de heartbeat para manter conexões SSE ativas e limpar
     * emitters desconectados.
     */
    @Scheduled(fixedRate = 15000)
    public void sendHeartbeat() {
        emittersByRun.forEach((runId, emitters) -> {
            for (SseEmitter emitter : emitters) {
                try {
                    emitter.send(SseEmitter.event().name("heartbeat").data("ping"));
                } catch (IOException | IllegalStateException ex) {
                    removeEmitter(runId, emitter);
                }
            }
        });
    }

    private List<ReplayItem> loadOrderedReplay(UUID runId, int afterMinute) {
        List<ReplayItem> items = new ArrayList<>();
        for (TelemetryPoint point : telemetryRepository.findByRunIdAfterMinute(runId, afterMinute)) {
            items.add(new ReplayItem(point.simulatedMinute(), 0, point));
        }
        for (RunEvent event : eventRepository.findByRunIdAfterMinute(runId, afterMinute)) {
            items.add(new ReplayItem(event.simulatedMinute(), 1, event));
        }
        for (RunAlert alert : alertRepository.findByRunIdAfterMinute(runId, afterMinute)) {
            items.add(new ReplayItem(alert.simulatedMinute(), 2, alert));
        }
        items.sort(Comparator.comparingInt(ReplayItem::simulatedMinute).thenComparingInt(ReplayItem::order));
        return items;
    }

    private boolean sendReplay(SseEmitter emitter, SimulationRun run, List<ReplayItem> items) {
        for (ReplayItem item : items) {
            try {
                switch (item.payload()) {
                    case TelemetryPoint point -> {
                        TelemetrySsePayload payload = new TelemetrySsePayload(
                                run.getId(),
                                run.getSpeedMultiplier(),
                                List.of(point)
                        );
                        emitter.send(SseEmitter.event()
                                .name("telemetry")
                                .id(String.valueOf(point.simulatedMinute()))
                                .data(payload));
                    }
                    case RunEvent event -> emitter.send(SseEmitter.event()
                            .name("event_applied")
                            .id(String.valueOf(event.simulatedMinute()))
                            .data(event));
                    case RunAlert alert -> emitter.send(SseEmitter.event()
                            .name("alert")
                            .id(String.valueOf(alert.simulatedMinute()))
                            .data(alert));
                    default -> {
                        // Tipo não esperado ignorado
                    }
                }
            } catch (IOException | IllegalStateException ex) {
                return false;
            }
        }
        return true;
    }

    private void broadcast(UUID runId, String eventName, String eventId, Object payload) {
        CopyOnWriteArrayList<SseEmitter> emitters = emittersByRun.get(runId);
        if (emitters == null || emitters.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event()
                        .name(eventName)
                        .id(eventId)
                        .data(payload));
            } catch (IOException | IllegalStateException ex) {
                removeEmitter(runId, emitter);
            }
        }
    }

    private boolean sendRunCompleted(SseEmitter emitter, SimulationRun run, int totalSimulatedMinutes) {
        RunStatus finalStatus = run != null ? run.getStatus() : RunStatus.COMPLETED;
        SummaryMetrics summaryMetrics = run != null ? run.getSummaryMetrics() : null;
        String failureReason = run != null ? run.getFailureReason() : null;

        RunCompletedSsePayload payload = new RunCompletedSsePayload(
                finalStatus,
                totalSimulatedMinutes,
                summaryMetrics,
                failureReason
        );
        try {
            emitter.send(SseEmitter.event()
                    .name("run_completed")
                    .id(String.valueOf(totalSimulatedMinutes))
                    .data(payload));
            return true;
        } catch (IOException | IllegalStateException ex) {
            return false;
        }
    }

    private void registerLifecycleCallbacks(UUID runId, SseEmitter emitter) {
        emitter.onCompletion(() -> removeEmitter(runId, emitter));
        emitter.onTimeout(() -> removeEmitter(runId, emitter));
        emitter.onError(ignored -> removeEmitter(runId, emitter));
    }

    private void removeEmitter(UUID runId, SseEmitter emitter) {
        CopyOnWriteArrayList<SseEmitter> emitters = emittersByRun.get(runId);
        if (emitters == null) {
            return;
        }
        emitters.remove(emitter);
        if (emitters.isEmpty()) {
            emittersByRun.remove(runId, emitters);
        }
    }

    private void updateLastEmittedTelemetryMinute(UUID runId, int minute) {
        lastEmittedTelemetryMinuteByRun
                .computeIfAbsent(runId, ignored -> new AtomicInteger(-1))
                .accumulateAndGet(minute, Math::max);
    }

    /**
     * Aguarda brevemente para mitigar condição de corrida entre a fila de telemetria
     * e a fila de conclusão antes de emitir {@code run_completed}.
     */
    private void waitForTelemetryDrain(UUID runId, int totalSimulatedMinutes) {
        long deadline = System.currentTimeMillis() + DRAIN_TIMEOUT_MS;
        while (System.currentTimeMillis() < deadline) {
            AtomicInteger lastMinute = lastEmittedTelemetryMinuteByRun.get(runId);
            if (lastMinute != null && lastMinute.get() >= totalSimulatedMinutes) {
                return;
            }
            try {
                Thread.sleep(DRAIN_POLL_INTERVAL_MS);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    private int countActiveConnections() {
        return emittersByRun.values().stream()
                .mapToInt(CopyOnWriteArrayList::size)
                .sum();
    }

    private record ReplayItem(int simulatedMinute, int order, Object payload) {
    }

    /**
     * Payload SSE do evento {@code telemetry} conforme contrato do serviço.
     */
    public record TelemetrySsePayload(UUID runId, int speedMultiplier, List<TelemetryPoint> points) {
    }

    /**
     * Payload SSE do evento {@code run_completed} conforme contrato do serviço.
     */
    public record RunCompletedSsePayload(
            RunStatus finalStatus,
            int totalSimulatedMinutes,
            SummaryMetrics summaryMetrics,
            String failureReason
    ) {
    }
}
