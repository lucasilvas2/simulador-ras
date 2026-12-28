package com.ras.simulator.core.infrastructure.persistence.entity;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.UUID;

/**
 * Entidade JPA correspondente à tabela {@code simulation_presets}.
 */
@Entity
@Table(name = "simulation_presets")
public class SimulationPresetEntity {

    @Id
    @Column(length = 100)
    private String id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "default_tank_id", nullable = false)
    private UUID defaultTankId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "batch_config", nullable = false, columnDefinition = "jsonb")
    private BatchConfig batchConfig;

    @Column(name = "duration_simulated_minutes", nullable = false)
    private int durationSimulatedMinutes;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scheduled_faults", nullable = false, columnDefinition = "jsonb")
    private List<ScheduledFault> scheduledFaults;

    protected SimulationPresetEntity() {
    }

    /**
     * Converte esta entidade JPA para o modelo de domínio {@link SimulationPreset}.
     */
    public SimulationPreset toDomain() {
        return new SimulationPreset(
                id,
                name,
                description,
                defaultTankId,
                batchConfig,
                durationSimulatedMinutes,
                scheduledFaults
        );
    }
}
