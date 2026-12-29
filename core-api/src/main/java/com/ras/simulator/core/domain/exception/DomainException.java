package com.ras.simulator.core.domain.exception;

/**
 * Exceção base para violações de regras de domínio.
 */
public abstract class DomainException extends RuntimeException {

    protected DomainException(String message) {
        super(message);
    }

    protected DomainException(String message, Throwable cause) {
        super(message, cause);
    }
}
