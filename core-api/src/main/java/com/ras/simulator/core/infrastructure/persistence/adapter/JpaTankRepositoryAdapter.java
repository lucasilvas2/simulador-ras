package com.ras.simulator.core.infrastructure.persistence.adapter;

import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.TankRepository;
import com.ras.simulator.core.infrastructure.persistence.entity.TankEntity;
import com.ras.simulator.core.infrastructure.persistence.jpa.SpringTankJpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Adaptador JPA que implementa a porta de domínio {@link TankRepository}.
 */
@Repository
public class JpaTankRepositoryAdapter implements TankRepository {

    private final SpringTankJpaRepository jpaRepository;

    public JpaTankRepositoryAdapter(SpringTankJpaRepository jpaRepository) {
        this.jpaRepository = Objects.requireNonNull(jpaRepository, "jpaRepository must not be null");
    }

    @Override
    public List<Tank> findAll() {
        return jpaRepository.findAll().stream()
                .map(TankEntity::toDomain)
                .toList();
    }

    @Override
    public Optional<Tank> findById(UUID id) {
        return jpaRepository.findById(id).map(TankEntity::toDomain);
    }
}
