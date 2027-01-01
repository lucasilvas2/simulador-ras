package com.ras.simulator.core.infrastructure.persistence.adapter;

import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.infrastructure.persistence.entity.SimulationRunEntity;
import com.ras.simulator.core.infrastructure.persistence.jpa.SpringRunJpaRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Adaptador JPA que implementa a porta de domínio {@link RunRepository}.
 */
@Repository
public class JpaRunRepositoryAdapter implements RunRepository {

    private final SpringRunJpaRepository jpaRepository;

    public JpaRunRepositoryAdapter(SpringRunJpaRepository jpaRepository) {
        this.jpaRepository = Objects.requireNonNull(jpaRepository, "jpaRepository must not be null");
    }

    @Override
    public SimulationRun save(SimulationRun run) {
        SimulationRunEntity saved = jpaRepository.save(SimulationRunEntity.fromDomain(run));
        return saved.toDomain();
    }

    @Override
    public Optional<SimulationRun> findById(UUID id) {
        return jpaRepository.findById(id).map(SimulationRunEntity::toDomain);
    }

    @Override
    public List<SimulationRun> findAllOrderByCreatedAtDesc() {
        return jpaRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(SimulationRunEntity::toDomain)
                .toList();
    }

    @Override
    public List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit) {
        PageRequest pageable = PageRequest.of(0, limit);
        List<SimulationRunEntity> entities = status == null
                ? jpaRepository.findAllByOrderByCreatedAtDesc(pageable)
                : jpaRepository.findByStatusOrderByCreatedAtDesc(status, pageable);
        return entities.stream()
                .map(SimulationRunEntity::toDomain)
                .toList();
    }
}
