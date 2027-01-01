package com.ras.simulator.core.infrastructure.observability;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.beans.factory.ObjectProvider;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ObservableCommandPublisherTest {

    @BeforeEach
    void setUp() {
        MDC.clear();
    }

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    @Test
    void publishStart_setsRunMdcAndIncrementsStartedCounter() {
        RecordingCommandPublisher delegate = new RecordingCommandPublisher();
        SimpleMeterRegistry registry = new SimpleMeterRegistry();

        ObservableCommandPublisher publisher = new ObservableCommandPublisher(delegate, providerOf(registry));
        UUID runId = UUID.randomUUID();
        Tank tank = new Tank(UUID.randomUUID(), "Tanque A", 10.0, 13.33, 100.0, 1.0, 13.33, 0.1889);
        SimulationRun run = sampleRun(runId, tank.id());

        publisher.publishStart(run, tank);

        assertThat(delegate.startCalls).isEqualTo(1);
        assertThat(delegate.lastObservedMdcRunId).isEqualTo(runId.toString());
        assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isNull();
        assertThat(registry.get("ras_core_runs_started_total").counter().count()).isEqualTo(1.0);
        assertThat(registry.get("ras_core_broker_errors_total").counter().count()).isZero();
    }

    @Test
    void publishControl_incrementsBrokerErrorsOnDelegateException() {
        RecordingCommandPublisher delegate = new RecordingCommandPublisher();
        delegate.controlException = new IllegalStateException("broker down");
        SimpleMeterRegistry registry = new SimpleMeterRegistry();

        ObservableCommandPublisher publisher = new ObservableCommandPublisher(delegate, providerOf(registry));
        UUID runId = UUID.randomUUID();

        assertThatThrownBy(() -> publisher.publishControl(runId, "PAUSE", null))
                .isInstanceOf(IllegalStateException.class);

        assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isNull();
        assertThat(registry.get("ras_core_broker_errors_total").counter().count()).isEqualTo(1.0);
    }

    @Test
    void publishIntervene_propagatesRunIdInMdc() {
        RecordingCommandPublisher delegate = new RecordingCommandPublisher();
        ObservableCommandPublisher publisher = new ObservableCommandPublisher(delegate, providerOf(null));
        UUID runId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();

        publisher.publishIntervene(runId, "MITIGATE", "AERATION", targetId, Map.of("level", 1));

        assertThat(delegate.interveneCalls).isEqualTo(1);
        assertThat(delegate.lastObservedMdcRunId).isEqualTo(runId.toString());
        assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isNull();
    }

    private static ObjectProvider<MeterRegistry> providerOf(MeterRegistry registry) {
        return new ObjectProvider<>() {
            @Override
            public MeterRegistry getObject(Object... args) {
                return registry;
            }

            @Override
            public MeterRegistry getIfAvailable() {
                return registry;
            }

            @Override
            public MeterRegistry getIfUnique() {
                return registry;
            }

            @Override
            public MeterRegistry getObject() {
                return registry;
            }
        };
    }

    private static SimulationRun sampleRun(UUID runId, UUID tankId) {
        RunConfig config = new RunConfig(
                new BatchConfig(100, 50.0, 28.0, 7.2, 90.0, 3.0, 4, 28.0),
                60,
                1,
                List.of()
        );
        return SimulationRun.createPending(
                runId,
                "Test Run",
                tankId,
                config,
                Instant.now()
        );
    }

    private static final class RecordingCommandPublisher implements CommandPublisher {
        int startCalls;
        int interveneCalls;
        String lastObservedMdcRunId;
        RuntimeException controlException;

        @Override
        public void publishStart(SimulationRun run, Tank tank) {
            startCalls++;
            lastObservedMdcRunId = MDC.get(RunMdc.RUN_ID_KEY);
        }

        @Override
        public void publishControl(UUID runId, String action, Integer speedMultiplier) {
            lastObservedMdcRunId = MDC.get(RunMdc.RUN_ID_KEY);
            if (controlException != null) {
                throw controlException;
            }
        }

        @Override
        public void publishIntervene(
                UUID runId,
                String action,
                String eventType,
                UUID targetEventId,
                Map<String, Object> params
        ) {
            interveneCalls++;
            lastObservedMdcRunId = MDC.get(RunMdc.RUN_ID_KEY);
        }
    }
}
