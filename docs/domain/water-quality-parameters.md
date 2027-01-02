# Especificação Técnica: Parâmetros de Qualidade da Água para Simulador RAS (`water-quality-parameters.md`)

Escopo: Cultivo de tilápias (*Oreochromis niloticus*) em Sistema de Recirculação de Água (RAS). Valores e regras extraídos exclusivamente das fontes do notebook.

---

## 1. Tabela Consolidada de Parâmetros

> **Nota sobre variações entre fontes:** Faixas divergentes entre guias específicos de tilapicultura (Guia Técnico - Despesca) e manuais gerais de RAS (FAO / CMFRI) estão sinalizadas com ambos os intervalos e respectivas referências.

| Parâmetro | Unidade | Faixa Ideal | Faixa de Alerta/Estresse | Limite Crítico/Letal | Impacto Biológico quando fora da faixa | Fonte de referência |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Oxigênio Dissolvido (OD)** | `mg/L` / `% saturação` | **Variação entre fontes:** `> 4 a 5 mg/L` (tilápia, para maximizar conversão alimentar); `70–100%` de saturação (RAS geral, podendo operar com `> 100%` até `200–300%` na entrada com oxigênio puro). | `< 4–5 mg/L` (subótimo para conversão alimentar); `< 40%` ou `> 250%` de saturação (nível desfavorável em RAS). | `< 3 mg/L` (estresse severo e hipóxia). Limite letal numérico exato: `[não especificado nas fontes]`. | Abaixo de `3 mg/L` causa estresse severo e hipóxia, prejudicando a conversão alimentar e o crescimento. Supersaturação acima de `250%` é classificada como desfavorável. | Guia Técnico (Despesca); FAO |
| **Temperatura** | `°C` | `26–30 °C` (tilápia). *(Nota biofiltro: nitrificação aceitável em `10–35 °C`, ótimo ao redor de `30 °C`).* | `< 26 °C` ou `> 30 °C` (fora da faixa ideal da tilápia). | `[não especificado nas fontes]` | Peixe tropical com metabolismo regido pela temperatura; fora de `26–30 °C`, o consumo de ração cai drasticamente e o crescimento é interrompido. Fora de `10–35 °C`, reduz a taxa de nitrificação no biofiltro. | Guia Técnico (Despesca); FAO |
| **pH** | adimensional | **Variação entre fontes:** `6,5–8,5` (tilápia); `6,5–7,5` (RAS geral); `7,0–7,5` (ponto de ajuste recomendado para equilibrar biofiltro e `NH3`). | `< 6,2` ou `> 8,0` (nível desfavorável em RAS); `< 7,0` reduz eficiência do biofiltro; `> 7,5–8,0` eleva rapidamente a fração tóxica de `NH3`. | `[não especificado nas fontes]` | Valores muito ácidos ou muito alcalinos causam danos às brânquias e à pele. pH baixo reduz a nitrificação; pH alto aumenta a toxicidade da amônia (`NH3`). | Guia Técnico (Despesca); FAO |
| **Amônia Total (TAN)** | `mg/L` (ou `mg/L TAN-N`) | `0–2,5 mg/L` para `NH4+` (dependente do pH); ou qualquer valor que mantenha `NH3 < 0,02 mg/L` conforme o pH (a `20 °C`: até `~73 mg/L` em pH 6,0; `~23 mg/L` em pH 6,5; `~7 mg/L` em pH 7,0; `~2,3 mg/L` em pH 7,5; `~1 mg/L` em pH 8,0). | `> 2,5 mg/L` de `NH4+` (nível desfavorável em RAS); ou acima da curva de TAN máximo para o pH vigente. | `[não especificado nas fontes]` *(a letalidade depende da fração convertida em `NH3` via pH e temperatura).* | O TAN (`NH4+ + NH3`) em excesso, quando combinado com pH elevado, desloca o equilíbrio para `NH3` tóxica acima do limiar seguro para os peixes. | FAO |
| **Amônia Tóxica (NH3)** | `mg/L` (ou `mg/L N-NH3`) | `< 0,01 mg/L` (influenciada pelo pH). | **Variação entre fontes:** `> 0,02 mg/L` (tóxica para peixes em geral); `> 0,025 mg/L` (nível desfavorável em RAS). *(Registro em campo: `1,7 mg/L` prejudicou bem-estar e crescimento).* | `[não especificado nas fontes]` *(picos causam mortalidade em massa em poucas horas, sem valor numérico letal especificado).* | Extremamente tóxica; compromete o bem-estar e o crescimento adequado, podendo causar mortalidade em massa em poucas horas em picos agudos. | Guia Técnico (Despesca); Embrapa Boletim 378; FAO |
| **Nitrito (NO2-)** | `mg/L` | **Variação entre fontes:** próximo a `0 mg/L` (tilápia); `0–0,5 mg/L` (RAS geral). | **Variação entre fontes:** `> 0,5 mg/L` (nível desfavorável em RAS); `> 2,0 mg/L` (tóxico para peixes). | `[não especificado nas fontes]` | Absorvido pelas brânquias para o sangue, compete/obstrui o transporte de oxigênio ("doença do sangue marrom"), fazendo os peixes boquejarem mesmo com OD adequado. | Guia Técnico (Despesca); FAO |
| **Gás Carbônico (CO2)** | `mg/L` | `10–15 mg/L` (normal em RAS). | **Variação entre fontes:** `> 10–15 mg/L` (pode anestesiar e dificultar respiração); `> 15 mg/L` (nível desfavorável em RAS). | `[não especificado nas fontes]` | Níveis elevados podem anestesiar os peixes e dificultar a respiração mesmo com oxigênio disponível, prejudicando o bem-estar e o crescimento. | Guia Técnico (Despesca); CMFRI; FAO |
| **Alcalinidade** | `mg/L CaCO3` / `mmol/L` | **Variação de unidade entre fontes:** `> 80 mg/L CaCO3` (ideal; manter `> 50 mg/L CaCO3`); `1–5 mmol/L` (normal em RAS). | `< 50 mg/L CaCO3` (abaixo do recomendado para tilápia); `< 1 mmol/L` (nível desfavorável em RAS). | `[não especificado nas fontes]` | Atua como tampão impedindo oscilações bruscas de pH. Como a nitrificação consome alcalinidade e gera `H+`, sua deficiência provoca queda de pH e instabilidade no biofiltro. | Guia Técnico (Despesca); CMFRI; FAO |

