package com.ras.simulator.core.infrastructure.persistence.adapter;

import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.port.PresetRepository;
import com.ras.simulator.core.infrastructure.persistence.entity.SimulationPresetEntity;
import com.ras.simulator.core.infrastructure.persistence.jpa.SpringPresetJpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * Adaptador JPA que implementa a porta de domínio {@link PresetRepository}.
 */
@Repository
public class JpaPresetRepositoryAdapter implements PresetRepository {

    private final SpringPresetJpaRepository jpaRepository;

    public JpaPresetRepositoryAdapter(SpringPresetJpaRepository jpaRepository) {
        this.jpaRepository = Objects.requireNonNull(jpaRepository, "jpaRepository must not be null");
    }

    @Override
    public List<SimulationPreset> findAll() {
        return jpaRepository.findAll().stream()
                .map(SimulationPresetEntity::toDomain)
                .toList();
    }

    @Override
    public Optional<SimulationPreset> findById(String id) {
        return jpaRepository.findById(id).map(SimulationPresetEntity::toDomain);
    }
}
