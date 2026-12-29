package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.validation.RunInputValidator;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso para enviar intervenções operacionais em tempo real a uma execução ativa.
 */
public class InterveneRunUseCase {

    private final RunRepository runRepository;
    private final CommandPublisher commandPublisher;

    public InterveneRunUseCase(RunRepository runRepository, CommandPublisher commandPublisher) {
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.commandPublisher = Objects.requireNonNull(commandPublisher, "commandPublisher must not be null");
    }

    public void execute(
            UUID runId,
            String action,
            String eventType,
            UUID targetEventId,
            Map<String, Object> params
    ) {
        Objects.requireNonNull(runId, "runId must not be null");
        RunInputValidator.validateIntervene(action, eventType, targetEventId, params);

        SimulationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new NotFoundException("Execução não encontrada: " + runId));
        run.ensureNotTerminal();

        try {
            commandPublisher.publishIntervene(
                    runId,
                    action,
                    eventType,
                    targetEventId,
                    params == null ? Map.of() : params
            );
        } catch (RuntimeException ex) {
            throw new BrokerUnavailableException("Broker indisponível ao enviar intervenção", ex);
        }
    }
}
