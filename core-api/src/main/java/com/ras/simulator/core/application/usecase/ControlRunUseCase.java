package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.validation.RunInputValidator;

import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso para enviar comandos de controle (PAUSE, RESUME, SET_SPEED, FAST_FORWARD, STOP)
 * a uma execução ativa.
 */
public class ControlRunUseCase {

    private final RunRepository runRepository;
    private final CommandPublisher commandPublisher;

    public ControlRunUseCase(RunRepository runRepository, CommandPublisher commandPublisher) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.commandPublisher = Objects.requireNonNull(commandPublisher, "commandPublisher must not be null");
    }

    public void execute(UUID runId, String action, Integer speedMultiplier) {
        Objects.requireNonNull(runId, "runId must not be null");
        RunInputValidator.validateControl(action, speedMultiplier);

        SimulationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new NotFoundException("Execução não encontrada: " + runId));
        run.ensureNotTerminal();

        try {
            commandPublisher.publishControl(runId, action, speedMultiplier);
        } catch (RuntimeException ex) {
            throw new BrokerUnavailableException("Broker indisponível ao enviar comando de controle", ex);
        }

        if ("SET_SPEED".equals(action) || "PAUSE".equals(action) || "RESUME".equals(action)) {
            run.applyControl(action, speedMultiplier);
            runRepository.save(run);
        }
    }
}
