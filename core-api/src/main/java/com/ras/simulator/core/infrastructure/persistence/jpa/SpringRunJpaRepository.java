package com.ras.simulator.core.infrastructure.persistence.jpa;

import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.infrastructure.persistence.entity.SimulationRunEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

/**
 * Repositório Spring Data JPA para {@link SimulationRunEntity}.
 */
public interface SpringRunJpaRepository extends JpaRepository<SimulationRunEntity, UUID> {

    List<SimulationRunEntity> findAllByOrderByCreatedAtDesc();

    List<SimulationRunEntity> findAllByOrderByCreatedAtDesc(Pageable pageable);

    List<SimulationRunEntity> findByStatusOrderByCreatedAtDesc(RunStatus status, Pageable pageable);
}
