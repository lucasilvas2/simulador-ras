package com.ras.simulator.core.domain.validation;

import com.ras.simulator.core.domain.exception.ValidationException;
import com.ras.simulator.core.domain.model.BatchConfig;
import com.ras.simulator.core.domain.model.RunConfig;
import com.ras.simulator.core.domain.model.ScheduledFault;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Testes unitários para validações puras de domínio em {@link RunInputValidator}.
 */
class RunInputValidatorTest {

    private static BatchConfig validBatch() {
        return new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
    }

    private static RunConfig validRunConfig() {
        return new RunConfig(validBatch(), 720, 1, List.of());
    }

    @Test
    void acceptsValidRunConfigAndOverstockingDensity() {
        assertThatCode(() -> RunInputValidator.validateRunConfig(validRunConfig()))
                .doesNotThrowAnyException();

        // Cenário OVERSTOCKING_CARRYING_CAPACITY: 1850 * 600g = 1110 kg em 10 m³ (111 kg/m³ > 100 kg/m³)
        BatchConfig overstocked = new BatchConfig(1850, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0);
        RunConfig overstockingConfig = new RunConfig(overstocked, 720, 10, List.of());
        assertThatCode(() -> RunInputValidator.validateRunConfig(overstockingConfig))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsInvalidBatchParameters() {
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(null))
                .isInstanceOf(ValidationException.class);

        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(null, 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // fishCount <= 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(0, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // initialAvgWeightGrams <= 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 0.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // waterTempCelsius fora de (0, 45]
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 0.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 45.1, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // ph fora de [4.0, 10.0]
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 3.9, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 10.1, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // alkalinityMgLCaCO3 < 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 7.2, -1.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // dailyFeedRatePercent < 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, -0.1, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // feedMealsPerDay < 1
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 0, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // proteinPercent fora de (0, 100]
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 0.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1000, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 100.1), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void rejectsInvalidSimulationDurationAndSpeed() {
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(validBatch(), 0, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(validBatch(), 720, 3, List.of())))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void validatesScheduledFaultsRules() {
        // Falhas válidas
        RunConfig withValidFaults = new RunConfig(validBatch(), 720, 2, List.of(
                new ScheduledFault(UUID.randomUUID(), "AERATION_OFF", 120, 60, Map.of()),
                new ScheduledFault(UUID.randomUUID(), "FILTER_DEGRADATION", 90, 240, Map.of("efficiencyFactor", 0.4)),
                new ScheduledFault(UUID.randomUUID(), "TEMP_CHANGE", 30, null, Map.of("targetTempCelsius", 31.0)),
                new ScheduledFault(UUID.randomUUID(), "OVERFEEDING", 60, 120, Map.of("extraFeedKg", 18.0))
        ));
        assertThatCode(() -> RunInputValidator.validateRunConfig(withValidFaults))
                .doesNotThrowAnyException();

        // startMinute < 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "AERATION_OFF", -1, 60, Map.of())
        )))).isInstanceOf(ValidationException.class);

        // durationMinutes <= 0 quando não nulo
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "AERATION_OFF", 10, 0, Map.of())
        )))).isInstanceOf(ValidationException.class);

        // FILTER_DEGRADATION sem efficiencyFactor ou fora de [0.0, 1.0]
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "FILTER_DEGRADATION", 10, 60, Map.of())
        )))).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "FILTER_DEGRADATION", 10, 60, Map.of("efficiencyFactor", 1.5))
        )))).isInstanceOf(ValidationException.class);

        // TEMP_CHANGE sem targetTempCelsius
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "TEMP_CHANGE", 10, 60, Map.of())
        )))).isInstanceOf(ValidationException.class);

        // OVERFEEDING sem extraFeedKg > 0
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "OVERFEEDING", 10, 60, Map.of())
        )))).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(new RunConfig(validBatch(), 720, 1, List.of(
                new ScheduledFault(UUID.randomUUID(), "OVERFEEDING", 10, 60, Map.of("extraFeedKg", 0.0))
        )))).isInstanceOf(ValidationException.class);
    }

    @Test
    void validatesControlActionsAndSpeedMultiplier() {
        assertThatCode(() -> RunInputValidator.validateControl("PAUSE", null)).doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateControl("RESUME", null)).doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateControl("FAST_FORWARD", null)).doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateControl("STOP", null)).doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateControl("SET_SPEED", 5)).doesNotThrowAnyException();

        assertThatThrownBy(() -> RunInputValidator.validateControl("INVALID", null))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateControl(null, null))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateControl("SET_SPEED", null))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateControl("SET_SPEED", 4))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void validatesInterveneActionsAndRequiredParams() {
        assertThatCode(() -> RunInputValidator.validateIntervene("RESTORE_AERATION", null, null, Map.of()))
                .doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateIntervene("ADJUST_TEMP", null, null, Map.of("targetTempCelsius", 26.5)))
                .doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateIntervene("CANCEL_SCHEDULED", null, UUID.randomUUID(), Map.of()))
                .doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateIntervene("INJECT", "OVERFEEDING", null, Map.of("extraFeedKg", 5.0)))
                .doesNotThrowAnyException();
        assertThatCode(() -> RunInputValidator.validateIntervene("INJECT", "TEMP_CHANGE", null, Map.of("targetTempCelsius", 30.0)))
                .doesNotThrowAnyException();

        // action inválida
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("UNKNOWN", null, null, Map.of()))
                .isInstanceOf(ValidationException.class);

        // CANCEL_SCHEDULED sem targetEventId
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("CANCEL_SCHEDULED", null, null, Map.of()))
                .isInstanceOf(ValidationException.class);

        // ADJUST_TEMP sem targetTempCelsius
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("ADJUST_TEMP", null, null, Map.of()))
                .isInstanceOf(ValidationException.class);

        // INJECT sem eventType
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("INJECT", null, null, Map.of()))
                .isInstanceOf(ValidationException.class);

        // INJECT TEMP_CHANGE sem targetTempCelsius
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("INJECT", "TEMP_CHANGE", null, Map.of()))
                .isInstanceOf(ValidationException.class);

        // INJECT OVERFEEDING com extraFeedKg <= 0 ou ausente
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("INJECT", "OVERFEEDING", null, Map.of()))
                .isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> RunInputValidator.validateIntervene("INJECT", "OVERFEEDING", null, Map.of("extraFeedKg", -2.0)))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void shouldAcceptValidCustomMealMinutesOfDay() {
        BatchConfig batch = new BatchConfig(
                1000, 150.0, 28.0, 7.2, 90.0, 3.0, 4, 32.0,
                List.of(420, 660, 900, 1140)
        );
        RunConfig config = new RunConfig(batch, 720, 1, List.of());
        assertThatCode(() -> RunInputValidator.validateRunConfig(config))
                .doesNotThrowAnyException();
    }

    @Test
    void shouldRejectMealMinutesOfDayOutOfRangeOrUnsortedOrDuplicated() {
        List<List<Integer>> invalidCases = List.of(
                List.of(-1, 600),
                List.of(420, 1440),
                List.of(600, 600),
                List.of(900, 420),
                Arrays.asList(420, null)
        );

        for (List<Integer> invalidMealMinutes : invalidCases) {
            BatchConfig batch = new BatchConfig(
                    1000, 150.0, 28.0, 7.2, 90.0, 3.0, 4, 32.0,
                    invalidMealMinutes
            );
            RunConfig config = new RunConfig(batch, 720, 1, List.of());
            assertThatThrownBy(() -> RunInputValidator.validateRunConfig(config))
                    .isInstanceOf(ValidationException.class);
        }
    }

    @Test
    void shouldValidateCancelNextMealIntervention() {
        assertThatCode(() -> RunInputValidator.validateIntervene("CANCEL_NEXT_MEAL", "MEAL_FEED", null, Map.of()))
                .doesNotThrowAnyException();

        assertThatThrownBy(() -> RunInputValidator.validateIntervene("CANCEL_NEXT_MEAL", "AERATION_OFF", null, Map.of()))
                .isInstanceOf(ValidationException.class);

        assertThatThrownBy(() -> RunInputValidator.validateIntervene("CANCEL_NEXT_MEAL", null, null, Map.of()))
                .isInstanceOf(ValidationException.class);
    }

    @Test
    void rejectsValuesAboveAntiDosLimits() {
        // durationSimulatedMinutes > 525_600
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(validBatch(), 525_601, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // fishCount > 1_000_000
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(new BatchConfig(1_000_001, 600.0, 27.0, 7.2, 90.0, 3.0, 4, 28.0), 720, 1, List.of())))
                .isInstanceOf(ValidationException.class);

        // scheduledFaults.size() > 100
        List<ScheduledFault> tooManyFaults = java.util.stream.IntStream.range(0, 101)
                .mapToObj(i -> new ScheduledFault(UUID.randomUUID(), "AERATION_OFF", i, 10, Map.of()))
                .toList();
        assertThatThrownBy(() -> RunInputValidator.validateRunConfig(
                new RunConfig(validBatch(), 720, 1, tooManyFaults)))
                .isInstanceOf(ValidationException.class);
    }
}
