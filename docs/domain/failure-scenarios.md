# Especificação de Cenários de Falha (Presets) — Simulador RAS (`failure-scenarios.md`)

Escopo: Definição dos cenários de falha (*presets*) para o motor de simulação em Go de um Sistema de Recirculação de Água (RAS) voltado ao cultivo de tilápias (*Oreochromis niloticus*).

> **Rastreabilidade de fontes:** Todas as sequências causais, limites numéricos e ações corretivas são baseadas exclusivamente nas fontes do projeto (FAO, CMFRI, Embrapa e Guia Técnico Despesca). Parâmetros sem constante numérica explícita nas fontes são marcados como `[não especificado nas fontes / configurável no simulador]`.

---

## Resumo de Eventos e Severidades para o Motor em Go

| Cenário (Preset ID) | Severidade Inicial | Severidade Máxima | Principais Eventos de Alerta Sugeridos |
| :--- | :--- | :--- | :--- |
| `POWER_OUTAGE` | `CRITICAL` | `CRITICAL` | `PowerOutageStarted`, `WaterFlowStopped`, `DOBelowCriticalThreshold`, `CO2AboveUnfavourableThreshold`, `NH3ToxicSpike`, `BiofilterAnaerobicRisk` |
| `OVERFEEDING` | `WARNING` | `CRITICAL` | `UneatenFeedAccumulation`, `SuspendedSolidsHigh`, `BODHigh`, `DOBelowOptimal`, `DOBelowCriticalThreshold`, `BiofilterOrganicOverload` |
| `OVERSTOCKING_CARRYING_CAPACITY` | `WARNING` | `CRITICAL` | `CarryingCapacityExceeded`, `CO2AccumulationWarning`, `CO2Critical`, `TankOutletDOTooLow`, `DOBelowCriticalThreshold`, `TurbidityAndSolidsRising` |
| `FILTER_SATURATION_OR_FAILURE` | `WARNING` | `CRITICAL` | `MechanicalFilterSaturated`, `BiofilterFlowReduced`, `BiofilterBlowerFailure`, `NitriteElevated`, `NitriteToxicLevel`, `NitrificationDegraded`, `HydrogenSulfideDetected` |

---

## Cenário 1: Queda de Energia / Parada de Aerador e Bombas (`POWER_OUTAGE`)

### Condição Inicial / Gatilho da Falha
- Interrupção do fornecimento de energia elétrica (problema recorrente em áreas rurais segundo Embrapa Boletim 378), falha de fusível, parada das bombas de recalque ou falha do soprador/aerador (FAO Cap. 2 e Fig. 5.7).

### Sequência Causal de Degradação dos Parâmetros
1. **Cessação imediata do fluxo e da aeração:** As bombas param de recircular a água pelos tanques, filtro mecânico, biofiltro e coluna desgaseificadora (*stripping*); aeradores e sopradores são desligados.
2. **Queda rápida de Oxigênio Dissolvido (OD):** A respiração contínua dos peixes consome o OD residual dentro do tanque sem reposição de água aerada/oxigenada.
3. **Acúmulo de Gás Carbônico ($\text{CO}_2$):** Sem desgaseificação e circulação, o $\text{CO}_2$ excretado pelas brânquias acumula-se no tanque, dificultando a respiração mesmo enquanto houver OD residual e tendendo a reduzir o pH.
4. **Acúmulo agudo de Amônia ($\text{TAN}$ / $\text{NH}_3$):** Como a água não circula sobre o biofiltro, a amônia excretada pelos peixes não é oxidada a nitrato e acumula-se rapidamente na água do tanque (Embrapa Boletim 378 registrou elevação para $1,7\text{ mg/L}$ de $\text{NH}_3$ em decorrência de falta de energia).
5. **Anaerobiose no biofiltro:** A ausência de fluxo e aeração no biofiltro cria zonas anaeróbicas, provocando queda de nitrato e possível geração de gás sulfídrico ($\text{H}_2\text{S}$).

### Limites Críticos Atingidos e Riscos à Biomassa
- **$\text{OD}$:** $< 4\text{–}5\text{ mg/L}$ (alerta) $\rightarrow$ $< 3,0\text{ mg/L}$ ou $< 40\%$ de saturação (estresse severo e hipóxia; parâmetro mais urgente).
- **$\text{NH}_3$:** $> 0,02\text{ mg/L}$ (tóxico) / $> 0,025\text{ mg/L}$ (desfavorável em RAS) $\rightarrow$ picos agudos podem causar mortalidade em massa em poucas horas.
- **$\text{CO}_2$:** $> 10\text{–}15\text{ mg/L}$ (pode anestesiar os peixes e dificultar a respiração) / $> 15\text{ mg/L}$ (desfavorável em RAS).
- **$\text{H}_2\text{S}$:** Qualquer concentração detectável gerada em condições anaeróbicas é extremamente tóxica e letal aos peixes.

