package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Porta de persistência para execuções de simulação.
 */
public interface RunRepository {

    SimulationRun save(SimulationRun run);

    Optional<SimulationRun> findById(UUID id);

    List<SimulationRun> findAllOrderByCreatedAtDesc();

    List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit);
}
