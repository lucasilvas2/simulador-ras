package com.ras.simulator.core.infrastructure.observability;

import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.StreamPublisher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ObservableStreamPublisherTest {

    @BeforeEach
    void setUp() {
        MDC.clear();
    }

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    @Test
    void allStreamMethods_setAndRestoreRunMdc() {
        RecordingStreamPublisher delegate = new RecordingStreamPublisher();
        ObservableStreamPublisher publisher = new ObservableStreamPublisher(delegate);
        UUID runId = UUID.randomUUID();
        List<TelemetryPoint> points = List.of();
        RunAlert alert = new RunAlert(
                UUID.randomUUID(), UUID.randomUUID(), runId, 5,
                "WARNING", "LOW_O2", "o2", 4.5, 5.0, "low o2", Instant.now()
        );
        RunEvent event = new RunEvent(
                UUID.randomUUID(), UUID.randomUUID(), runId, 5,
                "INTERVENTION", "APPLY", null, "APPLIED", null, Map.of(), Instant.now()
        );

        publisher.publishTelemetry(runId, points);
        publisher.publishAlert(runId, alert);
        publisher.publishEventApplied(runId, event);
        publisher.completeRun(runId, 60);

        assertThat(delegate.observedMdcRunIds).containsExactly(
                runId.toString(),
                runId.toString(),
                runId.toString(),
                runId.toString()
        );
        assertThat(delegate.calls).containsExactly("telemetry", "alert", "event", "complete");
        assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isNull();
    }

    private static final class RecordingStreamPublisher implements StreamPublisher {
        final List<String> calls = new ArrayList<>();
        final List<String> observedMdcRunIds = new ArrayList<>();

        @Override
        public void publishTelemetry(UUID runId, List<TelemetryPoint> points) {
            calls.add("telemetry");
            observedMdcRunIds.add(MDC.get(RunMdc.RUN_ID_KEY));
        }

        @Override
        public void publishAlert(UUID runId, RunAlert alert) {
            calls.add("alert");
            observedMdcRunIds.add(MDC.get(RunMdc.RUN_ID_KEY));
        }

        @Override
        public void publishEventApplied(UUID runId, RunEvent event) {
            calls.add("event");
            observedMdcRunIds.add(MDC.get(RunMdc.RUN_ID_KEY));
        }

        @Override
        public void completeRun(UUID runId, int totalSimulatedMinutes) {
            calls.add("complete");
            observedMdcRunIds.add(MDC.get(RunMdc.RUN_ID_KEY));
        }
    }
}
