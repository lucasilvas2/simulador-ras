package com.ras.simulator.core.infrastructure.observability;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import java.util.Map;
import java.util.UUID;

/**
 * Interceptor Spring MVC que extrai a variável de rota {@code runId} e a mantém
 * no {@link org.slf4j.MDC} durante o processamento da requisição HTTP.
 */
public class RunMdcInterceptor implements HandlerInterceptor {

    private static final String SCOPE_ATTRIBUTE = RunMdcInterceptor.class.getName() + ".SCOPE";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        Object uriVariablesAttr = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
        if (uriVariablesAttr instanceof Map<?, ?> uriVariables) {
            Object rawRunId = uriVariables.get(RunMdc.RUN_ID_KEY);
            if (rawRunId instanceof String runIdValue && !runIdValue.isBlank()) {
                try {
                    UUID runId = UUID.fromString(runIdValue);
                    request.setAttribute(SCOPE_ATTRIBUTE, RunMdc.scope(runId));
                } catch (IllegalArgumentException ignored) {
                    // UUID inválido será tratado normalmente pelo binding do Spring MVC.
                }
            }
        }
        return true;
    }

    @Override
    public void afterCompletion(
            HttpServletRequest request,
            HttpServletResponse response,
            Object handler,
            Exception ex
    ) {
        Object scopeAttr = request.getAttribute(SCOPE_ATTRIBUTE);
        if (scopeAttr instanceof RunMdc.Scope scope) {
            scope.close();
            request.removeAttribute(SCOPE_ATTRIBUTE);
        }
    }
}
