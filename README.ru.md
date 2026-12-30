<div align="center">

# CTF & Academic Assessment Platform

**Self-hosted платформа, объединяющая практические CTF-соревнования, тестирование, учёт лабораторных работ, посещаемость, расписание и аналитику для вузов и курсов по информационной безопасности.**

[English](README.md) | Русский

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

---

## О проекте

**project-CTF** связывает практические соревнования Capture The Flag (CTF) с повседневным учебным процессом. Вместо разрозненных скорбордов преподаватель может привязать задачи, теоретические тесты, лабораторные работы, расписание и посещаемость к учебным потокам, группам и настраиваемым шкалам итогового оценивания.

---

## Основные возможности

### CTF и соревнования
- **Задания и проверка флагов:** категории задач (включая пользовательские), HMAC-SHA256 хеширование флагов с отдельным `FLAG_PEPPER`, защита от брутфорса, режим **First Blood** и история попыток.
- **Подсказки и материалы:** поэтапные подсказки к задачам с разблокировкой и прикрепление Markdown-материалов в режиме чтения.
- **Соревнования и живой лидерборд:** управление турнирами и обновление таблицы лидеров в реальном времени через **Server-Sent Events (SSE)** по одноразовым тикетам (TTL 30 с).
- **Тесты и квизы:** серверный таймер с автозавершением (`QuizScheduler`), вопросы с одним/несколькими вариантами и последовательностями, настройка пересдач и видимости разбора.
- **Модификаторы баллов:** одноразовые промокоды и ручные корректировки баллов с обязательной причиной (`ScoreAdjustment`).

### Академический модуль
- **Иерархия:** Потоки → Академические группы → Студенты → Заявки на привязку аккаунтов.
- **Настраиваемый учебный план:** динамическое количество и максимальные баллы лабораторных работ и контрольных точек (КТ) для каждой группы.
- **Ведомость и лабораторные работы:** рейтинговая таблица в стиле Airtable/Excel, история изменений баллов за лабы, импорт студентов и оценок из CSV.
- **Динамические шкалы оценок:** автоматический расчёт семестрового коэффициента ($S = \frac{v_1 + v_2}{2}$) и перевод в оценку по настраиваемым интервалам.
- **Расписание и посещаемость:** календарь занятий с экспортом в `.ics`, самостоятельная отметка студентов и динамическая матрица посещаемости.
- **Аналитика, отчёты и Wrapped:** дашборд аналитики с вкладками, KPI-карточками и боковой панелью студента, экспорт отчётов в CSV и итоговые карточки семестра (Wrapped).

### Коммуникация и эксплуатация
- **Ролевая модель (RBAC):** `ADMIN`, `INSTRUCTOR`, `STUDENT`.
- **Встроенный чат:** переписка преподавателей и студентов с Markdown, вложениями, счётчиками прочтения, рассылками (по группе, потоку, паре или выбранным студентам) и политиками отправки сообщений.
- **Уведомления и аудит:** центр уведомлений в интерфейсе и сквозной журнал аудита с авто-очисткой и политикой хранения.

### Безопасность
- `HttpOnly` JWT access/refresh cookie с **ротацией refresh-токенов** и **double-submit CSRF** (`ctf_csrf` + `X-CSRF-TOKEN`).
- Хеширование паролей BCrypt, блокировка после неудачных попыток входа и rate limiting в Nginx (`auth_limit`, `api_limit`, `upload_limit`).
- Защитные заголовки (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `HSTS` при TLS) и автоматический HTTPS через `frontend/40-enable-tls.sh`.
- **94 миграции Flyway** (`V1`–`V94`) с контролем целостности схемы PostgreSQL 16.
- Демо-учётные записи принудительно отключены и блокируются при старте в production (`docker-compose.prod.yml`).

---

## Опциональные модули

Эти модули входят в репозиторий и могут использоваться или оставаться неактивными в зависимости от ваших задач:

| Модуль | Каталог | По умолчанию в dev | Описание |
| :--- | :--- | :--- | :--- |
| **Telegram-бот** | [`telegram/`](telegram/) | Выкл. (`CHAT_SERVER_BOT=false`) | Серверный бот (`getUpdates`) с поддержкой HTTP/HTTPS/SOCKS5 прокси или прямого соединения: уведомления преподавателям, ответы, рассылки и тихие часы. [Инструкция](telegram/README.md). |
| **AI-поддержка** | `backend/.../support` | Не настроен | Опциональный LLM-ассистент для студентов, настраивается в админ-панели (требует `AI_SETTINGS_ENCRYPTION_KEY`). |
| **Браузерная Arch Linux 32 VM** | [`arch-vm/`](arch-vm/), [`arch-wisp/`](arch-wisp/) | Требует `arch-vm-data/` | Терминал `v86` в браузере (`Ctrl+K` → `arch`) с SSRF-защищённым WebSocket Wisp + DoH релеем. [Сборка образа](arch-vm/README.md) · [Релей](arch-wisp/README.md). |
| **Мини-игры (Dodep)** | `backend/.../lottery`, `.../poker` | Управляется админом | Опциональный игровой раздел для студентов (лотерея, дроп, краш, слоты, рулетка, покер) с управлением доступом и темами. |

