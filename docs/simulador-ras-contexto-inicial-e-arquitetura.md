# Simulador RAS (Digital Twin Simplificado) — Contexto Inicial do Projeto

## 1. Visão Geral e Objetivo

O **Simulador RAS** (*Recirculating Aquaculture System*) é uma plataforma de simulação de cenários ("e se...") voltada para a criação intensiva de tilápias. O projeto nasce com um duplo propósito:

1. **Propósito de Aprendizado e Domínio:** Permitir que iniciantes, entusiastas ou produtores testem hipóteses operacionais (ex.: aumento de densidade, falha de energia/aeração, variação de temperatura, superalimentação) e observem o comportamento acoplado das variáveis biológicas e financeiras **sem risco real de perda de biomassa**.
2. **Propósito Técnico (Portfólio):** Comprovar domínio prático em **engenharia de software distribuída** — fugindo de projetos genéricos — aplicando **Go** (concorrência, worker pools, processamento em ticks/séries temporais), **Java com Spring Boot** (DDD, Clean Architecture, transações consistentes), mensageria, cache/idempotência e observabilidade em um escopo enxuto (MVP de 2 a 3 semanas).

---

## 2. O Problema Real (Domínio de Negócio)

Sistemas RAS operam em alta densidade (tipicamente de $50$ a $150\text{ kg/m}^3$), o que significa que pequenas falhas se tornam críticas rapidamente:

* **Oxigênio Dissolvido (OD):** O parâmetro mais sensível. Idealmente mantido em $\ge 5{,}0\text{ mg/L}$ (faixa de alerta entre $3{,}0$ e $4{,}9\text{ mg/L}$); quedas abaixo de $3{,}0\text{ mg/L}$ causam estresse severo, hipóxia e risco de mortalidade rápida. *(Referência canônica dos parâmetros em [water-quality-parameters.md](domain/water-quality-parameters.md)).*
* **Custo de Ração e Conversão Alimentar (CA):** A ração representa cerca de **45% a 65%** do custo total de produção. O manejo eficiente busca uma Conversão Alimentar abaixo de $1{,}2$ (e idealmente nunca acima de $1{,}5$).
* **Qualidade da Água (pH, Temperatura e Amônia):** Variáveis interdependentes. O aumento da temperatura acelera o metabolismo (maior consumo de oxigênio e excreção), enquanto o excesso de ração degrada a água e sobrecarrega o biofiltro.

---

## 3. Arquitetura e Proposta de Infraestrutura

A solução é desenhada como um **ecossistema distribuído enxuto**, orquestrado localmente via **Docker Compose**, separando claramente as responsabilidades entre **gestão de domínio** e **computação concorrente de simulação**.

### Diagrama Lógico

```text
[ Interface Web (React) ]
                     │  REST + SSE (Snapshot + Stream)
                     ▼
   ┌───────────────────────────────────────┐
   │  API Core & Cenários (Java / Spring)  │◄──── PostgreSQL (Cenários, Tanques,
   │  - DDD / Clean Architecture           │      Lotes, Biometrias, Resultados)
   │  - Presets "E se..." & Comparação     │
   └──────────────────┬────────────────────┘
                      │  Publica comando: simulation.started
                      ▼
               [ RabbitMQ ]
                      │  Consome comandos / Publica telemetria e alertas
                      ▼
   ┌───────────────────────────────────────┐
   │  Motor de Simulação (Go Worker Pool)  │◄──── Redis (Estado rápido / Janela
   │  - Goroutines & Channels (Ticks)      │      deslizante / Blacklist TTL)
   │  - Física & Biologia Simplificada     │
   │  - Detecção de Anomalias & Retry      │
   └───────────────────────────────────────┘
```

### Stack e Responsabilidades