### Ação Corretiva e Critério de Recuperação Esperado
- **Ação imediata (automática/emergencial):** Abertura de válvula magnética para injeção de oxigênio puro de emergência nos tanques via difusores (precaução nº 1 segundo a FAO).
- **Tempo de resposta operacional:** Intervenção humana recomendada em $< 20\text{ minutos}$ (mesmo com backup automático) e restabelecimento das bombas principais via gerador elétrico a combustível em no máximo $\sim 1\text{ hora}$ para evitar acúmulo tóxico de amônia.
- **Manejo alimentar:** Suspender a alimentação para reduzir o metabolismo e a demanda de $\text{O}_2$ dos peixes.
- **Critério de recuperação:** Bombas e aeradores operacionais; $\text{OD} \ge 4\text{–}5\text{ mg/L}$ ($\ge 70\%$ saturação); $\text{CO}_2 \le 15\text{ mg/L}$; $\text{NH}_3 < 0,01\text{ mg/L}$; ausência de $\text{H}_2\text{S}$ no biofiltro.

### Severidade e Tipos de Evento/Alerta (Motor Go)
- **Severidade:** `CRITICAL` desde o tick da falha.
- **Eventos sugeridos:**
  - `PowerOutageStarted` (`CRITICAL`)
  - `WaterFlowStopped` (`CRITICAL`)
  - `DOBelowCriticalThreshold` (`CRITICAL`, quando $\text{OD} < 3,0\text{ mg/L}$ ou $< 40\%$)
  - `CO2AboveUnfavourableThreshold` (`CRITICAL`, quando $\text{CO}_2 > 15\text{ mg/L}$)
  - `NH3ToxicSpike` (`CRITICAL`, quando $\text{NH}_3 > 0,02\text{ mg/L}$)
  - `BiofilterAnaerobicRisk` (`CRITICAL`, se fluxo zerado exceder janela configurável sem aeração)

---

## Cenário 2: Superalimentação — Excesso de Ração Não Consumida (`OVERFEEDING`)

### Condição Inicial / Gatilho da Falha
- Oferta de ração superior à capacidade de ingestão da biomassa, ou manutenção da taxa de arraçoamento padrão quando a voracidade cai (ex.: temperatura fora de $26\text{–}30\text{ °C}$, baixa transparência ou hipóxia incipiente).

### Sequência Causal de Degradação dos Parâmetros
1. **Acúmulo de sólidos orgânicos:** A ração não consumida permanece na coluna d'água/fundo e soma-se às fezes, elevando os sólidos suspensos ($\text{SS}$) e a turbidez.
2. **Aumento da DBO e queda de OD:** Bactérias heterotróficas decompõem a matéria orgânica acumulada, elevando a Demanda Biológica de Oxigênio ($\text{BOD}$), consumindo $\text{O}_2$ e liberando $\text{CO}_2$ e amônia adicional.
3. **Sobrecarga do filtro mecânico e do biofiltro:** A carga orgânica excede a capacidade de remoção de sólidos; partículas finas alcançam o biofiltro e estimulam o crescimento excessivo de bactérias heterotróficas sobre as nitrificantes.
4. **Degradação da nitrificação:** O biofilme nitrificante é prejudicado ou parcialmente colmatado, causando elevação simultânea de $\text{TAN}$ ($\text{NH}_3/\text{NH}_4^+$) e Nitrito ($\text{NO}_2^-$) (FAO Fig. 5.7).

### Limites Críticos Atingidos e Riscos à Biomassa
- **Sólidos Suspensos ($\text{SS}$):** $> 100\text{ mg/L}$ (normal em RAS: $25\text{ mg/L}$).
- **$\text{BOD}$:** $> 20\text{ mg/L}$ (normal em RAS: $5\text{–}20\text{ mg/L}$).
- **$\text{OD}$:** $< 4\text{–}5\text{ mg/L}$ (prejudica conversão alimentar) $\rightarrow$ $< 3,0\text{ mg/L}$ (hipóxia).
- **$\text{NH}_3$ e $\text{NO}_2^-$:** $\text{NH}_3 > 0,02\text{ mg/L}$ (tóxico); $\text{NO}_2^- > 0,5\text{ mg/L}$ (desfavorável) $\rightarrow$ $> 2,0\text{ mg/L}$ (tóxico, causando "doença do sangue marrom").
- **Risco biológico e zootécnico:** Entupimento parcial das brânquias por sólidos em suspensão, proliferação excessiva de patógenos que habitam essas partículas (CMFRI) e piora severa da Conversão Alimentar (CA).

