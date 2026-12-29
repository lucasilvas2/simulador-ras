-- Schema inicial do banco de dados PostgreSQL para o core-api do Simulador RAS.

-- Cadastro de tanques físicos e suas capacidades hidráulicas e de aeração.
CREATE TABLE tanks (
    id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    volume_m3 DOUBLE PRECISION NOT NULL,
    total_system_volume_m3 DOUBLE PRECISION NOT NULL,
    max_density_kg_m3 DOUBLE PRECISION NOT NULL,
    aeration_capacity DOUBLE PRECISION NOT NULL,
    recirculation_flow_m3h DOUBLE PRECISION NOT NULL,
    fresh_water_flow_m3h DOUBLE PRECISION NOT NULL
);

-- Presets canônicos de simulação com configuração base de lote e falhas agendadas.
CREATE TABLE simulation_presets (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    default_tank_id UUID NOT NULL REFERENCES tanks(id),
    batch_config JSONB NOT NULL,
    duration_simulated_minutes INT NOT NULL,
    scheduled_faults JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- Execuções de simulação (ciclo de vida, configuração congelada e resumo final).
CREATE TABLE simulation_runs (
    id UUID PRIMARY KEY,
    preset_id VARCHAR(100) NULL,
    tank_id UUID NOT NULL REFERENCES tanks(id),
    status VARCHAR(32) NOT NULL,
    speed_multiplier INT NOT NULL,
    total_simulated_minutes INT NULL,
    config_snapshot JSONB NOT NULL,
    scheduled_faults JSONB NOT NULL DEFAULT '[]'::jsonb,
    summary_metrics JSONB NULL,
    failure_reason TEXT NULL,
    completion_event_id UUID NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL,
    started_at TIMESTAMPTZ NULL,
    finished_at TIMESTAMPTZ NULL
);

CREATE INDEX idx_simulation_runs_created_at ON simulation_runs (created_at DESC);

-- Série temporal minuto a minuto por execução (chave composta garante idempotência).
CREATE TABLE telemetry_points (
    run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    simulated_minute INT NOT NULL,
    od_mg_l DOUBLE PRECISION NOT NULL,
    od_sat_pct DOUBLE PRECISION NOT NULL,
    temp_c DOUBLE PRECISION NOT NULL,
    ph DOUBLE PRECISION NOT NULL,
    tan_mg_l DOUBLE PRECISION NOT NULL,
    nh3_mg_l DOUBLE PRECISION NOT NULL,
    no2_mg_l DOUBLE PRECISION NOT NULL,
    co2_mg_l DOUBLE PRECISION NOT NULL,
    alkalinity_mg_l_caco3 DOUBLE PRECISION NOT NULL,
    living_fish_count INT NOT NULL,
    avg_weight_grams DOUBLE PRECISION NOT NULL,
    biomass_kg DOUBLE PRECISION NOT NULL,
    survival_pct DOUBLE PRECISION NOT NULL,
    fcr DOUBLE PRECISION NOT NULL,
    cumulative_feed_kg DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (run_id, simulated_minute)
);

-- Alertas de qualidade da água e sobrevivência disparados pelo motor de simulação.
CREATE TABLE run_alerts (
    id UUID PRIMARY KEY,
    event_id UUID NOT NULL UNIQUE,
    run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    simulated_minute INT NOT NULL,
    severity VARCHAR(32) NOT NULL,
    alert_type VARCHAR(64) NOT NULL,
    metric VARCHAR(64) NOT NULL,
    value DOUBLE PRECISION NOT NULL,
    threshold DOUBLE PRECISION NOT NULL,
    message TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_run_alerts_run_minute ON run_alerts (run_id, simulated_minute);

-- Eventos de ciclo de vida, controle, falhas e intervenções aplicados em uma execução.
CREATE TABLE run_events (
    id UUID PRIMARY KEY,
    event_id UUID NOT NULL UNIQUE,
    run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    simulated_minute INT NOT NULL,
    kind VARCHAR(64) NOT NULL,
    action VARCHAR(64) NULL,
    target_event_id UUID NULL,
    status VARCHAR(32) NOT NULL,
    reason TEXT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_run_events_run_minute ON run_events (run_id, simulated_minute);
