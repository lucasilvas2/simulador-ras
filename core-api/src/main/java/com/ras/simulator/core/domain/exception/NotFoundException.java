package com.ras.simulator.core.domain.exception;

/**
 * Lançada quando um recurso de domínio solicitado não pode ser encontrado.
 */
public class NotFoundException extends DomainException {

    public NotFoundException(String message) {
        super(message);
    }
}
