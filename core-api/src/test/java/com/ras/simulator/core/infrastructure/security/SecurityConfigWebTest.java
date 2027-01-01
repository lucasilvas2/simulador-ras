package com.ras.simulator.core.infrastructure.security;

import com.ras.simulator.core.application.usecase.ListPresetsUseCase;
import com.ras.simulator.core.application.usecase.ListTanksUseCase;
import com.ras.simulator.core.infrastructure.web.PresetController;
import com.ras.simulator.core.infrastructure.web.TankController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest({TankController.class, PresetController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
        "app.security.mode=api-key",
        "app.security.api-key=test-secret-key"
})
class SecurityConfigWebTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ListTanksUseCase listTanksUseCase;

    @MockitoBean
    private ListPresetsUseCase listPresetsUseCase;

    @Test
    void rejectsApiRequestWithoutApiKeyAndIncludesSecurityHeaders() throws Exception {
        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void rejectsApiRequestWithInvalidApiKey() throws Exception {
        mockMvc.perform(get("/api/tanks")
                        .header(ApiKeyAuthFilter.API_KEY_HEADER, "wrong-key"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void allowsApiRequestWithValidApiKey() throws Exception {
        when(listTanksUseCase.execute()).thenReturn(List.of());

        mockMvc.perform(get("/api/tanks")
                        .header(ApiKeyAuthFilter.API_KEY_HEADER, "test-secret-key"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void deniesSwaggerApiDocsInApiKeyMode() throws Exception {
        mockMvc.perform(get("/v3/api-docs/test"))
                .andExpect(status().isForbidden());
    }

    @Test
    void permitsActuatorPrometheusInApiKeyMode() throws Exception {
        int status = mockMvc.perform(get("/actuator/prometheus"))
                .andReturn()
                .getResponse()
                .getStatus();

        assertThat(status).isNotIn(401, 403);
    }
}
