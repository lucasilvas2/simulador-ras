package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;

import java.util.List;
import java.util.UUID;

/**
 * DTO de requisição HTTP para criação e início de uma execução de simulação.
 */
public record CreateRunRequest(
        String presetId,
        UUID tankId,
        BatchConfig batch,
        Integer durationSimulatedMinutes,
        Integer initialSpeedMultiplier,
        List<ScheduledFault> scheduledFaults,
        String name
) {
}
