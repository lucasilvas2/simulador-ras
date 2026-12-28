package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Payload do evento {@code simulation.event.applied} emitido pelo motor de simulação.
 */
public record EventAppliedPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        int simulatedMinute,
        String kind,
        String action,
        UUID targetEventId,
        String status,
        String reason,
        Map<String, Object> details
) {
}
