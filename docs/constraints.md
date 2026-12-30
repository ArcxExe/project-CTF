# CTF Platform — Архитектурные ограничения (Constraints)

## Технологический стек

- **Backend:**
  - **Язык:** Java 21
  - **Фреймворк:** Spring Boot 4.2 (`spring-boot-starter-webmvc`, `security`, `data-jpa`, `validation`, `actuator`, `flyway`)
  - **Документация API:** SpringDoc OpenAPI 3 (включена в `dev`, отключена по умолчанию в `prod`)
  - **База данных:** PostgreSQL 16
  - **Миграции БД:** Flyway (94 миграции, `V1`–`V94`), `hibernate.ddl-auto: validate`
  - **Сборка:** Gradle
- **Frontend:**
  - **Язык:** TypeScript 5.6
  - **Библиотека:** React 18.3, React Router 6, Zustand 5
  - **Сборщик и тесты:** Vite 5.4, Vitest 3, React Testing Library
  - **Архитектура:** Feature-Sliced Design (FSD)
  - **UI и стилизация:** Tailwind CSS 3.4, CSS Modules / CSS Variables, Radix UI, Lucide Icons, React Markdown
  - **Опциональные UI-зависимости:** xterm.js + v86 (Arch Linux VM), Three.js
- **Сопутствующие сервисы:**
  - **Telegram-бот (`telegram/`):** Node.js 24 (`node --test`), `read_only` контейнер без внешних портов
  - **Arch Wisp (`arch-wisp/`):** Node.js 24 (`@mercuryworkshop/wisp-js`, `ipaddr.js`, `node --test`), `read_only` контейнер без внешних портов
- **Инфраструктура:** Docker, Docker Compose, Nginx 1.30 (TLS, rate limiting, SSE), GitHub Actions (CI/CD).

## Правила написания кода и безопасности

1. **Строгая типизация:** использование `var` в Java допускается только там, где тип очевиден из правой части выражения.
2. **Изоляция Entity (DTO):** все REST-контроллеры принимают и возвращают строго DTO. Запрещено отдавать JPA-сущности наружу.
3. **Аутентификация и защита сессий:**
   - JWT access/refresh в `HttpOnly`, `SameSite` cookie (`Secure` в `prod`) с ротацией refresh-токенов.
   - Double-submit CSRF (`ctf_csrf` + `X-CSRF-TOKEN`) для мутирующих запросов по cookie.
   - Пароли хешируются BCrypt; флаги CTF — HMAC-SHA256 с отдельным `FLAG_PEPPER` (в `prod` отличен от `JWT_SECRET`).
   - Блокировка входа при переборе пароля и лимиты на отправку флагов.
   - Строгое разграничение доступа по ролям (`ADMIN`, `INSTRUCTOR`, `STUDENT`).
4. **Защита опциональных сервисов:**
   - `arch-wisp` защищён Nginx `auth_request` и жёсткой SSRF-фильтрацией хостов, IPv4/IPv6 CIDR и портов.
   - `telegram` шифрует токен бота и реквизиты прокси ключом, выводимым из `CHAT_BRIDGE_SECRET`.
5. **Обработка ошибок:** централизованный `@RestControllerAdvice` (`GlobalExceptionHandler`) со стандартизированными ответами.
6. **Миграции БД:** любые изменения схемы выполняются только через новые Flyway-миграции.
7. **Тестирование:**
   - Backend: JUnit 5 + Mockito + интеграционные тесты с PostgreSQL 16 (включая `ChatPostgresTest`).
   - Frontend: Vitest + React Testing Library + проверка типов `tsc -b` при сборке.
   - Companion-сервисы: встроенный `node --test` в `telegram/` и `arch-wisp/`.
8. **Коммиты:** Conventional Commits (`feat(scope): ...`, `fix(scope): ...`, `docs(scope): ...`).
