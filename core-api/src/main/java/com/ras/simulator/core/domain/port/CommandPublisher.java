package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.SimulationRun;
import com.ras.simulator.core.domain.model.Tank;

import java.util.Map;
import java.util.UUID;

/**
 * Porta de publicação de comandos assíncronos para o motor de simulação.
 */
public interface CommandPublisher {

    void publishStart(SimulationRun run, Tank tank);

    void publishControl(UUID runId, String action, Integer speedMultiplier);

    void publishIntervene(
            UUID runId,
            String action,
            String eventType,
            UUID targetEventId,
            Map<String, Object> params
    );
}
