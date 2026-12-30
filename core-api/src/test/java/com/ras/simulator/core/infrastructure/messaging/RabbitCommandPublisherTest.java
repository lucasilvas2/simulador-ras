package com.ras.simulator.core.infrastructure.messaging;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.infrastructure.messaging.dto.InterveneCommandPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload.BatchPayload;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Testes unitários para publicação de comandos em {@link RabbitCommandPublisher}.
 */
class RabbitCommandPublisherTest {

    private static final class RecordingRabbitTemplate extends RabbitTemplate {
        String lastExchange;
        String lastRoutingKey;
        Object lastPayload;

        @Override
        public void convertAndSend(String exchange, String routingKey, Object object) throws AmqpException {
            this.lastExchange = exchange;
            this.lastRoutingKey = routingKey;
            this.lastPayload = object;
        }
    }

    private static ObjectProvider<RabbitTemplate> providerOf(RabbitTemplate template) {
        return new ObjectProvider<>() {
            @Override
            public RabbitTemplate getObject(Object... args) {
                return template;
            }

            @Override
            public RabbitTemplate getIfAvailable() {
                return template;
            }

            @Override
            public RabbitTemplate getIfUnique() {
                return template;
            }

            @Override
            public RabbitTemplate getObject() {
                return template;
            }
        };
    }

    private static Tank createTank(UUID tankId) {
        return new Tank(tankId, "Tanque 10 m³", 10.0, 13.33, 100.0, 1.0, 13.33, 0.1889);
    }

    private static SimulationRun createPendingRun(UUID tankId, BatchConfig batch) {
        return SimulationRun.createPending(
                UUID.randomUUID(),
                "STABLE",
                tankId,
                new RunConfig(batch, 720, 1, List.of()),
                Instant.now()
        );
    }

    @Test
    void publishStartForwardsMealMinutesOfDayInBatchPayload() {
        RecordingRabbitTemplate rabbitTemplate = new RecordingRabbitTemplate();
        RabbitCommandPublisher publisher = new RabbitCommandPublisher(providerOf(rabbitTemplate));

        UUID tankId = UUID.randomUUID();
        Tank tank = createTank(tankId);
        BatchConfig batch = new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0, List.of(420, 660, 900, 1140));
        SimulationRun run = createPendingRun(tankId, batch);

        publisher.publishStart(run, tank);

