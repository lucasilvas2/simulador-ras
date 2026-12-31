package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.application.usecase.CompareRunsUseCase;
import com.ras.simulator.core.application.usecase.ControlRunUseCase;
import com.ras.simulator.core.application.usecase.CreateAndStartRunUseCase;
import com.ras.simulator.core.application.usecase.GetRunSnapshotUseCase;
import com.ras.simulator.core.application.usecase.InterveneRunUseCase;
import com.ras.simulator.core.application.usecase.ListRunsUseCase;
import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunComparison;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.infrastructure.security.SecurityConfig;
import com.ras.simulator.core.infrastructure.sse.SseStreamRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Testes WebMvc para {@link RunController} cobrindo endpoints REST, SSE e tratamento RFC 7807.
 */
@WebMvcTest(RunController.class)
@Import(SecurityConfig.class)
class RunControllerWebTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CreateAndStartRunUseCase createAndStartRunUseCase;

    @MockitoBean
    private ControlRunUseCase controlRunUseCase;

    @MockitoBean
    private InterveneRunUseCase interveneRunUseCase;

    @MockitoBean
    private GetRunSnapshotUseCase getRunSnapshotUseCase;

    @MockitoBean
    private ListRunsUseCase listRunsUseCase;

    @MockitoBean
    private CompareRunsUseCase compareRunsUseCase;

    @MockitoBean
    private SseStreamRegistry sseStreamRegistry;

    @Test
    void shouldCreateRunAndReturn201Created() throws Exception {
        UUID runId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        SimulationRun run = SimulationRun.createPending(
                runId,
                "STABLE",
                tankId,
                sampleConfig(),
                Instant.parse("2026-12-28T12:00:00Z")
        );
        when(createAndStartRunUseCase.execute(any())).thenReturn(run);

        String body = """
                {
                  "presetId": "STABLE",
                  "tankId": "11111111-1111-1111-1111-111111111111",
                  "durationSimulatedMinutes": 720,
                  "initialSpeedMultiplier": 2,
                  "name": "Cenário Estável Manhã"
                }
                """;

        mockMvc.perform(post("/api/runs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.runId").value(runId.toString()))
                .andExpect(jsonPath("$.status").value("PENDING"));

        verify(createAndStartRunUseCase).execute(eq(new CreateAndStartRunUseCase.CreateRunCommand(
                "STABLE",
                tankId,
                null,
                720,
                2,
                null,
                "Cenário Estável Manhã"
        )));
    }

    @Test
    void shouldReturn400ProblemDetailWhenCreateRunIsInvalid() throws Exception {
        when(createAndStartRunUseCase.execute(any()))
                .thenThrow(new ValidationException("durationSimulatedMinutes deve ser maior que 0"));

        mockMvc.perform(post("/api/runs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presetId\":\"STABLE\",\"durationSimulatedMinutes\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.detail").value("durationSimulatedMinutes deve ser maior que 0"));
    }

    @Test
    void shouldReturn503ProblemDetailWhenBrokerIsUnavailableOnCreateRun() throws Exception {
        when(createAndStartRunUseCase.execute(any()))
                .thenThrow(new BrokerUnavailableException("Broker indisponível ao iniciar simulação"));

        mockMvc.perform(post("/api/runs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presetId\":\"STABLE\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.detail").value("Broker indisponível ao iniciar simulação"));
    }

    @Test
    void shouldListRunsWithOptionalStatusAndLimit() throws Exception {
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID run1Id = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        UUID run2Id = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        SimulationRun completedRun = completedRun(run1Id, "STABLE", tankId, sampleMetrics(5.2, 96.0, 1.32));
        SimulationRun pendingRun = SimulationRun.createPending(
                run2Id,
                "POWER_OUTAGE",
                tankId,
                sampleConfig(),
                Instant.parse("2026-12-28T12:05:00Z")
        );
        when(listRunsUseCase.execute()).thenReturn(List.of(pendingRun, completedRun));

        mockMvc.perform(get("/api/runs")
                        .param("status", "COMPLETED")
                        .param("limit", "1"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(run1Id.toString()))
                .andExpect(jsonPath("$[0].status").value("COMPLETED"))
                .andExpect(jsonPath("$[0].name").value("Execução Estável"));
    }

    @Test
    void shouldReturn400ProblemDetailWhenListRunsLimitExceedsMax() throws Exception {
        mockMvc.perform(get("/api/runs")
                        .param("limit", "101"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void shouldReturnRunSnapshotAnd404WhenNotFound() throws Exception {
        UUID runId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        SimulationRun run = completedRun(runId, "STABLE", tankId, sampleMetrics(5.2, 96.0, 1.32));
        Tank tank = new Tank(tankId, "Tanque Experimental 10 m³", 10.0, 13.33, 100.0, 1.0, 13.33, 0.1889);
        TelemetryPoint point = new TelemetryPoint(
                runId, 0, 6.8, 86.0, 27.0, 7.2, 0.1, 0.002, 0.01, 5.0, 90.0,
                1000, 600.0, 600.0, 100.0, 0.0, 0.0
        );
        RunEvent event = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 0, "RUN_STARTED",
                null, null, "APPLIED", null, Map.of(), Instant.parse("2026-12-28T12:00:01Z")
        );
        RunAlert alert = new RunAlert(
                UUID.randomUUID(), UUID.randomUUID(), runId, 120, "WARNING",
                "DOBelowWarningThreshold", "odMgL", 3.8, 4.0, "OD abaixo do limiar",
                Instant.parse("2026-12-28T12:01:00Z")
        );

        when(getRunSnapshotUseCase.execute(runId))
                .thenReturn(new GetRunSnapshotUseCase.RunSnapshot(run, tank, List.of(point), List.of(event), List.of(alert)));

        mockMvc.perform(get("/api/runs/{runId}", runId))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.run.id").value(runId.toString()))
                .andExpect(jsonPath("$.tank.id").value(tankId.toString()))
                .andExpect(jsonPath("$.config.durationSimulatedMinutes").value(720))
                .andExpect(jsonPath("$.telemetryPoints[0].simulatedMinute").value(0))
                .andExpect(jsonPath("$.events[0].kind").value("RUN_STARTED"))
                .andExpect(jsonPath("$.alerts[0].severity").value("WARNING"))
                .andExpect(jsonPath("$.summaryMetrics.minOdMgL").value(5.2));

        UUID missingId = UUID.fromString("99999999-9999-9999-9999-999999999999");
        when(getRunSnapshotUseCase.execute(missingId))
                .thenThrow(new NotFoundException("Execução não encontrada: " + missingId));

        mockMvc.perform(get("/api/runs/{runId}", missingId))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void shouldHandleControlRunAcceptedAndErrorStatuses() throws Exception {
        UUID runId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        doNothing().when(controlRunUseCase).execute(runId, "SET_SPEED", 5);

        mockMvc.perform(post("/api/runs/{runId}/control", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"SET_SPEED\",\"speedMultiplier\":5}"))
                .andExpect(status().isAccepted());

        doThrow(new ValidationException("action de controle inválida: INVALID"))
                .when(controlRunUseCase).execute(runId, "INVALID", null);
        mockMvc.perform(post("/api/runs/{runId}/control", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"INVALID\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400));

        doThrow(new NotFoundException("Execução não encontrada: " + runId))
                .when(controlRunUseCase).execute(runId, "PAUSE", null);
        mockMvc.perform(post("/api/runs/{runId}/control", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"PAUSE\"}"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404));

        doThrow(new ConflictException("Execução já encerrada"))
                .when(controlRunUseCase).execute(runId, "STOP", null);
        mockMvc.perform(post("/api/runs/{runId}/control", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"STOP\"}"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    void shouldHandleInterveneRunAcceptedAndErrorStatuses() throws Exception {
        UUID runId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        doNothing().when(interveneRunUseCase).execute(eq(runId), eq("RESTORE_AERATION"), eq(null), eq(null), any());

        mockMvc.perform(post("/api/runs/{runId}/intervene", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"RESTORE_AERATION\"}"))
                .andExpect(status().isAccepted());

        doThrow(new ValidationException("targetEventId é obrigatório para CANCEL_SCHEDULED"))
                .when(interveneRunUseCase).execute(eq(runId), eq("CANCEL_SCHEDULED"), eq(null), eq(null), any());
        mockMvc.perform(post("/api/runs/{runId}/intervene", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"CANCEL_SCHEDULED\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400));

        doThrow(new NotFoundException("Execução não encontrada: " + runId))
                .when(interveneRunUseCase).execute(eq(runId), eq("ADJUST_TEMP"), eq(null), eq(null), any());
        mockMvc.perform(post("/api/runs/{runId}/intervene", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"ADJUST_TEMP\",\"params\":{\"targetTempCelsius\":26.0}}"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404));

        doThrow(new ConflictException("Execução já encerrada"))
                .when(interveneRunUseCase).execute(eq(runId), eq("INJECT"), eq("OVERFEEDING"), eq(null), any());
        mockMvc.perform(post("/api/runs/{runId}/intervene", runId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"INJECT\",\"eventType\":\"OVERFEEDING\",\"params\":{\"extraFeedKg\":10.0}}"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    void shouldCompareRunsAndReturn409WhenMetricsMissing() throws Exception {
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID runAId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        UUID runBId = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        SimulationRun runA = completedRun(runAId, "STABLE", tankId, sampleMetrics(5.5, 98.0, 1.30));
        SimulationRun runB = completedRun(runBId, "POWER_OUTAGE", tankId, sampleMetrics(1.4, 85.0, 1.65));

        when(compareRunsUseCase.execute(runAId, runBId)).thenReturn(RunComparison.between(runA, runB));

        mockMvc.perform(get("/api/runs/compare")
                        .param("runA", runAId.toString())
                        .param("runB", runBId.toString()))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.runA.id").value(runAId.toString()))
                .andExpect(jsonPath("$.runB.id").value(runBId.toString()))
                .andExpect(jsonPath("$.deltas.minOdMgL").value(-4.1))
                .andExpect(jsonPath("$.deltas.finalSurvivalPct").value(-13.0));

        when(compareRunsUseCase.execute(runBId, runAId))
                .thenThrow(new ConflictException("Both runs must have summaryMetrics before comparison"));

        mockMvc.perform(get("/api/runs/compare")
                        .param("runA", runBId.toString())
                        .param("runB", runAId.toString()))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(409));
    }

    @Test
    void shouldStreamRunWithDefaultAfterMinuteAndReturn404WhenMissing() throws Exception {
        UUID runId = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
        SseEmitter emitter = new SseEmitter(0L);
        emitter.complete();
        when(sseStreamRegistry.subscribe(runId, -1)).thenReturn(emitter);

        mockMvc.perform(get("/api/runs/{runId}/stream", runId))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_EVENT_STREAM));

        verify(sseStreamRegistry).subscribe(runId, -1);

        UUID missingId = UUID.fromString("99999999-9999-9999-9999-999999999999");
        when(sseStreamRegistry.subscribe(missingId, 10))
                .thenThrow(new NotFoundException("Simulation run not found: " + missingId));

        mockMvc.perform(get("/api/runs/{runId}/stream", missingId)
                        .param("afterMinute", "10"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(404));
    }

    private static RunConfig sampleConfig() {
        return new RunConfig(
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                1,
                List.of(new ScheduledFault(UUID.randomUUID(), "AERATION_OFF", 120, 60, Map.of()))
        );
    }

    private static SummaryMetrics sampleMetrics(double minOd, double survivalPct, double fcr) {
        return new SummaryMetrics(minOd, 0.02, 18.0, 0.25, 580.0, survivalPct, fcr, 2, 1);
    }

    private static SimulationRun completedRun(UUID id, String presetId, UUID tankId, SummaryMetrics metrics) {
        Instant created = Instant.parse("2026-12-28T12:00:00Z");
        SimulationRun run = SimulationRun.createPending(id, presetId, tankId, sampleConfig(), created, "Execução Estável");
        run.markStarted(created.plusSeconds(1));
        run.complete(RunStatus.COMPLETED, 720, metrics, null, UUID.randomUUID(), created.plusSeconds(60));
        return run;
    }
}
