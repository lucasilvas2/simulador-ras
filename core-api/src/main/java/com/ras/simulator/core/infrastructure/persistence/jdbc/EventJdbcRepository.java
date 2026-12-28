package com.ras.simulator.core.infrastructure.persistence.jdbc;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ras.simulator.core.domain.model.RunEvent;
import com.ras.simulator.core.domain.port.EventRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.sql.Types;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Repositório JDBC para persistência idempotente e consulta de eventos aplicados na simulação.
 */
@Repository
public class EventJdbcRepository implements EventRepository {

    private static final TypeReference<Map<String, Object>> DETAILS_TYPE = new TypeReference<>() {
    };

    private static final String INSERT_IGNORE_SQL = """
            INSERT INTO run_events (
                id, event_id, run_id, simulated_minute, kind, action,
                target_event_id, status, reason, details, occurred_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?)
            ON CONFLICT (event_id) DO NOTHING
            """;

    private static final String SELECT_AFTER_MINUTE_SQL = """
            SELECT id, event_id, run_id, simulated_minute, kind, action,
                   target_event_id, status, reason, details, occurred_at
            FROM run_events
            WHERE run_id = ? AND simulated_minute > ?
            ORDER BY simulated_minute ASC, occurred_at ASC
            """;

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;
    private final RowMapper<RunEvent> rowMapper;

    public EventJdbcRepository(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
        this.rowMapper = (rs, rowNum) -> new RunEvent(
                rs.getObject("id", UUID.class),
                rs.getObject("event_id", UUID.class),
                rs.getObject("run_id", UUID.class),
                rs.getInt("simulated_minute"),
                rs.getString("kind"),
                rs.getString("action"),
                rs.getObject("target_event_id", UUID.class),
                rs.getString("status"),
                rs.getString("reason"),
                deserializeDetails(rs.getString("details")),
                rs.getTimestamp("occurred_at").toInstant()
        );
    }

    @Override
    public void saveIgnoreDuplicate(RunEvent event) {
        String detailsJson = serializeDetails(event.details());

        // ON CONFLICT (event_id) DO NOTHING evita DataIntegrityViolationException em reentregas
        jdbcTemplate.update(INSERT_IGNORE_SQL, ps -> {
            ps.setObject(1, event.id());
            ps.setObject(2, event.eventId());
            ps.setObject(3, event.runId());
            ps.setInt(4, event.simulatedMinute());
            ps.setString(5, event.kind());
            ps.setString(6, event.action());
            if (event.targetEventId() != null) {
                ps.setObject(7, event.targetEventId());
            } else {
                ps.setNull(7, Types.OTHER);
            }
            ps.setString(8, event.status());
            ps.setString(9, event.reason());
            ps.setString(10, detailsJson);
            ps.setTimestamp(11, Timestamp.from(event.occurredAt()));
        });
    }

    @Override
    public List<RunEvent> findByRunIdAfterMinute(UUID runId, int afterMinute) {
        return jdbcTemplate.query(SELECT_AFTER_MINUTE_SQL, rowMapper, runId, afterMinute);
    }

    private String serializeDetails(Map<String, Object> details) {
        try {
            return objectMapper.writeValueAsString(details == null ? Map.of() : details);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Falha ao serializar detalhes JSONB do evento", ex);
        }
    }

    private Map<String, Object> deserializeDetails(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, DETAILS_TYPE);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Falha ao desserializar detalhes JSONB do evento", ex);
        }
    }
}
