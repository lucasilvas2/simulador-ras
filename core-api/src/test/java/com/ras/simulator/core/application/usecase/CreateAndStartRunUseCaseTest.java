package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunStatus;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.PresetRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.TankRepository;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CreateAndStartRunUseCaseTest {

    private static final UUID DEFAULT_TANK_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    private static Tank defaultTank() {
        return new Tank(DEFAULT_TANK_ID, "Tanque Experimental 10 m³", 10.0, 13.33, 100.0, 1.0, 13.33, 0.1889);
    }

    private static SimulationPreset powerOutagePreset() {
        return new SimulationPreset(
                "POWER_OUTAGE",
                "Queda de Energia",
                "Interrupção temporária da aeração",
                DEFAULT_TANK_ID,
                new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0),
                720,
                List.of(new ScheduledFault(null, "AERATION_OFF", 120, 60, Map.of()))
        );
    }

    @Test
    void resolvesPresetAndOverridesPersistsPendingAndPublishesStart() {
        InMemoryTankRepository tankRepo = new InMemoryTankRepository(List.of(defaultTank()));
        InMemoryPresetRepository presetRepo = new InMemoryPresetRepository(List.of(powerOutagePreset()));
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        CreateAndStartRunUseCase useCase = new CreateAndStartRunUseCase(
                tankRepo, presetRepo, runRepo, commandPublisher
        );

        BatchConfig overrideBatch = new BatchConfig(1200, 600.0, 28.0, 7.2, 90.0, 3.0, 4, 28.0);
        CreateAndStartRunUseCase.CreateRunCommand command = new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE",
                null,
                overrideBatch,
                480,
                5,
                null
        );

        SimulationRun created = useCase.execute(command);

        assertThat(created.getStatus()).isEqualTo(RunStatus.PENDING);
        assertThat(created.getPresetId()).isEqualTo("POWER_OUTAGE");
        assertThat(created.getTankId()).isEqualTo(DEFAULT_TANK_ID);
        assertThat(created.getSpeedMultiplier()).isEqualTo(5);
        assertThat(created.getConfigSnapshot().batch()).isEqualTo(overrideBatch);
        assertThat(created.getConfigSnapshot().durationSimulatedMinutes()).isEqualTo(480);
        assertThat(created.getConfigSnapshot().scheduledFaults()).hasSize(1);
        assertThat(created.getConfigSnapshot().scheduledFaults().getFirst().faultEventId()).isNotNull();

        assertThat(runRepo.findById(created.getId())).isPresent();
        assertThat(commandPublisher.startedRuns).containsExactly(created.getId());
    }

    @Test
    void marksRunAsFailedAndThrowsBrokerUnavailableWhenPublishStartFails() {
        InMemoryTankRepository tankRepo = new InMemoryTankRepository(List.of(defaultTank()));
        InMemoryPresetRepository presetRepo = new InMemoryPresetRepository(List.of(powerOutagePreset()));
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        FakeCommandPublisher failingPublisher = new FakeCommandPublisher();
        failingPublisher.failOnStart = true;

        CreateAndStartRunUseCase useCase = new CreateAndStartRunUseCase(
                tankRepo, presetRepo, runRepo, failingPublisher
        );

        CreateAndStartRunUseCase.CreateRunCommand command = new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null
        );

        assertThatThrownBy(() -> useCase.execute(command))
                .isInstanceOf(BrokerUnavailableException.class);

        List<SimulationRun> saved = runRepo.findAllOrderByCreatedAtDesc();
        assertThat(saved).hasSize(1);
        assertThat(saved.getFirst().getStatus()).isEqualTo(RunStatus.FAILED);
        assertThat(saved.getFirst().getFailureReason()).isNotBlank();
    }

    @Test
    void throwsNotFoundWhenPresetOrTankDoesNotExistAndValidationWhenConfigInvalid() {
        InMemoryTankRepository tankRepo = new InMemoryTankRepository(List.of(defaultTank()));
        InMemoryPresetRepository presetRepo = new InMemoryPresetRepository(List.of(powerOutagePreset()));
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        CreateAndStartRunUseCase useCase = new CreateAndStartRunUseCase(
                tankRepo, presetRepo, runRepo, commandPublisher
        );

        assertThatThrownBy(() -> useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "UNKNOWN", null, null, null, 1, null
        ))).isInstanceOf(NotFoundException.class);

        assertThatThrownBy(() -> useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                null, UUID.randomUUID(), new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of()
        ))).isInstanceOf(NotFoundException.class);

        assertThatThrownBy(() -> useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                null, DEFAULT_TANK_ID, new BatchConfig(0, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of()
        ))).isInstanceOf(ValidationException.class);
    }

    @Test
    void normalizesNameWithTrimAndConvertsBlankToNull() {
        InMemoryTankRepository tankRepo = new InMemoryTankRepository(List.of(defaultTank()));
        InMemoryPresetRepository presetRepo = new InMemoryPresetRepository(List.of(powerOutagePreset()));
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        CreateAndStartRunUseCase useCase = new CreateAndStartRunUseCase(
                tankRepo, presetRepo, runRepo, commandPublisher
        );

        SimulationRun trimmedRun = useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null, "  Teste Queda Energia  "
        ));
        assertThat(trimmedRun.getName()).isEqualTo("Teste Queda Energia");

        SimulationRun blankRun = useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null, "   "
        ));
        assertThat(blankRun.getName()).isNull();

        SimulationRun nullRun = useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null, null
        ));
        assertThat(nullRun.getName()).isNull();
    }

    @Test
    void throwsValidationExceptionWhenNameExceeds120Characters() {
        InMemoryTankRepository tankRepo = new InMemoryTankRepository(List.of(defaultTank()));
        InMemoryPresetRepository presetRepo = new InMemoryPresetRepository(List.of(powerOutagePreset()));
        InMemoryRunRepository runRepo = new InMemoryRunRepository();
        FakeCommandPublisher commandPublisher = new FakeCommandPublisher();

        CreateAndStartRunUseCase useCase = new CreateAndStartRunUseCase(
                tankRepo, presetRepo, runRepo, commandPublisher
        );

        String overLimitName = "a".repeat(121);
        assertThatThrownBy(() -> useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null, overLimitName
        ))).isInstanceOf(ValidationException.class);

        String exactLimitName = "a".repeat(120);
        SimulationRun created = useCase.execute(new CreateAndStartRunUseCase.CreateRunCommand(
                "POWER_OUTAGE", null, null, null, 1, null, "  " + exactLimitName + "  "
        ));
        assertThat(created.getName()).isEqualTo(exactLimitName);
    }

    private static final class InMemoryTankRepository implements TankRepository {
        private final Map<UUID, Tank> storage = new LinkedHashMap<>();

        InMemoryTankRepository(List<Tank> initial) {
            for (Tank tank : initial) {
                storage.put(tank.id(), tank);
            }
        }

        @Override
        public List<Tank> findAll() {
            return List.copyOf(storage.values());
        }

        @Override
        public Optional<Tank> findById(UUID id) {
            return Optional.ofNullable(storage.get(id));
        }
    }

    private static final class InMemoryPresetRepository implements PresetRepository {
        private final Map<String, SimulationPreset> storage = new LinkedHashMap<>();

        InMemoryPresetRepository(List<SimulationPreset> initial) {
            for (SimulationPreset preset : initial) {
                storage.put(preset.id(), preset);
            }
        }

        @Override
        public List<SimulationPreset> findAll() {
            return List.copyOf(storage.values());
        }

        @Override
        public Optional<SimulationPreset> findById(String id) {
            return Optional.ofNullable(storage.get(id));
        }
    }

    private static final class InMemoryRunRepository implements RunRepository {
        private final Map<UUID, SimulationRun> storage = new LinkedHashMap<>();

        @Override
        public SimulationRun save(SimulationRun run) {
            storage.put(run.getId(), run);
            return run;
        }

        @Override
        public Optional<SimulationRun> findById(UUID id) {
            return Optional.ofNullable(storage.get(id));
        }

        @Override
        public List<SimulationRun> findAllOrderByCreatedAtDesc() {
            return new ArrayList<>(storage.values());
        }

        @Override
        public List<SimulationRun> findOrderByCreatedAtDesc(RunStatus status, int limit) {
            return storage.values().stream()
                    .filter(run -> status == null || run.getStatus() == status)
                    .limit(limit)
                    .toList();
        }
    }

    private static final class FakeCommandPublisher implements CommandPublisher {
        boolean failOnStart;
        final List<UUID> startedRuns = new ArrayList<>();

        @Override
        public void publishStart(SimulationRun run, Tank tank) {
            if (failOnStart) {
                throw new RuntimeException("RabbitMQ connection refused");
            }
            startedRuns.add(run.getId());
        }

        @Override
        public void publishControl(UUID runId, String action, Integer speedMultiplier) {
        }

        @Override
        public void publishIntervene(UUID runId, String action, String eventType, UUID targetEventId, Map<String, Object> params) {
        }
    }
}