---

## Архитектура

```mermaid
flowchart LR
    Browser["Браузер (React 18 SPA)"] -->|HTTP/HTTPS :80/:443| Nginx["frontend (Nginx)"]
    Nginx -->|/api/* + SSE| Backend["backend (Spring Boot 4.2 :8080)"]
    Nginx -->|auth_request + /ws/arch-wisp/| Wisp["arch-wisp (Node 24 :8085)"]
    Nginx -->|/arch-vm/*| Img[("arch-vm-data (ro)")]
    Backend -->|JDBC| Postgres[("PostgreSQL 16")]
    Backend <-->|Внутренний мост| Telegram["telegram (Node 24)"]
```

```text
├── backend/                  # Spring Boot 4.2 API (Java 21, Gradle, 94 миграции Flyway)
├── frontend/                 # React 18 + TypeScript + Vite + FSD + Tailwind CSS + Nginx
├── telegram/                 # Опциональный серверный Telegram-бот и скрипты
├── arch-wisp/                # Опциональный SSRF-защищённый WebSocket Wisp + DoH релей
├── arch-vm/                  # Опциональный сборщик образа Arch Linux 32 (v86)
├── docs/                     # Архитектура, развёртывание, ограничения и ТЗ
├── .github/                  # CI/CD workflows, шаблоны issues/PR, Dependabot
├── docker-compose.yml        # Стек для локальной разработки
├── docker-compose.prod.yml   # Production-стек (лёгкие рантайм-образы)
└── .env.example              # Шаблон переменных окружения
```

---

## Быстрый старт (Self-Hosting)

### Требования
- **Docker** и **Docker Compose** (v2.24+)
- **Git**

*(Для локальной разработки без Docker: Java 21, Node.js 26 для `frontend/`, Node.js 24 для `telegram/` и `arch-wisp/`.)*

### 1. Локальный запуск (Docker Compose)

```bash
git clone https://github.com/ArcxExe/project-CTF.git
cd project-CTF
cp .env.example .env
docker compose up --build
```

| Сервис | URL | Описание |
| :--- | :--- | :--- |
| **Frontend** | `http://localhost:3000/` | Веб-интерфейс платформы |
| **Backend API** | `http://localhost:8080/` | REST API |
| **Swagger UI** | `http://localhost:8080/swagger-ui.html` | Доступен только в `dev`-профиле |

#### Демо-пользователи (только при `DEMO_ACCOUNTS_ENABLED=true`)

| Роль | Логин / Email | Пароль |
| :--- | :--- | :--- |
| **Администратор** | `admin` / `admin@ctf.local` | `password` |
| **Преподаватель** | `instructor` / `instructor@ctf.local` | `password` |
| **Студент** | `student` / `student@ctf.local` | `password` |

> В production (`docker-compose.prod.yml`) параметр `DEMO_ACCOUNTS_ENABLED` жёстко установлен в `"false"`, а сидированные аккаунты с паролем по умолчанию блокируются при старте.

### 2. Развёртывание в Production

Используется **двухэтапная схема**: тяжёлая сборка (`backend/build/libs/*.jar` и `frontend/dist/`) выполняется локально или в GitHub Actions, а на сервер отправляются только готовые артефакты для лёгких рантайм-контейнеров (`docker-compose.prod.yml`).

1. Скопируйте `.env.example` в `.env` на сервере и сгенерируйте уникальные секреты:
   - `DB_PASSWORD`, `JWT_SECRET` (Base64, >= 32 байт), `FLAG_PEPPER` (должен отличаться от `JWT_SECRET`), `CHAT_BRIDGE_SECRET`.
2. Задайте `ADMIN_INITIAL_EMAIL`, `ADMIN_INITIAL_USERNAME` и `ADMIN_INITIAL_PASSWORD` для первичного создания администратора.
3. Поместите TLS-сертификаты (`fullchain.pem`, `privkey.pem`) в `./certs/` для автоматического включения HTTPS на `:443` с редиректом HTTP→HTTPS (`COOKIE_SECURE=true`), либо явно задайте `COOKIE_SECURE=false` для тестов по HTTP.
4. Соберите и запустите стек по полной инструкции в **[docs/deployment.md](docs/deployment.md)** (включает тюнинг под VPS 1–2 ГБ ОЗУ, ручную сборку бандла и настройку GitHub Actions CD).

