package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;
import com.ras.simulator.core.domain.model.SimulationPreset;

import java.util.List;
import java.util.UUID;

/**
 * DTO de resposta HTTP para representação de um preset canônico de simulação.
 */
public record PresetResponse(
        String id,
        String name,
        String description,
        UUID defaultTankId,
        BatchConfig batchConfig,
        int durationSimulatedMinutes,
        List<ScheduledFault> scheduledFaults
) {
    /**
     * Converte um modelo de domínio {@link SimulationPreset} em {@link PresetResponse}.
     */
    public static PresetResponse from(SimulationPreset preset) {
        return new PresetResponse(
                preset.id(),
                preset.name(),
                preset.description(),
                preset.defaultTankId(),
                preset.batchConfig(),
                preset.durationSimulatedMinutes(),
                preset.scheduledFaults()
        );
    }
}
