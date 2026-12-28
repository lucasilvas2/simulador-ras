package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Payload JSON do comando {@code simulation.command.intervene} enviado ao motor de simulação.
 */
public record InterveneCommandPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        String action,
        String eventType,
        UUID targetEventId,
        Map<String, Object> params
) {
}
