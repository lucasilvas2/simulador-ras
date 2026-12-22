# Diretrizes de Interface, UX/UI e Prototipação (`simulador-ras`)

## 1. Propósito e Estratégia (Interface Primeiro)

- **Descoberta orientada à interface:** prototipar fluxos e telas em **React** (inicialmente com dados mockados) para revelar necessidades reais de uso, pontos de falha e lacunas nos contratos de dados antes de engessar a modelagem do `core-api` (Java) e do `simulation-engine` (Go).
- **Fronteira arquitetural:** o front-end valida entrada, exibe estado, gráficos e comparações, mas **não** executa cálculos biológicos/físicos nem concentra regras de negócio de domínio.

## 2. Base Conceitual Obrigatória

Toda proposta de tela, componente, fluxo ou protótipo deve ser avaliada contra quatro pilares:

### 2.1 IHC e Semiótica
- **Signos inequívocos para risco operacional:** estados (`Estável`, `WARNING`, `CRITICAL`) devem combinar **cor + ícone + rótulo textual** (nunca depender apenas de cor).
- **Vocabulário do domínio RAS:** usar unidades e termos reais da aquicultura (`mg/L` para Oxigênio Dissolvido, `kg/m³` para densidade, `°C`, Conversão Alimentar `CA`), evitando jargões internos de infraestrutura (*ticks*, filas, Redis, *worker pool*).
- **Hierarquia de atenção:** separar leitura imediata (saúde atual do tanque e alertas ativos) de leitura analítica (curvas temporais e comparação **Cenário A vs. B**).

### 2.2 Heurísticas de Nielsen (Foco no Simulador)
- **Visibilidade do status do sistema:** exibir claramente o estado da execução (`PENDING`, `RUNNING`, `PAUSED`, `COMPLETED`, `STOPPED`, `FAILED`), o tempo simulado decorrido e a relação com o tempo real.
- **Correspondência com o mundo real:** faixas ideais e críticas visíveis nos gráficos (ex.: OD ideal $\ge 5{,}0\text{ mg/L}$; faixa de alerta $3{,}0\text{–}4{,}9\text{ mg/L}$; faixa crítica $< 3{,}0\text{ mg/L}$).
- **Prevenção de erros:** validar parâmetros antes de iniciar a simulação (ex.: falha programada fora da duração total, valores negativos ou biologicamente inválidos).
- **Reconhecimento em vez de memorização:** disponibilizar os *presets* ("Cenário Base", "Queda de Energia", "Superdensidade", "Superalimentação") com resumo visível de seus parâmetros.
- **Consistência e padrões:** manter mesma escala, nomenclatura e codificação visual entre monitoramento individual e comparação **Cenário A vs. B**.

### 2.3 Princípios da Gestalt (Organização Visual)
- **Proximidade e Região Comum:** agrupar em blocos distintos: (1) Parâmetros do tanque/lote, (2) Falhas programadas, (3) Telemetria/KPIs instantâneos e (4) Gráficos temporais.
- **Similaridade:** elementos com mesma função ou severidade compartilham forma, cor e posição consistentes.
- **Figura-Fundo:** manter fundo neutro para que alertas críticos e desvios nas curvas tenham contraste imediato sem poluição visual.
- **Continuidade:** alinhar séries temporais no mesmo eixo de tempo para facilitar a leitura de causa e efeito (ex.: `AERATION_OFF` $\rightarrow$ queda de OD $\rightarrow$ alerta/mortalidade).

## 3. Referência no Figma (Design System e Prototipação)

- **Arquivo oficial:** [Simulador RAS — Design System & Protótipo](https://www.figma.com/design/Hy5XMkNvzAzWiv97SzIcnn) (`file_key`: `Hy5XMkNvzAzWiv97SzIcnn`)
- **Papel do arquivo:** centralizar tanto o **Design System** (tokens, cores semióticas, tipografia, componentes base) quanto a **prototipação das telas** antes da implementação em React.

## 4. Como Usar Este Documento

- Antes de implementar componentes ou criar o módulo `frontend/`, usar estas diretrizes para desenhar e revisar fluxos e protótipos passo a passo.
- Caso a prototipação revele novos campos, métricas ou estados necessários, registrar as decisões técnicas e extensões de contrato em ADRs (`docs/adrs/`).

## 5. Decisões de Fluxo e Telas (Protótipo Figma)

- **Fluxo principal em 3 momentos:**
  1. **Configuração (`Tela 0` + `Caminho 1` ou `Wizard`):** escolha de cenário pronto ou parametrização inicial.
  2. **Acompanhamento Ao Vivo (`Tela 2` · [Proposta 2A](https://www.figma.com/design/Hy5XMkNvzAzWiv97SzIcnn?node-id=68-237)):** console de operação com controles temporais (`Pausar/Retomar`, `1x | 2x | 5x | 10x`, `Avançar até o fim`, `Parar agora`), KPIs instantâneos, gráficos sincronizados e painel lateral de intervenções.
  3. **Análise de Resultados:**
     - **Relatório Individual (`Tela 3A` · [Proposta R1](https://www.figma.com/design/Hy5XMkNvzAzWiv97SzIcnn?node-id=74-562)):** leitura de uma única simulação sem obrigar comparação (veredito biológico, KPIs consolidados, curvas e linha do tempo de causa e efeito).
     - **Comparação (`Tela 3B`):** acionada opcionalmente a partir da `Tela 3A` (`Comparar com Cenário Base` ou `Comparar com outra simulação`).
- **Regras de interação fiel à física do tanque (Tela 2):**
  - **Parâmetros configuráveis:** toda falha injetada ao vivo exige entrada do usuário (`min` ou manual para aeração, `°C` para temperatura, `kg` para ração) — sem valores fixos ocultos.
  - **Ação pós-disparo por natureza do evento:** `Aeração desligada` → **`Religar aeração`**; `Alteração térmica` → **`Ajustar °C`**; `Superalimentação` já lançada na água → marcada como **irreversível** (apenas eventos futuros podem ser cancelados).
