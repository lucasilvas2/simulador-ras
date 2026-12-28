package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.AlertRepository;
import com.ras.simulator.core.domain.port.EventRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TankRepository;
import com.ras.simulator.core.domain.port.TelemetryRepository;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso para recuperar o snapshot completo de uma execução (hidratação inicial e pós-reload).
 */
public class GetRunSnapshotUseCase {

    private final RunRepository runRepository;
    private final TankRepository tankRepository;
    private final TelemetryRepository telemetryRepository;
    private final EventRepository eventRepository;
    private final AlertRepository alertRepository;

    public GetRunSnapshotUseCase(
            RunRepository runRepository,
            TankRepository tankRepository,
            TelemetryRepository telemetryRepository,
            EventRepository eventRepository,
            AlertRepository alertRepository
    ) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.tankRepository = Objects.requireNonNull(tankRepository, "tankRepository must not be null");
        this.telemetryRepository = Objects.requireNonNull(telemetryRepository, "telemetryRepository must not be null");
        this.eventRepository = Objects.requireNonNull(eventRepository, "eventRepository must not be null");
        this.alertRepository = Objects.requireNonNull(alertRepository, "alertRepository must not be null");
    }

    /**
     * Visão consolidada da execução com tanque, telemetria, eventos e alertas.
     */
    public record RunSnapshot(
            SimulationRun run,
            Tank tank,
            List<TelemetryPoint> telemetryPoints,
            List<RunEvent> events,
            List<RunAlert> alerts
    ) {
    }

    public RunSnapshot execute(UUID runId) {
        Objects.requireNonNull(runId, "runId must not be null");

        SimulationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new NotFoundException("Execução não encontrada: " + runId));

        Tank tank = tankRepository.findById(run.getTankId())
                .orElseThrow(() -> new NotFoundException("Tanque não encontrado: " + run.getTankId()));

        List<TelemetryPoint> telemetryPoints = telemetryRepository.findByRunIdAfterMinute(runId, -1);
        List<RunEvent> events = eventRepository.findByRunIdAfterMinute(runId, -1);
        List<RunAlert> alerts = alertRepository.findByRunIdAfterMinute(runId, -1);

        return new RunSnapshot(run, tank, telemetryPoints, events, alerts);
    }
}
