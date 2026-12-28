package com.ras.simulator.core.domain.port;

import com.ras.simulator.core.domain.model.Tank;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Porta de leitura para o catálogo de tanques RAS disponíveis.
 */
public interface TankRepository {

    List<Tank> findAll();

    Optional<Tank> findById(UUID id);
}
