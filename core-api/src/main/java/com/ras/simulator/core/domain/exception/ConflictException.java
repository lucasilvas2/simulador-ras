package com.ras.simulator.core.domain.exception;

/**
 * Lançada quando uma operação entra em conflito com o estado atual de um recurso de domínio.
 */
public class ConflictException extends DomainException {

    public ConflictException(String message) {
        super(message);
    }
}
