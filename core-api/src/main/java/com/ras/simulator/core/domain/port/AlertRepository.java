package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.RunAlert;

import java.util.List;
import java.util.UUID;

/**
 * Porta de persistência para alertas disparados durante execuções de simulação.
 */
public interface AlertRepository {

    void saveIgnoreDuplicate(RunAlert alert);

    List<RunAlert> findByRunIdAfterMinute(UUID runId, int afterMinute);
}
