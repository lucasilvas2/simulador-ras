package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.RunComparison;

/**
 * DTO de resposta HTTP para comparação lado a lado entre duas execuções concluídas (A vs. B).
 */
public record RunCompareResponse(
        RunSummaryResponse runA,
        RunSummaryResponse runB,
        RunComparison.ComparisonDeltas deltas
) {
    /**
     * Converte um modelo de domínio {@link RunComparison} em {@link RunCompareResponse}.
     */
    public static RunCompareResponse from(RunComparison comparison) {
        return new RunCompareResponse(
                RunSummaryResponse.from(comparison.runA()),
                RunSummaryResponse.from(comparison.runB()),
                comparison.deltas()
        );
    }
}
