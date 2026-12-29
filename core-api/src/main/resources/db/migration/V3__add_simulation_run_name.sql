-- Adiciona nome amigável opcional às execuções de simulação.
ALTER TABLE simulation_runs ADD COLUMN name VARCHAR(120) NULL;
