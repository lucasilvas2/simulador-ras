package com.ras.simulator.core.domain.model;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Falha ou distúrbio operacional agendado para ocorrer durante uma execução de simulação.
 */
public record ScheduledFault(
        UUID faultEventId,
        String type,
        int startMinute,
        Integer durationMinutes,
        Map<String, Object> params
) {
    public ScheduledFault {
        params = params == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(params));
    }
}
