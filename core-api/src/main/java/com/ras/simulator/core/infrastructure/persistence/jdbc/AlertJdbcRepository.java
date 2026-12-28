package com.ras.simulator.core.infrastructure.persistence.jdbc;

import com.ras.simulator.core.domain.model.RunAlert;
import com.ras.simulator.core.domain.port.AlertRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;

/**
 * Repositório JDBC para persistência idempotente e consulta de alertas de simulação.
 */
@Repository
public class AlertJdbcRepository implements AlertRepository {

    private static final String INSERT_IGNORE_SQL = """
            INSERT INTO run_alerts (
                id, event_id, run_id, simulated_minute, severity, alert_type,
                metric, value, threshold, message, occurred_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (event_id) DO NOTHING
            """;

    private static final String SELECT_AFTER_MINUTE_SQL = """
            SELECT id, event_id, run_id, simulated_minute, severity, alert_type,
                   metric, value, threshold, message, occurred_at
            FROM run_alerts
            WHERE run_id = ? AND simulated_minute > ?
            ORDER BY simulated_minute ASC, occurred_at ASC
            """;

    private static final RowMapper<RunAlert> ROW_MAPPER = (rs, rowNum) -> new RunAlert(
            rs.getObject("id", UUID.class),
            rs.getObject("event_id", UUID.class),
            rs.getObject("run_id", UUID.class),
            rs.getInt("simulated_minute"),
            rs.getString("severity"),
            rs.getString("alert_type"),
            rs.getString("metric"),
            rs.getDouble("value"),
            rs.getDouble("threshold"),
            rs.getString("message"),
            rs.getTimestamp("occurred_at").toInstant()
    );

    private final JdbcTemplate jdbcTemplate;

    public AlertJdbcRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void saveIgnoreDuplicate(RunAlert alert) {
        // ON CONFLICT (event_id) DO NOTHING evita DataIntegrityViolationException em reentregas
        jdbcTemplate.update(
                INSERT_IGNORE_SQL,
                alert.id(),
                alert.eventId(),
                alert.runId(),
                alert.simulatedMinute(),
                alert.severity(),
                alert.alertType(),
                alert.metric(),
                alert.value(),
                alert.threshold(),
                alert.message(),
                Timestamp.from(alert.occurredAt())
        );
    }

    @Override
    public List<RunAlert> findByRunIdAfterMinute(UUID runId, int afterMinute) {
        return jdbcTemplate.query(SELECT_AFTER_MINUTE_SQL, ROW_MAPPER, runId, afterMinute);
    }
}
