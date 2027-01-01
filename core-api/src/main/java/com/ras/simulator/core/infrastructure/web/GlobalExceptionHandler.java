package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.domain.exception.BrokerUnavailableException;
import com.ras.simulator.core.domain.exception.ConflictException;
import com.ras.simulator.core.domain.exception.NotFoundException;
import com.ras.simulator.core.domain.exception.ValidationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.net.URI;
import java.util.stream.Collectors;

/**
 * Tratador global de exceções HTTP padronizado no formato RFC 7807 ({@link ProblemDetail}).
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ValidationException.class)
    public ProblemDetail handleValidation(ValidationException ex) {
        return buildProblem(HttpStatus.BAD_REQUEST, "Requisição inválida", ex.getMessage(), "validation-error");
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleMethodArgumentNotValid(MethodArgumentNotValidException ex) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(this::formatFieldError)
                .collect(Collectors.joining("; "));
        if (detail.isBlank()) {
            detail = "Dados da requisição inválidos.";
        }
        return buildProblem(HttpStatus.BAD_REQUEST, "Requisição inválida", detail, "validation-error");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail handleIllegalArgument(IllegalArgumentException ex) {
        log.warn("Requisição rejeitada por argumento inválido: {}", ex.getMessage());
        return buildProblem(HttpStatus.BAD_REQUEST, "Requisição inválida", "Parâmetro da requisição inválido.", "validation-error");
    }

    @ExceptionHandler(NotFoundException.class)
    public ProblemDetail handleNotFound(NotFoundException ex) {
        return buildProblem(HttpStatus.NOT_FOUND, "Recurso não encontrado", ex.getMessage(), "not-found");
    }

    @ExceptionHandler(ConflictException.class)
    public ProblemDetail handleConflict(ConflictException ex) {
        return buildProblem(HttpStatus.CONFLICT, "Conflito de estado", ex.getMessage(), "conflict");
    }

    @ExceptionHandler(BrokerUnavailableException.class)
    public ProblemDetail handleBrokerUnavailable(BrokerUnavailableException ex) {
        return buildProblem(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Serviço de mensageria indisponível",
                ex.getMessage(),
                "broker-unavailable"
        );
    }

    private ProblemDetail buildProblem(HttpStatus status, String title, String detail, String errorSlug) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setType(URI.create("https://ras-simulator.local/errors/" + errorSlug));
        return problem;
    }

    private String formatFieldError(FieldError error) {
        return error.getField() + ": " + error.getDefaultMessage();
    }
}
