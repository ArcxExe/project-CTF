# CTF Platform — Архитектура системы (Architecture)

## Архитектурный стиль

Платформа спроектирована как **модульный монолит** (`backend` на Spring Boot 4.2 + PostgreSQL 16) с клиентским SPA-приложением (`frontend` на React 18 + TypeScript + Vite) за обратным прокси **Nginx**, а также двумя лёгкими сопутствующими сервисами на **Node.js 24**:
- `telegram` — серверный бот для доставки уведомлений, ответов и рассылок (опциональный, `CHAT_SERVER_BOT=true` в production).
- `arch-wisp` — WebSocket Wisp + DNS-over-HTTPS релей с жёсткой SSRF-защитой для опциональной браузерной ВМ Arch Linux 32 (`v86`).

```mermaid
flowchart LR
    Browser["Браузер (React 18 SPA)"] -->|HTTP/HTTPS :80/:443| Nginx["frontend (Nginx)"]
    Nginx -->|/api/* + SSE| Backend["backend (Spring Boot 4.2 :8080)"]
    Nginx -->|auth_request /_arch_auth + /ws/arch-wisp/ + /arch-wisp/dns-query| Wisp["arch-wisp (Node 24 :8085)"]
    Nginx -->|/arch-vm/*| Img[("arch-vm-data (ro)")]
    Backend -->|JDBC| Postgres[("PostgreSQL 16")]
    Backend <-->|Internal Docker network /api/messages/bridge/*| Telegram["telegram (Node 24)"]
```

---

## Слои Backend

1. **Controllers (REST API):** принимают HTTP-запросы, валидируют входящие DTO (`@Valid`), проверяют права доступа и возвращают DTO / `ResponseEntity`.
2. **Services (Business Logic):** содержат бизнес-правила, расчёт метрик ($v_1, v_2, S$), проверку флагов, транзакции (`@Transactional`), планировщики и SSE-уведомления.
3. **Repositories (Data Access):** Spring Data JPA интерфейсы для работы с PostgreSQL 16. Схема управляется **94 миграциями Flyway** (`V1`–`V94`).

---

## Структура пакетов Backend (`com.arcx.ctfplatform`)

```text
com.arcx.ctfplatform
├── academic/       # Потоки (streams), группы (group), расписание (schedule), посещаемость (attendance),
│                   # ведомость (gradebook), аналитика, шкалы оценок, дашборды, импорт студентов, отчёты
├── attempts/       # Попытки сдачи флагов, защита от брутфорса и история попыток
├── audit/          # Сквозной журнал аудита (AuditLog) и политика хранения / авто-очистки
├── auth/           # Регистрация, вход, ротация refresh-токенов, управление сессиями
├── challenges/     # Каталог задач CTF, пользовательские категории, массовые операции, подсказки (hints)
├── common/         # Security (JWT, CSRF, Cookies, Rate Limit, Headers, FlagHash, SSE-тикеты), config,
│                   # GlobalExceptionHandler, storage, time, visibility, утилиты
├── competitions/   # Соревнования, привязка задач, режимы тестирования и временные рамки
├── leaderboard/    # Рейтинговая таблица, метрики, экспорт и SSE-стриминг
├── lottery/        # Опциональный игровой модуль (лотерея, дроп, краш, слоты, рулетка, дуэли, темы)
├── materials/      # Учебные Markdown/файловые материалы и прикрепление к задачам/занятиям
├── messaging/      # Чат преподавателей и студентов, вложения, политики отправки, рассылки, мост Telegram
├── modifiers/      # Промокоды (PromoCode) и ручные корректировки баллов (ScoreAdjustment)
├── notifications/  # Центр внутриплатформенных уведомлений, расписания и тихие часы
├── poker/          # Опциональный модуль покера
├── students/       # Лабораторные работы, баллы за лабы, история изменений и импорт
├── support/        # Опциональный AI-ассистент поддержки и его админ-настройки
├── tests/          # Теоретические тесты/квизы, вопросы, варианты, пересдачи и QuizScheduler
├── users/          # Сущность User, роли (ADMIN, INSTRUCTOR, STUDENT), профиль и сброс пароля
└── wrapped/        # Итоговые семестровые карточки (Wrapped) и их конфигурация
```

