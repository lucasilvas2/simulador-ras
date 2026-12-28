package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Payload do evento {@code simulation.telemetry.tick} emitido em lote pelo motor de simulação.
 */
public record TelemetryTickBatchPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        Integer speedMultiplier,
        List<PointPayload> points
) {
    /**
     * Ponto individual de telemetria dentro de um lote de ticks.
     */
    public record PointPayload(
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
}
