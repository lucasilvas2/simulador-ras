package com.ras.simulator.core.domain.model;

import java.util.UUID;

/**
 * Instantâneo de qualidade da água e estado biológico em um único minuto simulado.
 */
public record TelemetryPoint(
        UUID runId,
        int simulatedMinute,
        double odMgL,
        double odSatPct,
        double tempC,
        double ph,
        double tanMgL,
        double nh3MgL,
        double no2MgL,
        double co2MgL,
        double alkalinityMgLCaCO3,
        int livingFishCount,
        double avgWeightGrams,
        double biomassKg,
        double survivalPct,
        double fcr,
        double cumulativeFeedKg
) {
}
