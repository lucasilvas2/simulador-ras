package com.ras.simulator.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Teste de integração ponta a ponta do contexto completo da {@code core-api},
 * validando Actuator, documentação OpenAPI 3 / Swagger UI, CORS e carga inicial via Flyway.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class CoreApiSwaggerAndHealthIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    @ServiceConnection
    static RabbitMQContainer rabbitmq = new RabbitMQContainer("rabbitmq:3-management-alpine");

    @Autowired
    MockMvc mockMvc;

    @Test
    void actuatorHealthReturnsUp() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void openApiDocsExposeAllCoreApiPathsAndMetadata() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("Tanque Circular - Core API"))
                .andExpect(jsonPath("$.paths", hasKey("/api/tanks")))
                .andExpect(jsonPath("$.paths", hasKey("/api/presets")))
                .andExpect(jsonPath("$.paths", hasKey("/api/runs")))
                .andExpect(jsonPath("$.paths", hasKey("/api/runs/compare")));
    }

    @Test
    void swaggerUiIsAvailable() throws Exception {
        mockMvc.perform(get("/swagger-ui.html"))
                .andExpect(status().isFound());

        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk());
    }

    @Test
    void presetsEndpointReturnsFiveSeededPresetsAndAllowsConfiguredCorsOrigin() throws Exception {
        mockMvc.perform(get("/api/presets")
                        .header(HttpHeaders.ORIGIN, "http://localhost:5173"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173"))
                .andExpect(jsonPath("$", hasSize(5)))
                .andExpect(jsonPath("$[*].id", containsInAnyOrder(
                        "STABLE",
                        "POWER_OUTAGE",
                        "OVERSTOCKING_CARRYING_CAPACITY",
                        "OVERFEEDING",
                        "FILTER_SATURATION_OR_FAILURE"
                )));
    }

    @Test
    void corsPreflightAllowsLocalFrontendOrigins() throws Exception {
        mockMvc.perform(options("/api/runs")
                        .header(HttpHeaders.ORIGIN, "http://localhost:3000")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:3000"));
    }
}
