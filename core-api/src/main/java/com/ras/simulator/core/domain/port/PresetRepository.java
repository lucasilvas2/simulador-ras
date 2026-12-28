package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.SimulationPreset;

import java.util.List;
import java.util.Optional;

/**
 * Porta de leitura para os presets canônicos de simulação.
 */
public interface PresetRepository {

    List<SimulationPreset> findAll();

    Optional<SimulationPreset> findById(String id);
}
