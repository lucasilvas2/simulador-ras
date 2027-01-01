package com.ras.simulator.core.infrastructure.observability;

import org.slf4j.MDC;

import java.util.Objects;
import java.util.UUID;

/**
 * Utilitário para propagação escopada de {@code runId} no {@link MDC} do SLF4J,
 * preservando e restaurando automaticamente o valor anterior ao sair do escopo.
 */
public final class RunMdc {

    public static final String RUN_ID_KEY = "runId";

    private RunMdc() {
    }

    /**
     * Abre um escopo de MDC associando {@code runId} (quando não nulo) e retorna
     * um {@link Scope} que restaura ou remove a chave {@code runId} ao ser fechado.
     */
    public static Scope scope(UUID runId) {
        String previous = MDC.get(RUN_ID_KEY);
        if (runId != null) {
            MDC.put(RUN_ID_KEY, runId.toString());
        }
        return new Scope(previous);
    }

    /**
     * Executa {@code action} com {@code runId} associado ao MDC durante a execução.
     */
    public static void withRunId(UUID runId, Runnable action) {
        Objects.requireNonNull(action, "action must not be null");
        try (Scope ignored = scope(runId)) {
            action.run();
        }
    }

    /**
     * Escopo {@link AutoCloseable} sem exceção checada para restauração do {@link MDC}.
     */
    public static final class Scope implements AutoCloseable {

        private final String previousRunId;

        private Scope(String previousRunId) {
            this.previousRunId = previousRunId;
        }

        @Override
        public void close() {
            if (previousRunId != null) {
                MDC.put(RUN_ID_KEY, previousRunId);
            } else {
                MDC.remove(RUN_ID_KEY);
            }
        }
    }
}
