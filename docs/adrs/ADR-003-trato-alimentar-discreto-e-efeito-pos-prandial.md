# ADR-003: Trato Alimentar Discreto e Resposta Metabólica Pós-Prandial

- **Status:** Implementado (motor biológico no `simulation-engine`, contratos `MEAL_FEED`/`CANCEL_NEXT_MEAL` no `core-api` e visualização na `Tela 2`)
- **Data:** 2026-12-29
- **Contexto relacionado:** [ADR-001](ADR-001-streaming-ao-vivo-e-intervencao.md), [biological-formulas.md](../domain/biological-formulas.md), [biology.go](../../simulation-engine/internal/simulation/biology.go), [Design Spec do Motor Biológico](../superpowers/specs/2026-12-29-trato-alimentar-discreto-motor-design.md), [Spec de Contratos e Mensageria](../superpowers/specs/2026-12-29-trato-alimentar-contratos-mensageria-design.md) e [Spec da Tela 2](../superpowers/specs/2026-12-29-trato-alimentar-tela2-design.md)

---

## 1. Contexto

Atualmente, o domínio (`BatchConfig.feedMealsPerDay`) coleta e valida o número de tratos diários (`>= 1`) no `core-api` e o envia ao `simulation-engine`. No entanto, em `stepFeedingAndGrowth` ([biology.go](../../simulation-engine/internal/simulation/biology.go#L203-L209)), a ração diária planejada ainda é diluída de forma contínua, minuto a minuto (`CalculateDailyFeedAmountKg / 1440.0`).

Na operação real de um sistema RAS com tilápias:
- O trato é aplicado em **pulsos discretos** (horários definidos ao longo do dia), mesmo quando a quantidade diária total está dentro da taxa recomendada.
- A ingestão imediata desencadeia resposta metabólica pós-prandial (**Specific Dynamic Action — SDA**), gerando ondas de demanda de oxigênio e excreção de amônia que pressionam aeração e biofiltro nas horas seguintes.

---

## 2. Pesquisa e Embasamento Fisiológico (Tilápia em RAS)

Com base na literatura de engenharia de RAS e fisiologia pós-prandial de tilápias:

1. **Consumo de Oxigênio ($MO_2$ / SDA):**
   - Começa a subir entre **30 e 60 minutos** após o trato, devido à atividade alimentar e ao custo energético da digestão e assimilação.
   - Atinge pico entre **2 e 4 horas** pós-trato, podendo elevar a demanda metabólica de oxigênio para **1,5× a 2,2×** a taxa basal (dependendo de temperatura, tamanho da ração e proteína).
   - Retorna gradualmente à linha de base entre **8 e 12 horas** após o trato.

2. **Excreção de Amônia Total (TAN):**
   - Sobe logo após a digestão e desaminação proteica nas brânquias.
   - Atinge pico entre **3 e 6 horas** pós-trato (em nível várias vezes superior ao basal em jejum), podendo permanecer elevada por **12 a 16 horas** em dietas de maior teor proteico.

3. **Efeito da Frequência de Tratos:**
   - Poucos tratos concentrados (ex.: 2×/dia) produzem **picos agudos** de queda de OD e choque de carga de TAN no biofiltro.
   - Maior fracionamento (ex.: 4× a 6×/dia) achata as curvas pós-prandiais, mantendo o sistema mais estável.

4. **Modulação por Temperatura:**
   - Temperaturas mais altas na faixa ótima (28–30 °C) aceleram a digestão, antecipando e intensificando os picos de $MO_2$ e TAN.

---

## 3. Decisão Implementada

1. **Agendamento Discreto de Tratos (`MEAL_FEED`) e Contratos:**
   - `BatchConfig.mealMinutesOfDay` (opcional) permite definir horários explícitos; quando omitido, `ResolveMealMinutes` no `simulation-engine` distribui `feedMealsPerDay` na janela diurna padrão `07:00–19:00`.
   - Eventos `MEAL_FEED` são publicados em `simulation.event.applied` no minuto do disparo (`status: "APPLIED"` com `hypoxiaSkipped`, `ingestedKg`, `uneatenFeedKg`, ou `status: "CANCELLED"` quando suprimido pela intervenção `CANCEL_NEXT_MEAL`). Eventos futuros não são publicados no broker; a agenda futura é derivada no front-end a partir de `config.batch`.

2. **Curva Pós-Prandial de SDA e Excreção de TAN:**
   - Substituída a diluição uniforme `1/1440` por pulso discreto no minuto do trato + modelo compartimental de digestão/assimilação parametrizado por temperatura (`biology.go`), modulando:
     - Pico de demanda de OD entre **2–4h** pós-trato;
     - Pico de produção de TAN entre **3–6h** pós-trato;
     - Sobra imediata (`UneatenFeedKg`) quando `OD < 3,0 mg/L` no instante do trato (`hypoxiaSkipped: true`).

3. **Visibilidade na Interface (`Tela 2 · V2-A`):**
   - `ActionTimelineCard` exibe tratos junto a `scheduledFaults` com filtro rápido (`Todos | Falhas | Tratos`), colapsando tratos futuros para mostrar apenas o próximo trato acionável (`Cancelar` → `CANCEL_NEXT_MEAL`) e destacando `hypoxiaSkipped` em `WARNING`.
   - `TankSchematicCard` exibe o regime `Trato N×/dia` no esquema do tanque.
   - `TelemetryCharts` marca cada trato aplicado com linha vertical pontual (`🍽️ HHhMM` / âmbar em hipóxia), sem faixa sombreada pós-prandial para não competir com `faultWindows`, com compactação adaptativa por densidade (`🍽️`) e barra única de zoom/pan sincronizado para execuções longas.

---

## 4. Consequências e Trade-offs

- **Prós:** Aumenta drasticamente a fidelidade didática e operacional do simulador (mostra por que dividir o trato em mais vezes protege o OD e o biofiltro), e dá sentido real ao campo `feedMealsPerDay`.
- **Contras / Atenções:**
  - Altera os valores absolutos de curvas em cenários de referência; os testes de regressão biológica em `simulation-engine` foram atualizados para o novo comportamento.
  - Optou-se por marcadores pontuais nos gráficos (em vez de faixas sombreadas pós-prandiais) para preservar contraste com `faultWindows` e legibilidade em simulações de múltiplos dias.
