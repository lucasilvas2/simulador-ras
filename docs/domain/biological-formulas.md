# Especificação Matemática e Biológica — Simulador RAS (`biological-formulas.md`)

Escopo: Modelagem biológica, zootécnica e hidráulica para simulação de cultivo de tilápias (*Oreochromis niloticus*) em Sistema de Recirculação de Água (RAS), destinada à implementação em Go e Java.

> **Rastreabilidade de fontes:** Todas as equações, tabelas e constantes derivam exclusivamente dos documentos do projeto (Embrapa, FAO, CMFRI e Guia Técnico Despesca). Onde um coeficiente numérico exato não consta nas fontes, o parâmetro é marcado como `[assumir parâmetro configurável no simulador]`.

---

## 1. Tabela de Arraçoamento de Referência (Tilápia / Referência Embrapa & FAO)

### 1.1. Dados Específicos de Tilápia do Nilo em RAS (Embrapa — Boletim 378)

| Fase / Peso médio (`g`) | % da biomassa/dia | Proteína Bruta sugerida (`%`) | Granulometria (`mm`) | Frequência de trato (`refeições/dia`) | Fonte |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Recria inicial (`5 g` até `100 g`, 1º mês) | `5,0%` | `32%` | `4 mm` | `[não especificado nas fontes]` | Embrapa (Boletim 378) |
| Recria avançada (`> 100 g` até `~146 g`) | `3,0%` | `28%` | `5 mm` | `[não especificado nas fontes]` | Embrapa (Boletim 378) |

### 1.2. Tabela Estrutural de Arraçoamento por Faixa de Peso (Embrapa — Cartilha Manejo Alimentar)

> **Nota de origem:** Embora a cartilha da Embrapa seja intitulada *Manejo Alimentar e Conversão Alimentar na Tilapicultura*, a Tabela 1 nela reproduzida cita originalmente valores sugeridos para tambaqui (SEBRAE, 2008). Utilize como tabela-base parametrizável no simulador para validação de faixas por peso, mantendo os valores editáveis por espécie.

