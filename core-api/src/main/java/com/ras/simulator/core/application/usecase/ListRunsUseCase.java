package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.RunRepository;

import java.util.List;
import java.util.Objects;

/**
 * Caso de uso para listar execuções de simulação ordenadas da mais recente para a mais antiga.
 */
public class ListRunsUseCase {

    private static final int DEFAULT_LIMIT = 100;
    private static final int MAX_LIMIT = 100;

    private final RunRepository runRepository;

    public ListRunsUseCase(RunRepository runRepository) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
    }

    public List<SimulationRun> execute(RunStatus status, Integer limit) {
        if (limit != null && (limit <= 0 || limit > MAX_LIMIT)) {
            throw new ValidationException("limit deve estar entre 1 e 100");
        }
        int effectiveLimit = limit != null ? limit : DEFAULT_LIMIT;
        return runRepository.findOrderByCreatedAtDesc(status, effectiveLimit);
    }
}