---

## Аутентификация, сессии и безопасность

- **Cookies и JWT:** доступ строится на `HttpOnly`, `SameSite` cookie (`ctf_access_token` и `ctf_refresh_token` с путём `/api/auth`) с поддержкой ротации refresh-токенов (grace window `JWT_REFRESH_REUSE_GRACE_SECONDS`, по умолчанию `30` с).
- **CSRF:** для мутирующих запросов с cookie-аутентификацией действует схема double-submit cookie (`ctf_csrf` + заголовок `X-CSRF-TOKEN`). Клиенты, использующие исключительно `Authorization: Bearer`, не попадают под проверку CSRF.
- **Пароли и флаги:** пароли хешируются через BCrypt; флаги CTF хешируются через HMAC-SHA256 с отдельным секретом `FLAG_PEPPER` (в `prod` обязателен и должен отличаться от `JWT_SECRET`).
- **Ограничения и блокировки:** блокировка входа после неудачных попыток (`LOGIN_MAX_FAILED_ATTEMPTS=5`, `LOGIN_LOCKOUT_MINUTES=15`), лимит неверных флагов (`5`/мин, `25`/ч), rate limiting на уровне Nginx (`auth_limit`, `api_limit`, `upload_limit`).
- **SSE в реальном времени:** подключения к `/api/leaderboard/live`, `/api/leaderboard/events` и `/api/messages/events` авторизуются одноразовыми тикетами (TTL `30` с); в логах Nginx для SSE query-строка не записывается.
- **Защита `arch-wisp`:** доступ к `/ws/arch-wisp/` и `/arch-wisp/dns-query` проходит через внутренний `auth_request /_arch_auth` (`/api/users/me`). Сам релей работает в `read_only` контейнере с `cap_drop: [ALL]` и блокирует приватные/служебные IPv4 и IPv6 диапазоны, однометочные и внутренние домены, а также порт `25`.
- **Демо-аккаунты:** сидированные аккаунты с паролем по умолчанию блокируются при старте, если `DEMO_ACCOUNTS_ENABLED=false` (принудительно в `docker-compose.prod.yml`).

---

## Архитектура Frontend (`frontend/src`)

Клиентская часть построена по **Feature-Sliced Design (FSD)** на **React 18.3 + TypeScript 5.6 + Vite 5.4 + Tailwind CSS 3.4 + Radix UI + Zustand + React Router 6** с ленивой загрузкой маршрутов (`React.lazy` + `Suspense`):

- **`app/`**: маршрутизация (`router.tsx`), провайдеры, глобальные стили и CSS-переменные тем.
- **`pages/`**: страницы ролей `/admin/*`, `/participant/*` и `/arch` (дашборды, студенты, группы, потоки, соревнования, задачи, тесты, ведомость, посещаемость, расписание, материалы, аналитика, аудит, Wrapped, поддержка, уведомления, профиль).
- **`widgets/`**: композиционные блоки разметки (`AppLayout` для admin и participant).
- **`features/`**: бизнес-фичи (`auth`, `academic`, `analytics`, `arch-vm`, `attempts`, `attendance`, `audit`, `challenges`, `command-palette`, `ctf`, `gradebook`, `grading`, `labs`, `materials`, `messaging`, `notifications`, `onboarding`, `preview`, `promo`, `schedule`, `seasonal`, `students`, `tests`, `theme`, `wrapped`, а также опциональные `lottery`, `drop`, `poker`, `roulette`, `crash`, `slots`, `blackjack`, `room12`).
- **`entities/`**: бизнес-сущности и их локальное состояние.
- **`shared/`**: UI-kit (Card, Modal, DataTable, Badge, Button, Toaster и др.), API-клиент с автоматическим refresh cookie, общие типы и утилиты.

---

## Правила работы с данными (DTO & Entity)

- **Изоляция Entity:** REST-контроллеры работают только с DTO и не принимают/не возвращают JPA Entity напрямую.
- **Схема БД:** `hibernate.ddl-auto: validate` — любые изменения структуры БД выполняются исключительно через новые Flyway-миграции.
- **Время:** единым источником истины для дедлайнов, First Blood, таймеров тестов и рассылок является серверное время.

