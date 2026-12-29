package com.ras.simulator.core.domain.model;

import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.ValidationException;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Raiz de agregação que representa uma execução de simulação e sua máquina de estados de ciclo de vida.
 */
public class SimulationRun {

    private final UUID id;
    private final String presetId;
    private final UUID tankId;
    private final String name;
    private RunStatus status;
    private int speedMultiplier;
    private Integer totalSimulatedMinutes;
    private final RunConfig configSnapshot;
    private SummaryMetrics summaryMetrics;
    private String failureReason;
    private UUID completionEventId;
    private final Instant createdAt;
    private Instant startedAt;
    private Instant finishedAt;

    public SimulationRun(
            UUID id,
            String presetId,
            UUID tankId,
            RunStatus status,
            int speedMultiplier,
            Integer totalSimulatedMinutes,
            RunConfig configSnapshot,
            SummaryMetrics summaryMetrics,
            String failureReason,
            UUID completionEventId,
            Instant createdAt,
            Instant startedAt,
            Instant finishedAt
    ) {
        this(
                id,
                presetId,
                tankId,
                status,
                speedMultiplier,
                totalSimulatedMinutes,
                configSnapshot,
                summaryMetrics,
                failureReason,
                completionEventId,
                createdAt,
                startedAt,
                finishedAt,
                null
        );
    }

    public SimulationRun(
            UUID id,
            String presetId,
            UUID tankId,
            RunStatus status,
            int speedMultiplier,
            Integer totalSimulatedMinutes,
            RunConfig configSnapshot,
            SummaryMetrics summaryMetrics,
            String failureReason,
            UUID completionEventId,
            Instant createdAt,
            Instant startedAt,
            Instant finishedAt,
            String name
    ) {
        this.id = Objects.requireNonNull(id, "id must not be null");
        this.presetId = presetId;
        this.tankId = Objects.requireNonNull(tankId, "tankId must not be null");
        this.name = name;
        this.status = Objects.requireNonNull(status, "status must not be null");
        this.speedMultiplier = speedMultiplier;
        this.totalSimulatedMinutes = totalSimulatedMinutes;
        this.configSnapshot = Objects.requireNonNull(configSnapshot, "configSnapshot must not be null");
        this.summaryMetrics = summaryMetrics;
        this.failureReason = failureReason;
        this.completionEventId = completionEventId;
        this.createdAt = Objects.requireNonNull(createdAt, "createdAt must not be null");
        this.startedAt = startedAt;
        this.finishedAt = finishedAt;
    }

    public static SimulationRun createPending(
            UUID id,
            String presetId,
            UUID tankId,
            RunConfig config,
            Instant now
    ) {
        return createPending(id, presetId, tankId, config, now, null);
    }

    public static SimulationRun createPending(
            UUID id,
            String presetId,
            UUID tankId,
            RunConfig config,
            Instant now,
            String name
    ) {
        Objects.requireNonNull(config, "config must not be null");
        return new SimulationRun(
                id,
                presetId,
                tankId,
                RunStatus.PENDING,
                config.initialSpeedMultiplier(),
                null,
                config,
                null,
                null,
                null,
                now,
                null,
                null,
                name
        );
    }

    /**
     * Transiciona uma execução PENDING para RUNNING quando o motor confirma o início.
     */
    public void markStarted(Instant at) {
        if (this.status == RunStatus.PENDING) {
            this.status = RunStatus.RUNNING;
        }
        if (this.startedAt == null) {
            this.startedAt = at;
        }
    }

    /**
     * Aplica uma ação de controle confirmada pelo motor de simulação.
     */
    public void applyControl(String action, Integer speedMultiplier) {
        ensureNotTerminal();
        if (action == null) {
            throw new ValidationException("Control action must not be null");
        }
        switch (action) {
            case "PAUSE" -> this.status = RunStatus.PAUSED;
            case "RESUME" -> this.status = RunStatus.RUNNING;
            case "SET_SPEED" -> {
                if (speedMultiplier == null) {
                    throw new ValidationException("speedMultiplier is required for SET_SPEED");
                }
                this.speedMultiplier = speedMultiplier;
            }
            case "FAST_FORWARD", "STOP" -> {
                // Auditado como RunEvent; a transição terminal ocorre em run.completed.
            }
            default -> throw new ValidationException("Unsupported control action: " + action);
        }
    }

    /**
     * Marca a execução como concluída em um estado terminal, de forma idempotente se já estiver concluída.
     */
    public void complete(
            RunStatus finalStatus,
            int totalSimulatedMinutes,
            SummaryMetrics metrics,
            String failureReason,
            UUID completionEventId,
            Instant finishedAt
    ) {
        if (finalStatus == null || !finalStatus.isTerminal()) {
            throw new ValidationException("finalStatus must be a terminal status");
        }
        if (this.status.isTerminal()) {
            return;
        }
        this.status = finalStatus;
        this.totalSimulatedMinutes = totalSimulatedMinutes;
        this.summaryMetrics = metrics;
        this.failureReason = failureReason;
        this.completionEventId = completionEventId;
        this.finishedAt = finishedAt;
    }

    /**
     * Garante que a execução ainda está ativa e aceita comandos ou intervenções.
     */
    public void ensureNotTerminal() {
        if (this.status.isTerminal()) {
            throw new ConflictException("Simulation run " + id + " is already in terminal state: " + status);
        }
    }

    public UUID getId() {
        return id;
    }

    public String getPresetId() {
        return presetId;
    }

    public UUID getTankId() {
        return tankId;
    }

    public String getName() {
        return name;
    }

    public RunStatus getStatus() {
        return status;
    }

    public int getSpeedMultiplier() {
        return speedMultiplier;
    }

    public Integer getTotalSimulatedMinutes() {
        return totalSimulatedMinutes;
    }

    public RunConfig getConfigSnapshot() {
        return configSnapshot;
    }

    public SummaryMetrics getSummaryMetrics() {
        return summaryMetrics;
    }

    public String getFailureReason() {
        return failureReason;
    }

    public UUID getCompletionEventId() {
        return completionEventId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getFinishedAt() {
        return finishedAt;
    }
}