| Componente | Tecnologia | Papel no Projeto |
| :--- | :--- | :--- |
| **Core API** | Java 21 + Spring Boot | Cadastro de tanques/cenários, presets, regras de negócio de biomassa/CA, comparação entre simulações (**Cenário A vs. B**), migrações (Flyway) e testes com **Testcontainers**. |
| **Simulation Engine** | Go (Goroutines / Channels) | Executa os *ticks* de tempo acelerado (ex.: $1\text{ s}$ real $= 10\text{ min}$ simulados), simula múltiplos tanques em paralelo, calcula variáveis interdependentes e detecta anomalias. |
| **Mensageria** | RabbitMQ | Desacopla o disparo de simulações (`commands`), o fluxo de telemetria (`telemetry.events`) e o disparo de alertas críticos (`alerts.critical`) com suporte a **DLQ** (*Dead Letter Queue*). |
| **Banco Relacional** | PostgreSQL | Persistência consistente de cenários, parâmetros iniciais, histórico de execuções, resumos comparativos e séries temporais agregadas. |
| **Cache & Resiliência** | Redis | Armazena estado transitório dos tanques, janela deslizante para detecção de queda brusca de OD e **blacklist com TTL** para deduplicação de alertas (evitando spam enquanto o tanque permanece crítico). |
| **Front-end** | React | Prototipado previamente no Figma ([diretrizes de UX](frontend-ux-diretrizes.md)); consome snapshot REST + stream SSE do `core-api` para configurar cenários, acompanhar execuções ao vivo, injetar intervenções e comparar resultados (**Cenário A vs. B**). |

---

## 4. Modelo de Dados e Fórmulas Simplificadas (MVP)

Para manter o projeto viável e compreensível sem exigir um simulador bioquímico acadêmico completo, usamos aproximações realistas e configuráveis.

### Entidades Principais (Core Java)

* **Tank (Tanque):** `id`, `name`, `volumeM3`, `maxDensityKgM3`, `aerationCapacity`.
* **SimulationScenario (Cenário):** `id`, `name`, `tankId`, `fishCount`, `initialAvgWeightGrams`, `waterTempCelsius`, `dailyFeedRatePercent`, `durationSimulatedHours`, `injectedFaults` (lista de eventos programados, ex.: queda de energia).
* **SimulationRun (Execução):** `id`, `scenarioId`, `status` (`PENDING`, `RUNNING`, `PAUSED`, `COMPLETED`, `STOPPED`, `FAILED`), `startedAt`, `finishedAt`, `summaryMetrics`.
* **FaultEvent (Falha / Intervenção):** `type` (presets em [failure-scenarios.md](domain/failure-scenarios.md); intervenções ao vivo em [ADR-001](adrs/ADR-001-streaming-ao-vivo-e-intervencao.md): `AERATION_OFF`, `TEMP_CHANGE`, `OVERFEEDING`), `startMinute`, `durationMinutes`, `intensity`.

### Regras e Cálculos a cada *Tick* (Motor Go)

* **Biomassa Total ($B$):**

  $$
  B = \frac{N \times W_{\text{médio}}}{1000}
  $$

  *(onde $N$ é a quantidade de peixes vivos e $W_{\text{médio}}$ é o peso médio em gramas).*

* **Conversão Alimentar ($\text{CA}$):**

  $$
  \text{CA} = \frac{R_{\text{fornecida}}}{\Delta B}
  $$

  *(onde $R_{\text{fornecida}}$ é a ração acumulada e $\Delta B$ é o ganho de biomassa no período).*

* **Dinâmica Simplificada de Oxigênio Dissolvido ($\text{OD}$):**

  $$
  \text{OD}_{t} = \text{OD}_{t-1} + \text{Aeração}(t) - \text{Consumo}(B, T)
  $$

  Se $\text{OD}_t$ entrar na faixa crítica ($< 3{,}0\text{ mg/L}$), o motor emite um evento `DOBelowCriticalThreshold` (`CRITICAL`) e aplica uma taxa de mortalidade proporcional ao tempo de exposição. *(Fórmulas completas e invariantes em [biological-formulas.md](domain/biological-formulas.md)).*

* **Dinâmica Simplificada de pH / Amônia:** Aumentam conforme a ração fornecida não consumida/excretada e são reduzidos gradualmente pela eficiência configurada do biofiltro.

---

