package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.application.usecase.ListPresetsUseCase;
import com.ras.simulator.core.application.usecase.ListTanksUseCase;
import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.infrastructure.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Testes WebMvc para {@link TankController}, {@link PresetController} e {@link GlobalExceptionHandler}.
 */
@WebMvcTest({TankController.class, PresetController.class})
@Import(SecurityConfig.class)
class TankAndPresetControllerWebTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ListTanksUseCase listTanksUseCase;

    @MockitoBean
    private ListPresetsUseCase listPresetsUseCase;

    @Test
    void shouldListTanks() throws Exception {
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        Tank tank = new Tank(
                tankId,
                "Tanque Experimental 10 m³",
                10.0,
                13.33,
                100.0,
                1.0,
                13.33,
                0.1889
        );
        when(listTanksUseCase.execute()).thenReturn(List.of(tank));

        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$[0].id").value(tankId.toString()))
                .andExpect(jsonPath("$[0].name").value("Tanque Experimental 10 m³"))
                .andExpect(jsonPath("$[0].volumeM3").value(10.0))
                .andExpect(jsonPath("$[0].totalSystemVolumeM3").value(13.33))
                .andExpect(jsonPath("$[0].maxDensityKgM3").value(100.0))
                .andExpect(jsonPath("$[0].aerationCapacity").value(1.0))
                .andExpect(jsonPath("$[0].recirculationFlowM3h").value(13.33))
                .andExpect(jsonPath("$[0].freshWaterFlowM3h").value(0.1889));
    }

    @Test
    void shouldListPresets() throws Exception {
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID faultId = UUID.fromString("22222222-2222-2222-2222-222222222222");
        SimulationPreset preset = new SimulationPreset(
                "POWER_OUTAGE",
                "Queda de Energia",
                "Desligamento temporário da aeração por 60 minutos.",
                tankId,
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                List.of(new ScheduledFault(faultId, "AERATION_OFF", 120, 60, Map.of()))
        );
        when(listPresetsUseCase.execute()).thenReturn(List.of(preset));

        mockMvc.perform(get("/api/presets"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$[0].id").value("POWER_OUTAGE"))
                .andExpect(jsonPath("$[0].name").value("Queda de Energia"))
                .andExpect(jsonPath("$[0].description").value("Desligamento temporário da aeração por 60 minutos."))
                .andExpect(jsonPath("$[0].defaultTankId").value(tankId.toString()))
                .andExpect(jsonPath("$[0].batchConfig.fishCount").value(1000))
                .andExpect(jsonPath("$[0].batchConfig.initialAvgWeightGrams").value(600.0))
                .andExpect(jsonPath("$[0].durationSimulatedMinutes").value(720))
                .andExpect(jsonPath("$[0].scheduledFaults[0].faultEventId").value(faultId.toString()))
                .andExpect(jsonPath("$[0].scheduledFaults[0].type").value("AERATION_OFF"))
                .andExpect(jsonPath("$[0].scheduledFaults[0].startMinute").value(120))
                .andExpect(jsonPath("$[0].scheduledFaults[0].durationMinutes").value(60));
    }

    @Test
    void shouldReturnProblemDetailForDomainExceptions() throws Exception {
        when(listTanksUseCase.execute()).thenThrow(
                new ValidationException("Parâmetro inválido"),
                new NotFoundException("Tanque não encontrado"),
                new ConflictException("Execução já encerrada"),
                new BrokerUnavailableException("RabbitMQ indisponível")
        );

        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.detail").value("Parâmetro inválido"));

        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.detail").value("Tanque não encontrado"));

        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.detail").value("Execução já encerrada"));

        mockMvc.perform(get("/api/tanks"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.detail").value("RabbitMQ indisponível"));
    }
}
