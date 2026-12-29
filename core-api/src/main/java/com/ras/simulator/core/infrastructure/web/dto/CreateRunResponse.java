package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;

import java.util.UUID;

/**
 * DTO de resposta HTTP retornado na criação de uma execução de simulação.
 */
public record CreateRunResponse(
        UUID runId,
        RunStatus status
) {
    /**
     * Converte um modelo de domínio {@link SimulationRun} em {@link CreateRunResponse}.
     */
    public static CreateRunResponse from(SimulationRun run) {
        return new CreateRunResponse(run.getId(), run.getStatus());
    }
}
