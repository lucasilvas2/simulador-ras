package com.ras.simulator.core.infrastructure.persistence.entity;

import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Entidade JPA correspondente à tabela {@code simulation_runs}.
 */
@Entity
@Table(name = "simulation_runs")
public class SimulationRunEntity {

    @Id
    private UUID id;

    @Column(name = "preset_id", length = 100)
    private String presetId;

    @Column(name = "tank_id", nullable = false)
    private UUID tankId;

    @Column(name = "name", length = 120)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private RunStatus status;

    @Column(name = "speed_multiplier", nullable = false)
    private int speedMultiplier;

    @Column(name = "total_simulated_minutes")
    private Integer totalSimulatedMinutes;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "config_snapshot", nullable = false, columnDefinition = "jsonb")
    private RunConfig configSnapshot;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scheduled_faults", nullable = false, columnDefinition = "jsonb")
    private List<ScheduledFault> scheduledFaults;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "summary_metrics", columnDefinition = "jsonb")
    private SummaryMetrics summaryMetrics;

    @Column(name = "failure_reason", columnDefinition = "TEXT")
    private String failureReason;

    @Column(name = "completion_event_id", unique = true)
    private UUID completionEventId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "finished_at")
    private Instant finishedAt;

    protected SimulationRunEntity() {
    }

    /**
     * Cria uma entidade JPA a partir do agregado de domínio {@link SimulationRun}.
     */
    public static SimulationRunEntity fromDomain(SimulationRun run) {
        SimulationRunEntity entity = new SimulationRunEntity();
        entity.id = run.getId();
        entity.presetId = run.getPresetId();
        entity.tankId = run.getTankId();
        entity.name = run.getName();
        entity.status = run.getStatus();
        entity.speedMultiplier = run.getSpeedMultiplier();
        entity.totalSimulatedMinutes = run.getTotalSimulatedMinutes();
        entity.configSnapshot = run.getConfigSnapshot();
        entity.scheduledFaults = run.getConfigSnapshot().scheduledFaults();
        entity.summaryMetrics = run.getSummaryMetrics();
        entity.failureReason = run.getFailureReason();
        entity.completionEventId = run.getCompletionEventId();
        entity.createdAt = run.getCreatedAt();
        entity.startedAt = run.getStartedAt();
        entity.finishedAt = run.getFinishedAt();
        return entity;
    }

    /**
     * Converte esta entidade JPA para o agregado de domínio {@link SimulationRun}.
     */
    public SimulationRun toDomain() {
        return new SimulationRun(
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
                name
        );
    }
}
