package com.ras.simulator.core.domain.model;

import java.util.UUID;

/**
 * Representa a configuração de um tanque RAS com dimensões físicas e capacidades hidráulicas.
 */
public record Tank(
        UUID id,
        String name,
        double volumeM3,
        double totalSystemVolumeM3,
        double maxDensityKgM3,
        double aerationCapacity,
        double recirculationFlowM3h,
        double freshWaterFlowM3h
) {
}