---

## Основные группы REST API

### 1. Аутентификация и пользователи
- `/api/auth` — регистрация, вход, refresh, выход.
- `/api/users/me`, `/api/users/me/password`, `/api/admin/users/{userId}/reset-password` — профиль и смена/сброс паролей.

### 2. Академическая структура, студенты и дашборды
- `/api/streams`, `/api/groups` — управление потоками и группами (включая настраиваемый учебный план).
- `/api/admin/students` — управление студентами, импорт CSV, статусы, подтверждение привязки аккаунтов.
- `/api/admin/dashboard`, `/api/student/dashboard`, `/api/admin/progress`, `/api/admin/academic` — сводные панели, прогресс и сбросы.

### 3. Расписание и посещаемость
- `/api/admin/schedule` — CRUD занятий (только `ADMIN`).
- `/api/schedule/my`, `/api/schedule/my/{id}`, `/api/schedule/my/{id}/check-in`, `/api/schedule/my/export.ics` — расписание студента, самоотметка и экспорт `.ics`.
- `/api/academic/attendance` — матрица посещаемости, сохранение ячейки и массовые отметки.

### 4. Ведомость, лабораторные работы и шкалы оценок
- `/api/gradebook` — сводная рейтинговая таблица.
- `/api/labs`, `/api/admin/labs`, `/api/lab-scores`, `/api/admin/lab-scores` — учёт, история и импорт баллов за лабораторные работы.
- `/api/admin/grading-scales` — динамические шкалы перевода $S$ в оценку.

### 5. Соревнования, задачи, подсказки и попытки
- `/api/competitions`, `/api/admin/competitions` — соревнования и их настройки.
- `/api/challenges`, `/api/admin/tasks` — задачи CTF, пользовательские категории, массовые операции.
- `/api/admin/tasks/{taskId}/hints`, `/api/challenges/{taskId}/hints`, `/api/challenges/{taskId}/hints/{hintId}/unlock` — подсказки к задачам.
- `/api/attempts` — история попыток; сабмит флагов выполняется через `/api/challenges/**`.

### 6. Тесты и квизы
- `/api/quizzes`, `/api/admin/quizzes`, `/api/tests`, `/api/admin/tests` — прохождение, серверный таймер, пересдачи, конструктор вопросов и вариантов.

### 7. Модификаторы баллов
- `/api/promo-codes`, `/api/admin/promo-codes` — активация и управление промокодами.
- `/api/score-adjustments`, `/api/admin/score-adjustments` — ручные бонусы и штрафы с указанием причины.

### 8. Учебные материалы
- `/api/materials`, `/api/admin/materials` — загрузка, просмотр и прикрепление Markdown/файловых материалов (до 50 МБ через Nginx).

### 9. Сообщения и мост Telegram
- `/api/messages` — диалоги, сообщения, вложения, рассылки, политики отправки, SSE `/api/messages/events`.
- `/api/messages/telegram/server` — управление серверным ботом и прокси из админ-панели.
- `/api/messages/bridge/*` — внутренний протокол обмена между backend и контейнером `telegram`.

### 10. Лидерборд, аналитика, отчёты и Wrapped
- `/api/leaderboard` — снимок рейтинга, выдача SSE-тикета и потоки `/live`, `/events`.
- `/api/metrics`, `/api/reports`, `/api/admin/analytics` — аналитика и выгрузки отчётов в CSV.
- `/api/wrapped`, `/api/admin/wrapped` — семестровые итоги (Wrapped).

### 11. Уведомления, аудит и AI-поддержка
- `/api/notifications` — уведомления пользователей и настройки доставки.
- `/api/audit-logs` — журнал аудита, фильтрация и политика хранения / очистки.
- `/api/support/chat`, `/api/admin/ai-support` — опциональный AI-ассистент поддержки.

### 12. Опциональные игровые модули (Dodep)
- `/api/lottery/**`, `/api/admin/lottery/**` — лотерея, дроп, краш, слоты, темы и управление доступом.
- `/api/poker`, `/api/admin/poker` — покер.
