package com.ras.simulator.core.infrastructure.observability;

import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.infrastructure.messaging.RabbitCommandPublisher;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Decorator de {@link CommandPublisher} que centraliza propagação de {@link RunMdc}
 * e métricas de publicação/erro no broker.
 */
@Component
@Primary
public class ObservableCommandPublisher implements CommandPublisher {

    private final CommandPublisher delegate;
    private final Counter runsStartedCounter;
    private final Counter brokerErrorsCounter;

    @Autowired
    public ObservableCommandPublisher(
            RabbitCommandPublisher delegate,
            ObjectProvider<MeterRegistry> meterRegistryProvider
    ) {
        this((CommandPublisher) delegate, meterRegistryProvider);
    }

    ObservableCommandPublisher(
            CommandPublisher delegate,
            ObjectProvider<MeterRegistry> meterRegistryProvider
    ) {
        this.delegate = Objects.requireNonNull(delegate, "delegate must not be null");
        MeterRegistry registry = meterRegistryProvider != null ? meterRegistryProvider.getIfAvailable() : null;
        if (registry != null) {
            this.runsStartedCounter = Counter.builder("ras_core_runs_started_total")
                    .description("Total simulation runs started")
                    .register(registry);
            this.brokerErrorsCounter = Counter.builder("ras_core_broker_errors_total")
                    .description("Total RabbitMQ broker errors")
                    .register(registry);
        } else {
            this.runsStartedCounter = null;
            this.brokerErrorsCounter = null;
        }
    }

    @Override
    public void publishStart(SimulationRun run, Tank tank) {
        UUID runId = run != null ? run.getId() : null;
        executeObserved(runId, () -> {
            delegate.publishStart(run, tank);
            increment(runsStartedCounter);
        });
    }

    @Override
    public void publishControl(UUID runId, String action, Integer speedMultiplier) {
        executeObserved(runId, () -> delegate.publishControl(runId, action, speedMultiplier));
    }

    @Override
    public void publishIntervene(
            UUID runId,
            String action,
            String eventType,
            UUID targetEventId,
            Map<String, Object> params
    ) {
        executeObserved(runId, () -> delegate.publishIntervene(runId, action, eventType, targetEventId, params));
    }

    private void executeObserved(UUID runId, Runnable action) {
        try (RunMdc.Scope ignored = RunMdc.scope(runId)) {
            action.run();
        } catch (RuntimeException ex) {
            increment(brokerErrorsCounter);
            throw ex;
        }
    }

    private static void increment(Counter counter) {
        if (counter != null) {
            counter.increment();
        }
    }
}
