package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.application.usecase.ListTanksUseCase;
import com.ras.simulator.core.infrastructure.web.dto.TankResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Controlador REST para consulta dos tanques RAS cadastrados.
 */
@RestController
@RequestMapping("/api/tanks")
@Tag(name = "Tanques", description = "Consulta de tanques RAS disponíveis")
public class TankController {

    private final ListTanksUseCase listTanksUseCase;

    public TankController(ListTanksUseCase listTanksUseCase) {
        this.listTanksUseCase = listTanksUseCase;
    }

    @GetMapping
    @Operation(summary = "Lista todos os tanques RAS disponíveis")
    public List<TankResponse> listTanks() {
        return listTanksUseCase.execute().stream()
                .map(TankResponse::from)
                .toList();
    }
}
