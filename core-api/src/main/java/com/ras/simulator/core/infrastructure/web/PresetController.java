package com.ras.simulator.core.infrastructure.web;

import com.ras.simulator.core.application.usecase.ListPresetsUseCase;
import com.ras.simulator.core.infrastructure.web.dto.PresetResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Controlador REST para consulta dos cenários canônicos predefinidos.
 */
@RestController
@RequestMapping("/api/presets")
@Tag(name = "Presets", description = "Consulta de cenários canônicos de simulação")
public class PresetController {

    private final ListPresetsUseCase listPresetsUseCase;

    public PresetController(ListPresetsUseCase listPresetsUseCase) {
        this.listPresetsUseCase = listPresetsUseCase;
    }

    @GetMapping
    @Operation(summary = "Lista todos os presets canônicos de simulação")
    public List<PresetResponse> listPresets() {
        return listPresetsUseCase.execute().stream()
                .map(PresetResponse::from)
                .toList();
    }
}
