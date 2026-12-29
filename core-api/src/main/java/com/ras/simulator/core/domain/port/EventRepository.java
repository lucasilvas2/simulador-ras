package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.RunEvent;

import java.util.List;
import java.util.UUID;

/**
 * Porta de persistência para eventos de ciclo de vida, controle, falhas e intervenções.
 */
public interface EventRepository {

    void saveIgnoreDuplicate(RunEvent event);

    List<RunEvent> findByRunIdAfterMinute(UUID runId, int afterMinute);
}
