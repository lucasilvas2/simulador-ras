package com.ras.simulator.core.domain.exception;

/**
 * Lançada quando uma entrada ou configuração de domínio viola restrições físicas ou operacionais.
 */
public class ValidationException extends DomainException {

    public ValidationException(String message) {
        super(message);
    }
}
