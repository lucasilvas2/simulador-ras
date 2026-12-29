package com.ras.simulator.core.infrastructure.messaging;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Teste de integração da topologia RabbitMQ e da publicação de comandos pelo {@link RabbitCommandPublisher}.
 */
@SpringBootTest
@Testcontainers
class RabbitCommandPublisherIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    @ServiceConnection
    static RabbitMQContainer rabbitmq = new RabbitMQContainer("rabbitmq:3-management-alpine");

    private static final String TEST_START_QUEUE = "test.commands.start";
    private static final String TEST_CONTROL_QUEUE = "test.commands.control";
    private static final String TEST_INTERVENE_QUEUE = "test.commands.intervene";

    @Autowired
    AmqpAdmin amqpAdmin;

    @Autowired
    RabbitTemplate rabbitTemplate;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    CommandPublisher commandPublisher;

    @BeforeEach
    void setUpCommandQueues() {
        TopicExchange eventsExchange = new TopicExchange(RabbitTopologyConfig.EVENTS_EXCHANGE, true, false);
        declareAndBindTestQueue(TEST_START_QUEUE, eventsExchange, RabbitTopologyConfig.ROUTING_KEY_COMMAND_START);
        declareAndBindTestQueue(TEST_CONTROL_QUEUE, eventsExchange, RabbitTopologyConfig.ROUTING_KEY_COMMAND_CONTROL);
        declareAndBindTestQueue(TEST_INTERVENE_QUEUE, eventsExchange, RabbitTopologyConfig.ROUTING_KEY_COMMAND_INTERVENE);
    }

    private void declareAndBindTestQueue(String queueName, TopicExchange exchange, String routingKey) {
        Queue queue = new Queue(queueName, false, false, true);
        amqpAdmin.declareQueue(queue);
        amqpAdmin.declareBinding(BindingBuilder.bind(queue).to(exchange).with(routingKey));
        amqpAdmin.purgeQueue(queueName, false);
    }

    @Test
    void declaresAllConsumerQueuesAndDeadLetterQueuesOnStartup() {
        List<String> expectedQueues = List.of(
                RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS,
                RabbitTopologyConfig.QUEUE_TELEMETRY_TICKS_DLQ,
                RabbitTopologyConfig.QUEUE_ALERTS_TRIGGERED,
                RabbitTopologyConfig.QUEUE_ALERTS_TRIGGERED_DLQ,
                RabbitTopologyConfig.QUEUE_EVENTS_APPLIED,
                RabbitTopologyConfig.QUEUE_EVENTS_APPLIED_DLQ,
                RabbitTopologyConfig.QUEUE_RUNS_COMPLETED,
                RabbitTopologyConfig.QUEUE_RUNS_COMPLETED_DLQ
        );

        for (String queueName : expectedQueues) {
            assertThat(amqpAdmin.getQueueInfo(queueName))
                    .as("Fila %s deve estar declarada no broker", queueName)
                    .isNotNull();
        }
    }

    @Test
    void publishesStartCommandMatchingServiceContract() throws Exception {
        UUID tankId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID runId = UUID.randomUUID();
        UUID faultId = UUID.randomUUID();

        Tank tank = new Tank(tankId, "Tanque Experimental 10 m³", 10.0, 13.33, 100.0, 1.0, 13.33, 0.1889);
        BatchConfig batch = new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
        ScheduledFault fault = new ScheduledFault(faultId, "AERATION_OFF", 120, 60, Map.of());
        RunConfig config = new RunConfig(batch, 720, 1, List.of(fault));
        SimulationRun run = SimulationRun.createPending(runId, "POWER_OUTAGE", tankId, config, Instant.now());

        commandPublisher.publishStart(run, tank);

        Message message = rabbitTemplate.receive(TEST_START_QUEUE, 5000);
        assertThat(message).isNotNull();

        JsonNode json = objectMapper.readTree(message.getBody());
        assertThat(UUID.fromString(json.get("eventId").asText())).isNotNull();
        assertThat(json.get("runId").asText()).isEqualTo(runId.toString());
        assertThat(Instant.parse(json.get("occurredAt").asText())).isNotNull();
        assertThat(json.get("schemaVersion").asText()).isEqualTo("1.0");

        assertThat(json.get("tank").get("volumeM3").asDouble()).isEqualTo(10.0);
        assertThat(json.get("tank").get("totalSystemVolumeM3").asDouble()).isEqualTo(13.33);
        assertThat(json.get("tank").get("maxDensityKgM3").asDouble()).isEqualTo(100.0);
        assertThat(json.get("tank").get("aerationCapacity").asDouble()).isEqualTo(1.0);
        assertThat(json.get("tank").get("recirculationFlowM3h").asDouble()).isEqualTo(13.33);
        assertThat(json.get("tank").get("freshWaterFlowM3h").asDouble()).isEqualTo(0.1889);

        assertThat(json.get("batch").get("fishCount").asInt()).isEqualTo(1000);
        assertThat(json.get("batch").get("initialAvgWeightGrams").asDouble()).isEqualTo(600.0);
        assertThat(json.get("batch").get("waterTempCelsius").asDouble()).isEqualTo(27.0);
        assertThat(json.get("batch").get("ph").asDouble()).isEqualTo(7.2);
        assertThat(json.get("batch").get("alkalinityMgLCaCO3").asDouble()).isEqualTo(90.0);
        assertThat(json.get("batch").get("dailyFeedRatePercent").asDouble()).isEqualTo(3.0);
        assertThat(json.get("batch").get("feedMealsPerDay").asInt()).isEqualTo(4);
        assertThat(json.get("batch").get("proteinPercent").asDouble()).isEqualTo(28.0);

        assertThat(json.get("simulation").get("durationSimulatedMinutes").asInt()).isEqualTo(720);
        assertThat(json.get("simulation").get("initialSpeedMultiplier").asInt()).isEqualTo(1);

        assertThat(json.get("scheduledFaults")).hasSize(1);
        JsonNode faultNode = json.get("scheduledFaults").get(0);
        assertThat(faultNode.get("faultEventId").asText()).isEqualTo(faultId.toString());
        assertThat(faultNode.get("type").asText()).isEqualTo("AERATION_OFF");
        assertThat(faultNode.get("startMinute").asInt()).isEqualTo(120);
        assertThat(faultNode.get("durationMinutes").asInt()).isEqualTo(60);
    }

    @Test
    void publishesControlCommandMatchingServiceContract() throws Exception {
        UUID runId = UUID.randomUUID();

        commandPublisher.publishControl(runId, "SET_SPEED", 5);

        Message message = rabbitTemplate.receive(TEST_CONTROL_QUEUE, 5000);
        assertThat(message).isNotNull();

        JsonNode json = objectMapper.readTree(message.getBody());
        assertThat(UUID.fromString(json.get("eventId").asText())).isNotNull();
        assertThat(json.get("runId").asText()).isEqualTo(runId.toString());
        assertThat(Instant.parse(json.get("occurredAt").asText())).isNotNull();
        assertThat(json.get("schemaVersion").asText()).isEqualTo("1.0");
        assertThat(json.get("action").asText()).isEqualTo("SET_SPEED");
        assertThat(json.get("speedMultiplier").asInt()).isEqualTo(5);
    }

    @Test
    void publishesInterveneCommandMatchingServiceContract() throws Exception {
        UUID runId = UUID.randomUUID();

        commandPublisher.publishIntervene(
                runId,
                "INJECT",
                "OVERFEEDING",
                null,
                Map.of("extraFeedKg", 12.5)
        );

        Message message = rabbitTemplate.receive(TEST_INTERVENE_QUEUE, 5000);
        assertThat(message).isNotNull();

        JsonNode json = objectMapper.readTree(message.getBody());
        assertThat(UUID.fromString(json.get("eventId").asText())).isNotNull();
        assertThat(json.get("runId").asText()).isEqualTo(runId.toString());
        assertThat(Instant.parse(json.get("occurredAt").asText())).isNotNull();
        assertThat(json.get("schemaVersion").asText()).isEqualTo("1.0");
        assertThat(json.get("action").asText()).isEqualTo("INJECT");
        assertThat(json.get("eventType").asText()).isEqualTo("OVERFEEDING");
        assertThat(json.get("targetEventId").isNull()).isTrue();
        assertThat(json.get("params").get("extraFeedKg").asDouble()).isEqualTo(12.5);
    }

    @Test
    void publishesInterveneCommandWithNullParamValues() throws Exception {
        UUID runId = UUID.randomUUID();
        Map<String, Object> paramsWithNull = java.util.Collections.singletonMap("durationMinutes", null);

        commandPublisher.publishIntervene(
                runId,
                "INJECT",
                "AERATION_OFF",
                null,
                paramsWithNull
        );

        Message message = rabbitTemplate.receive(TEST_INTERVENE_QUEUE, 5000);
        assertThat(message).isNotNull();

        JsonNode json = objectMapper.readTree(message.getBody());
        assertThat(json.get("action").asText()).isEqualTo("INJECT");
        assertThat(json.get("eventType").asText()).isEqualTo("AERATION_OFF");
        assertThat(json.get("params").has("durationMinutes")).isTrue();
        assertThat(json.get("params").get("durationMinutes").isNull()).isTrue();
    }
}
