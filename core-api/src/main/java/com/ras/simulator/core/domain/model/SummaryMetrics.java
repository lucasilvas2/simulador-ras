package com.ras.simulator.core.domain.model;

/**
 * Métricas agregadas produzidas ao final de uma execução de simulação.
 */
public record SummaryMetrics(
        double minOdMgL,
        double maxNh3MgL,
        double maxCo2MgL,
        double maxNo2MgL,
        double finalBiomassKg,
        double finalSurvivalPct,
        double finalFcr,
        int totalAlertsCount,
        int criticalAlertsCount
) {
}
