package com.ras.simulator.core.domain.exception;

/**
 * Lançada quando o broker de mensageria está indisponível para publicar comandos de simulação.
 */
public class BrokerUnavailableException extends DomainException {

    public BrokerUnavailableException(String message) {
        super(message);
    }

    public BrokerUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
