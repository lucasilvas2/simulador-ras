package com.ras.simulator.core.infrastructure.messaging;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.CommandPublisher;
import com.ras.simulator.core.infrastructure.messaging.dto.ControlCommandPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.InterveneCommandPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload.BatchPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload.ScheduledFaultPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload.SimulationPayload;
import com.ras.simulator.core.infrastructure.messaging.dto.StartCommandPayload.TankPayload;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Adaptador RabbitMQ para publicação de comandos assíncronos destinados ao motor de simulação.
 */
@Component
public class RabbitCommandPublisher implements CommandPublisher {

    private final ObjectProvider<RabbitTemplate> rabbitTemplateProvider;

    public RabbitCommandPublisher(ObjectProvider<RabbitTemplate> rabbitTemplateProvider) {
        this.rabbitTemplateProvider = Objects.requireNonNull(
                rabbitTemplateProvider,
                "rabbitTemplateProvider must not be null"
        );
    }

    @Override
    public void publishStart(SimulationRun run, Tank tank) {
        RunConfig config = run.getConfigSnapshot();
        BatchConfig batch = config.batch();

        List<ScheduledFaultPayload> faults = config.scheduledFaults().stream()
                .map(fault -> new ScheduledFaultPayload(
                        fault.faultEventId(),
                        fault.type(),
                        fault.startMinute(),
                        fault.durationMinutes(),
                        fault.params()
                ))
                .toList();

        StartCommandPayload payload = new StartCommandPayload(
                UUID.randomUUID(),
                run.getId(),
                Instant.now(),
                RabbitTopologyConfig.SCHEMA_VERSION,
                new TankPayload(
                        tank.volumeM3(),
                        tank.totalSystemVolumeM3(),
                        tank.maxDensityKgM3(),
                        tank.aerationCapacity(),
                        tank.recirculationFlowM3h(),
                        tank.freshWaterFlowM3h()
                ),
                new BatchPayload(
                        batch.fishCount(),
                        batch.initialAvgWeightGrams(),
                        batch.waterTempCelsius(),
                        batch.ph(),
                        batch.alkalinityMgLCaCO3(),
                        batch.dailyFeedRatePercent(),
                        batch.feedMealsPerDay(),
                        batch.proteinPercent(),
                        batch.mealMinutesOfDay()
                ),
                new SimulationPayload(
                        config.durationSimulatedMinutes(),
                        config.initialSpeedMultiplier()
                ),
                faults
        );

        send(RabbitTopologyConfig.ROUTING_KEY_COMMAND_START, payload);
    }

    @Override
    public void publishControl(UUID runId, String action, Integer speedMultiplier) {
        ControlCommandPayload payload = new ControlCommandPayload(
                UUID.randomUUID(),
                runId,
                Instant.now(),
                RabbitTopologyConfig.SCHEMA_VERSION,
                action,
                speedMultiplier
        );

        send(RabbitTopologyConfig.ROUTING_KEY_COMMAND_CONTROL, payload);
    }

    @Override
    public void publishIntervene(
            UUID runId,
            String action,
            String eventType,
            UUID targetEventId,
            Map<String, Object> params
    ) {
        InterveneCommandPayload payload = new InterveneCommandPayload(
                UUID.randomUUID(),
                runId,
                Instant.now(),
                RabbitTopologyConfig.SCHEMA_VERSION,
                action,
                eventType,
                targetEventId,
                params == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(params))
        );

        send(RabbitTopologyConfig.ROUTING_KEY_COMMAND_INTERVENE, payload);
    }

    private void send(String routingKey, Object payload) {
        RabbitTemplate rabbitTemplate = rabbitTemplateProvider.getIfAvailable();
        if (rabbitTemplate == null) {
            throw new BrokerUnavailableException("Broker RabbitMQ indisponível para publicar comando: " + routingKey);
        }
        try {
            rabbitTemplate.convertAndSend(RabbitTopologyConfig.EVENTS_EXCHANGE, routingKey, payload);
        } catch (AmqpException ex) {
            throw new BrokerUnavailableException(
                    "Falha ao publicar comando no RabbitMQ para routing key: " + routingKey,
                    ex
            );
        }
    }
}
