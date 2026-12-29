package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.TelemetryPoint;

import java.util.List;
import java.util.UUID;

/**
 * Porta de persistência para séries temporais de telemetria das execuções.
 */
public interface TelemetryRepository {

    void saveBatchIgnoreDuplicates(List<TelemetryPoint> points);

    List<TelemetryPoint> findByRunIdAfterMinute(UUID runId, int afterMinute);
}
