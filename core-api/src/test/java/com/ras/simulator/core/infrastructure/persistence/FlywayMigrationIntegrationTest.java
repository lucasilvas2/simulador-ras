package com.ras.simulator.core.infrastructure.persistence;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Teste de integração que valida a execução das migrações Flyway (V1 e V2) em PostgreSQL real.
 */
@SpringBootTest(properties = "spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.amqp.RabbitAutoConfiguration")
@Testcontainers
class FlywayMigrationIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    JdbcTemplate jdbcTemplate;

    @Test
    void createsSchemaAndSeedsDefaultTankAndFiveCanonicalPresets() {
        // Verifica se todas as 6 tabelas esperadas do schema inicial foram criadas
        List<String> tables = jdbcTemplate.queryForList(
                """
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public'
                  AND table_name IN (
                      'tanks',
                      'simulation_presets',
                      'simulation_runs',
                      'telemetry_points',
                      'run_alerts',
                      'run_events'
                  )
                """,
                String.class
        );
        assertThat(tables).containsExactlyInAnyOrder(
                "tanks",
                "simulation_presets",
                "simulation_runs",
                "telemetry_points",
                "run_alerts",
                "run_events"
        );

        // Verifica o seed do tanque padrão e dos 5 presets canônicos
        Integer tanks = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM tanks", Integer.class);
        List<String> presetIds = jdbcTemplate.queryForList(
                "SELECT id FROM simulation_presets ORDER BY id",
                String.class
        );

        assertThat(tanks).isEqualTo(1);
        assertThat(presetIds).containsExactlyInAnyOrder(
                "STABLE",
                "POWER_OUTAGE",
                "OVERSTOCKING_CARRYING_CAPACITY",
                "OVERFEEDING",
                "FILTER_SATURATION_OR_FAILURE"
        );
    }
}
