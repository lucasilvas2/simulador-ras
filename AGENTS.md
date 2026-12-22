# AGENTS.md — Governança do Repositório `simulador-ras`

## 1. Contexto e Fonte de Verdade

- A visão inicial do projeto, domínio de negócio (RAS / tilápia), arquitetura distribuída e roadmap estão documentados em [docs/simulador-ras-contexto-inicial-e-arquitetura.md](docs/simulador-ras-contexto-inicial-e-arquitetura.md).
- A stack prevista inclui **Java 21 + Spring Boot** (`core-api`), **Go** (`simulation-engine`), **PostgreSQL**, **Redis**, **RabbitMQ** e **React** (front-end, prototipado previamente no **Figma**).
- **Pré-requisito para Interface / Front-end / Figma:** antes de propor, prototipar no Figma ou implementar qualquer tela ou fluxo de interface, é obrigatório ler [docs/frontend-ux-diretrizes.md](docs/frontend-ux-diretrizes.md).

## 2. Controle Humano e Execução Incremental

Este é um projeto de portfólio e aprendizado; o autor mantém controle total sobre decisões e detalhamento:

- **Proibido gerar em lote:** não criar múltiplos módulos, *scaffoldings* completos ou grandes volumes de código de uma só vez.
- **Passos pequenos com aprovação:** propor e executar uma etapa enxuta por vez, aguardando aprovação explícita do usuário antes de avançar.
- **Clareza nas decisões:** justificar escolhas técnicas relevantes (trade-offs, contratos, limites entre serviços) antes de implementá-las.

## 3. Regras para Criação e Uso de Agentes

- **Sem *persona prompting*:** não utilizar *role-playing* (ex.: *"você é um especialista..."*) em prompts ou documentos de agentes. Definir apenas escopo, restrições, pré-requisitos de leitura e critérios objetivos de verificação.
- **Respeito às fronteiras:** manter separação clara entre domínio/persistência (`core-api`), computação concorrente em ticks (`simulation-engine`) e contratos assíncronos (RabbitMQ). Não alterar contratos entre serviços sem alinhamento prévio.

## 4. Evolução da Governança (Sob Necessidade Real)

- **Não criar documentos preventivamente:** não gerar `<modulo>/AGENTS.md` nem guias adicionais enquanto o módulo ou a necessidade não existir.
- **Evolução baseada em lacunas:** novos arquivos de regra por módulo ou contratos de escopo só devem ser **propostos** quando for identificada uma lacuna concreta ou necessidade real durante o trabalho (ex.: um módulo ganhar complexidade própria), e criados **somente após aprovação explícita do usuário** — nunca de forma automática.