        assertThat(rabbitTemplate.lastExchange).isEqualTo(RabbitTopologyConfig.EVENTS_EXCHANGE);
        assertThat(rabbitTemplate.lastRoutingKey).isEqualTo(RabbitTopologyConfig.ROUTING_KEY_COMMAND_START);
        assertThat(rabbitTemplate.lastPayload).isInstanceOf(StartCommandPayload.class);
        StartCommandPayload payload = (StartCommandPayload) rabbitTemplate.lastPayload;
        assertThat(payload.batch().mealMinutesOfDay()).containsExactly(420, 660, 900, 1140);
    }

    @Test
    void publishStartForwardsNullMealMinutesOfDayWhenOmittedAndBatchPayloadKeepsRetrocompatibleConstructor() {
        RecordingRabbitTemplate rabbitTemplate = new RecordingRabbitTemplate();
        RabbitCommandPublisher publisher = new RabbitCommandPublisher(providerOf(rabbitTemplate));

        UUID tankId = UUID.randomUUID();
        Tank tank = createTank(tankId);
        BatchConfig batch = new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
        SimulationRun run = createPendingRun(tankId, batch);

        publisher.publishStart(run, tank);

        assertThat(rabbitTemplate.lastExchange).isEqualTo(RabbitTopologyConfig.EVENTS_EXCHANGE);
        assertThat(rabbitTemplate.lastRoutingKey).isEqualTo(RabbitTopologyConfig.ROUTING_KEY_COMMAND_START);
        StartCommandPayload payload = (StartCommandPayload) rabbitTemplate.lastPayload;
        assertThat(payload.batch().mealMinutesOfDay()).isNull();

        BatchPayload legacyBatchPayload = new BatchPayload(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
        assertThat(legacyBatchPayload.mealMinutesOfDay()).isNull();
    }

    @Test
    void publishInterveneForwardsCancelNextMealAndSerializesPayload() throws Exception {
        RecordingRabbitTemplate rabbitTemplate = new RecordingRabbitTemplate();
        RabbitCommandPublisher publisher = new RabbitCommandPublisher(providerOf(rabbitTemplate));

        UUID runId = UUID.randomUUID();
        publisher.publishIntervene(runId, "CANCEL_NEXT_MEAL", "MEAL_FEED", null, Map.of());

        assertThat(rabbitTemplate.lastExchange).isEqualTo(RabbitTopologyConfig.EVENTS_EXCHANGE);
        assertThat(rabbitTemplate.lastRoutingKey).isEqualTo(RabbitTopologyConfig.ROUTING_KEY_COMMAND_INTERVENE);
        assertThat(rabbitTemplate.lastPayload).isInstanceOf(InterveneCommandPayload.class);

        InterveneCommandPayload intervenePayload = (InterveneCommandPayload) rabbitTemplate.lastPayload;
        assertThat(intervenePayload.runId()).isEqualTo(runId);
        assertThat(intervenePayload.action()).isEqualTo("CANCEL_NEXT_MEAL");
        assertThat(intervenePayload.eventType()).isEqualTo("MEAL_FEED");
        assertThat(intervenePayload.targetEventId()).isNull();
        assertThat(intervenePayload.params()).isEmpty();

        ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
        JsonNode interveneJson = objectMapper.readTree(objectMapper.writeValueAsString(intervenePayload));
        assertThat(interveneJson.get("runId").asText()).isEqualTo(runId.toString());
        assertThat(interveneJson.get("action").asText()).isEqualTo("CANCEL_NEXT_MEAL");
        assertThat(interveneJson.get("eventType").asText()).isEqualTo("MEAL_FEED");
        assertThat(interveneJson.get("targetEventId").isNull()).isTrue();
        assertThat(interveneJson.get("params").isObject()).isTrue();
        assertThat(interveneJson.get("params").isEmpty()).isTrue();
    }

    @Test
    void serializesStartCommandPayloadWithAndWithoutMealMinutesOfDay() throws Exception {
        RecordingRabbitTemplate rabbitTemplate = new RecordingRabbitTemplate();
        RabbitCommandPublisher publisher = new RabbitCommandPublisher(providerOf(rabbitTemplate));
        ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

        UUID tankId = UUID.randomUUID();
        Tank tank = createTank(tankId);

        BatchConfig batchWithMeals = new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0, List.of(420, 660, 900, 1140));
        publisher.publishStart(createPendingRun(tankId, batchWithMeals), tank);
        JsonNode startWithMealsJson = objectMapper.readTree(objectMapper.writeValueAsString(rabbitTemplate.lastPayload));
        JsonNode mealArray = startWithMealsJson.get("batch").get("mealMinutesOfDay");
        assertThat(mealArray.isArray()).isTrue();
        assertThat(mealArray).hasSize(4);
        assertThat(mealArray.get(0).asInt()).isEqualTo(420);
        assertThat(mealArray.get(1).asInt()).isEqualTo(660);
        assertThat(mealArray.get(2).asInt()).isEqualTo(900);
        assertThat(mealArray.get(3).asInt()).isEqualTo(1140);

        BatchConfig batchWithoutMeals = new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
        publisher.publishStart(createPendingRun(tankId, batchWithoutMeals), tank);
        JsonNode startWithoutMealsJson = objectMapper.readTree(objectMapper.writeValueAsString(rabbitTemplate.lastPayload));
        assertThat(startWithoutMealsJson.get("batch").get("mealMinutesOfDay").isNull()).isTrue();
    }
}