### Ação Corretiva e Critério de Recuperação Esperado
- **Manejo imediato:** Reduzir a oferta na alimentação seguinte sempre que houver sobra, ou suspender totalmente a alimentação se a qualidade da água/OD estiver baixa; remover fisicamente a ração remanescente do tanque (Embrapa Boletim 378 e Manejo Alimentar).
- **Manutenção hidráulica:** Inspecionar e limpar o filtro mecânico/decantador e garantir que a taxa de alimentação não exceda as especificações do sistema (FAO Fig. 5.7).
- **Critério de recuperação:** Ausência de sobras acumuladas; $\text{SS} \le 25\text{ mg/L}$; $\text{BOD} \le 20\text{ mg/L}$; $\text{OD} \ge 5,0\text{ mg/L}$; $\text{NO}_2^- \le 0,5\text{ mg/L}$; $\text{NH}_3 < 0,01\text{ mg/L}$.

### Severidade e Tipos de Evento/Alerta (Motor Go)
- **Severidade:** `WARNING` na detecção de sobras/alta turbidez/DBO, escalando para `CRITICAL` se atingir hipóxia ou toxicidade nitrogenada.
- **Eventos sugeridos:**
  - `UneatenFeedAccumulation` (`WARNING`)
  - `SuspendedSolidsHigh` (`WARNING` se $25 < \text{SS} \le 100\text{ mg/L}$; `CRITICAL` se $\text{SS} > 100\text{ mg/L}$)
  - `BODHigh` (`WARNING`, quando $\text{BOD} > 20\text{ mg/L}$)
  - `DOBelowOptimal` (`WARNING` em $3,0 \le \text{OD} < 5,0\text{ mg/L}$) / `DOBelowCriticalThreshold` (`CRITICAL` em $\text{OD} < 3,0\text{ mg/L}$)
  - `BiofilterOrganicOverload` (`WARNING` $\rightarrow$ `CRITICAL` se $\text{NO}_2^- > 2,0\text{ mg/L}$ ou $\text{NH}_3 > 0,02\text{ mg/L}$)

---

## Cenário 3: Alta Densidade Acima da Capacidade de Suporte (`OVERSTOCKING_CARRYING_CAPACITY`)

### Condição Inicial / Gatilho da Falha
- Densidade de estocagem ($\text{kg/m}^3$) excede a capacidade de suporte projetada para o tanque e para os módulos de tratamento (por estocagem inicial excessiva ou crescimento contínuo da biomassa sem despesca parcial nem ampliação de vazão/oxigenação).
- *Nota:* O limite numérico comercial máximo de $\text{kg/m}^3$ para tilápia em RAS é `[não especificado nas fontes / configurável no simulador]`.

### Sequência Causal de Degradação dos Parâmetros
1. **Aumento proporcional da demanda metabólica:** Maior biomassa eleva o consumo total de $\text{O}_2$ e a produção diária de $\text{CO}_2$, $\text{TAN}$ e fezes proporcionais à ração ofertada (Embrapa Boletim 378; FAO Cap. 2).
2. **Acúmulo de $\text{CO}_2$ livre:** Em tanques com alta densidade de estocagem e circulação/desgaseificação insuficientes, o $\text{CO}_2$ livre sobe rapidamente (Guia Técnico).
3. **Acidificação e estresse respiratório:** O excesso de $\text{CO}_2$ tende a reduzir o pH e prejudica a respiração dos peixes mesmo quando ainda há oxigênio disponível na água.
4. **Saturação gradual do tratamento:** Condutividade elétrica, sólidos dissolvidos, sólidos suspensos e turbidez aumentam continuamente (Embrapa Boletim 378), pressionando filtro mecânico e biofiltro até a perda de eficiência na remoção de $\text{TAN}$ e $\text{NO}_2^-$.
5. **Depleção crônica de OD na saída:** A saturação de OD após passar pelo tanque cai abaixo do patamar típico de $\sim 70\%$, agravando a queda no biofiltro.

