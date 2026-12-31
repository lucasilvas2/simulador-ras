package com.ras.simulator.core.infrastructure.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Propriedades de configuração da camada de segurança HTTP da {@code core-api}.
 */
@ConfigurationProperties(prefix = "app.security")
public record SecurityProperties(String mode, String apiKey) {

    public boolean isApiKeyMode() {
        return "api-key".equalsIgnoreCase(mode);
    }
}
