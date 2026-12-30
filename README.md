<div align="center">

# CTF & Academic Assessment Platform

**Self-hosted platform combining practical CTF competitions, quizzes, lab grading, attendance, scheduling, and real-time analytics for universities and cybersecurity courses.**

English | [Русский](README.ru.md)

[![CI](https://github.com/ArcxExe/project-CTF/actions/workflows/ci.yml/badge.svg)](https://github.com/ArcxExe/project-CTF/actions/workflows/ci.yml)
[![CD](https://github.com/ArcxExe/project-CTF/actions/workflows/cd.yml/badge.svg)](https://github.com/ArcxExe/project-CTF/actions/workflows/cd.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Java 21](https://img.shields.io/badge/Java-21-orange?logo=openjdk)](https://openjdk.org/)
[![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.2-green?logo=springboot)](https://spring.io/projects/spring-boot)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue?logo=postgresql)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker)](https://www.docker.com/)

</div>

> **Language note:** The web UI is currently in **Russian**. Full self-hosting instructions and repository documentation are available in both English and Russian.

---

## Overview

**project-CTF** bridges hands-on Capture The Flag (CTF) competitions with day-to-day university course management. Instead of running isolated scoreboards, instructors can tie competition flags, theoretical quizzes, lab scores, attendance, and schedules directly to academic streams, groups, and configurable semester grading scales.

---

## Core Features

### CTF & Competitions
- **Challenges & Flag Validation:** Categories (including custom ones), HMAC-SHA256 flag hashing with dedicated `FLAG_PEPPER`, rate-limited submission protection, **First Blood** mode, and attempt history.
- **Hints & Linked Materials:** Progressive task hints with unlocking and read-only Markdown course materials attached directly to challenges.
- **Competitions & Live Leaderboard:** Timed competitions with real-time **Server-Sent Events (SSE)** updates using short-lived single-use tickets (30 s TTL).
- **Quizzes & Tests:** Server-timed theoretical tests (`QuizScheduler` auto-submission), single/multiple/sequence questions, configurable retakes and review visibility.
- **Score Modifiers:** One-time promo codes and audited manual score adjustments (`ScoreAdjustment`).

### Academic Management
- **Academic Hierarchy:** Streams → Academic Groups → Students → Account Binding requests.
- **Configurable Curriculum:** Per-group dynamic counts and max scores for laboratory works and checkpoints (KT).
- **Gradebook & Lab Scores:** Spreadsheet-style rating table, lab score history, CSV import for students and lab scores.
- **Dynamic Grading Scales:** Automatic semester coefficient calculation ($S = \frac{v_1 + v_2}{2}$) mapped to configurable grade thresholds.
- **Schedule & Attendance:** Class schedule with `.ics` calendar export, student self check-in, and dynamic attendance matrix.
- **Analytics, Reports & Wrapped:** Tabbed analytics dashboard with KPI progress cards and student drawer, CSV report exports, and end-of-semester Wrapped summaries.

### Communication & Operations
- **Role-Based Access Control:** Three roles — `ADMIN`, `INSTRUCTOR`, and `STUDENT`.
- **Built-in Messaging:** Staff–student chat with Markdown rendering, file attachments, read tracking, broadcast announcements (by group/stream/session/selection), and per-group message policies.
- **Notifications & Audit Log:** In-app notification center and full audit log with configurable retention and cleanup.

### Security
- `HttpOnly` JWT access/refresh cookies with **refresh token rotation** and **double-submit CSRF** (`ctf_csrf` + `X-CSRF-TOKEN`).
- BCrypt password hashing, login lockout after repeated failures, and Nginx rate limiting (`auth_limit`, `api_limit`, `upload_limit`).
- Strict security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `HSTS` over TLS) and automatic HTTPS via `frontend/40-enable-tls.sh`.
- **94 versioned Flyway migrations** (`V1`–`V94`) with strict relational integrity on PostgreSQL 16.
- Demo accounts are forcibly disabled and locked out in production (`docker-compose.prod.yml`).

---

## Optional Modules

These modules are included in the repository and can be enabled or ignored depending on your deployment:

| Module | Directory | Default in Dev | Description |
| :--- | :--- | :--- | :--- |
| **Telegram Bot** | [`telegram/`](telegram/) | Off (`CHAT_SERVER_BOT=false`) | Server-side bot (`getUpdates`) with HTTP/HTTPS/SOCKS5 proxy or direct mode for instructor notifications, replies, broadcasts, and quiet hours. [Setup guide](telegram/README.md). |
| **AI Support Assistant** | `backend/.../support` | Unconfigured | Optional LLM-backed student assistant configured via Admin UI (requires `AI_SETTINGS_ENCRYPTION_KEY`). |
| **Browser Arch Linux 32 VM** | [`arch-vm/`](arch-vm/), [`arch-wisp/`](arch-wisp/) | Requires `arch-vm-data/` | In-browser `v86` x86 terminal (`Ctrl+K` → `arch`) with an SSRF-guarded WebSocket Wisp + DoH relay. [Image guide](arch-vm/README.md) · [Relay docs](arch-wisp/README.md). |
| **Interactive Mini-Games (Dodep)** | `backend/.../lottery`, `.../poker` | Gated by admin | Optional student gamification section (lottery, drop, crash, slots, roulette, poker) with admin access and theme controls. |

---

## Architecture

```mermaid
flowchart LR
    Browser["Browser (React 18 SPA)"] -->|HTTP/HTTPS :80/:443| Nginx["frontend (Nginx)"]
    Nginx -->|/api/* + SSE| Backend["backend (Spring Boot 4.2 :8080)"]
    Nginx -->|auth_request + /ws/arch-wisp/| Wisp["arch-wisp (Node 24 :8085)"]
    Nginx -->|/arch-vm/*| Img[("arch-vm-data (ro)")]
    Backend -->|JDBC| Postgres[("PostgreSQL 16")]
    Backend <-->|Internal bridge| Telegram["telegram (Node 24)"]
```

```text
├── backend/                  # Spring Boot 4.2 API (Java 21, Gradle, 94 Flyway migrations)
├── frontend/                 # React 18 + TypeScript + Vite + FSD + Tailwind CSS + Nginx
├── telegram/                 # Optional server-side Telegram bot & local/serverless tooling
├── arch-wisp/                # Optional SSRF-guarded WebSocket Wisp + DoH relay
├── arch-vm/                  # Optional Arch Linux 32 (v86) base image builder
├── docs/                     # Architecture, deployment, constraints, and requirements (RU)
├── .github/                  # CI/CD workflows, issue/PR templates, Dependabot
├── docker-compose.yml        # Local development stack
├── docker-compose.prod.yml   # Production runtime stack (slim runtime images)
└── .env.example              # Environment variable template
```

---

## Quick Start (Self-Hosting)

### Prerequisites
- **Docker** and **Docker Compose** (v2.24+)
- **Git**

*(For native development without Docker: Java 21, Node.js 26 for `frontend/`, Node.js 24 for `telegram/` and `arch-wisp/`.)*

### 1. Local Evaluation (Docker Compose)

```bash
git clone https://github.com/ArcxExe/project-CTF.git
cd project-CTF
cp .env.example .env
docker compose up --build
```

| Service | URL | Notes |
| :--- | :--- | :--- |
| **Frontend** | `http://localhost:3000/` | Web UI |
| **Backend API** | `http://localhost:8080/` | REST API |
| **Swagger UI** | `http://localhost:8080/swagger-ui.html` | Enabled in `dev` profile only |

#### Dev Demo Accounts (`DEMO_ACCOUNTS_ENABLED=true` only)

| Role | Username / Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin` / `admin@ctf.local` | `password` |
| **Instructor** | `instructor` / `instructor@ctf.local` | `password` |
| **Student** | `student` / `student@ctf.local` | `password` |

> In production (`docker-compose.prod.yml`), `DEMO_ACCOUNTS_ENABLED` is locked to `"false"` and seeded default-password accounts are blocked at startup.

### 2. Production Deployment

Production uses **two-stage artifact deployment**: compile `backend/build/libs/*.jar` and `frontend/dist/` locally or in GitHub Actions, then ship slim runtime images to the server (`docker-compose.prod.yml`).

1. Copy `.env.example` to `.env` on your server and generate unique secrets:
   - `DB_PASSWORD`, `JWT_SECRET` (Base64, >= 32 bytes decoded), `FLAG_PEPPER` (must differ from `JWT_SECRET`), and `CHAT_BRIDGE_SECRET`.
2. Set `ADMIN_INITIAL_EMAIL`, `ADMIN_INITIAL_USERNAME`, and `ADMIN_INITIAL_PASSWORD` for first-boot admin creation.
3. Place TLS certificates (`fullchain.pem`, `privkey.pem`) in `./certs/` for automatic HTTPS on `:443` with HTTP→HTTPS redirect (`COOKIE_SECURE=true`), or set `COOKIE_SECURE=false` for plain-HTTP internal testing.
4. Build and deploy following the full guide in **[docs/deployment.md](docs/deployment.md)** (includes 1–2 GB VPS tuning, manual bundle packaging, and GitHub Actions CD).

---

## Key Environment Variables

See [`.env.example`](.env.example) for the complete annotated template.

| Variable | Required in Prod | Default | Description |
| :--- | :---: | :--- | :--- |
| `DB_PASSWORD` | Yes | `ctf_password` (dev) | PostgreSQL password |
| `JWT_SECRET` | Yes | dev placeholder | Base64 JWT signing key (>= 32 bytes decoded) |
| `FLAG_PEPPER` | Yes | empty | HMAC-SHA256 secret for hashing flags (must differ from `JWT_SECRET`) |
| `COOKIE_SECURE` | No | `true` (prod) | Mark auth cookies `Secure` (requires HTTPS) |
| `SPRINGDOC_ENABLED` | No | `false` (prod) | Toggle Swagger UI and `/v3/api-docs` |
| `DEMO_ACCOUNTS_ENABLED` | No | `false` (prod) | Enable dev demo accounts (forced `false` in prod Compose) |
| `ADMIN_INITIAL_EMAIL` / `USERNAME` / `PASSWORD` | First boot | empty | Bootstrap initial `ADMIN` account in production |
| `CHAT_SERVER_BOT` | No | `false` (dev) / `true` (prod) | Enable server-side Telegram bot container |
| `CHAT_BRIDGE_SECRET` | If Telegram on | empty | Shared secret for backend ↔ Telegram bot & config encryption |
| `TLS_CERTS_DIR` | No | `./certs` | Directory mounted to `/etc/nginx/certs:ro` |
| `ARCH_VM_DIR` | No | `./arch-vm-data` | Directory mounted to `/usr/share/nginx/arch-vm:ro` |
| `AI_SETTINGS_ENCRYPTION_KEY` | If AI on | empty | Base64 encryption key for AI support provider settings |

---

## Tech Stack

- **Backend:** Java 21, Spring Boot 4.2, Spring Security, Spring Data JPA, Flyway (94 migrations), SpringDoc OpenAPI 3, PostgreSQL 16, JUnit 5, Mockito, Gradle.
- **Frontend:** React 18, TypeScript 5.6, Vite 5, Feature-Sliced Design (FSD), Tailwind CSS 3, Radix UI, Zustand, React Router 6, React Markdown, Lucide, Three.js, xterm.js, v86, Vitest.
- **Companion Services:** Node.js 24 (`telegram` bot, `arch-wisp` Wisp/DoH relay).
- **Infrastructure:** Docker, Docker Compose, Nginx (TLS, rate limiting, SSE), GitHub Actions (CI/CD).

---

## Documentation

| Document | Language | Description |
| :--- | :---: | :--- |
| [README.ru.md](README.ru.md) | RU | Russian version of this README |
| [docs/architecture.md](docs/architecture.md) | RU | System architecture, 19 backend modules, FSD layout, REST API groups |
| [docs/deployment.md](docs/deployment.md) | RU | Production deployment, resource tuning, TLS, CI/CD, Arch VM upload |
| [docs/constraints.md](docs/constraints.md) | RU | Technical constraints, stack rules, and security guidelines |
| [docs/requirements.md](docs/requirements.md) | RU | Baseline business requirements specification |
| [backend/README.md](backend/README.md) | RU | Backend setup, Flyway migrations, security, and tests |
| [frontend/README.md](frontend/README.md) | RU | Frontend FSD layout, routes, scripts, and build |
| [telegram/README.md](telegram/README.md) | RU | Server-side, local, and Serverless Telegram bot setup |
| [arch-vm/README.md](arch-vm/README.md) | RU | Building and deploying the Arch Linux 32 (`v86`) image |
| [arch-wisp/README.md](arch-wisp/README.md) | RU | SSRF-guarded WebSocket Wisp + DoH relay |
| [CONTRIBUTING.md](CONTRIBUTING.md) | EN | Local dev workflow, tests, and PR guidelines |
| [SECURITY.md](SECURITY.md) | EN | Security controls, hardening checklist, and vulnerability reporting |

---

## License

This project is licensed under the [MIT License](LICENSE).