---

## 2. Regras de Acoplamento entre Variáveis

### 2.1. Equilíbrio Amônia Tóxica (`NH3`) / Amônio (`NH4+`) em função de `pH` e `Temperatura`
- **Partição do TAN:** `TAN = [NH4+] + [NH3]`.
- **Efeito do pH:** A fração de `NH3` é praticamente `0%` em `pH < 7,0`, mas cresce exponencialmente com a elevação do pH (a `20 °C`, na Figura 2.8 da FAO: `~5%` em pH 8,0; `~30%` em pH 9,0; `~80%` em pH 10,0).
- **Restrição acoplada TAN–pH:** Para manter `NH3 < 0,02 mg/L` a `20 °C`, o limite máximo admissível de `TAN` reduz drasticamente com o aumento do pH:
  - `pH 6,0` → `TAN_max ≈ 73 mg/L`
  - `pH 6,5` → `TAN_max ≈ 23 mg/L`
  - `pH 7,0` → `TAN_max ≈ 7 mg/L`
  - `pH 7,5` → `TAN_max ≈ 2,3 mg/L`
  - `pH 8,0` → `TAN_max ≈ 1 mg/L`
- **Efeito da Temperatura:** As fontes informam que a toxicidade e o equilíbrio dependem da temperatura e do pH (a curva da Figura 2.8 da FAO é referenciada a `20 °C`), mas a equação matemática explícita da fração de `NH3` em função da temperatura é `[não especificado nas fontes]`.

#### Nota de Implementação para o Simulador
- Como as fontes não fornecem uma equação contínua explícita dependente de temperatura, o motor em Go deve calcular a fração de `NH3` utilizando uma tabela de *lookup* com interpolação linear a partir dos pontos de `20 °C` já listados acima (ou permitir o uso da equação química padrão de Emerson via interface/estratégia configurável), evitando que implementações inventem fórmulas ad-hoc.

