# ADR-004: Dinâmica Térmica Gradativa e Inércia em Tanques de Alvenaria

- **Status:** Aceito e Implementado
- **Data:** 2026-12-29
- **Contexto relacionado:** [ADR-001](ADR-001-streaming-ao-vivo-e-intervencao.md), [water-quality-parameters.md](../domain/water-quality-parameters.md), [biological-formulas.md](../domain/biological-formulas.md) e [faults.go](../../simulation-engine/internal/simulation/faults.go)

---

## 1. Contexto

Atualmente, em [faults.go](../../simulation-engine/internal/simulation/faults.go#L118-L220), tanto a falha programada/injetada `TEMP_CHANGE` quanto a intervenção ao vivo `ADJUST_TEMP` modificam a temperatura da água de forma instantânea (`state.TempC = target`) em um único tick (1 minuto simulado). Ao término de uma falha `TEMP_CHANGE`, a temperatura também retorna instantaneamente para `prevTempC`.

Esse comportamento ignora a inércia térmica da água e as propriedades físicas da estrutura do tanque, permitindo transições fisicamente impossíveis no mundo real — como variar de **30 °C para 18 °C em questão de minutos** — além de distorcer o impacto real no metabolismo, na solubilidade de oxigênio (OD) e na fração tóxica de amônia ($NH_3$).

---

## 2. Embasamento Zootécnico e Físico

### 2.1 Referências Zootécnicas (Embrapa — Tilápia e Alevinos em Tanques de Alvenaria)
- **Faixa de conforto e desempenho:** para tilápias em sistemas intensivos, a faixa confortável situa-se entre **25 °C e 32 °C** (desempenho ótimo entre **27 °C e 32 °C**).
- **Efeitos de queda térmica:** abaixo de **22 °C**, o metabolismo e o apetite desaceleram significativamente; abaixo de **15 °C a 18 °C**, os peixes entram em letargia e ficam vulneráveis a surtos sanitários.
- **Choque térmico:** variações bruscas superiores a **3 °C a 4 °C no mesmo dia** provocam forte estresse e queda de imunidade, especialmente em alevinos. Tanques de alvenaria apresentam inércia proporcional ao volume d'água, mas, por terem paredes expostas (sem isolamento térmico do solo), trocam calor continuamente com o meio externo.

### 2.2 Propriedades Físicas (Timmons & Ebeling — Engenharia de RAS)
- **Água:** massa específica $\rho = 1000\text{ kg/m}^3$ e calor específico $c_p = 4184\text{ J/(kg}\cdot\text{°C)}$. Em um tanque de $10\text{ m}^3$ ($10.000\text{ kg}$), alterar a temperatura em $1\text{ °C}$ exige $41{,}84\text{ MJ}$ ($\approx 11{,}62\text{ kWh}$).
- **Alvenaria / Concreto não isolado:** condutividade térmica típica $k \approx 1{,}0\text{ a }1{,}4\text{ W/(m}\cdot\text{°C)}$. Considerando parede de alvenaria típica de $15\text{–}20\text{ cm}$ e resistências convectivas interna/externa, obtém-se um coeficiente global de transferência de calor representativo $U \approx 3{,}0\text{ W/(m}^2\cdot\text{°C)}$.

---

## 3. Decisão Arquitetural

Evoluir o `simulation-engine` para modelar a temperatura da água como uma grandeza contínua com inércia térmica, mantendo a simplicidade de uso e os contratos atuais de entrada:

### 3.1 Abstração da Origem e Estado Alvo (`TargetTempC`)
- Não serão adicionados novos campos obrigatórios no wizard/configuração inicial (`tankVolumeM3` e `waterTempCelsius` já são suficientes).
- Abstrai-se a origem física do evento (frente fria, onda de calor ou ajuste de equipamento):
  - No início da simulação, `TempC = waterTempCelsius` e `TargetTempC = waterTempCelsius`.
  - `ADJUST_TEMP` e `TEMP_CHANGE` passam a atualizar apenas `TargetTempC`.
  - Ao encerrar uma falha `TEMP_CHANGE`, `TargetTempC` retorna ao valor anterior (`prevTempC`), fazendo a água convergir de volta gradualmente sem saltos.
  - A intervenção manual `ADJUST_TEMP` tem precedência sobre falhas `TEMP_CHANGE` ativas (programadas ou injetadas), encerrando-as imediatamente para que sua expiração futura não sobrescreva o alvo definido pelo operador.

### 3.2 Equação de Evolução Térmica por Tick ($\Delta t = 60\text{ s}$)
Em cada minuto simulado, a variação de temperatura $\Delta T_{\text{tick}}$ resulta do balanço entre a troca térmica passiva pelas paredes/fundo de alvenaria e uma ação térmica ativa de potência limitada (representando aquecedor/chiller ou capacidade de climatização do sistema):

1. **Capacidade térmica da massa de água:**
   $$C = (V \cdot 1000) \cdot 4184 \quad [\text{J/°C}]$$
   onde $V$ é `tankVolumeM3`.

2. **Área efetiva de troca térmica do tanque de alvenaria ($A(V)$):**
   Assumindo geometria padrão de tanque de alvenaria com profundidade útil $h = 1{,}2\text{ m}$ e seção quadrada ($L = \sqrt{V/h}$), somando fundo e 4 paredes em contato com a água:
   $$A(V) = \frac{V}{h} + 4\sqrt{V \cdot h} \quad [\text{m}^2]$$

3. **Troca passiva pela alvenaria ($q_{\text{passivo}}$):**
   $$q_{\text{passivo}} = U \cdot A(V) \cdot (T_{\text{alvo}} - T_{\text{água}}) \quad [\text{W}]$$
   com $U = 3{,}0\text{ W/(m}^2\cdot\text{°C)}$.

4. **Ação térmica ativa limitada ($q_{\text{ativo}}$):**
   Potência máxima proporcional ao volume ($p_{\max} = 500\text{ W/m}^3 \Rightarrow P_{\max} = 500 \cdot V$), com controle proporcional suave em banda de $2\text{ °C}$ ($K_p = 0{,}5\text{ °C}^{-1}$) para evitar *overshoot* ao atingir o alvo:
   $$q_{\text{ativo}} = \text{clamp}\big(0{,}5 \cdot P_{\max} \cdot (T_{\text{alvo}} - T_{\text{água}}),\ -P_{\max},\ +P_{\max}\big) \quad [\text{W}]$$

5. **Atualização da temperatura no tick ($\Delta t = 60\text{ s}$):**
   $$\Delta T_{\text{tick}} = \frac{(q_{\text{passivo}} + q_{\text{ativo}}) \cdot 60}{C}$$
   $$T_{\text{água}}(t + 1) = T_{\text{água}}(t) + \Delta T_{\text{tick}}$$

### 3.3 Comportamento Esperado (Exemplo de Referência)
Para um tanque de alvenaria de $V = 10\text{ m}^3$ ($C = 41{,}84\text{ MJ/°C}$, $A \approx 22{,}2\text{ m}^2$, $P_{\max} = 5{,}0\text{ kW}$) sofrendo alteração de alvo de **30 °C para 18 °C** ($\Delta T = -12\text{ °C}$):
- Fluxo inicial total: $q_{\text{passivo}} \approx -799\text{ W}$ e $q_{\text{ativo}} = -5000\text{ W}$ ($\approx -5{,}8\text{ kW}$).
- Taxa inicial: $\approx -0{,}0083\text{ °C/min}$ ($\approx -0{,}50\text{ °C/hora}$).
- O resfriamento desacelera conforme se aproxima de 18 °C (banda proporcional + redução de $\Delta T$), levando **dezenas de horas simuladas** para completar a transição, em total coerência com a realidade física.
- Tanques maiores ($V$ maior) possuem menor razão $A/V$ na troca passiva e mantêm comportamento proporcional realista.

---

## 4. Consequências e Trade-offs

- **Prós:**
  - Elimina saltos irreais de temperatura mantendo a UX e os contratos de entrada simples (sem exigir condutividade, espessura de parede ou potência em kW no cadastro da simulação).
  - Respeita conservação de energia ($m \cdot c_p$) e propriedades representativas de alvenaria ($U \approx 3{,}0\text{ W/(m}^2\cdot\text{°C)}$).
  - Torna os cenários de falha térmica e intervenções na `Tela 2` mais didáticos, permitindo observar a tendência gradual de temperatura, OD de saturação e $NH_3$.
- **Contras / Atenções:**
  - Testes existentes no `simulation-engine` que verificam mudança imediata de `TempC` no mesmo minuto de `TEMP_CHANGE` ou `ADJUST_TEMP` precisarão ser atualizados para verificar a atualização de `TargetTempC` e a convergência gradual de `TempC`.
  - Opcionalmente, em etapa futura de observabilidade na `Tela 2`, `TargetTempC` poderá ser exposto na telemetria/estado para exibir ao operador para qual temperatura a água está convergindo.
