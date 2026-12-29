package com.ras.simulator.core.infrastructure.persistence.entity;

import com.ras.simulator.core.domain.model.Tank;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

/**
 * Entidade JPA correspondente à tabela {@code tanks}.
 */
@Entity
@Table(name = "tanks")
public class TankEntity {

    @Id
    private UUID id;

    @Column(nullable = false)
    private String name;

    @Column(name = "volume_m3", nullable = false)
    private double volumeM3;

    @Column(name = "total_system_volume_m3", nullable = false)
    private double totalSystemVolumeM3;

    @Column(name = "max_density_kg_m3", nullable = false)
    private double maxDensityKgM3;

    @Column(name = "aeration_capacity", nullable = false)
    private double aerationCapacity;

    @Column(name = "recirculation_flow_m3h", nullable = false)
    private double recirculationFlowM3h;

    @Column(name = "fresh_water_flow_m3h", nullable = false)
    private double freshWaterFlowM3h;

    protected TankEntity() {
    }

    /**
     * Converte esta entidade JPA para o modelo de domínio {@link Tank}.
     */
    public Tank toDomain() {
        return new Tank(
                id,
                name,
                volumeM3,
                totalSystemVolumeM3,
                maxDensityKgM3,
                aerationCapacity,
                recirculationFlowM3h,
                freshWaterFlowM3h
        );
    }
}
