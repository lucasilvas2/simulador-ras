package com.ras.simulator.core.infrastructure.persistence.jdbc;

import com.ras.simulator.core.domain.model.TelemetryPoint;
import com.ras.simulator.core.domain.port.TelemetryRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

/**
 * Repositório JDBC para persistência em lote e consulta de séries temporais de telemetria.
 */
@Repository
public class TelemetryJdbcRepository implements TelemetryRepository {

    private static final String INSERT_IGNORE_SQL = """
            INSERT INTO telemetry_points (
                run_id, simulated_minute, od_mg_l, od_sat_pct, temp_c, ph,
                tan_mg_l, nh3_mg_l, no2_mg_l, co2_mg_l, alkalinity_mg_l_caco3,
                living_fish_count, avg_weight_grams, biomass_kg, survival_pct, fcr, cumulative_feed_kg
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (run_id, simulated_minute) DO NOTHING
            """;

    private static final String SELECT_AFTER_MINUTE_SQL = """
            SELECT run_id, simulated_minute, od_mg_l, od_sat_pct, temp_c, ph,
                   tan_mg_l, nh3_mg_l, no2_mg_l, co2_mg_l, alkalinity_mg_l_caco3,
                   living_fish_count, avg_weight_grams, biomass_kg, survival_pct, fcr, cumulative_feed_kg
            FROM telemetry_points
            WHERE run_id = ? AND simulated_minute > ?
            ORDER BY simulated_minute ASC
            """;

    private static final RowMapper<TelemetryPoint> ROW_MAPPER = (rs, rowNum) -> new TelemetryPoint(
            rs.getObject("run_id", UUID.class),
            rs.getInt("simulated_minute"),
            rs.getDouble("od_mg_l"),
            rs.getDouble("od_sat_pct"),
            rs.getDouble("temp_c"),
            rs.getDouble("ph"),
            rs.getDouble("tan_mg_l"),
            rs.getDouble("nh3_mg_l"),
            rs.getDouble("no2_mg_l"),
            rs.getDouble("co2_mg_l"),
            rs.getDouble("alkalinity_mg_l_caco3"),
            rs.getInt("living_fish_count"),
            rs.getDouble("avg_weight_grams"),
            rs.getDouble("biomass_kg"),
            rs.getDouble("survival_pct"),
            rs.getDouble("fcr"),
            rs.getDouble("cumulative_feed_kg")
    );

    private final JdbcTemplate jdbcTemplate;

    public TelemetryJdbcRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void saveBatchIgnoreDuplicates(List<TelemetryPoint> points) {
        if (points == null || points.isEmpty()) {
            return;
        }

        // ON CONFLICT DO NOTHING evita erro de chave composta em reentregas de lote
        jdbcTemplate.batchUpdate(INSERT_IGNORE_SQL, points, points.size(), (ps, point) -> {
            ps.setObject(1, point.runId());
            ps.setInt(2, point.simulatedMinute());
            ps.setDouble(3, point.odMgL());
            ps.setDouble(4, point.odSatPct());
            ps.setDouble(5, point.tempC());
            ps.setDouble(6, point.ph());
            ps.setDouble(7, point.tanMgL());
            ps.setDouble(8, point.nh3MgL());
            ps.setDouble(9, point.no2MgL());
            ps.setDouble(10, point.co2MgL());
            ps.setDouble(11, point.alkalinityMgLCaCO3());
            ps.setInt(12, point.livingFishCount());
            ps.setDouble(13, point.avgWeightGrams());
            ps.setDouble(14, point.biomassKg());
            ps.setDouble(15, point.survivalPct());
            ps.setDouble(16, point.fcr());
            ps.setDouble(17, point.cumulativeFeedKg());
        });
    }

    @Override
    public List<TelemetryPoint> findByRunIdAfterMinute(UUID runId, int afterMinute) {
        return jdbcTemplate.query(SELECT_AFTER_MINUTE_SQL, ROW_MAPPER, runId, afterMinute);
    }
}