| Fase do cultivo | Peso médio (`g`) | % da biomassa/dia | Proteína Bruta sugerida (`%`) | Granulometria | Frequência de trato (`refeições/dia`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Recria | `0,5 – 7` | `20,0 – 10,0%` | `55%` | pó | `6x` |
| Recria | `13 – 25` | `7,7 – 6,4%` | `40%` | `1 a 2 mm` | `4x` |
| Recria | `32 – 69` | `5,9 – 4,6%` | `40%` | `2 a 4 mm` | `4x` |
| Recria | `85 – 188` | `4,2 – 2,7%` | `32%` | `4 a 6 mm` | `4x` |
| Engorda | `220 – 298` | `2,6 – 2,2%` | `28%` | `8 mm` | `4x` |
| Engorda | `339 – 531` | `2,1 – 1,8%` | `28%` | `8 mm` | `3x` |
| Engorda | `585 – 1000` | `1,7 – 1,2%` | `28%` | `8 mm` | `2x` |

> **Nota FAO (Cap. 4):** A taxa de alimentação real varia com a espécie, o peso médio e a **temperatura da água**; em quedas bruscas ou temperaturas abaixo da faixa ideal (`26–30 °C` para tilápia), a oferta deve ser reduzida para evitar sobras de ração.

---

## 2. Fórmulas Passo a Passo

### 2.1. Biomassa Total e Densidade de Estocagem

#### Definição de variáveis
- $N$: número de peixes vivos no tanque (`indivíduos`, inteiro $\ge 0$).
- $W_{\text{avg}}$: peso médio individual obtido por biometria (`g`).
- $V_{\text{tanque}}$: volume útil de água do tanque de cultivo (`m³`, sendo $1\text{ m}^3 = 1000\text{ L}$).
- $B$: biomassa total no tanque (`kg`).
- $D$: densidade de estocagem (`kg/m³`).

#### Equações
1. **Biomassa Total (`kg`):**
   $$B = \frac{N \cdot W_{\text{avg}}}{1000}$$

2. **Densidade de Estocagem (`kg/m³`):**
   $$D = \frac{B}{V_{\text{tanque}}}$$

> **Ordem de grandeza nas fontes:** No Boletim 378 (Embrapa), tanques de $1\text{ m}^3$ ($1000\text{ L}$) foram povoados com $33$ alevinos de $5\text{ g}$ ($D_{\text{inicial}} = 0,165\text{ kg/m}^3$), atingindo $\sim 146,23\text{ g}$ com sobrevivência de $75,6\%\text{–}78,7\%$ ($D_{\text{final}} \approx 3,6\text{–}3,8\text{ kg/m}^3$ em escala familiar). Limites máximos de densidade comercial para tilápia em RAS: `[assumir parâmetro configurável no simulador]`.

---

### 2.2. Quantidade de Ração Diária

#### Definição de variáveis
- $B$: biomassa total do tanque (`kg`).
- $T_{\text{arr}}$: taxa de arraçoamento diária em porcentagem do peso vivo (`%/dia`).
- $f_{\text{trato}}$: frequência de trato (`refeições/dia`, inteiro $\ge 1$).
- $R_{\text{dia}}$: quantidade total de ração ofertada por dia (`kg/dia`).
- $R_{\text{trato}}$: quantidade de ração por refeição (`kg/trato`).

#### Equações
1. **Ração Diária Total (`kg/dia`):**
   $$R_{\text{dia}} = B \cdot \left(\frac{T_{\text{arr}}}{100}\right)$$

2. **Ração por Trato (`kg/trato`):**
   $$R_{\text{trato}} = \frac{R_{\text{dia}}}{f_{\text{trato}}}$$

---

### 2.3. Conversão Alimentar (CA / FCR) e Ganho de Peso

#### Definição de variáveis
- $B_{\text{inicial}}$: biomassa total no início do período (`kg`).
- $B_{\text{final}}$: biomassa total no fim do período (`kg`).
- $W_{\text{inicial}}$: peso médio individual inicial (`g`).
- $W_{\text{final}}$: peso médio individual final (`g`).
- $\Delta t$: duração do período avaliado (`dias`).
- $R_{\text{periodo}}$: consumo acumulado de ração no período (`kg`).
- $GP$: ganho de biomassa (ganho de peso total do lote) no período (`kg`).
- $GPMD$: ganho de peso médio diário individual (`g/dia`).
- $CA$: Conversão Alimentar Aparente / Feed Conversion Rate (`kg ração / kg peixe`, adimensional).
- $r$: taxa de crescimento diário fracionária (`1/dia`, adimensional).
- $K_0, K_n$: peso médio individual no dia $0$ e no dia $n$ (`g`).
- $S$: taxa de sobrevivência (`%`).

#### Equações
1. **Ganho de Biomassa no Período (`kg`):**
   $$GP = B_{\text{final}} - B_{\text{inicial}}$$

2. **Ganho de Peso Médio Diário (`g/dia`, Embrapa Boletim 378):**
   $$GPMD = \frac{W_{\text{final}} - W_{\text{inicial}}}{\Delta t}$$

3. **Conversão Alimentar Aparente (`adimensional`, Embrapa & FAO):**
   $$CA = \frac{R_{\text{periodo}}}{GP}$$

4. **Projeção de Crescimento Diário (FAO Cap. 4):**
   $$r = \frac{T_{\text{arr}} / 100}{CA}$$
   $$K_n = K_0 \cdot (1 + r)^n$$
   *(Nota FAO: em planejamento mensal, considerar $\sim 28$ dias efetivos de alimentação devido a manejos e fator de mortalidade aproximado de $1\%\text{/mês}$, ajustado conforme experiência).*

5. **Sobrevivência (`%`, Embrapa Boletim 378):**
   $$S = \left(\frac{N_{\text{final}}}{N_{\text{inicial}}}\right) \cdot 100$$

---

### 2.4. Estimativa de Produção de Amônia (TAN) e Consumo de Oxigênio (Peixes + Biofiltro)

#### Definição de variáveis
- $R_{\text{dia}}$: ração fornecida no dia (`kg/dia`).
- $f_{\text{TAN}}$: fração de nitrogênio amoniacal total excretado na forma dissolvida por kg de ração (`kg N-TAN / kg ração`).
- $P_{\text{TAN}}$: produção diária de Amônia Total (`kg N-TAN / dia`, ou $\times 1000$ para `g N-TAN / dia`).
- $O_{2,\text{biofiltro}}$: consumo de oxigênio pela nitrificação no biofiltro (`kg O2 / dia`).
- $O_{2,\text{peixes}}$: consumo de oxigênio pela respiração dos peixes e oxidação heterotrófica (`kg O2 / dia`).
- $O_{2,\text{total}}$: demanda total de oxigênio do sistema (`kg O2 / dia`).
- $k_{O_2,\text{peixe}}$: coeficiente específico de consumo de oxigênio por kg de ração (`kg O2 / kg ração`).

#### Equações
1. **Produção de TAN a partir da ração (`kg N-TAN / dia`):**
   $$P_{\text{TAN}} = R_{\text{dia}} \cdot f_{\text{TAN}}$$
   - **Valor de referência nas fontes (FAO, Fig. 6.1):** Para $100\text{ kg}$ de ração com $45\%$ de proteína bruta ($CA = 1,1$), são excretados $3,90\text{ kg}$ de nitrogênio dissolvido ($f_{\text{TAN}} = 0,039\text{ kg N-TAN / kg ração}$, ou $39\text{ g N-TAN / kg ração}$).
   - **Parametrização para tilápia (`28%–40% PB`):** `[assumir parâmetro configurável no simulador]` (usar $f_{\text{TAN}} = 0,039$ como teto de referência de ração de $45\%\text{ PB}$ ou escalonar pelo teor proteico configurado).

2. **Consumo de Oxigênio pelo Biofiltro (`kg O2 / dia`):**
   Pela estequiometria global da nitrificação (FAO, Cap. 2):
   $$\text{NH}_4^+ + 2\,\text{O}_2 \leftrightarrow \text{NO}_3^- + \text{H}_2\text{O} + 2\,\text{H}^+$$
   Cada $1\text{ mol}$ de $\text{N}$ ($14\text{ g}$) oxidado consome $2\text{ mol}$ de $\text{O}_2$ ($64\text{ g}$), resultando na razão estequiométrica exata de $\frac{64}{14} \approx 4,57\text{ kg O}_2\text{ / kg N-TAN}$:
   $$O_{2,\text{biofiltro}} = P_{\text{TAN}} \cdot 4,57$$
   *(Assumindo oxidação completa de 100% do TAN gerado no ciclo diário estacionário).*

3. **Consumo de Oxigênio pelos Peixes (`kg O2 / dia`):**
   $$O_{2,\text{peixes}} = R_{\text{dia}} \cdot k_{O_2,\text{peixe}}$$
   - **Coeficiente $k_{O_2,\text{peixe}}$:** `[assumir parâmetro configurável no simulador]`. As fontes (FAO e CMFRI) descrevem que a respiração dos peixes e a atividade heterotrófica consomem $\text{O}_2$ proporcionalmente à alimentação, reduzindo tipicamente a saturação da água de $\sim 90\text{–}100\%$ na entrada do tanque para $\sim 70\%$ na saída, com queda adicional no biofiltro, mas não fornecem um coeficiente numérico fixo de $\text{kg O}_2\text{ / kg ração}$ para os peixes.

4. **Demanda Total de Oxigênio (`kg O2 / dia`):**
   $$O_{2,\text{total}} = O_{2,\text{peixes}} + O_{2,\text{biofiltro}}$$

---

### 2.5. Dinâmica Discreta de Tratos e Resposta Pós-Prandial (Motor em Ticks)

Para a simulação dinâmica minuto a minuto (`Δt = 1 min`), o motor biológico em `simulation-engine` substitui a diluição contínua `R_dia / 1440` por pulsos discretos de trato acoplados a um modelo compartimental em 2 estágios (veja também [ADR-003](../adrs/ADR-003-trato-alimentar-discreto-e-efeito-pos-prandial.md)). Os coeficientes cinéticos e de partição abaixo são `[assumir parâmetro configurável no simulador]`.

#### Agendamento de Tratos (`ResolveMealMinutes`)
- **Referência temporal:** `simulatedMinute = 0` corresponde às `00h00` do primeiro dia, com minuto do dia dado por `minuteOfDay = ((simulatedMinute % 1440) + 1440) % 1440` (`0..1439`).
- **Agenda padrão diurna:** quando `MealMinutesOfDay` não possui minutos válidos, os `feedMealsPerDay` tratos diários (mínimo `1`) são distribuídos na janela diurna `420..1140` (`07h00–19h00`):
  - `feedMealsPerDay == 1`: `[720]` (`12h00`, centro da janela).
  - `feedMealsPerDay > 1`: espaçamento uniforme inclusivo entre `420` e `1140` (`420 + i * (1140 - 420) / (n - 1)`, ex.: `4x/dia` $\to$ `[420, 660, 900, 1140]`).
- **Agenda customizada (`MealMinutesOfDay`):** quando `MealMinutesOfDay` contém ao menos um minuto válido em `0..1439`, os valores válidos são ordenados sem duplicatas e prevalecem sobre `feedMealsPerDay` (permitindo horários arbitrários ou noturnos).
- Em cada minuto agendado, a oferta do pulso é $R_{\text{trato}} = R_{\text{dia}} / |\text{mealMinutes}|$.

#### Regra de Hipóxia no Trato
- Se `OD < 3,0 mg/L` no instante do trato, os peixes não ingerem o alimento: $R_{\text{trato}}$ é transferido integralmente como sobra imediata para `UneatenFeedKg`, sem entrada em `GutFeedKg` e sem ganho de peso (`odFactor = 0,0`).
- Se `OD >= 3,0 mg/L`, $R_{\text{trato}}$ ingressa em `GutFeedKg`.

#### Partição Basal / Pós-Prandial e Modelo Compartimental em 2 Estágios
- **Partição basal/pós-prandial:**
  - `BasalO2Fraction = 0,30` ($30\%$ do consumo de $\text{O}_2$ dos peixes contínuo em $R_{\text{dia}}/1440$; $70\%$ modulado pelo pool pós-prandial).
  - `BasalTANFraction = 0,15` ($15\%$ da produção de TAN contínua em $R_{\text{dia}}/1440$; $85\%$ modulada pelo pool pós-prandial).
- **Modulação térmica $Q_{10}$ centrada em $28\,^\circ\text{C}$:**
  $$f_{\text{temp}}(T) = \min\!\left(1{,}5,\ \max\!\left(0{,}3,\ 2{,}0^{(T - 28)/10}\right)\right)$$
- **Taxas de referência a $28\,^\circ\text{C}$ e taxas efetivas do tick:**
  - Esvaziamento gástrico: $k_1 = 0{,}0085\text{ min}^{-1}$ (`GutEmptyingRatePerMin`), $k_{1,\text{eff}} = k_1 \cdot f_{\text{temp}}(T)$.
  - Assimilação energética / SDA ($\text{O}_2$): $k_{2,\text{O2}} = 0{,}0045\text{ min}^{-1}$ (`SdaAssimilationRatePerMin`), $k_{2,\text{O2,eff}} = k_{2,\text{O2}} \cdot f_{\text{temp}}(T)$.
  - Desaminação / excreção de TAN: $k_{2,\text{TAN}} = 0{,}0025\text{ min}^{-1}$ (`TanExcretionRatePerMin`), $k_{2,\text{TAN,eff}} = k_{2,\text{TAN}} \cdot f_{\text{temp}}(T)$.
- **Discretização exponencial exata por minuto ($\Delta t = 1\text{ min}$):**
  1. Esvaziamento de `GutFeedKg`:
     $$\Delta M_{\text{gut}} = \text{GutFeedKg} \cdot \left(1 - e^{-k_{1,\text{eff}}}\right), \qquad \text{GutFeedKg} \leftarrow \text{GutFeedKg} - \Delta M_{\text{gut}}$$
  2. Alimentação dos pools paralelos (`SdaPoolKg` e `TanPoolKg` representam visões paralelas da mesma ração digerida, **sem dividir $\Delta M_{\text{gut}}$ ao meio**):
     $$\text{SdaPoolKg} \leftarrow \text{SdaPoolKg} + \Delta M_{\text{gut}}, \qquad \text{TanPoolKg} \leftarrow \text{TanPoolKg} + \Delta M_{\text{gut}}$$
  3. Processamento pós-prandial no tick:
     $$\Delta M_{\text{SDA}} = \text{SdaPoolKg} \cdot \left(1 - e^{-k_{2,\text{O2,eff}}}\right), \qquad \text{SdaPoolKg} \leftarrow \text{SdaPoolKg} - \Delta M_{\text{SDA}}$$
     $$\Delta M_{\text{TAN}} = \text{TanPoolKg} \cdot \left(1 - e^{-k_{2,\text{TAN,eff}}}\right), \qquad \text{TanPoolKg} \leftarrow \text{TanPoolKg} - \Delta M_{\text{TAN}}$$
- **Acoplamento no tick:** $\Delta M_{\text{SDA}}$ dirige a parcela pós-prandial de $O_{2,\text{peixes}}$ e o incremento de peso médio ($\Delta M_{\text{SDA}} / R_{\text{dia}}$ ponderado por temperatura e OD), enquanto $\Delta M_{\text{TAN}}$ dirige a parcela pós-prandial da excreção de TAN no mesmo tick.

---

### 2.6. Grau de Recirculação e Taxa de Renovação de Água (Turnover)

#### Definição de variáveis
- $Q_{\text{recirc}}$: vazão de recirculação interna do sistema (`m³/h`).
- $Q_{\text{nova}}$: vazão de entrada de água nova / reposição (`m³/h`).
- $V_{\text{total}}$: volume total de água do sistema (tanques + filtros + sump, `m³`).
- $R_{\text{deg}}$: grau de recirculação (`%`, fórmula explícita da FAO Fig. 1.2).
- $Ren_{\text{dia}}$: taxa de renovação diária em relação ao volume total do sistema (`%/dia`).
- $Turnover_h$: taxa de troca/recirculação horária do volume do sistema (`ciclos/h`).
- $C_{\text{agua,ração}}$: consumo específico de água nova por kg de ração (`L água nova / kg ração`).

#### Equações
1. **Grau de Recirculação (`%`, FAO Fig. 1.2):**
   $$R_{\text{deg}} = \left(\frac{Q_{\text{recirc}}}{Q_{\text{recirc}} + Q_{\text{nova}}}\right) \cdot 100$$

2. **Taxa de Renovação Diária (`%/dia`, FAO Fig. 1.2):**
   $$Ren_{\text{dia}} = \left(\frac{Q_{\text{nova}} \cdot 24}{V_{\text{total}}}\right) \cdot 100$$

3. **Turnover Horário (`ciclos/h`, FAO Fig. 1.2):**
   $$Turnover_h = \frac{Q_{\text{recirc}}}{V_{\text{total}}}$$

4. **Consumo Específico de Água para Controle de Nitrato (`L / kg ração`, FAO Cap. 2):**
   $$C_{\text{agua,ração}} = \frac{Q_{\text{nova}} \cdot 24 \cdot 1000}{R_{\text{dia}}}$$
   - Se $C_{\text{agua,ração}} > 300\text{ L/kg ração}$: renovação suficiente para diluição de nitrato ($\text{NO}_3^-$).
   - Se $C_{\text{agua,ração}} < 300\text{ L/kg ração}$: recomenda-se módulo de desnitrificação para evitar acúmulo de $\text{NO}_3^- > 100\text{ mg/L}$.

#### Referência de Intensidades (FAO Fig. 1.2, base $Turnover_h = 1\text{ vez/h}$)
| Tipo de Sistema | Renovação diária (`%` do volume total/dia) | Grau de Recirculação (`R_deg`) |
| :--- | :--- | :--- |
| Flow-through (sistema aberto) | `1028%` | `0%` |
| RAS baixo nível (*low level*) | `103%` | `95,9%` |
| RAS intensivo | `34%` | `98,6%` |
| RAS superintensivo | `6%` | `99,6%` |

---

## 3. Exemplo Numérico Trabalhado (Golden Test)

Caso de referência para validação de testes unitários em Go e Java.

### 3.1. Entradas (`Inputs`)
- **Lote e Tanque:**
  - $N = 1000\text{ peixes}$ (sem mortalidade no intervalo do teste)
  - $W_{\text{inicial}} = 140\text{ g}$
  - $W_{\text{final}} = 290\text{ g}$ (após $\Delta t = 30\text{ dias}$)
  - $V_{\text{tanque}} = 10,0\text{ m}^3$
  - $V_{\text{total}} = 13,33\text{ m}^3$ (tanque + tratamento)
- **Manejo Alimentar (no início do período, $140\text{ g}$):**
  - $T_{\text{arr}} = 3,0\%\text{/dia}$ (Embrapa Boletim 378 / faixa de recria-engorda)
  - $f_{\text{trato}} = 4\text{ refeições/dia}$
  - $R_{\text{periodo}} = 210,0\text{ kg}$ (consumo acumulado nos 30 dias — exemplo Embrapa)
    - *Nota:* $R_{\text{periodo}}$ é uma entrada independente do $R_{\text{dia}}$ do Dia 0 ($4,20\text{ kg/dia}$), pois no ciclo real o consumo diário cresce conforme a biomassa aumenta ao longo dos 30 dias. Testes unitários não devem assumir `R_periodo == 30 * R_dia`.
- **Coeficientes Bioquímicos:**
  - $f_{\text{TAN}} = 0,039\text{ kg N-TAN / kg ração}$ (referência FAO Fig. 6.1)
  - Razão estequiométrica de nitrificação $= 4,57\text{ kg O}_2\text{ / kg N-TAN}$ (FAO Cap. 2)
  - $k_{O_2,\text{peixe}} = 0,25\text{ kg O}_2\text{ / kg ração}$ *(parâmetro configurável assumido exclusivamente para este teste unitário)*
- **Hidráulica:**
  - $Q_{\text{recirc}} = 13,33\text{ m}^3\text{/h}$ (1 turnover/hora)
  - $Q_{\text{nova}} = 0,1889\text{ m}^3\text{/h}$

### 3.2. Cálculos Passo a Passo
1. **Biomassa e Densidade (Dia 0):**
   - $B_{\text{inicial}} = \frac{1000 \cdot 140}{1000} = 140,0\text{ kg}$
   - $D_{\text{inicial}} = \frac{140,0}{10,0} = 14,0\text{ kg/m}^3$
2. **Biomassa e Densidade (Dia 30):**
   - $B_{\text{final}} = \frac{1000 \cdot 290}{1000} = 290,0\text{ kg}$
   - $D_{\text{final}} = \frac{290,0}{10,0} = 29,0\text{ kg/m}^3$
3. **Ganho de Peso e Conversão Alimentar:**
   - $GP = 290,0 - 140,0 = 150,0\text{ kg}$
   - $GPMD = \frac{290 - 140}{30} = 5,0\text{ g/dia}$
   - $CA = \frac{210,0}{150,0} = 1,40$
4. **Ração Diária (Dia 0):**
   - $R_{\text{dia}} = 140,0 \cdot \left(\frac{3,0}{100}\right) = 4,20\text{ kg/dia}$
   - $R_{\text{trato}} = \frac{4,20}{4} = 1,05\text{ kg/trato}$
5. **Produção de TAN e Consumo de $\text{O}_2$ (Dia 0, com $R_{\text{dia}} = 4,20\text{ kg/dia}$):**
   - $P_{\text{TAN}} = 4,20 \cdot 0,039 = 0,1638\text{ kg N-TAN/dia}$ ($163,8\text{ g/dia}$)
   - $O_{2,\text{biofiltro}} = 0,1638 \cdot 4,57 = 0,748566\text{ kg O}_2\text{/dia}$
   - $O_{2,\text{peixes}} = 4,20 \cdot 0,25 = 1,050\text{ kg O}_2\text{/dia}$
   - $O_{2,\text{total}} = 1,050 + 0,748566 = 1,798566\text{ kg O}_2\text{/dia}$
6. **Recirculação e Renovação:**
   - $R_{\text{deg}} = \left(\frac{13,33}{13,33 + 0,1889}\right) \cdot 100 = 98,60\%$
   - $Ren_{\text{dia}} = \left(\frac{0,1889 \cdot 24}{13,33}\right) \cdot 100 = 34,01\%\text{/dia}$
   - $Turnover_h = \frac{13,33}{13,33} = 1,00\text{ ciclo/h}$
   - $C_{\text{agua,ração}} = \frac{0,1889 \cdot 24 \cdot 1000}{4,20} = 1079,43\text{ L/kg ração}$ ($> 300\text{ L/kg ração}$, portanto sem necessidade de desnitrificação)

### 3.3. Saídas Esperadas (`Expected Outputs`, tolerância sugerida `1e-4`)
```json
{
  "initial_biomass_kg": 140.0,
  "initial_density_kg_m3": 14.0,
  "final_biomass_kg": 290.0,
  "final_density_kg_m3": 29.0,
  "weight_gain_kg": 150.0,
  "daily_weight_gain_g": 5.0,
  "fcr": 1.4,
  "daily_feed_kg": 4.2,
  "feed_per_meal_kg": 1.05,
  "tan_production_kg_day": 0.1638,
  "biofilter_o2_demand_kg_day": 0.748566,
  "fish_o2_demand_kg_day": 1.05,
  "total_o2_demand_kg_day": 1.798566,
  "recirculation_degree_pct": 98.6027,
  "daily_water_renewal_pct": 34.0105,
  "hourly_turnover": 1.0,
  "water_per_kg_feed_L": 1079.4286,
  "denitrification_recommended": false
}
```
