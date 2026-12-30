package com.ras.simulator.core.infrastructure.messaging.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Payload JSON do comando {@code simulation.command.start} enviado ao motor de simulação.
 */
public record StartCommandPayload(
        UUID eventId,
        UUID runId,
        Instant occurredAt,
        String schemaVersion,
        TankPayload tank,
        BatchPayload batch,
        SimulationPayload simulation,
        List<ScheduledFaultPayload> scheduledFaults
) {
    /**
     * Parâmetros físicos e hidráulicos do tanque no contrato de início.
     */
    public record TankPayload(
            double volumeM3,
            double totalSystemVolumeM3,
            double maxDensityKgM3,
            double aerationCapacity,
            double recirculationFlowM3h,
            double freshWaterFlowM3h
    ) {
    }

    /**
     * Parâmetros biológicos, químicos e alimentares iniciais do lote.
     */
    public record BatchPayload(
            int fishCount,
            double initialAvgWeightGrams,
            double waterTempCelsius,
            double ph,
            double alkalinityMgLCaCO3,
            double dailyFeedRatePercent,
            int feedMealsPerDay,
            double proteinPercent,
            List<Integer> mealMinutesOfDay
    ) {
        /**
         * Construtor retrocompatível para payloads sem horários customizados de alimentação.
         */
        public BatchPayload(
                int fishCount,
                double initialAvgWeightGrams,
                double waterTempCelsius,
                double ph,
                double alkalinityMgLCaCO3,
                double dailyFeedRatePercent,
                int feedMealsPerDay,
                double proteinPercent
        ) {
            this(
                    fishCount,
                    initialAvgWeightGrams,
                    waterTempCelsius,
                    ph,
                    alkalinityMgLCaCO3,
                    dailyFeedRatePercent,
                    feedMealsPerDay,
                    proteinPercent,
                    null
            );
        }
    }

    /**
     * Parâmetros de duração e velocidade inicial da execução.
     */
    public record SimulationPayload(
            int durationSimulatedMinutes,
            int initialSpeedMultiplier
    ) {
    }

    /**
     * Falha agendada resolvida e enviada no início da execução.
     */
    public record ScheduledFaultPayload(
            UUID faultEventId,
            String type,
            int startMinute,
            Integer durationMinutes,
            Map<String, Object> params
    ) {
    }
}