## 5. Contratos de Eventos (RabbitMQ)

* `simulation.command.start`: Publicado pelo **Java**, consumido pelo **Go**. Contém o `runId`, parâmetros do tanque, lote e falhas programadas.
* `simulation.command.control` / `simulation.command.intervene`: Publicados pelo **Java** e consumidos pelo **Go** para controle temporal (`PAUSE`, `RESUME`, `SET_SPEED`, `FAST_FORWARD`, `STOP`) e intervenções ao vivo (detalhes em [ADR-001](adrs/ADR-001-streaming-ao-vivo-e-intervencao.md)).
* `simulation.telemetry.tick`: Publicado pelo **Go** (em lotes ou a cada intervalo configurado). Permite salvar séries temporais e atualizar dashboards.
* `simulation.alert.triggered`: Publicado pelo **Go** após passar pela deduplicação com TTL no **Redis**. Contém `runId`, `severity` (`WARNING`, `CRITICAL`), `metric` (`OXYGEN`, `PH`, `AMMONIA`) e `value`.
* `simulation.run.completed`: Publicado pelo **Go** ao término da simulação com o consolidado final (biomassa final, mortalidade acumulada, CA estimada e quantidade de alertas).

---

## 6. Cenários "E se..." Prontos para Demonstração

Incluir **presets** prontos no seed do banco de dados facilita testar o projeto logo após o `docker compose up` (especificação completa de causa, limiares e eventos em [failure-scenarios.md](domain/failure-scenarios.md)):

1. **Cenário Base (Estável):** Densidade moderada ($60\text{ kg/m}^3$), temperatura ideal ($27\ ^\circ\text{C}$), sem falhas.
2. **Queda de Energia (`POWER_OUTAGE`):** Desliga aeradores e bombas (ex.: $60\text{ minutos}$ no pico de biomassa) para observar a queda rápida de OD e o disparo de alertas deduplicados.
3. **Superdensidade (`OVERSTOCKING_CARRYING_CAPACITY`):** Testa o limite de suporte do tanque (ex.: $110\text{ kg/m}^3$), acúmulo de $\text{CO}_2$ e impacto no consumo de oxigênio.
4. **Superalimentação (`OVERFEEDING`):** Aumenta a oferta de ração acima do recomendado para evidenciar piora da CA, queda de OD por DBO e acúmulo de amônia.
5. **Saturação ou Falha do Filtro (`FILTER_SATURATION_OR_FAILURE`):** Simula colmatação do filtro mecânico/biofiltro com elevação de sólidos, nitrito ($\text{NO}_2^-$) e degradação da nitrificação.

---

## 7. Roadmap Enxuto de MVP (3 Semanas)

* **Semana 1 — Fundação e Contratos:**

  * Estruturar repositório (monorepo com `/core-api`, `/simulation-engine` e `/docs/adrs`).
  * Subir `docker-compose.yml` com PostgreSQL, Redis e RabbitMQ.
  * Modelar entidades, migrações Flyway e endpoints básicos no **Java (Spring Boot)**.
  * Definir ADRs iniciais (ex.: *ADR-001: Por que separar o motor em Go da API em Java?* e *ADR-002: Estratégia de deduplicação de alertas com Redis TTL*).

* **Semana 2 — Motor em Go e Resiliência:**

  * Implementar consumo de `simulation.command.start` e o *worker pool* de simulação em **Go**.
  * Implementar cálculo por *tick* (OD, biomassa, CA, mortalidade) e injeção de falhas.
  * Adicionar janela deslizante e blacklist/TTL no **Redis** + retry com backoff exponencial e DLQ no **RabbitMQ**.

* **Semana 3 — Qualidade, Comparação e Vitrine:**

  * Implementar endpoint de comparação **Cenário A vs. Cenário B** na API Java.
  * Escrever testes unitários (Go + JUnit) e de integração (Testcontainers no Java).
  * Documentar `README.md` com diagrama de arquitetura, instruções de execução em 1 comando e exemplos visuais (prints/GIF ou vídeo curto de demonstração).