package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Payload do evento {@code simulation.run.completed} emitido pelo motor de simulação.
 */
public record RunCompletedPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        String finalStatus,
        int totalSimulatedMinutes,
        SummaryMetricsPayload summaryMetrics,
        String failureReason
) {
    /**
     * Métricas agregadas ao final da execução.
     */
    public record SummaryMetricsPayload(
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
}
