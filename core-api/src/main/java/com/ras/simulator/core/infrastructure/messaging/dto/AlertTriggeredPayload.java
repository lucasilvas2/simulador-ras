package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Payload do evento {@code simulation.alert.triggered} emitido pelo motor de simulação.
 */
public record AlertTriggeredPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        int simulatedMinute,
        String severity,
        String alertType,
        String metric,
        double value,
        double threshold,
        String message
) {
}
