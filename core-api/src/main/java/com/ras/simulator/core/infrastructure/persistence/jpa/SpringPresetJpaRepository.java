package com.ras.simulator.core.infrastructure.persistence.jpa;

import com.ras.simulator.core.infrastructure.persistence.entity.SimulationPresetEntity;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Repositório Spring Data JPA para {@link SimulationPresetEntity}.
 */
public interface SpringPresetJpaRepository extends JpaRepository<SimulationPresetEntity, String> {
}