---

## Ключевые переменные окружения

Полный шаблон с комментариями находится в [`.env.example`](.env.example).

| Переменная | Обяз. в Prod | По умолчанию | Описание |
| :--- | :---: | :--- | :--- |
| `DB_PASSWORD` | Да | `ctf_password` (dev) | Пароль PostgreSQL |
| `JWT_SECRET` | Да | dev-заглушка | Base64-ключ подписи JWT (>= 32 байт после декодирования) |
| `FLAG_PEPPER` | Да | пусто | HMAC-SHA256 перец для хеширования флагов (отличен от `JWT_SECRET`) |
| `COOKIE_SECURE` | Нет | `true` (prod) | Флаг `Secure` для auth-cookie (требует HTTPS) |
| `SPRINGDOC_ENABLED` | Нет | `false` (prod) | Включение Swagger UI и `/v3/api-docs` |
| `DEMO_ACCOUNTS_ENABLED` | Нет | `false` (prod) | Демо-аккаунты (в prod Compose жёстко `false`) |
| `ADMIN_INITIAL_EMAIL` / `USERNAME` / `PASSWORD` | Первый старт | пусто | Создание начального `ADMIN` в production |
| `CHAT_SERVER_BOT` | Нет | `false` (dev) / `true` (prod) | Запуск серверного Telegram-бота |
| `CHAT_BRIDGE_SECRET` | Если Telegram вкл. | пусто | Общий секрет моста backend ↔ Telegram и шифрования настроек |
| `TLS_CERTS_DIR` | Нет | `./certs` | Каталог, монтируемый в `/etc/nginx/certs:ro` |
| `ARCH_VM_DIR` | Нет | `./arch-vm-data` | Каталог, монтируемый в `/usr/share/nginx/arch-vm:ro` |
| `AI_SETTINGS_ENCRYPTION_KEY` | Если AI вкл. | пусто | Base64-ключ шифрования настроек AI-поддержки |

---

## Стек технологий

- **Backend:** Java 21, Spring Boot 4.2, Spring Security, Spring Data JPA, Flyway (94 миграции), SpringDoc OpenAPI 3, PostgreSQL 16, JUnit 5, Mockito, Gradle.
- **Frontend:** React 18, TypeScript 5.6, Vite 5, Feature-Sliced Design (FSD), Tailwind CSS 3, Radix UI, Zustand, React Router 6, React Markdown, Lucide, Three.js, xterm.js, v86, Vitest.
- **Сопутствующие сервисы:** Node.js 24 (`telegram` бот, `arch-wisp` Wisp/DoH релей).
- **Инфраструктура:** Docker, Docker Compose, Nginx (TLS, rate limiting, SSE), GitHub Actions (CI/CD).

---

## Документация

| Документ | Язык | Описание |
| :--- | :---: | :--- |
| [README.md](README.md) | EN | Английская версия README |
| [docs/architecture.md](docs/architecture.md) | RU | Архитектура, 19 модулей backend, структура FSD, группы REST API |
| [docs/deployment.md](docs/deployment.md) | RU | Развёртывание, профили памяти, TLS, CI/CD, выгрузка Arch VM |
| [docs/constraints.md](docs/constraints.md) | RU | Технические ограничения, правила кода и безопасности |
| [docs/requirements.md](docs/requirements.md) | RU | Базовое техническое задание |
| [backend/README.md](backend/README.md) | RU | Устройство backend, миграции Flyway, безопасность и тесты |
| [frontend/README.md](frontend/README.md) | RU | Структура FSD, маршруты, скрипты и сборка frontend |
| [telegram/README.md](telegram/README.md) | RU | Настройка серверного, локального и Serverless Telegram-бота |
| [arch-vm/README.md](arch-vm/README.md) | RU | Сборка и деплой образа Arch Linux 32 (`v86`) |
| [arch-wisp/README.md](arch-wisp/README.md) | RU | SSRF-защищённый WebSocket Wisp + DoH релей |
| [CONTRIBUTING.md](CONTRIBUTING.md) | EN | Локальная разработка, тесты и правила PR |
| [SECURITY.md](SECURITY.md) | EN | Безопасность, чек-лист production и репорт уязвимостей |

---

## Лицензия

Проект распространяется под лицензией [MIT](LICENSE).
