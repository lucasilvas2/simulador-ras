package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.RunRepository;

import java.util.List;
import java.util.Objects;

/**
 * Caso de uso para listar execuções de simulação ordenadas da mais recente para a mais antiga.
 */
public class ListRunsUseCase {

    private final RunRepository runRepository;

    public ListRunsUseCase(RunRepository runRepository) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
    }

    public List<SimulationRun> execute() {
        return runRepository.findAllOrderByCreatedAtDesc();
    }
}
