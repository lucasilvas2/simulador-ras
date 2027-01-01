package com.ras.simulator.core.domain.validation;

import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Validador puro de domínio para configurações de execução, falhas agendadas,
 * comandos de controle e intervenções em tempo real.
 */
public final class RunInputValidator {

    public static final int MAX_DURATION_SIMULATED_MINUTES = 525_600;
    public static final int MAX_SCHEDULED_FAULTS = 100;
    public static final int MAX_FISH_COUNT = 1_000_000;

    private static final Set<Integer> ALLOWED_SPEED_MULTIPLIERS = Set.of(1, 2, 5, 10);
    private static final Set<String> ALLOWED_CONTROL_ACTIONS = Set.of(
            "PAUSE", "RESUME", "SET_SPEED", "FAST_FORWARD", "STOP"
    );
    private static final Set<String> ALLOWED_INTERVENE_ACTIONS = Set.of(
            "INJECT", "RESTORE_AERATION", "ADJUST_TEMP", "CANCEL_SCHEDULED", "CANCEL_NEXT_MEAL"
    );

    private RunInputValidator() {
    }

    /**
     * Valida os limites físicos/operacionais da configuração explícita de uma execução.
     * Não bloqueia superdensidade inicial para permitir o cenário de capacidade de suporte.
     */
    public static void validateRunConfig(RunConfig config) {
        if (config == null) {
            throw new ValidationException("configuração de execução é obrigatória");
        }
        validateBatch(config.batch());

        if (config.durationSimulatedMinutes() <= 0 || config.durationSimulatedMinutes() > MAX_DURATION_SIMULATED_MINUTES) {
            throw new ValidationException(
                    "durationSimulatedMinutes deve estar entre 1 e " + MAX_DURATION_SIMULATED_MINUTES);
        }
        if (config.scheduledFaults() != null && config.scheduledFaults().size() > MAX_SCHEDULED_FAULTS) {
            throw new ValidationException(
                    "scheduledFaults não pode exceder " + MAX_SCHEDULED_FAULTS + " itens");
        }
        if (!ALLOWED_SPEED_MULTIPLIERS.contains(config.initialSpeedMultiplier())) {
            throw new ValidationException("initialSpeedMultiplier deve ser um dos valores: 1, 2, 5 ou 10");
        }

        for (ScheduledFault fault : config.scheduledFaults()) {
            validateScheduledFault(fault);
        }
    }

    /**
     * Valida a ação e o multiplicador de velocidade de um comando de controle da execução.
     */
    public static void validateControl(String action, Integer speedMultiplier) {
        if (action == null || !ALLOWED_CONTROL_ACTIONS.contains(action)) {
            throw new ValidationException("action de controle inválida: " + action);
        }
        if ("SET_SPEED".equals(action)) {
            if (speedMultiplier == null || !ALLOWED_SPEED_MULTIPLIERS.contains(speedMultiplier)) {
                throw new ValidationException("speedMultiplier deve ser 1, 2, 5 ou 10 quando action == SET_SPEED");
            }
        }
    }

    /**
     * Valida os parâmetros de uma intervenção em tempo real durante a execução.
     */
    public static void validateIntervene(
            String action,
            String eventType,
            UUID targetEventId,
            Map<String, Object> params
    ) {
        if (action == null || !ALLOWED_INTERVENE_ACTIONS.contains(action)) {
            throw new ValidationException("action de intervenção inválida: " + action);
        }

        Map<String, Object> safeParams = params == null ? Map.of() : params;

        switch (action) {
            case "CANCEL_SCHEDULED" -> {
                if (targetEventId == null) {
                    throw new ValidationException("targetEventId é obrigatório para CANCEL_SCHEDULED");
                }
            }
            case "CANCEL_NEXT_MEAL" -> {
                if (!"MEAL_FEED".equals(eventType)) {
                    throw new ValidationException("eventType deve ser MEAL_FEED para CANCEL_NEXT_MEAL");
                }
            }
            case "ADJUST_TEMP" -> requireFiniteNumber(safeParams, "targetTempCelsius");
            case "INJECT" -> {
                if (eventType == null || eventType.isBlank()) {
                    throw new ValidationException("eventType é obrigatório para INJECT");
                }
                validateFaultParams(eventType, safeParams);
            }
            default -> {
                // RESTORE_AERATION não exige parâmetros adicionais
            }
        }
    }

