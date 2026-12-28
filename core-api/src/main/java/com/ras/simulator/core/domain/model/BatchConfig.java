package com.ras.simulator.core.domain.model;

/**
 * Configuração inicial biológica, de qualidade da água e de alimentação para um lote de simulação.
 */
public record BatchConfig(
        int fishCount,
        double initialAvgWeightGrams,
        double waterTempCelsius,
        double ph,
        double alkalinityMgLCaCO3,
        double dailyFeedRatePercent,
        int feedMealsPerDay,
        double proteinPercent
) {
}
