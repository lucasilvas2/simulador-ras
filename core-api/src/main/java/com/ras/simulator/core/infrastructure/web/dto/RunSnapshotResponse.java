package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.application.usecase.GetRunSnapshotUseCase;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.SummaryMetrics;
import com.ras.simulator.core.domain.model.TelemetryPoint;

import java.util.List;

/**
 * DTO de resposta HTTP com o snapshot completo de uma execução (hidratação inicial e pós-reload).
 */
public record RunSnapshotResponse(
        RunSummaryResponse run,
        TankResponse tank,
        RunConfig config,
        List<TelemetryPoint> telemetryPoints,
        List<RunEvent> events,
        List<RunAlert> alerts,
        SummaryMetrics summaryMetrics
) {
    /**
     * Converte o resultado de {@link GetRunSnapshotUseCase.RunSnapshot} em {@link RunSnapshotResponse}.
     */
    public static RunSnapshotResponse from(GetRunSnapshotUseCase.RunSnapshot snapshot) {
        return new RunSnapshotResponse(
                RunSummaryResponse.from(snapshot.run()),
                TankResponse.from(snapshot.tank()),
                snapshot.run().getConfigSnapshot(),
                snapshot.telemetryPoints(),
                snapshot.events(),
                snapshot.alerts(),
                snapshot.run().getSummaryMetrics()
        );
    }
}
