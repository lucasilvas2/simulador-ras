package com.ras.simulator.core.infrastructure.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.support.converter.Jackson2JsonMessageConverter;
import org.springframework.boot.autoconfigure.amqp.RabbitTemplateCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.retry.support.RetryTemplate;

/**
 * Configuração da topologia RabbitMQ da {@code core-api}, incluindo exchanges,
 * filas consumidoras, filas de dead-letter (DLQ), serialização JSON e política de retry.
 */
@Configuration
public class RabbitTopologyConfig {

    public static final String SCHEMA_VERSION = "1.0";

    public static final String EVENTS_EXCHANGE = "ras.simulation.events";
    public static final String DLX_EXCHANGE = "ras.simulation.dlx";

    public static final String ROUTING_KEY_COMMAND_START = "simulation.command.start";
    public static final String ROUTING_KEY_COMMAND_CONTROL = "simulation.command.control";
    public static final String ROUTING_KEY_COMMAND_INTERVENE = "simulation.command.intervene";

    public static final String ROUTING_KEY_TELEMETRY_TICK = "simulation.telemetry.tick";
    public static final String ROUTING_KEY_ALERT_TRIGGERED = "simulation.alert.triggered";
    public static final String ROUTING_KEY_EVENT_APPLIED = "simulation.event.applied";
    public static final String ROUTING_KEY_RUN_COMPLETED = "simulation.run.completed";

    public static final String QUEUE_TELEMETRY_TICKS = "core.telemetry.ticks";
    public static final String QUEUE_TELEMETRY_TICKS_DLQ = "core.telemetry.ticks.dlq";

    public static final String QUEUE_ALERTS_TRIGGERED = "core.alerts.triggered";
    public static final String QUEUE_ALERTS_TRIGGERED_DLQ = "core.alerts.triggered.dlq";

    public static final String QUEUE_EVENTS_APPLIED = "core.events.applied";
    public static final String QUEUE_EVENTS_APPLIED_DLQ = "core.events.applied.dlq";

    public static final String QUEUE_RUNS_COMPLETED = "core.runs.completed";
    public static final String QUEUE_RUNS_COMPLETED_DLQ = "core.runs.completed.dlq";

    @Bean
    public TopicExchange rasSimulationEventsExchange() {
        return new TopicExchange(EVENTS_EXCHANGE, true, false);
    }

    @Bean
    public TopicExchange rasSimulationDlxExchange() {
        return new TopicExchange(DLX_EXCHANGE, true, false);
    }

    @Bean
    public Queue telemetryTicksQueue() {
        return QueueBuilder.durable(QUEUE_TELEMETRY_TICKS)
                .deadLetterExchange(DLX_EXCHANGE)
                .deadLetterRoutingKey(QUEUE_TELEMETRY_TICKS_DLQ)
                .build();
    }

    @Bean
    public Queue telemetryTicksDlq() {
        return QueueBuilder.durable(QUEUE_TELEMETRY_TICKS_DLQ).build();
    }

    @Bean
    public Binding telemetryTicksBinding(Queue telemetryTicksQueue, TopicExchange rasSimulationEventsExchange) {
        return BindingBuilder.bind(telemetryTicksQueue)
                .to(rasSimulationEventsExchange)
                .with(ROUTING_KEY_TELEMETRY_TICK);
    }

    @Bean
    public Binding telemetryTicksDlqBinding(Queue telemetryTicksDlq, TopicExchange rasSimulationDlxExchange) {
        return BindingBuilder.bind(telemetryTicksDlq)
                .to(rasSimulationDlxExchange)
                .with(QUEUE_TELEMETRY_TICKS_DLQ);
    }

    @Bean
    public Queue alertsTriggeredQueue() {
        return QueueBuilder.durable(QUEUE_ALERTS_TRIGGERED)
                .deadLetterExchange(DLX_EXCHANGE)
                .deadLetterRoutingKey(QUEUE_ALERTS_TRIGGERED_DLQ)
                .build();
    }

    @Bean
    public Queue alertsTriggeredDlq() {
        return QueueBuilder.durable(QUEUE_ALERTS_TRIGGERED_DLQ).build();
    }

    @Bean
    public Binding alertsTriggeredBinding(Queue alertsTriggeredQueue, TopicExchange rasSimulationEventsExchange) {
        return BindingBuilder.bind(alertsTriggeredQueue)
                .to(rasSimulationEventsExchange)
                .with(ROUTING_KEY_ALERT_TRIGGERED);
    }

    @Bean
    public Binding alertsTriggeredDlqBinding(Queue alertsTriggeredDlq, TopicExchange rasSimulationDlxExchange) {
        return BindingBuilder.bind(alertsTriggeredDlq)
                .to(rasSimulationDlxExchange)
                .with(QUEUE_ALERTS_TRIGGERED_DLQ);
    }

    @Bean
    public Queue eventsAppliedQueue() {
        return QueueBuilder.durable(QUEUE_EVENTS_APPLIED)
                .deadLetterExchange(DLX_EXCHANGE)
                .deadLetterRoutingKey(QUEUE_EVENTS_APPLIED_DLQ)
                .build();
    }

    @Bean
    public Queue eventsAppliedDlq() {
        return QueueBuilder.durable(QUEUE_EVENTS_APPLIED_DLQ).build();
    }

    @Bean
    public Binding eventsAppliedBinding(Queue eventsAppliedQueue, TopicExchange rasSimulationEventsExchange) {
        return BindingBuilder.bind(eventsAppliedQueue)
                .to(rasSimulationEventsExchange)
                .with(ROUTING_KEY_EVENT_APPLIED);
    }

    @Bean
    public Binding eventsAppliedDlqBinding(Queue eventsAppliedDlq, TopicExchange rasSimulationDlxExchange) {
        return BindingBuilder.bind(eventsAppliedDlq)
                .to(rasSimulationDlxExchange)
                .with(QUEUE_EVENTS_APPLIED_DLQ);
    }

    @Bean
    public Queue runsCompletedQueue() {
        return QueueBuilder.durable(QUEUE_RUNS_COMPLETED)
                .deadLetterExchange(DLX_EXCHANGE)
                .deadLetterRoutingKey(QUEUE_RUNS_COMPLETED_DLQ)
                .build();
    }

    @Bean
    public Queue runsCompletedDlq() {
        return QueueBuilder.durable(QUEUE_RUNS_COMPLETED_DLQ).build();
    }

    @Bean
    public Binding runsCompletedBinding(Queue runsCompletedQueue, TopicExchange rasSimulationEventsExchange) {
        return BindingBuilder.bind(runsCompletedQueue)
                .to(rasSimulationEventsExchange)
                .with(ROUTING_KEY_RUN_COMPLETED);
    }

    @Bean
    public Binding runsCompletedDlqBinding(Queue runsCompletedDlq, TopicExchange rasSimulationDlxExchange) {
        return BindingBuilder.bind(runsCompletedDlq)
                .to(rasSimulationDlxExchange)
                .with(QUEUE_RUNS_COMPLETED_DLQ);
    }

    @Bean
    public Jackson2JsonMessageConverter jackson2JsonMessageConverter(ObjectMapper objectMapper) {
        return new Jackson2JsonMessageConverter(objectMapper);
    }

    @Bean
    public RabbitTemplateCustomizer rabbitTemplateRetryCustomizer() {
        RetryTemplate retryTemplate = RetryTemplate.builder()
                .maxAttempts(3)
                .exponentialBackoff(100, 2.0, 1000)
                .build();
        return rabbitTemplate -> rabbitTemplate.setRetryTemplate(retryTemplate);
    }
}
