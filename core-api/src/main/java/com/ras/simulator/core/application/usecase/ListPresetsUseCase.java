package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.SimulationPreset;
import com.ras.simulator.core.domain.port.PresetRepository;

import java.util.List;
import java.util.Objects;

/**
 * Caso de uso para listar todos os presets canônicos de simulação.
 */
public class ListPresetsUseCase {

    private final PresetRepository presetRepository;

    public ListPresetsUseCase(PresetRepository presetRepository) {
        this.presetRepository = Objects.requireNonNull(presetRepository, "presetRepository must not be null");
    }

    public List<SimulationPreset> execute() {
        return presetRepository.findAll();
    }
}
