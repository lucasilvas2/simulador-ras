package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.RunComparison;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.RunRepository;

import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso para comparar métricas finais entre duas execuções de simulação (A vs. B).
 */
public class CompareRunsUseCase {

    private final RunRepository runRepository;

    public CompareRunsUseCase(RunRepository runRepository) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
    }

    public RunComparison execute(UUID runAId, UUID runBId) {
        Objects.requireNonNull(runAId, "runAId must not be null");
        Objects.requireNonNull(runBId, "runBId must not be null");

        SimulationRun runA = runRepository.findById(runAId)
                .orElseThrow(() -> new NotFoundException("Execução A não encontrada: " + runAId));
        SimulationRun runB = runRepository.findById(runBId)
                .orElseThrow(() -> new NotFoundException("Execução B não encontrada: " + runBId));

        return RunComparison.between(runA, runB);
    }
}
