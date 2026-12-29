-- Seed determinístico do tanque padrão e dos 5 presets canônicos de simulação.

-- Tanque padrão para experimentos RAS de tilápia (10 m³ úteis, 13,33 m³ totais).
INSERT INTO tanks (
    id,
    name,
    volume_m3,
    total_system_volume_m3,
    max_density_kg_m3,
    aeration_capacity,
    recirculation_flow_m3h,
    fresh_water_flow_m3h
) VALUES (
    '11111111-1111-1111-1111-111111111111',
    'Tanque Experimental 10 m³',
    10.0,
    13.33,
    100.0,
    1.0,
    13.33,
    0.1889
);

-- 1. STABLE: linha de base equilibrada (60 kg/m³), sem falhas agendadas.
INSERT INTO simulation_presets (
    id,
    name,
    description,
    default_tank_id,
    batch_config,
    duration_simulated_minutes,
    scheduled_faults
) VALUES (
    'STABLE',
    'Operação Estável (Baseline)',
    'Cenário equilibrado com densidade de 60 kg/m³ e parâmetros nominais para comparação A vs. B.',
    '11111111-1111-1111-1111-111111111111',
    '{
        "fishCount": 1000,
        "initialAvgWeightGrams": 600.0,
        "waterTempCelsius": 27.0,
        "ph": 7.2,
        "alkalinityMgLCaCO3": 90.0,
        "dailyFeedRatePercent": 3.0,
        "feedMealsPerDay": 4,
        "proteinPercent": 28.0
    }'::jsonb,
    720,
    '[]'::jsonb
);

-- 2. POWER_OUTAGE: queda de energia desligando a aeração entre os minutos 120 e 180.
INSERT INTO simulation_presets (
    id,
    name,
    description,
    default_tank_id,
    batch_config,
    duration_simulated_minutes,
    scheduled_faults
) VALUES (
    'POWER_OUTAGE',
    'Queda de Energia (Sem Aeração)',
    'Interrupção da aeração por 60 minutos a partir do minuto 120, provocando queda rápida de oxigênio dissolvido.',
    '11111111-1111-1111-1111-111111111111',
    '{
        "fishCount": 1000,
        "initialAvgWeightGrams": 600.0,
        "waterTempCelsius": 27.0,
        "ph": 7.2,
        "alkalinityMgLCaCO3": 90.0,
        "dailyFeedRatePercent": 3.0,
        "feedMealsPerDay": 4,
        "proteinPercent": 28.0
    }'::jsonb,
    720,
    '[
        {
            "faultEventId": "22222222-2222-2222-2222-222222222201",
            "type": "AERATION_OFF",
            "startMinute": 120,
            "durationMinutes": 60,
            "params": {}
        }
    ]'::jsonb
);

-- 3. OVERSTOCKING_CARRYING_CAPACITY: superdensidade inicial (111 kg/m³ > 100 kg/m³).
INSERT INTO simulation_presets (
    id,
    name,
    description,
    default_tank_id,
    batch_config,
    duration_simulated_minutes,
    scheduled_faults
) VALUES (
    'OVERSTOCKING_CARRYING_CAPACITY',
    'Superdensidade (Acima da Capacidade)',
    'Lote com 1850 peixes (111 kg/m³), ultrapassando a densidade máxima recomendada do tanque.',
    '11111111-1111-1111-1111-111111111111',
    '{
        "fishCount": 1850,
        "initialAvgWeightGrams": 600.0,
        "waterTempCelsius": 27.0,
        "ph": 7.2,
        "alkalinityMgLCaCO3": 90.0,
        "dailyFeedRatePercent": 3.0,
        "feedMealsPerDay": 4,
        "proteinPercent": 28.0
    }'::jsonb,
    720,
    '[]'::jsonb
);

-- 4. OVERFEEDING: excesso de ração (+18 kg) entre os minutos 60 e 180.
INSERT INTO simulation_presets (
    id,
    name,
    description,
    default_tank_id,
    batch_config,
    duration_simulated_minutes,
    scheduled_faults
) VALUES (
    'OVERFEEDING',
    'Superalimentação',
    'Despejo extra de 18 kg de ração entre os minutos 60 e 180, elevando amônia (TAN/NH3) e consumo de oxigênio.',
    '11111111-1111-1111-1111-111111111111',
    '{
        "fishCount": 1000,
        "initialAvgWeightGrams": 600.0,
        "waterTempCelsius": 27.0,
        "ph": 7.2,
        "alkalinityMgLCaCO3": 90.0,
        "dailyFeedRatePercent": 3.0,
        "feedMealsPerDay": 4,
        "proteinPercent": 28.0
    }'::jsonb,
    720,
    '[
        {
            "faultEventId": "22222222-2222-2222-2222-222222222202",
            "type": "OVERFEEDING",
            "startMinute": 60,
            "durationMinutes": 120,
            "params": {
                "extraFeedKg": 18.0
            }
        }
    ]'::jsonb
);

-- 5. FILTER_SATURATION_OR_FAILURE: degradação do biofiltro para 40% entre os minutos 90 e 330.
INSERT INTO simulation_presets (
    id,
    name,
    description,
    default_tank_id,
    batch_config,
    duration_simulated_minutes,
    scheduled_faults
) VALUES (
    'FILTER_SATURATION_OR_FAILURE',
    'Saturação ou Falha do Biofiltro',
    'Redução da eficiência de nitrificação do biofiltro para 40% por 240 minutos a partir do minuto 90.',
    '11111111-1111-1111-1111-111111111111',
    '{
        "fishCount": 1000,
        "initialAvgWeightGrams": 600.0,
        "waterTempCelsius": 27.0,
        "ph": 7.2,
        "alkalinityMgLCaCO3": 90.0,
        "dailyFeedRatePercent": 3.0,
        "feedMealsPerDay": 4,
        "proteinPercent": 28.0
    }'::jsonb,
    720,
    '[
        {
            "faultEventId": "22222222-2222-2222-2222-222222222203",
            "type": "FILTER_DEGRADATION",
            "startMinute": 90,
            "durationMinutes": 240,
            "params": {
                "efficiencyFactor": 0.4
            }
        }
    ]'::jsonb
);
