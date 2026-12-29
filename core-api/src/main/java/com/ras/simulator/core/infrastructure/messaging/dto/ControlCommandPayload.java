package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Payload JSON do comando {@code simulation.command.control} enviado ao motor de simulação.
 */
public record ControlCommandPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        String action,
        Integer speedMultiplier
) {
}
