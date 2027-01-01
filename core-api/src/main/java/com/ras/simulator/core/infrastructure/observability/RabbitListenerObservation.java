package com.ras.simulator.core.infrastructure.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * Centraliza desserialização, retry, {@link RunMdc} e métricas para listeners RabbitMQ.
 */
@Component
public class RabbitListenerObservation {

    private final ObjectMapper objectMapper;
    private final RetryTemplate retryTemplate;
    private final Counter runsCompletedCounter;
    private final Counter brokerErrorsCounter;

    public RabbitListenerObservation(
            ObjectMapper objectMapper,
            ObjectProvider<MeterRegistry> meterRegistryProvider
    ) {
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper must not be null");
        this.retryTemplate = RetryTemplate.builder()
                .maxAttempts(3)
                .exponentialBackoff(100, 2.0, 1000)
                .notRetryOn(IllegalArgumentException.class)
                .build();
        MeterRegistry registry = meterRegistryProvider != null ? meterRegistryProvider.getIfAvailable() : null;
        if (registry != null) {
            this.runsCompletedCounter = Counter.builder("ras_core_runs_completed_total")
                    .description("Total simulation runs completed")
                    .register(registry);
            this.brokerErrorsCounter = Counter.builder("ras_core_broker_errors_total")
                    .description("Total RabbitMQ broker errors")
                    .register(registry);
        } else {
            this.runsCompletedCounter = null;
            this.brokerErrorsCounter = null;
        }
    }

    public <T> void observe(
            Message message,
            Class<T> payloadType,
            Function<T, UUID> runIdExtractor,
            boolean countCompletion,
            Consumer<T> handler
    ) {
        T payload = deserializePayload(message, payloadType);
        UUID runId = runIdExtractor.apply(payload);
        try (RunMdc.Scope ignored = RunMdc.scope(runId)) {
            executeWithRetry(() -> handler.accept(payload));
            if (countCompletion) {
                increment(runsCompletedCounter);
            }
        } catch (AmqpRejectAndDontRequeueException ex) {
            throw ex;
        } catch (IllegalArgumentException ex) {
            increment(brokerErrorsCounter);
            throw new AmqpRejectAndDontRequeueException("Payload inválido para " + payloadType.getSimpleName(), ex);
        }
    }

    private <T> T deserializePayload(Message message, Class<T> payloadType) {
        if (message == null || message.getBody() == null || message.getBody().length == 0) {
            increment(brokerErrorsCounter);
            throw new AmqpRejectAndDontRequeueException("Mensagem vazia ou nula recebida para " + payloadType.getSimpleName());
        }
        try {
            T payload = objectMapper.readValue(message.getBody(), payloadType);
            if (payload == null) {
                increment(brokerErrorsCounter);
                throw new AmqpRejectAndDontRequeueException("Payload JSON nulo para " + payloadType.getSimpleName());
            }
            return payload;
        } catch (IOException ex) {
            increment(brokerErrorsCounter);
            throw new AmqpRejectAndDontRequeueException("Falha ao desserializar JSON para " + payloadType.getSimpleName(), ex);
        }
    }

    private void executeWithRetry(Runnable action) {
        try {
            retryTemplate.execute(context -> {
                action.run();
                return null;
            });
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            increment(brokerErrorsCounter);
            throw new AmqpRejectAndDontRequeueException("Falha ao processar evento após tentativas de retry", ex);
        }
    }

    private static void increment(Counter counter) {
        if (counter != null) {
            counter.increment();
        }
    }
}