    private static void validateBatch(BatchConfig batch) {
        if (batch == null) {
            throw new ValidationException("batch é obrigatório");
        }
        if (batch.fishCount() <= 0 || batch.fishCount() > MAX_FISH_COUNT) {
            throw new ValidationException("fishCount deve estar entre 1 e " + MAX_FISH_COUNT);
        }
        if (!Double.isFinite(batch.initialAvgWeightGrams()) || batch.initialAvgWeightGrams() <= 0.0) {
            throw new ValidationException("initialAvgWeightGrams deve ser maior que 0");
        }
        if (!Double.isFinite(batch.waterTempCelsius())
                || batch.waterTempCelsius() <= 0.0
                || batch.waterTempCelsius() > 45.0) {
            throw new ValidationException("waterTempCelsius deve estar no intervalo (0, 45]");
        }
        if (!Double.isFinite(batch.ph()) || batch.ph() < 4.0 || batch.ph() > 10.0) {
            throw new ValidationException("ph deve estar no intervalo [4.0, 10.0]");
        }
        if (!Double.isFinite(batch.alkalinityMgLCaCO3()) || batch.alkalinityMgLCaCO3() < 0.0) {
            throw new ValidationException("alkalinityMgLCaCO3 deve ser maior ou igual a 0");
        }
        if (!Double.isFinite(batch.dailyFeedRatePercent()) || batch.dailyFeedRatePercent() < 0.0) {
            throw new ValidationException("dailyFeedRatePercent deve ser maior ou igual a 0");
        }
        if (batch.feedMealsPerDay() < 1) {
            throw new ValidationException("feedMealsPerDay deve ser maior ou igual a 1");
        }
        if (!Double.isFinite(batch.proteinPercent())
                || batch.proteinPercent() <= 0.0
                || batch.proteinPercent() > 100.0) {
            throw new ValidationException("proteinPercent deve estar no intervalo (0, 100]");
        }
        validateMealMinutesOfDay(batch.mealMinutesOfDay());
    }

    private static void validateMealMinutesOfDay(List<Integer> mealMinutesOfDay) {
        if (mealMinutesOfDay == null || mealMinutesOfDay.isEmpty()) {
            return;
        }
        int previous = -1;
        for (Integer minute : mealMinutesOfDay) {
            if (minute == null || minute < 0 || minute > 1439) {
                throw new ValidationException("mealMinutesOfDay deve conter valores inteiros entre 0 e 1439");
            }
            if (minute <= previous) {
                throw new ValidationException("mealMinutesOfDay deve estar em ordem estritamente crescente sem duplicatas");
            }
            previous = minute;
        }
    }

    private static void validateScheduledFault(ScheduledFault fault) {
        if (fault == null) {
            throw new ValidationException("falha agendada não pode ser nula");
        }
        if (fault.type() == null || fault.type().isBlank()) {
            throw new ValidationException("type da falha agendada é obrigatório");
        }
        if (fault.startMinute() < 0) {
            throw new ValidationException("startMinute da falha agendada deve ser >= 0");
        }
        if (fault.durationMinutes() != null && fault.durationMinutes() <= 0) {
            throw new ValidationException("durationMinutes da falha agendada deve ser > 0 quando informado");
        }
        validateFaultParams(fault.type(), fault.params());
    }

    private static void validateFaultParams(String type, Map<String, Object> params) {
        switch (type) {
            case "FILTER_DEGRADATION" -> {
                double factor = requireFiniteNumber(params, "efficiencyFactor");
                if (factor < 0.0 || factor > 1.0) {
                    throw new ValidationException("params.efficiencyFactor deve estar no intervalo [0.0, 1.0]");
                }
            }
            case "TEMP_CHANGE" -> requireFiniteNumber(params, "targetTempCelsius");
            case "OVERFEEDING" -> {
                double extraFeedKg = requireFiniteNumber(params, "extraFeedKg");
                if (extraFeedKg <= 0.0) {
                    throw new ValidationException("params.extraFeedKg deve ser maior que 0");
                }
            }
            default -> {
                // Demais tipos de falha não exigem parâmetros específicos nesta camada
            }
        }
    }

    private static double requireFiniteNumber(Map<String, Object> params, String key) {
        Object raw = params == null ? null : params.get(key);
        if (!(raw instanceof Number number)) {
            throw new ValidationException("params." + key + " é obrigatório e deve ser numérico");
        }
        double value = number.doubleValue();
        if (!Double.isFinite(value)) {
            throw new ValidationException("params." + key + " deve ser um número finito");
        }
        return value;
    }
}
