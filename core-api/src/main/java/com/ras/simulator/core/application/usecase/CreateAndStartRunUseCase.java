package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.PresetRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TankRepository;
import com.ras.simulator.core.domain.validation.RunInputValidator;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Caso de uso para resolver preset/overrides, validar configuração, persistir execução PENDING
 * e publicar o comando de início no broker.
 */
public class CreateAndStartRunUseCase {

    private static final int MAX_NAME_LENGTH = 120;

    private final TankRepository tankRepository;
    private final PresetRepository presetRepository;
    private final RunRepository runRepository;
    private final CommandPublisher commandPublisher;

    public CreateAndStartRunUseCase(
            TankRepository tankRepository,
            PresetRepository presetRepository,
            RunRepository runRepository,
            CommandPublisher commandPublisher
    ) {
        this.tankRepository = Objects.requireNonNull(tankRepository, "tankRepository must not be null");
        this.presetRepository = Objects.requireNonNull(presetRepository, "presetRepository must not be null");
        this.runRepository = Objects.requireNonNull(runRepository, "runRepository must not be null");
        this.commandPublisher = Objects.requireNonNull(commandPublisher, "commandPublisher must not be null");
    }

    /**
     * Comando de entrada para criação e início de uma execução de simulação.
     */
    public record CreateRunCommand(
            String presetId,
            UUID tankId,
            BatchConfig batchOverride,
            Integer durationSimulatedMinutes,
            Integer initialSpeedMultiplier,
            List<ScheduledFault> scheduledFaults,
            String name
    ) {
        public CreateRunCommand(
                String presetId,
                UUID tankId,
                BatchConfig batchOverride,
                Integer durationSimulatedMinutes,
                Integer initialSpeedMultiplier,
                List<ScheduledFault> scheduledFaults
        ) {
            this(presetId, tankId, batchOverride, durationSimulatedMinutes, initialSpeedMultiplier, scheduledFaults, null);
        }
    }

    public SimulationRun execute(CreateRunCommand command) {
        Objects.requireNonNull(command, "command must not be null");

        SimulationPreset preset = resolvePreset(command.presetId());
        UUID tankId = resolveTankId(command.tankId(), preset);
        Tank tank = tankRepository.findById(tankId)
                .orElseThrow(() -> new NotFoundException("Tanque não encontrado: " + tankId));

        BatchConfig batch = command.batchOverride() != null
                ? command.batchOverride()
                : (preset != null ? preset.batchConfig() : null);

        int duration = command.durationSimulatedMinutes() != null
                ? command.durationSimulatedMinutes()
                : (preset != null ? preset.durationSimulatedMinutes() : 0);

        int speedMultiplier = command.initialSpeedMultiplier() != null
                ? command.initialSpeedMultiplier()
                : 1;

        List<ScheduledFault> rawFaults = command.scheduledFaults() != null
                ? command.scheduledFaults()
                : (preset != null ? preset.scheduledFaults() : List.of());

        List<ScheduledFault> faultsWithIds = rawFaults.stream()
                .map(CreateAndStartRunUseCase::ensureFaultEventId)
                .toList();

        RunConfig config = new RunConfig(batch, duration, speedMultiplier, faultsWithIds);
        RunInputValidator.validateRunConfig(config);
        String normalizedName = normalizeAndValidateName(command.name());

        Instant now = Instant.now();
        String normalizedPresetId = preset != null ? preset.id() : null;
        SimulationRun run = SimulationRun.createPending(
                UUID.randomUUID(), normalizedPresetId, tank.id(), config, now, normalizedName
        );
        runRepository.save(run);

        try {
            commandPublisher.publishStart(run, tank);
        } catch (RuntimeException ex) {
            run.complete(
                    RunStatus.FAILED,
                    0,
                    null,
                    "Falha ao publicar comando de início no broker: " + ex.getMessage(),
                    null,
                    Instant.now()
            );
            runRepository.save(run);
            throw new BrokerUnavailableException("Broker indisponível ao iniciar simulação", ex);
        }

        return run;
    }

    private static String normalizeAndValidateName(String rawName) {
        if (rawName == null) {
            return null;
        }
        String trimmed = rawName.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > MAX_NAME_LENGTH) {
            throw new ValidationException("name deve ter no máximo " + MAX_NAME_LENGTH + " caracteres");
        }
        return trimmed;
    }

    private SimulationPreset resolvePreset(String presetId) {
        if (presetId == null || presetId.isBlank()) {
            return null;
        }
        return presetRepository.findById(presetId)
                .orElseThrow(() -> new NotFoundException("Preset não encontrado: " + presetId));
    }

    private static UUID resolveTankId(UUID explicitTankId, SimulationPreset preset) {
        if (explicitTankId != null) {
            return explicitTankId;
        }
        if (preset != null && preset.defaultTankId() != null) {
            return preset.defaultTankId();
        }
        throw new ValidationException("tankId é obrigatório quando nenhum preset padrão é informado");
    }

    private static ScheduledFault ensureFaultEventId(ScheduledFault fault) {
        if (fault == null || fault.faultEventId() != null) {
            return fault;
        }
        return new ScheduledFault(
                UUID.randomUUID(),
                fault.type(),
                fault.startMinute(),
                fault.durationMinutes(),
                fault.params()
        );
    }
}