### 2.2. Solubilidade do Oxigênio Dissolvido (`OD`) em função da `Temperatura` e Pressão Barométrica
- A concentração de `OD` em `mg/L` a `100% de saturação` em água doce diminui com o aumento da temperatura e aumenta com a pressão barométrica.
- Tabela de referência a `1013 mbar` (`760 mmHg`):
  - `0 °C`: `14,6 mg/L`
  - `5 °C`: `12,8 mg/L`
  - `10 °C`: `11,3 mg/L`
  - `15 °C`: `10,1 mg/L`
  - `20 °C`: `9,1 mg/L`
  - `25 °C`: `8,2 mg/L`
  - `30 °C`: `7,5 mg/L`
  - `35 °C`: `6,9 mg/L`
  - `40 °C`: `6,4 mg/L`
- **Implicação na faixa da tilápia (`26–30 °C`):** A `100%` de saturação (`1013 mbar`), a água contém entre `7,5 mg/L` (`30 °C`) e `~8,1 mg/L` (`25–30 °C`), exigindo monitoramento e controle de aeração/oxigenação mais intensos do que em águas frias.

### 2.3. Acoplamento Nitrificação–pH–Alcalinidade–OD
- **Estequiometria da nitrificação no biofiltro:**
  - Etapa 1: `NH4+ + 1,5 O2 → NO2- + H2O + 2 H+ + 2e-`
  - Etapa 2: `NO2- + 0,5 O2 → NO3- + e-`
  - Global: `NH4+ + 2 O2 ↔ NO3- + H2O + 2 H+`
- **Efeitos acoplados:**
  1. A nitrificação consome `O2` e alcalinidade, e libera íons `H+`, causando queda contínua do `pH`.
  2. Para evitar queda de `pH` e perda de eficiência do biofiltro, exige-se dosagem de base (cal ou `NaOH`).
  3. **Vetores opostos do pH:** `pH < 7,0` reduz a eficiência das bactérias nitrificantes; `pH > 7,5` eleva o risco de toxicidade por `NH3`. O ponto de ajuste recomendado para o biofiltro é `pH 7,0–7,5`.
  4. **Temperatura no biofiltro:** A taxa de nitrificação opera entre `10 °C e 35 °C` (ótimo em `~30 °C`).

> **Decisão de escopo do simulador (Alcalinidade tamponada):** Embora a nitrificação real consuma `7,14 kg CaCO3 / kg TAN` oxidado, o simulador mantém a alcalinidade estável no valor inicial configurado (assumindo sistema tamponado/controlado automaticamente), evitando exigir dosagem manual de bicarbonato/cal durante a execução.

### 2.4. Acoplamento Respiração / Carga Orgânica–`CO2`–`OD`–`pH`
- A respiração dos peixes e a oxidação de matéria orgânica por bactérias heterotróficas consomem `O2` e produzem `CO2` e amônia.
- O acúmulo de `CO2` acidifica a água (reduz o `pH`) e prejudica a respiração dos peixes mesmo com `OD` adequado.
- A passagem da água pelos tanques reduz a saturação de `O2` tipicamente para `~70%`, com redução adicional no biofiltro; a aeração/desgaseificação (*stripping*) remove `CO2` e restabelece `O2` para `~90–100%`.

### 2.5. Acoplamento Nitrito (`NO2-`)–Salinidade
- A toxicidade do `NO2-` é inibida pela adição de sal à água a partir de `0,3 ‰`.

---

## 3. Invariantes e Thresholds Objetivos para Testes Unitários e Alertas

