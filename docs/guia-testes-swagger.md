# Guia de Testes via Swagger UI (`core-api` + `simulation-engine`)

Este guia reúne os passos para subir o ecossistema localmente e testar todos os fluxos do `core-api` pelo **Swagger UI**, com payloads prontos baseados no seed (`V2__seed_tanks_and_presets.sql`) e nos contratos em [2026-12-22-service-contracts-design.md](superpowers/specs/2026-12-22-service-contracts-design.md).

---

## 1. Subida do Ambiente Local

Abra **3 terminais** na raiz do repositório (`D:\Documents\projects\simulador-ras`):

1. **Infraestrutura (PostgreSQL, Redis, RabbitMQ com portas em `127.0.0.1`):**
   ```powershell
   docker compose -f infra/compose.infra.yml -f compose.dev.yml up -d
   ```
2. **Motor de Simulação (Go):**
   ```powershell
   cd simulation-engine
   $env:REDIS_PASSWORD="ras_password"
   go run ./cmd/engine
   ```
3. **Core API (Java 21 + Spring Boot):**
   ```powershell
   cd core-api
   .\mvnw.cmd spring-boot:run
   ```

- **Swagger UI:** `http://localhost:8080/swagger-ui.html`
- **OpenAPI JSON:** `http://localhost:8080/v3/api-docs`
- **Healthcheck:** `http://localhost:8080/actuator/health`
- **RabbitMQ Management:** `http://localhost:15672` (`ras_user` / `ras_password`)

---

## 2. Descoberta Inicial (`GET`)

1. **`GET /api/tanks`** — Retorna o tanque seedado:
   - `id`: `11111111-1111-1111-1111-111111111111` (`Tanque Experimental 10 m³`, `maxDensityKgM3: 100.0`).
2. **`GET /api/presets`** — Retorna os 5 presets canônicos:
   - `STABLE`
   - `POWER_OUTAGE` (falha agendada `22222222-2222-2222-2222-222222222201`, `AERATION_OFF` no minuto `120` por `60` min)
   - `OVERSTOCKING_CARRYING_CAPACITY` (1850 peixes, `111 kg/m³`)
   - `OVERFEEDING`
   - `FILTER_SATURATION_OR_FAILURE`

---

## 3. Criando e Disparando Execuções (`POST /api/runs`)

### 3.1. Cenário A — `STABLE` rápido (ideal como linha de base para comparar)
Use `durationSimulatedMinutes: 180` e `initialSpeedMultiplier: 10` para concluir rapidamente (~18s reais, ou use `FAST_FORWARD` depois). Guarde o `runId` retornado como **`runA`**:

```json
{
  "presetId": "STABLE",
  "tankId": "11111111-1111-1111-1111-111111111111",
  "durationSimulatedMinutes": 180,
  "initialSpeedMultiplier": 10
}
```

### 3.2. Cenário B — `POWER_OUTAGE` (com falha de aeração no minuto 120)
Guarde o `runId` retornado como **`runB`**:

```json
{
  "presetId": "POWER_OUTAGE",
  "tankId": "11111111-1111-1111-1111-111111111111",
  "durationSimulatedMinutes": 240,
  "initialSpeedMultiplier": 5
}
```

### 3.3. Cenário Customizado (sem `presetId`, com lote e falha explícitos)
Testa criação livre com `OVERFEEDING` agendado:

```json
{
  "tankId": "11111111-1111-1111-1111-111111111111",
  "batch": {
    "fishCount": 1200,
    "initialAvgWeightGrams": 550.0,
    "waterTempCelsius": 28.0,
    "ph": 7.2,
    "alkalinityMgLCaCO3": 90.0,
    "dailyFeedRatePercent": 3.2,
    "feedMealsPerDay": 4,
    "proteinPercent": 28.0
  },
  "durationSimulatedMinutes": 360,
  "initialSpeedMultiplier": 2,
  "scheduledFaults": [
    {
      "faultEventId": "33333333-3333-3333-3333-333333333301",
      "type": "OVERFEEDING",
      "startMinute": 45,
      "durationMinutes": 60,
      "params": {
        "extraFeedKg": 15.0
      }
    }
  ]
}
```

