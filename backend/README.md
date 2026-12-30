# CTF Platform Backend (Spring Boot)

Серверная часть платформы **project-CTF**, реализованная как **модульный монолит** на **Java 21** и **Spring Boot 4.2.1** с PostgreSQL 16 и **94 миграциями Flyway** (`V1`–`V94`).

## Стек

- Java 21, Spring Boot 4.2.1, Gradle
- PostgreSQL 16, Spring Data JPA (`ddl-auto: validate`), Flyway
- Spring Security (JWT + Refresh Rotation + CSRF + RBAC)
- Spring Validation, Spring Actuator, SpringDoc OpenAPI 3 (`swagger-ui.html`)
- JUnit 5, Mockito

## Модули (`com.arcx.ctfplatform`)

- `academic` — потоки, группы, студенты, привязки, расписание, посещаемость, ведомость (gradebook), аналитика, шкалы оценок, дашборды, отчёты
- `attempts` — попытки сдачи флагов, история и защита от перебора
- `audit` — сквозной журнал аудита и политика хранения / авто-очистки
- `auth` — регистрация, вход, ротация refresh-токенов, выход
- `challenges` — каталог задач CTF, пользовательские категории, массовые операции, подсказки (`hints`)
- `common` — безопасность (JWT, CSRF, cookies, rate limiting, `FlagHashService`, SSE-тикеты), конфигурация, исключения, хранилище
- `competitions` — соревнования и привязка задач/тестов
- `leaderboard` — скоринг, метрики и SSE-стриминг
- `materials` — учебные материалы и прикрепление к задачам/занятиям
- `messaging` — чат, вложения, политики отправки, рассылки, мост к `telegram`
- `modifiers` — промокоды и ручные корректировки баллов
- `notifications` — уведомления и тихие часы
- `students` — лабораторные работы, баллы и история изменений
- `support` — опциональный AI-ассистент поддержки
- `tests` — теоретические тесты/квизы, пересдачи и `QuizScheduler`
- `users` — пользователи, роли (`ADMIN`, `INSTRUCTOR`, `STUDENT`), профиль и сброс паролей
- `wrapped` — итоговые семестровые карточки (Wrapped)
- `lottery`, `poker` — опциональные игровые модули (Dodep)

Полный список групп REST API приведён в [docs/architecture.md](../docs/architecture.md).

## Безопасность

- **Роли:** `ADMIN`, `INSTRUCTOR`, `STUDENT`.
- **Сессии:** JWT access и rotating refresh токены хранятся в `HttpOnly`, `SameSite` cookie (`ctf_access_token`, `ctf_refresh_token`).
- **CSRF:** double-submit cookie (`ctf_csrf` + заголовок `X-CSRF-TOKEN`) на мутирующих запросах с cookie-сессией; Bearer-only клиенты работают без CSRF.
- **Флаги и пароли:** пароли — BCrypt; флаги — HMAC-SHA256 с `FLAG_PEPPER` (в `prod` обязателен и отличен от `JWT_SECRET`).
- **Swagger / OpenAPI:** `/swagger-ui.html` и `/v3/api-docs` включены в `dev` и отключены по умолчанию в `prod` (`SPRINGDOC_ENABLED=false`).
- **Демо-аккаунты:** активны только при `DEMO_ACCOUNTS_ENABLED=true` (`dev`-профиль); в `prod` автоматически блокируются при старте.

## Запуск и сборка

### Через Docker Compose (из корня репозитория)

```bash
cp .env.example .env
docker compose up --build
```

Backend: `http://localhost:8080` · Swagger UI (dev): `http://localhost:8080/swagger-ui.html`

### Локально без Docker

```bash
cd backend
cp .env.example .env
# Экспортируйте переменные из .env (или настройте Run Configuration в IDE)
./gradlew bootRun
```

### Тесты и сборка JAR

```bash
cd backend
./gradlew test
./gradlew bootJar
```

Для полного прогона интеграционного теста `ChatPostgresTest` укажите отдельную пустую БД PostgreSQL 16:

```bash
CHAT_TEST_PORT=5432 CHAT_TEST_DB=ctf_chat_test CHAT_TEST_USER=chat_test CHAT_TEST_PASSWORD=chat_test_password ./gradlew test
```

## Flyway-миграции

Все изменения схемы БД находятся в `src/main/resources/db/migration/` (`V1__init_schema.sql` … `V94__task_materials_and_custom_categories.sql`).

## Демо-пользователи (только `dev`)

| Роль | Логин / Email | Пароль |
| :--- | :--- | :--- |
| `ADMIN` | `admin` / `admin@ctf.local` | `password` |
| `INSTRUCTOR` | `instructor` / `instructor@ctf.local` | `password` |
| `STUDENT` | `student` / `student@ctf.local` | `password` |
