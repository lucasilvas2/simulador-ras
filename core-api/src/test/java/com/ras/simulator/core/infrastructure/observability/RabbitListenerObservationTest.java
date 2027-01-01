package com.ras.simulator.core.infrastructure.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.beans.factory.ObjectProvider;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RabbitListenerObservationTest {

    record SamplePayload(UUID runId) {
    }

    @BeforeEach
    void setUp() {
        MDC.clear();
    }

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    @Test
    void observe_setsRunMdcAndIncrementsCompletionCounter() {
        SimpleMeterRegistry registry = new SimpleMeterRegistry();
        RabbitListenerObservation observation = new RabbitListenerObservation(new ObjectMapper(), providerOf(registry));
        UUID runId = UUID.randomUUID();
        Message msg = new Message(("{\"runId\":\"" + runId + "\"}").getBytes(StandardCharsets.UTF_8), new MessageProperties());

        observation.observe(msg, SamplePayload.class, SamplePayload::runId, true, payload -> {
            assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isEqualTo(runId.toString());
        });

        assertThat(MDC.get(RunMdc.RUN_ID_KEY)).isNull();
        assertThat(registry.get("ras_core_runs_completed_total").counter().count()).isEqualTo(1.0);
        assertThat(registry.get("ras_core_broker_errors_total").counter().count()).isZero();
    }

    @Test
    void observe_incrementsBrokerErrorsOnInvalidJson() {
        SimpleMeterRegistry registry = new SimpleMeterRegistry();
        RabbitListenerObservation observation = new RabbitListenerObservation(new ObjectMapper(), providerOf(registry));
        Message msg = new Message("{invalid".getBytes(StandardCharsets.UTF_8), new MessageProperties());

        assertThatThrownBy(() -> observation.observe(msg, SamplePayload.class, SamplePayload::runId, false, p -> { }))
                .isInstanceOf(AmqpRejectAndDontRequeueException.class);

        assertThat(registry.get("ras_core_broker_errors_total").counter().count()).isEqualTo(1.0);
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
}
