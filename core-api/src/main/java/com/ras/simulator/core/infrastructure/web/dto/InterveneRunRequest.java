package com.ras.simulator.core.infrastructure.web.dto;

import java.util.Map;
import java.util.UUID;

/**
 * DTO de requisição HTTP para aplicação de intervenções em tempo real em uma execução ativa.
 */
public record InterveneRunRequest(
        String action,
        String eventType,
        UUID targetEventId,
        Map<String, Object> params
) {
}
