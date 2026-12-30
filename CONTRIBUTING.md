# Contributing

Thank you for your interest in contributing to **project-CTF**! This guide covers local setup, running tests, and coding conventions.

## Prerequisites

- **Docker** and **Docker Compose** (recommended for full-stack local runs)
- **Java 21** (for backend development and Gradle builds)
- **Node.js 26** (for `frontend/`)
- **Node.js 24** (for `telegram/` and `arch-wisp/`)
- **PostgreSQL 16** (for running backend PostgreSQL integration tests locally)

## Local Development

### Full stack via Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8080`
- Swagger UI (dev): `http://localhost:8080/swagger-ui.html`

### Running services individually

**Backend:**

```bash
cd backend
cp .env.example .env
# Load env vars (or configure them in your IDE)
./gradlew bootRun
```

**Frontend:**

```bash
cd frontend
npm ci
npm run dev
```

## Running Tests & Checks

Before opening a pull request, run the checks relevant to your changes:

```bash
# Backend (unit + optional PostgreSQL chat tests)
cd backend
./gradlew test
./gradlew bootJar

# Optional: full ChatPostgresTest against a clean local PostgreSQL 16 database
# CHAT_TEST_PORT=5432 CHAT_TEST_DB=ctf_chat_test CHAT_TEST_USER=chat_test CHAT_TEST_PASSWORD=chat_test_password ./gradlew test

# Frontend
cd frontend
npm ci
npm test
npm run build

# Telegram bot
cd telegram
npm ci --ignore-scripts
npm test

# Arch Wisp relay
cd arch-wisp
npm ci --ignore-scripts
npm test
```

You can also validate the Compose configurations:

```bash
docker compose -f docker-compose.yml config --quiet
JWT_SECRET=Y2ktZHVtbXktc2VjcmV0LWtleS1hdC1sZWFzdC0zMi1ieXRlcw== \
DB_PASSWORD=ci-dummy-db-password \
FLAG_PEPPER=ci-dummy-flag-pepper \
docker compose -f docker-compose.prod.yml config --quiet
```

## Coding Conventions

- **Backend (Java 21 / Spring Boot 4.2):**
  - Keep strict separation between controllers, services, and repositories.
  - Never leak JPA entities directly from REST controllers — always use DTOs.
  - Add schema changes as numbered Flyway migrations under `backend/src/main/resources/db/migration/` (`V{N}__short_description.sql`). Check the latest migration number on `master` before picking yours.
  - Keep authorization rules explicit on controllers and services (`ADMIN`, `INSTRUCTOR`, `STUDENT`).
- **Frontend (TypeScript / React 18 / FSD):**
  - Follow Feature-Sliced Design layers: `app`, `pages`, `widgets`, `features`, `entities`, `shared`.
  - Keep UI text consistent with the platform language (Russian) unless adding explicit i18n support.
  - Prefer existing Tailwind tokens and shared UI components under `src/shared/ui/`.
- **Commits:**
  - Use [Conventional Commits](https://www.conventionalcommits.org/), e.g.:
    - `feat(challenges): add progressive hint penalties`
    - `fix(messaging): handle expired auth cookie on attachment download`
    - `docs(deployment): update TLS setup guide`

## Pull Request Workflow

1. Fork or create a feature branch from `master`.
2. Make focused, minimal changes and add/update tests where applicable.
3. Update documentation if you change environment variables, routes, migrations, or deployment steps.
4. Ensure CI passes (`backend`, `frontend`, `telegram`, `arch-wisp`, and `docker` checks).
5. Submit a PR against `master` using the pull request template.
