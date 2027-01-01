package com.ras.simulator.core.infrastructure.observability;

import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.StreamPublisher;
import com.ras.simulator.core.infrastructure.sse.SseStreamRegistry;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Decorator de {@link StreamPublisher} que centraliza o escopo de {@link RunMdc}
 * nas notificações SSE em tempo real.
 */
@Component
@Primary
public class ObservableStreamPublisher implements StreamPublisher {

    private final StreamPublisher delegate;

    @Autowired
    public ObservableStreamPublisher(SseStreamRegistry delegate) {
        this((StreamPublisher) delegate);
    }

    ObservableStreamPublisher(StreamPublisher delegate) {
        this.delegate = Objects.requireNonNull(delegate, "delegate must not be null");
    }

    @Override
    public void publishTelemetry(UUID runId, List<TelemetryPoint> points) {
        RunMdc.withRunId(runId, () -> delegate.publishTelemetry(runId, points));
    }

    @Override
    public void publishAlert(UUID runId, RunAlert alert) {
        RunMdc.withRunId(runId, () -> delegate.publishAlert(runId, alert));
    }

    @Override
    public void publishEventApplied(UUID runId, RunEvent event) {
        RunMdc.withRunId(runId, () -> delegate.publishEventApplied(runId, event));
    }

    @Override
    public void completeRun(UUID runId, int totalSimulatedMinutes) {
        RunMdc.withRunId(runId, () -> delegate.completeRun(runId, totalSimulatedMinutes));
    }
}
