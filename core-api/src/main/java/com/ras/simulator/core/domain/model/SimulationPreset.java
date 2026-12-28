package com.ras.simulator.core.domain.model;

import java.util.List;
import java.util.UUID;

/**
 * Modelo de cenário predefinido com parâmetros base de lote e falhas agendadas opcionais.
 */
public record SimulationPreset(
        String id,
        String name,
        String description,
        UUID defaultTankId,
        BatchConfig batchConfig,
        int durationSimulatedMinutes,
        List<ScheduledFault> scheduledFaults
) {
    public SimulationPreset {
        scheduledFaults = scheduledFaults == null ? List.of() : List.copyOf(scheduledFaults);
    }
}
