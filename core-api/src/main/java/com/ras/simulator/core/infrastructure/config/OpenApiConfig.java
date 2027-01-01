package com.ras.simulator.core.infrastructure.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Configuração dos metadados OpenAPI 3 / Swagger da {@code core-api}.
 */
@Configuration
public class OpenApiConfig {

    /**
     * Define as informações principais da especificação OpenAPI exibidas no Swagger UI.
     */
    @Bean
    public OpenAPI rasCoreOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Tanque Circular - Core API")
                        .version("0.1.0")
                        .description("API REST e SSE para orquestração de cenários, persistência de telemetria e comparação de execuções no Tanque Circular."));
    }
}
