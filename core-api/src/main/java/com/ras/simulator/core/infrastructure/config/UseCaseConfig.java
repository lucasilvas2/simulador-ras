package com.ras.simulator.core.infrastructure.config;

import com.ras.simulator.core.application.usecase.CompareRunsUseCase;
import com.ras.simulator.core.application.usecase.ControlRunUseCase;
import com.ras.simulator.core.application.usecase.CreateAndStartRunUseCase;
import com.ras.simulator.core.application.usecase.GetRunSnapshotUseCase;
import com.ras.simulator.core.application.usecase.HandleEngineEventsUseCase;
import com.ras.simulator.core.application.usecase.InterveneRunUseCase;
import com.ras.simulator.core.application.usecase.ListPresetsUseCase;
import com.ras.simulator.core.application.usecase.ListRunsUseCase;
import com.ras.simulator.core.application.usecase.ListTanksUseCase;
import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.AlertRepository;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.domain.port.EventRepository;
import com.ras.simulator.core.domain.port.PresetRepository;
import com.ras.simulator.core.domain.port.RunRepository;
import com.ras.simulator.core.domain.port.StreamPublisher;
import com.ras.simulator.core.domain.port.TankRepository;
import com.ras.simulator.core.domain.port.TelemetryRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;
import java.util.UUID;

/**
 * Configuração dos casos de uso da camada de aplicação expostos como beans Spring.
 */
@Configuration
public class UseCaseConfig {

    @Bean
    public ListTanksUseCase listTanksUseCase(TankRepository tankRepository) {
        return new ListTanksUseCase(tankRepository);
    }

    @Bean
    public ListPresetsUseCase listPresetsUseCase(PresetRepository presetRepository) {
        return new ListPresetsUseCase(presetRepository);
    }

    @Bean
    public CreateAndStartRunUseCase createAndStartRunUseCase(
            TankRepository tankRepository,
            PresetRepository presetRepository,
            RunRepository runRepository,
            CommandPublisher commandPublisher
    ) {
        return new CreateAndStartRunUseCase(tankRepository, presetRepository, runRepository, commandPublisher);
    }

    @Bean
    public ControlRunUseCase controlRunUseCase(
            RunRepository runRepository,
            CommandPublisher commandPublisher
    ) {
        return new ControlRunUseCase(runRepository, commandPublisher);
    }

    @Bean
    public InterveneRunUseCase interveneRunUseCase(
            RunRepository runRepository,
            CommandPublisher commandPublisher
    ) {
        return new InterveneRunUseCase(runRepository, commandPublisher);
    }

    @Bean
    public GetRunSnapshotUseCase getRunSnapshotUseCase(
            RunRepository runRepository,
            TankRepository tankRepository,
            TelemetryRepository telemetryRepository,
            EventRepository eventRepository,
            AlertRepository alertRepository
    ) {
        return new GetRunSnapshotUseCase(
                runRepository,
                tankRepository,
                telemetryRepository,
                eventRepository,
                alertRepository
        );
    }

    @Bean
    public ListRunsUseCase listRunsUseCase(RunRepository runRepository) {
        return new ListRunsUseCase(runRepository);
    }

    @Bean
    public CompareRunsUseCase compareRunsUseCase(RunRepository runRepository) {
        return new CompareRunsUseCase(runRepository);
    }

    @Bean
    public HandleEngineEventsUseCase handleEngineEventsUseCase(
            RunRepository runRepository,
            TelemetryRepository telemetryRepository,
            AlertRepository alertRepository,
            EventRepository eventRepository,
            ObjectProvider<StreamPublisher> streamPublisherProvider
    ) {
        StreamPublisher streamPublisher = streamPublisherProvider.getIfAvailable(NoOpStreamPublisher::new);
        return new HandleEngineEventsUseCase(
                runRepository,
                telemetryRepository,
                alertRepository,
                eventRepository,
                streamPublisher
        );
    }

    /**
     * Implementação no-op usada antes da disponibilização do {@code SseStreamRegistry}.
     */
    private static final class NoOpStreamPublisher implements StreamPublisher {

        @Override
        public void publishTelemetry(UUID runId, List<TelemetryPoint> points) {
            // Sem ação até que o adaptador SSE esteja registrado.
        }

        @Override
        public void publishAlert(UUID runId, RunAlert alert) {
            // Sem ação até que o adaptador SSE esteja registrado.
        }

        @Override
        public void publishEventApplied(UUID runId, RunEvent event) {
            // Sem ação até que o adaptador SSE esteja registrado.
        }

        @Override
        public void completeRun(UUID runId, int totalSimulatedMinutes) {
            // Sem ação até que o adaptador SSE esteja registrado.
        }
    }
}
