package com.ras.simulator.core.domain.model;

import java.time.Instant;
import java.util.UUID;

/**
 * Alerta baseado em limiar disparado pelo motor de simulação durante uma execução.
 */
public record RunAlert(
        UUID id,
        UUID eventId,
        UUID runId,
        int simulatedMinute,
        String severity,
        String alertType,
        String metric,
        double value,
        double threshold,
        String message,
        Instant occurredAt
) {
}