### Limites Críticos Atingidos e Riscos à Biomassa
- **$\text{CO}_2$:** $> 10\text{–}15\text{ mg/L}$ (efeito anestésico e dificuldade respiratória) $\rightarrow$ $> 15\text{ mg/L}$ (nível desfavorável em RAS).
- **$\text{OD}$:** $< 4\text{–}5\text{ mg/L}$ (reduz conversão alimentar) $\rightarrow$ $< 3,0\text{ mg/L}$ ou $< 40\%$ saturação (hipóxia).
- **$\text{SS}$, $\text{NH}_3$, $\text{NO}_2^-$:** $\text{SS} > 100\text{ mg/L}$; $\text{NH}_3 > 0,02\text{ mg/L}$; $\text{NO}_2^- > 0,5\text{ mg/L}$ (alerta) até $> 2,0\text{ mg/L}$ (tóxico).
- **Risco à biomassa:** Estresse crônico, queda de imunidade e abertura para doenças, redução do crescimento e mortalidade caso ocorra queda abrupta de oxigênio.

### Ação Corretiva e Critério de Recuperação Esperado
- **Redução de biomassa:** Despesca parcial ou classificação/redistribuição dos peixes para outros tanques até retornar à densidade suportada.
- **Reforço de gases:** Suplementação com oxigênio puro (cone de oxigênio a $\sim 1,4\text{ bar}$ ou plataforma de baixo *head* a $\sim 0,1\text{ bar}$, elevando a entrada para $100\text{–}300\%$ de saturação) e aumento da eficiência de desgaseificação (*trickling filter* / *stripping*).
- **Ajuste operacional:** Aumentar frequência de limpeza dos filtros e vazão de recirculação/renovação de água.
- **Critério de recuperação:** Densidade dentro do limite configurado; $\text{CO}_2 \le 15\text{ mg/L}$ (ideal $10\text{–}15\text{ mg/L}$); $\text{OD} \ge 70\%$ na saída do tanque ($\ge 4\text{–}5\text{ mg/L}$); $\text{NH}_3 < 0,01\text{ mg/L}$.

### Severidade e Tipos de Evento/Alerta (Motor Go)
- **Severidade:** `WARNING` ao ultrapassar a densidade configurada ou elevar $\text{CO}_2 > 10\text{ mg/L}$; `CRITICAL` quando $\text{OD} < 3,0\text{ mg/L}$, $\text{CO}_2 > 15\text{ mg/L}$ ou $\text{NH}_3 > 0,02\text{ mg/L}$.
- **Eventos sugeridos:**
  - `CarryingCapacityExceeded` (`WARNING`)
  - `CO2AccumulationWarning` (`WARNING` em $10 < \text{CO}_2 \le 15\text{ mg/L}$) / `CO2Critical` (`CRITICAL` em $\text{CO}_2 > 15\text{ mg/L}$)
  - `TankOutletDOTooLow` (`WARNING` se $< 70\%$ saturação) / `DOBelowCriticalThreshold` (`CRITICAL` se $< 3,0\text{ mg/L}$)
  - `TurbidityAndSolidsRising` (`WARNING`)

---

## Cenário 4: Falha ou Saturação do Filtro Mecânico / Biofiltro (`FILTER_SATURATION_OR_FAILURE`)

### Condição Inicial / Gatilho da Falha
- **Filtro mecânico:** Ausência de limpeza rotineira/retrolavagem (Embrapa Boletim 378 aponta necessidade de limpeza periódica — ex. a cada 30 dias em sistema simples — que não foi realizada), entupimento de bicos aspersores do filtro de tambor ou falha na rotação/drenagem de lodo (FAO Cap. 2 e Cap. 5).
- **Biofiltro:** Falta de retrolavagem semanal/mensal ou de escovação quinzenal da placa perfurada superior, fechamento parcial de válvulas de entrada, excesso de aeração danificando o biofilme ou perda de aeração por falha no soprador (FAO Fig. 5.7, Cap. 2 e Cap. 5; CMFRI).

