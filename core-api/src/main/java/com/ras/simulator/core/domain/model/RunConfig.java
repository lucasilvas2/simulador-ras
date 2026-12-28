package com.ras.simulator.core.domain.model;

import java.util.List;

/**
 * Configuração explícita de execução de simulação enviada ao motor de simulação.
 */
public record RunConfig(
        BatchConfig batch,
        int durationSimulatedMinutes,
        int initialSpeedMultiplier,
        List<ScheduledFault> scheduledFaults
) {
    public RunConfig {
        scheduledFaults = scheduledFaults == null ? List.of() : List.copyOf(scheduledFaults);
    }
}
