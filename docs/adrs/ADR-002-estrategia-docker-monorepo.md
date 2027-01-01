# ADR-002: Estratégia de Docker em Monorepo (`Dockerfile` por Serviço + `docker-compose.yml` Único)

- **Status:** Substituído (evoluído para Compose modular com `include` em [docker-compose.yml](../../docker-compose.yml), `infra/compose.infra.yml`, `compose.app.yml`, `compose.dev.yml` e `compose.observability.yml`, com `docker compose up -d` subindo a stack completa e redes isoladas `frontend-net` e `backend-net`).
- **Data:** 2026-12-22
- **Contexto relacionado:** [simulador-ras-contexto-inicial-e-arquitetura.md](../simulador-ras-contexto-inicial-e-arquitetura.md)

---

## 1. Contexto

O repositório `simulador-ras` é um monorepo com serviços heterogêneos (`core-api` em Java 21 + Spring Boot, `simulation-engine` em Go, `frontend` em React) e dependências de infraestrutura (`PostgreSQL`, `Redis`, `RabbitMQ`).

É necessário definir como estruturar a containerização para equilibrar:
1. Agilidade no desenvolvimento local (debug e testes rápidos por serviço).
2. Simplicidade de execução completa para demonstração de portfólio ("subir em 1 comando").
3. Boas práticas de isolamento e build de imagens.

---

## 2. Decisão

Adotar o modelo híbrido: **`Dockerfile` independente por serviço + `docker-compose.yml` único na raiz**:

1. **`Dockerfile` independente por serviço:**
   - `core-api/Dockerfile`: build multi-stage (Maven/Gradle → JRE 21 enxuta).
   - `simulation-engine/Dockerfile`: build multi-stage (`golang` → binário estático em `alpine` ou `scratch`).
   - `frontend/Dockerfile` (quando containerizado): build Node → servidor estático (`nginx`).
2. **`docker-compose.yml` único na raiz do monorepo:**
   - Orquestra infraestrutura (`postgres`, `redis`, `rabbitmq`) e serviços de aplicação na mesma rede Docker.
   - Utiliza **`profiles`** para separar o uso diário do modo vitrine:
     - **Padrão (infra apenas):** `docker compose up -d` sobe apenas `postgres`, `redis` e `rabbitmq`, permitindo rodar `core-api`, `simulation-engine` e `frontend` localmente na IDE com hot-reload e debug.
     - **Modo completo (`--profile app`):** sobe toda a stack containerizada em um único comando.

---

## 3. Consequências e Trade-offs

- **Prós:** Imagens finais menores, cache de build independente por linguagem, isolamento claro entre serviços e fluxo fluido tanto para desenvolvimento local quanto para demonstração.
- **Contras / Atenções:** Exige manter a consistência de variáveis de ambiente e portas entre a execução local (IDE) e a execução via Compose (`localhost` vs. nomes de serviço na rede Docker).
