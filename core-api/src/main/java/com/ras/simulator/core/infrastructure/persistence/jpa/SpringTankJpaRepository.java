package com.ras.simulator.core.infrastructure.persistence.jpa;

import com.ras.simulator.core.infrastructure.persistence.entity.TankEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

/**
 * Repositório Spring Data JPA para {@link TankEntity}.
 */
public interface SpringTankJpaRepository extends JpaRepository<TankEntity, UUID> {
}
