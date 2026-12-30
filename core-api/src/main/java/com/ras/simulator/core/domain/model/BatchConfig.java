package com.ras.simulator.core.domain.model;

import java.util.List;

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
        double proteinPercent,
        List<Integer> mealMinutesOfDay
) {
    /**
     * Construtor retrocompatível para configurações sem horários customizados de alimentação.
     */
    public BatchConfig(
            int fishCount,
            double initialAvgWeightGrams,
            double waterTempCelsius,
            double ph,
            double alkalinityMgLCaCO3,
            double dailyFeedRatePercent,
            int feedMealsPerDay,
            double proteinPercent
    ) {
        this(
                fishCount,
                initialAvgWeightGrams,
                waterTempCelsius,
                ph,
                alkalinityMgLCaCO3,
                dailyFeedRatePercent,
                feedMealsPerDay,
                proteinPercent,
                null
        );
    }
}
