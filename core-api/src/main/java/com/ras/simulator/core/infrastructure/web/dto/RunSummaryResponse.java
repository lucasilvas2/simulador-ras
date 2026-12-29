package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;

import java.time.Instant;
import java.util.UUID;

/**
 * DTO de resposta HTTP com o resumo de uma execução de simulação para listagens e histórico.
 */
public record RunSummaryResponse(
        UUID id,
        String presetId,
        UUID tankId,
        RunStatus status,
        int speedMultiplier,
        Integer totalSimulatedMinutes,
        SummaryMetrics summaryMetrics,
        String failureReason,
        Instant createdAt,
        Instant startedAt,
        Instant finishedAt,
        String name
) {
    /**
     * Converte um modelo de domínio {@link SimulationRun} em {@link RunSummaryResponse}.
     */
    public static RunSummaryResponse from(SimulationRun run) {
        return new RunSummaryResponse(
                run.getId(),
                run.getPresetId(),
                run.getTankId(),
                run.getStatus(),
                run.getSpeedMultiplier(),
                run.getTotalSimulatedMinutes(),
                run.getSummaryMetrics(),
                run.getFailureReason(),
                run.getCreatedAt(),
                run.getStartedAt(),
                run.getFinishedAt(),
                run.getName()
        );
    }
}
