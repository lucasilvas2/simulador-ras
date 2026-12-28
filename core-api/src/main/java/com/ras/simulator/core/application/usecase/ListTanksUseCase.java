package com.ras.simulator.core.application.usecase;

import com.ras.simulator.core.domain.model.Tank;
import com.ras.simulator.core.domain.port.TankRepository;

import java.util.List;
import java.util.Objects;

/**
 * Caso de uso para listar todos os tanques RAS disponíveis.
 */
public class ListTanksUseCase {

    private final TankRepository tankRepository;

    public ListTanksUseCase(TankRepository tankRepository) {
        this.tankRepository = Objects.requireNonNull(tankRepository, "tankRepository must not be null");
    }

    public List<Tank> execute() {
        return tankRepository.findAll();
    }
}
