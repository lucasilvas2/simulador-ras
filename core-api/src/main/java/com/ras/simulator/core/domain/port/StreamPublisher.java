package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.model.TelemetryPoint;

import java.util.List;
import java.util.UUID;

/**
 * Porta de notificação em tempo real para clientes conectados ao stream da execução.
 */
public interface StreamPublisher {

    void publishTelemetry(UUID runId, List<TelemetryPoint> points);

    void publishAlert(UUID runId, RunAlert alert);

    void publishEventApplied(UUID runId, RunEvent event);

    void completeRun(UUID runId, int totalSimulatedMinutes);
}
