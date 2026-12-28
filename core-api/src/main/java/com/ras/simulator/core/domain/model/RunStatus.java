package com.ras.simulator.core.domain.model;

/**
 * Estados do ciclo de vida de uma execução de simulação.
 */
public enum RunStatus {
    PENDING,
    RUNNING,
    PAUSED,
    COMPLETED,
    STOPPED,
    FAILED;

    /**
     * Retorna true quando nenhuma outra transição de estado ou controle é permitida.
     */
    public boolean isTerminal() {
        return this == COMPLETED || this == STOPPED || this == FAILED;
    }
}