### Sequência Causal de Degradação dos Parâmetros
1. **Escape/retorno de sólidos:** Com o filtro mecânico saturado ou falho, fezes e restos de ração não são retidos ou retornam ao sistema, elevando $\text{SS}$, turbidez e $\text{BOD}$.
2. **Colmatação do biofiltro:** Os sólidos orgânicos não filtrados atingem o biofiltro, favorecendo bactérias heterotróficas que bloqueiam os espaços livres da mídia e competem por $\text{O}_2$ com as nitrificantes.
3. **Queda de vazão e anaerobiose:** O bloqueio reduz o fluxo de água pelo biofiltro; sem oxigenação adequada, instauram-se processos anaeróbicos com queda de nitrato ($\text{NO}_3^-$), aumento local de alcalinidade e produção de $\text{H}_2\text{S}$ (odor de ovo podre durante limpeza) (FAO Fig. 5.7).
4. **Colapso parcial ou total da nitrificação:** A oxidação de amônia a nitrito e de nitrito a nitrato falha, causando acúmulo sequencial ou simultâneo de $\text{TAN}$ ($\text{NH}_3$) e $\text{NO}_2^-$ (agravado se $\text{pH} < 7,0$ ou temperatura fora de $10\text{–}35\text{ °C}$).

### Limites Críticos Atingidos e Riscos à Biomassa
- **$\text{SS}$ e $\text{BOD}$:** $\text{SS} > 100\text{ mg/L}$; $\text{BOD} > 20\text{ mg/L}$.
- **$\text{NO}_2^-$ (Nitrito):** $> 0,5\text{ mg/L}$ (desfavorável em RAS) $\rightarrow$ $> 2,0\text{ mg/L}$ (tóxico; bloqueia transporte de oxigênio no sangue — "doença do sangue marrom", fazendo peixes boquejarem na superfície mesmo com OD normal).
- **$\text{NH}_3$:** $> 0,02\text{ mg/L}$ (tóxico) / $> 0,025\text{ mg/L}$ (desfavorável em RAS).
- **$\text{H}_2\text{S}$:** Qualquer produção anaeróbica representa risco letal imediato se liberada para os tanques.
- **Riscos físicos/sanitários:** Irritação/obstrução parcial das brânquias por partículas e proliferação de patógenos nas partículas em suspensão.

### Ação Corretiva e Critério de Recuperação Esperado
- **Filtro mecânico:** Limpeza/retrolavagem imediata dos elementos filtrantes, desobstrução dos bicos aspersores e descarte do lodo acumulado (decantador/bandeja de lodo).
- **Biofiltro (manutenção padrão):** Isolar (*shunt*) o biofiltro, realizar retrolavagem com ar comprimido para desprender matéria orgânica acumulada, drenar e descartar a água suja antes de reconectar; escovar a placa perfurada superior e verificar válvulas/soprador.
- **Biofiltro (recuperação severa com $\text{NaOH}$):** Se estiver severamente colmatado por falta de manutenção regular, esvaziar a câmara, tratar com solução de $\text{NaOH}$ ajustada a $\text{pH } 12$ por $1\text{ hora}$ com aeração e drenar; considerar na simulação que a câmara leva aproximadamente $10\text{–}15\text{ dias}$ para recuperar a capacidade plena de nitrificação (FAO Cap. 5).
- **Mitigação de nitrito:** Adicionar sal à água ($\ge 0,3\text{ ‰}$) para inibir a absorção de $\text{NO}_2^-$ pelas brânquias (FAO Cap. 2).
- **Critério de recuperação:** Vazão nominal no biofiltro restabelecida; $\text{SS} \approx 25\text{ mg/L}$; $\text{NO}_2^- \le 0,5\text{ mg/L}$; $\text{NH}_3 < 0,01\text{ mg/L}$; ausência de $\text{H}_2\text{S}$.

### Severidade e Tipos de Evento/Alerta (Motor Go)
- **Severidade:** `WARNING` na elevação de turbidez/$\text{SS}$, queda de vazão ou $\text{NO}_2^- > 0,5\text{ mg/L}$; `CRITICAL` quando $\text{NO}_2^- > 2,0\text{ mg/L}$, $\text{NH}_3 > 0,02\text{ mg/L}$ ou houver detecção de $\text{H}_2\text{S}$/anaerobiose.
- **Eventos sugeridos:**
  - `MechanicalFilterSaturated` (`WARNING`)
  - `BiofilterFlowReduced` (`WARNING`)
  - `BiofilterBlowerFailure` (`CRITICAL`)
  - `NitriteElevated` (`WARNING` em $0,5 < \text{NO}_2^- \le 2,0\text{ mg/L}$) / `NitriteToxicLevel` (`CRITICAL` em $\text{NO}_2^- > 2,0\text{ mg/L}$)
  - `NitrificationDegraded` (`WARNING` $\rightarrow$ `CRITICAL` se $\text{NH}_3 > 0,02\text{ mg/L}$)
  - `HydrogenSulfideDetected` (`CRITICAL`)
