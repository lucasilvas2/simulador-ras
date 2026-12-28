package com.ras.simulator.core.domain.model;

import com.ras.simulator.core.domain.exception.ConflictException;

import java.util.Objects;

/**
 * Comparação lado a lado entre duas execuções de simulação concluídas (runB em relação a runA).
 */
public record RunComparison(
        SimulationRun runA,
        SimulationRun runB,
        ComparisonDeltas deltas
) {
    public record ComparisonDeltas(
            double minOdMgL,
            double finalSurvivalPct,
            double finalFcr,
            double maxCo2MgL,
            double maxNh3MgL
    ) {
    }

    /**
     * Calcula os deltas comparativos (runB - runA) quando ambas as execuções possuem métricas resumidas.
     */
    public static RunComparison between(SimulationRun runA, SimulationRun runB) {
        Objects.requireNonNull(runA, "runA must not be null");
        Objects.requireNonNull(runB, "runB must not be null");

        SummaryMetrics metricsA = runA.getSummaryMetrics();
        SummaryMetrics metricsB = runB.getSummaryMetrics();
        if (metricsA == null || metricsB == null) {
            throw new ConflictException("Both runs must have summaryMetrics before comparison");
        }

        ComparisonDeltas deltas = new ComparisonDeltas(
                metricsB.minOdMgL() - metricsA.minOdMgL(),
                metricsB.finalSurvivalPct() - metricsA.finalSurvivalPct(),
                metricsB.finalFcr() - metricsA.finalFcr(),
                metricsB.maxCo2MgL() - metricsA.maxCo2MgL(),
                metricsB.maxNh3MgL() - metricsA.maxNh3MgL()
        );
        return new RunComparison(runA, runB, deltas);
    }
}
