package com.ras.simulator.core.infrastructure.web.dto;

import com.ras.simulator.core.domain.model.Tank;

import java.util.UUID;

/**
 * DTO de resposta HTTP para representação de um tanque RAS.
 */
public record TankResponse(
        UUID id,
        String name,
        double volumeM3,
        double totalSystemVolumeM3,
        double maxDensityKgM3,
        double aerationCapacity,
        double recirculationFlowM3h,
        double freshWaterFlowM3h
) {
    /**
     * Converte um modelo de domínio {@link Tank} em {@link TankResponse}.
     */
    public static TankResponse from(Tank tank) {
        return new TankResponse(
                tank.id(),
                tank.name(),
                tank.volumeM3(),
                tank.totalSystemVolumeM3(),
                tank.maxDensityKgM3(),
                tank.aerationCapacity(),
                tank.recirculationFlowM3h(),
                tank.freshWaterFlowM3h()
        );
    }
}
