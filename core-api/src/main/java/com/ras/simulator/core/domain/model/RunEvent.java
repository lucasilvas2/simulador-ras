package com.ras.simulator.core.domain.model;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Evento de ciclo de vida, controle, falha ou intervenção registrado para uma execução de simulação.
 */
public record RunEvent(
        UUID id,
        UUID eventId,
        UUID runId,
        int simulatedMinute,
        String kind,
        String action,
        UUID targetEventId,
        String status,
        String reason,
        Map<String, Object> details,
        Instant occurredAt
) {
    public RunEvent {
        details = details == null ? Map.of() : Map.copyOf(details);
    }
}