---

## 4. Controles em Tempo Real (`POST /api/runs/{runId}/control`)

Todos retornam **`202 Accepted`** enquanto a execução estiver ativa (`PENDING`, `RUNNING` ou `PAUSED`):

- **Pausar:**
  ```json
  { "action": "PAUSE" }
  ```
- **Alterar velocidade (`1`, `2`, `5` ou `10`):**
  ```json
  { "action": "SET_SPEED", "speedMultiplier": 10 }
  ```
- **Retomar:**
  ```json
  { "action": "RESUME" }
  ```
- **Avançar até o fim (`FAST_FORWARD`):**
  ```json
  { "action": "FAST_FORWARD" }
  ```
- **Parar antecipadamente (`STOP`):**
  ```json
  { "action": "STOP" }
  ```

---

## 5. Intervenções ao Vivo (`POST /api/runs/{runId}/intervene`)

- **Desligar aeração por tempo indeterminado (`durationMinutes: null`):**
  ```json
  {
    "action": "INJECT",
    "eventType": "AERATION_OFF",
    "params": { "durationMinutes": null }
  }
  ```
- **Religar aeração:**
  ```json
  {
    "action": "RESTORE_AERATION",
    "eventType": "AERATION_OFF"
  }
  ```
- **Alterar temperatura da água:**
  ```json
  {
    "action": "ADJUST_TEMP",
    "eventType": "TEMP_CHANGE",
    "params": { "targetTempCelsius": 31.5 }
  }
  ```
- **Injetar superalimentação imediata:**
  ```json
  {
    "action": "INJECT",
    "eventType": "OVERFEEDING",
    "params": { "extraFeedKg": 12.5 }
  }
  ```
- **Cancelar falha agendada futura (ex.: no preset `POWER_OUTAGE` antes do minuto 120):**
  ```json
  {
    "action": "CANCEL_SCHEDULED",
    "eventType": "AERATION_OFF",
    "targetEventId": "22222222-2222-2222-2222-222222222201"
  }
  ```

---

## 6. Snapshot, Stream SSE e Comparação (`GET`)

1. **Snapshot completo (série temporal, eventos, alertas e métricas finais):**
   - `GET /api/runs/{runId}`
2. **Histórico paginado/filtrado:**
   - `GET /api/runs?status=COMPLETED&limit=10`
3. **Stream SSE ao vivo (PowerShell, pois o Swagger UI não mantém streaming contínuo):**
   ```powershell
   curl.exe -N "http://localhost:8080/api/runs/<RUN_ID>/stream?afterMinute=-1"
   ```
4. **Comparação Cenário A vs. B (após `runA` e `runB` finalizarem):**
   - `GET /api/runs/compare?runA=<RUN_A_ID>&runB=<RUN_B_ID>`

---

## 7. Testes Negativos (Validação RFC 7807 `ProblemDetail`)

- **`400 Bad Request` (`SET_SPEED` sem `speedMultiplier`):**
  ```json
  { "action": "SET_SPEED" }
  ```
- **`400 Bad Request` (`OVERFEEDING` com `extraFeedKg` inválido):**
  ```json
  {
    "action": "INJECT",
    "eventType": "OVERFEEDING",
    "params": { "extraFeedKg": 0 }
  }
  ```
- **`404 Not Found`:** consultar `GET /api/runs/00000000-0000-0000-0000-000000000000`.
- **`409 Conflict`:** enviar `POST /api/runs/{runId}/control` para uma execução que já esteja `COMPLETED` ou `STOPPED`, ou chamar `GET /api/runs/compare` com uma execução ainda `RUNNING`.