### 3.1. Invariantes de Estado (Assertions para Testes Unitários)
1. **Partição de amônia:** `TAN == NH4 + NH3` e `0.0 <= NH3 <= TAN`.
2. **Monotonicidade da fração `NH3` com `pH`:** Mantidos constantes temperatura e `TAN`, se `pH_2 > pH_1`, então `NH3(pH_2) >= NH3(pH_1)` (para `pH < 7,0`, `NH3 ≈ 0`).
3. **Monotonicidade inversa da solubilidade de `O2`:** A pressão constante (`1013 mbar`), se `T_2 > T_1`, então `DO_sat_100pct(T_2) < DO_sat_100pct(T_1)`.
4. **Conversão `OD_mg_L` vs `OD_sat_pct`:** `OD_mg_L == (OD_sat_pct / 100.0) * DO_sat_100pct(T, P)`, com `DO_sat_100pct(30°C, 1013 mbar) == 7.5 mg/L` e `DO_sat_100pct(25°C, 1013 mbar) == 8.2 mg/L`.
5. **Consumo de O2 e acidificação por nitrificação:** Em estado estacionário sem dosagem de base e sem desgaseificação, atividade nitrificante positiva implica `d(O2)/dt < 0`, `d(Alcalinidade)/dt < 0` e `d(pH)/dt < 0`.
6. **Gradiente de O2 no circuito:** Sem injeção intermediária de oxigênio, `OD_saida_tanque < OD_entrada_tanque` (tipicamente `~70%` na saída).

### 3.2. Regras de Alerta (`WARNING` vs `CRITICAL`)

> **Critério de mapeamento:** `WARNING` corresponde a faixas subótimas, de alerta ou classificadas como desfavoráveis/estresse moderado; `CRITICAL` corresponde a estresse severo, hipóxia ou toxicidade aguda/direta documentada nas fontes. Onde não há valor crítico numérico nas fontes, o campo está explicitamente sinalizado.

| Parâmetro | Condição `OK` (Ideal) | Regra `WARNING` | Regra `CRITICAL` |
| :--- | :--- | :--- | :--- |
| **OD (`mg/L`)** | `OD >= 5.0` | `3.0 <= OD < 5.0` *(abaixo do objetivo de `4–5 mg/L`)* | `OD < 3.0` *(estresse severo e hipóxia)* |
| **OD (`% saturação`)** | `70.0 <= OD_pct <= 100.0` *(ou `<= 250.0` com O2 puro)* | `40.0 <= OD_pct < 70.0` | `OD_pct < 40.0` or `OD_pct > 250.0` *(nível desfavorável em RAS)* |
| **Temperatura (`°C`)** | `26.0 <= T <= 30.0` | `T < 26.0` or `T > 30.0` *(queda drástica de consumo/crescimento)* | `[não especificado nas fontes]` *(alerta biofiltro se `T < 10.0` or `T > 35.0`)* |
| **pH** | `7.0 <= pH <= 7.5` *(equilíbrio biofiltro + `NH3`; nota de referência: faixa biológica da tilápia é `6.5–8.5`)* | `6.2 <= pH < 7.0` or `7.5 < pH <= 8.0` *(eficiência reduzida abaixo de `7,0`; risco `NH3` acima de `7,5`)* | `pH < 6.2` or `pH > 8.0` *(nível desfavorável em RAS)* |
| **TAN (`mg/L`)** | `TAN <= 2.5` *(para `NH4+`)* e `NH3 < 0.01` | `TAN > 2.5` *(para `NH4+`)* | `TAN > TAN_max(pH)` tal que `NH3 >= 0.02` |
| **NH3 (`mg/L`)** | `NH3 < 0.01` | `0.01 <= NH3 <= 0.02` | `NH3 > 0.02` *(tóxico; `> 0.025` desfavorável em RAS)* |
| **Nitrito (`NO2-`, `mg/L`)** | `0.0 <= NO2 <= 0.5` *(ideal próximo a `0`)* | `0.5 < NO2 <= 2.0` *(desfavorável em RAS)* | `NO2 > 2.0` *(tóxico para peixes)* |
| **CO2 (`mg/L`)** | `CO2 <= 10.0` | `10.0 < CO2 <= 15.0` *(início de efeito anestésico/respiratório no Guia Técnico)* | `CO2 > 15.0` *(nível desfavorável em RAS)* |
| **Alcalinidade (`mg/L CaCO3`)** | `Alk >= 80.0` | `50.0 <= Alk < 80.0` | `Alk < 50.0` *(abaixo do mínimo recomendado)* |
| **Alcalinidade (`mmol/L`)** | `1.0 <= Alk_mmol <= 5.0` | `[não especificado nas fontes]` | `Alk_mmol < 1.0` *(nível desfavorável em RAS)* |
