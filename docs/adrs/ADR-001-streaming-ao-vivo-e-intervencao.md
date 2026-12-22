# ADR-001: Streaming ao Vivo, Recuperação Pós-Reload e Intervenção em Tempo de Execução

- **Status:** Aceito (descoberta orientada à prototipação)
- **Data:** 2026-12-21
- **Contexto relacionado:** [simulador-ras-contexto-inicial-e-arquitetura.md](../simulador-ras-contexto-inicial-e-arquitetura.md) e [frontend-ux-diretrizes.md](../frontend-ux-diretrizes.md)

---

## 1. Contexto

Durante a prototipação das telas no Figma (`03 · Protótipo`), identificou-se que:
1. A tela de acompanhamento (`Tela 2 · Proposta 2A`) precisa operar como um simulador vivo: pausar/retomar, acelerar velocidade (`1x`–`10x`), avançar até o fim, parar antecipadamente e **injetar ou ajustar falhas dinamicamente** com parâmetros definidos pelo usuário.
2. O usuário pode recarregar a página (`F5`) acidentalmente durante uma simulação em andamento sem perder os dados já emitidos.
3. A visualização pós-execução foi separada em **Relatório Individual (`Tela 3A`)** e **Comparação opcional (`Tela 3B`)**.

Essas necessidades revelaram extensões nos contratos entre `frontend`, `core-api` (Java/Spring Boot), `RabbitMQ` e `simulation-engine` (Go).

---

## 2. Decisões

### 2.1. `core-api` como Ponte `RabbitMQ → SSE` (Nunca Browser Direto no Broker)
- O `frontend` **não** consome filas do RabbitMQ diretamente (evita exposição de credenciais, acoplamento à topologia de filas e quebra da fronteira de domínio).
- O `core-api` consome `simulation.telemetry.tick` e `simulation.alert.triggered` do RabbitMQ e os entrega ao `frontend` via **Server-Sent Events (SSE)**.

### 2.2. Resiliência a Reload (`GET` Snapshot + `SSE` Incremental)
- Conforme o `core-api` consome ticks, alertas e intervenções do RabbitMQ, persiste as séries temporais e eventos no **PostgreSQL** (podendo usar **Redis** para leitura rápida do estado corrente).
- Ao abrir ou recarregar a `Tela 2`:
  1. O `frontend` consulta **`GET /api/runs/{runId}`** para hidratar estado atual (`status`, velocidade, minuto simulado, séries já emitidas, alertas e eventos).
  2. Em seguida, abre **`GET /api/runs/{runId}/stream?afterMinute={ultimoMinuto}`** para receber apenas os eventos incrementais sem perda nem duplicação.

### 2.3. Novos Estados e Comandos de Controle/Intervenção
- **Estados de `SimulationRun`:** estender `PENDING | RUNNING | COMPLETED | FAILED` com **`PAUSED`** e **`STOPPED`** (interrupção antecipada via `Parar agora`).
- **Comandos publicados pelo `core-api` para o `simulation-engine` via RabbitMQ:**
  - `simulation.command.control`: `{ runId, action: "PAUSE" | "RESUME" | "SET_SPEED" | "FAST_FORWARD" | "STOP", speedMultiplier?: 1 | 2 | 5 | 10 }`
  - `simulation.command.intervene`: `{ runId, action: "INJECT" | "RESTORE_AERATION" | "ADJUST_TEMP" | "CANCEL_SCHEDULED", eventType: "AERATION_OFF" | "TEMP_CHANGE" | "OVERFEEDING", params: { durationMinutes?, targetTempCelsius?, extraFeedKg? }, eventId? }`
- **Validação física no domínio (`core-api` + `simulation-engine`):**
  - `AERATION_OFF`: estado contínuo reversível (`RESTORE_AERATION`).
  - `TEMP_CHANGE`: variável contínua ajustável para novo alvo (`ADJUST_TEMP`).
  - `OVERFEEDING`: evento pontual — só pode ser cancelado enquanto agendado (`CANCEL_SCHEDULED`); após executado, é **irreversível**.

---

## 3. Consequências e Trade-offs

- **Prós:** Mantém as fronteiras limpas (front-end não conhece RabbitMQ nem calcula biologia), garante recuperação determinística após reload e alinha o motor Go às regras reais da aquicultura.
- **Contras / Atenções:**
  - Exige que o loop de ticks no `simulation-engine` escute canais de controle/intervenção de forma não bloqueante (ex.: `select` em goroutine dedicada por execução) e que o `core-api` suporte persistência incremental de telemetria antes do término da simulação.
  - No modo `FAST_FORWARD` (ou multiplicadores altos como `10x`), o `simulation-engine` deve agrupar a publicação de telemetria em lotes (ou por intervalo de tempo real) antes de enviar ao RabbitMQ, evitando *flooding* de mensagens e de eventos SSE até o `simulation.run.completed`.
