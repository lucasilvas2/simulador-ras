package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.application.usecase.CompareRunsUseCase;
import com.ras.simulator.core.application.usecase.ControlRunUseCase;
import com.ras.simulator.core.application.usecase.CreateAndStartRunUseCase;
import com.ras.simulator.core.application.usecase.GetRunSnapshotUseCase;
import com.ras.simulator.core.application.usecase.InterveneRunUseCase;
import com.ras.simulator.core.application.usecase.ListRunsUseCase;
import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.infrastructure.sse.SseStreamRegistry;
import com.ras.simulator.core.infrastructure.web.dto.ControlRunRequest;
import com.ras.simulator.core.infrastructure.web.dto.CreateRunRequest;
import com.ras.simulator.core.infrastructure.web.dto.CreateRunResponse;
import com.ras.simulator.core.infrastructure.web.dto.InterveneRunRequest;
import com.ras.simulator.core.infrastructure.web.dto.RunCompareResponse;
import com.ras.simulator.core.infrastructure.web.dto.RunSnapshotResponse;
import com.ras.simulator.core.infrastructure.web.dto.RunSummaryResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Controlador REST e SSE para orquestração do ciclo de vida, controle, intervenção,
 * streaming em tempo real e comparação de execuções de simulação.
 */
@RestController
@RequestMapping("/api/runs")
@Tag(name = "Execuções", description = "Ciclo de vida, streaming SSE, controle, intervenção e comparação de execuções")
public class RunController {

    private final CreateAndStartRunUseCase createAndStartRunUseCase;
    private final ControlRunUseCase controlRunUseCase;
    private final InterveneRunUseCase interveneRunUseCase;
    private final GetRunSnapshotUseCase getRunSnapshotUseCase;
    private final ListRunsUseCase listRunsUseCase;
    private final CompareRunsUseCase compareRunsUseCase;
    private final SseStreamRegistry sseStreamRegistry;

    public RunController(
            CreateAndStartRunUseCase createAndStartRunUseCase,
            ControlRunUseCase controlRunUseCase,
            InterveneRunUseCase interveneRunUseCase,
            GetRunSnapshotUseCase getRunSnapshotUseCase,
            ListRunsUseCase listRunsUseCase,
            CompareRunsUseCase compareRunsUseCase,
            SseStreamRegistry sseStreamRegistry
    ) {
        this.createAndStartRunUseCase = createAndStartRunUseCase;
        this.controlRunUseCase = controlRunUseCase;
        this.interveneRunUseCase = interveneRunUseCase;
        this.getRunSnapshotUseCase = getRunSnapshotUseCase;
        this.listRunsUseCase = listRunsUseCase;
        this.compareRunsUseCase = compareRunsUseCase;
        this.sseStreamRegistry = sseStreamRegistry;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Cria e inicia uma nova execução de simulação")
    public CreateRunResponse createRun(@RequestBody CreateRunRequest request) {
        CreateAndStartRunUseCase.CreateRunCommand command = new CreateAndStartRunUseCase.CreateRunCommand(
                request.presetId(),
                request.tankId(),
                request.batch(),
                request.durationSimulatedMinutes(),
                request.initialSpeedMultiplier(),
                request.scheduledFaults(),
                request.name()
        );
        return CreateRunResponse.from(createAndStartRunUseCase.execute(command));
    }

    @GetMapping
    @Operation(summary = "Lista execuções de simulação com filtros opcionais de status e limite")
    public List<RunSummaryResponse> listRuns(
            @RequestParam(required = false) RunStatus status,
            @RequestParam(required = false) Integer limit
    ) {
        if (limit != null && (limit <= 0 || limit > 100)) {
            throw new ValidationException("limit deve estar entre 1 e 100");
        }
        Stream<SimulationRun> stream = listRunsUseCase.execute().stream();
        if (status != null) {
            stream = stream.filter(run -> run.getStatus() == status);
        }
        if (limit != null) {
            stream = stream.limit(limit);
        }
        return stream.map(RunSummaryResponse::from).toList();
    }

    @GetMapping("/compare")
    @Operation(summary = "Compara métricas finais e deltas entre duas execuções concluídas (A vs. B)")
    public RunCompareResponse compareRuns(
            @RequestParam UUID runA,
            @RequestParam UUID runB
    ) {
        return RunCompareResponse.from(compareRunsUseCase.execute(runA, runB));
    }

    @GetMapping("/{runId}")
    @Operation(summary = "Retorna o snapshot completo de uma execução (configuração, telemetria, eventos e alertas)")
    public RunSnapshotResponse getRunSnapshot(@PathVariable UUID runId) {
        return RunSnapshotResponse.from(getRunSnapshotUseCase.execute(runId));
    }

    @GetMapping(path = "/{runId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Abre stream SSE da execução com replay opcional a partir de afterMinute")
    public SseEmitter streamRun(
            @PathVariable UUID runId,
            @RequestParam(defaultValue = "-1") int afterMinute
    ) {
        return sseStreamRegistry.subscribe(runId, afterMinute);
    }

    @PostMapping("/{runId}/control")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Envia comando de controle (PAUSE, RESUME, SET_SPEED, FAST_FORWARD, STOP) para uma execução ativa")
    public void controlRun(
            @PathVariable UUID runId,
            @RequestBody ControlRunRequest request
    ) {
        controlRunUseCase.execute(runId, request.action(), request.speedMultiplier());
    }

    @PostMapping("/{runId}/intervene")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Envia intervenção operacional em tempo real para uma execução ativa")
    public void interveneRun(
            @PathVariable UUID runId,
            @RequestBody InterveneRunRequest request
    ) {
        interveneRunUseCase.execute(
                runId,
                request.action(),
                request.eventType(),
                request.targetEventId(),
                request.params()
        );
    }
}
