package com.ras.simulator.core.infrastructure.web.dto;

/**
 * DTO de requisição HTTP para envio de comandos de controle a uma execução ativa.
 */
public record ControlRunRequest(
        String action,
        Integer speedMultiplier
) {
}
