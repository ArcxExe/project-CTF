# Переработка JWT-сессий: Access + Refresh Token с ротацией

Дата: 2026-12-19

## 1. Намерение и проблема

Сейчас в приложении используется один JWT access-токен (`ctf_access_token` в `HttpOnly` cookie) с фиксированным TTL **1 час** (`JWT_ACCESS_TOKEN_TTL=3600000`). Cookie `ctf_csrf` и `ctf_session` имеют тот же `maxAge = 1 час`. Продления и refresh-токенов нет: ровно через час после входа любой следующий запрос (включая регулярные запросы во время игры в покер) получает `401`, после чего `frontend/src/shared/api/client.ts` сбрасывает cookie и отправляет пользователя на экран логина.

**Цель:** пользователи не должны вылетать из аккаунта во время долгих игровых сессий (покер и др.) и при возвращении на сайт в пределах срока жизни refresh-сессии, при сохранении всех мер безопасности из #151 и #153 (`HttpOnly`, CSRF, мгновенный отзыв при смене пароля и блокировке).

## 2. Цели, не-цели и анти-цели

### Цели
- Короткоживущий access JWT (по умолчанию 30 минут, настраивается через `JWT_ACCESS_TOKEN_TTL`) + долгоживущий refresh-токен (по умолчанию 30 дней с rolling-продлением, настраивается через `JWT_REFRESH_TOKEN_TTL`).
- Хранение refresh-токенов в PostgreSQL **только в виде SHA-256 хеша**, никогда в открытом виде.
- Ротация refresh-токена при каждом обновлении, привязка к `family_id`, обнаружение повторного использования (reuse detection) и защита от гонки параллельных вкладок (короткое grace-окно 30 секунд для только что ротированного токена).
- Прозрачное обновление сессии на фронтенде при `401` с single-flight блокировкой (параллельные запросы от покера/страницы выполняют ровно один `POST /api/auth/refresh`, затем повторяют исходные запросы с обновлённым `X-CSRF-TOKEN`).
- Реальный серверный отзыв refresh-токенов при logout, смене собственного пароля (`changePassword`), сбросе пароля админом (`adminResetPassword`) и проверке статуса пользователя (`BLOCKED`, не `ACTIVE`, `passwordChangedAt`).
- Автоматическая фоновая очистка просроченных/отозванных записей через существующий `@EnableScheduling`.

### Не-цели
- UI для просмотра и управления списком активных устройств/сессий пользователя.
- Поддержка Bearer refresh-токенов в теле JSON или `localStorage` — всё работает через `HttpOnly` cookie, как в текущей веб-архитектуре.
- Изменение логики `SseTicketService` и существующих REST-контрактов покера.

### Анти-цели
- Ослабление CSRF-защиты, отказ от `HttpOnly` или хранение сырых refresh-токенов в БД.
- Бесконечный цикл retry при `401` на `/api/auth/refresh`, `/api/auth/login`, `/api/auth/register`, `/api/auth/logout` или неверном текущем пароле на `/api/users/me/password`.
- Случайный разлогин при двух одновременно сработавших запросах на границе истечения access-токена (в одной вкладке или в двух вкладках браузера).
- Поломка пользователей, залогиненных до деплоя (их старый access-токен продолжит работать до истечения срока, после чего потребуется один обычный вход).

## 3. Рассмотренные подходы

1. **Access + Refresh Token с ротацией в PostgreSQL (выбрано пользователем)**
   - Короткий access JWT + долгий `HttpOnly` refresh-токен (`Path=/api/auth`) в БД с ротацией, `family_id`, reuse detection и прозрачным single-flight обновлением на фронте.
   - *Плюсы:* не выкидывает ни в многочасовом покере, ни после перерыва/закрытия вкладки; сохраняет короткий срок жизни JWT; позволяет реально отзывать сессии на сервере.
   - *Минусы:* новая Flyway-миграция `V48`, отдельная сущность/репозиторий/сервис и координация retry на фронте.
2. **Sliding-продление текущего JWT (без БД)**
   - Перевыпуск JWT и cookie при активности, если осталась меньше половины срока.
   - *Минусы:* после простоя дольше TTL всё равно разлогинит; нельзя выборочно отозвать отдельную сессию без смены пароля или блокировки.
3. **Увеличение `JWT_ACCESS_TOKEN_TTL` (например, до 24 ч / 7 дн)**
   - *Минусы:* не решает задачу системно, даёт долгоживущий неротируемый JWT и всё равно внезапно разлогинит по истечении срока.

## 4. Архитектура и решения

### 4.1. Конфигурация и окружение
- `app.security.jwt.access-token-ttl` (`JWT_ACCESS_TOKEN_TTL`): по умолчанию `1800000` (30 минут; решение по умолчанию — можно переопределить в `.env`).
- `app.security.jwt.refresh-token-ttl` (`JWT_REFRESH_TOKEN_TTL`): по умолчанию `2592000000` (30 дней; решение по умолчанию — опциональная переменная, в `docker-compose.prod.yml` задаётся с default `${JWT_REFRESH_TOKEN_TTL:-2592000000}`, чтобы существующие VPS `.env` не сломались).
- `app.security.jwt.refresh-reuse-grace-seconds`: по умолчанию `30` секунд.

### 4.2. База данных (Flyway `V48__create_refresh_tokens.sql`)
Таблица `refresh_tokens`:
- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `family_id UUID NOT NULL` — идентификатор цепочки ротации одной логин-сессии.
- `token_hash VARCHAR(64) NOT NULL UNIQUE` — hex-представление SHA-256 от сырого 256-битного refresh-токена.
- `created_at TIMESTAMPTZ NOT NULL`
- `expires_at TIMESTAMPTZ NOT NULL`
- `revoked_at TIMESTAMPTZ NULL`
- `revoked_reason VARCHAR(32) NULL` (`ROTATED`, `LOGOUT`, `PASSWORD_CHANGE`, `ADMIN_RESET`, `REUSE_DETECTED`, `USER_BLOCKED`)
- Индексы: `(user_id)`, `(family_id)`, `(expires_at)`.

### 4.3. Cookie-политика (`AuthCookieService`)
При выдаче/ротации сессии выставляются 4 cookie (`SameSite=Lax`, `Secure=${app.security.cookie.secure}`):
- `ctf_access_token` (`HttpOnly=true`, `Path=/`, `maxAge = accessTokenTtl / 1000`)
- `ctf_refresh_token` (`HttpOnly=true`, `Path=/api/auth`, `maxAge = refreshTokenTtl / 1000`) — не отправляется на остальные API-эндпоинты (`/api/poker`, `/api/challenges` и т.д.).
- `ctf_csrf` (`HttpOnly=false`, `Path=/`, `maxAge = refreshTokenTtl / 1000`) — живёт столько же, сколько refresh-сессия, чтобы фронтенд мог отправить `X-CSRF-TOKEN` в `POST /api/auth/refresh` после истечения `ctf_access_token`. При `login`, `register` и `changeMyPassword` генерируется новое значение; при `POST /api/auth/refresh` **значение сохраняется неизменным** (продлевается только `maxAge`), чтобы исключить гонку CSRF-токена между параллельными вкладками и повторяемыми запросами.
- `ctf_session` (`HttpOnly=false`, `Path=/`, `maxAge = refreshTokenTtl / 1000`) — маркер активной сессии для фронтенда, чтобы при перезагрузке страницы после истечения access-токена `restoreSession()` попытался обновить сессию через `/api/auth/refresh`.

При очистке cookie (`clearSessionCookies`) все 4 cookie обнуляются с `maxAge=0` и **тем же `Path`**, с которым были выставлены (`Path=/api/auth` для `ctf_refresh_token`, `Path=/` для остальных).

При `changeMyPassword` в `UserController`:
- `AuthService.changePassword` обновляет `passwordChangedAt` и отзывает **все** активные refresh-токены пользователя (`revoked_reason = 'PASSWORD_CHANGE'`).
- Для текущего устройства тут же выпускается новая пара `access + refresh` и новый `csrf`, чтобы пользователь, сменивший свой пароль, не вылетел со своего устройства.
- Для `adminResetPassword`: отзываются все активные refresh-токены целевого пользователя (`revoked_reason = 'ADMIN_RESET'`).

### 4.4. Бэкенд: `RefreshTokenService` и эндпоинты `AuthController`
- Генерация токена: 32 случайных байта из `SecureRandom`, Base64URL без padding. В БД сохраняется только `SHA-256` hex.
- `POST /api/auth/login` и `POST /api/auth/register`:
  - Создают новую refresh-сессию (`family_id = randomUUID()`), записывают все 4 cookie, возвращают `AuthResponse` без `accessToken` и без сырого `refreshToken` (с `csrfToken`).
- `POST /api/auth/refresh`:
  - Читает `ctf_refresh_token` из cookie. Если отсутствует — `401` и очистка сессионных cookie.
  - Ищет запись по `token_hash` с пессимистичной блокировкой (`SELECT ... FOR UPDATE`), чтобы исключить двойную ротацию в конкурентных запросах.
  - Если запись не найдена или `expires_at <= now` — `401`, очистка cookie.
  - Проверяет пользователя: существует, `status == ACTIVE`, `isEnabled()`, `isAccountNonLocked()`, и `user.passwordChangedAt` не позже `token.createdAt` (дополнительная страховка поверх явного отзыва). Если проверка не пройдена — отзывает семейство (`USER_BLOCKED` / `PASSWORD_CHANGE`), возвращает `401`, очищает cookie.
  - Если запись уже отозвана (`revoked_at != null`):
    - Если `revoked_reason == 'ROTATED'` и `now - revoked_at <= graceSeconds` (30 сек) — защита от гонки параллельных вкладок: **не** отзывает `family_id`, выпускает свежий `ctf_access_token` и продлевает `maxAge` существующего `ctf_csrf` (без смены значения) и `ctf_session`, **не** перезаписывая `ctf_refresh_token` (cookie с новым refresh-токеном уже установлен ответом первой вкладки).
    - В остальных случаях (после grace-окна при `ROTATED`, либо при `LOGOUT` / `PASSWORD_CHANGE` / `ADMIN_RESET` / `REUSE_DETECTED`) — при `ROTATED` отзывает всё `family_id` (`REUSE_DETECTED`) и пишет событие в `AuditService` (`REFRESH_TOKEN_REUSE_DETECTED`); возвращает `401` и очищает cookie.
  - Если запись активна:
    - Помечает текущую запись как `revoked_at = now`, `revoked_reason = 'ROTATED'`.
    - Создаёт новую запись в том же `family_id` с `expires_at = now + refreshTokenTtl` (rolling-продление).
    - Выдаёт новый `access JWT` и новый `refresh`, сохраняет текущее значение `csrf` (продлевая `maxAge`; если cookie `ctf_csrf` почему-то отсутствует — генерирует новый), выставляет все 4 cookie, возвращает `200 OK` с `AuthResponse` (без `accessToken`, с текущим `csrfToken`).
- `POST /api/auth/logout`:
  - Если в запросе есть `ctf_refresh_token` — отзывает всё семейство `family_id` с `revoked_reason = 'LOGOUT'` (идемпотентно).
  - Очищает все 4 cookie (`204 No Content`).
- Очистка по расписанию: `@Scheduled(fixedDelayString = "PT6H")` удаляет записи, у которых `expires_at < now - 1 день` или `revoked_at < now - 7 дней`.

### 4.5. Фильтры безопасности
- `CsrfProtectingFilter`:
  - `/api/auth/refresh` **не** добавляется в исключения: он требует валидный `X-CSRF-TOKEN` (совпадающий с `ctf_csrf`), если присутствует `ctf_access_token` **или** `ctf_refresh_token` (и нет `Authorization: Bearer`).
  - `/api/auth/login`, `/api/auth/register`, `/api/auth/logout` остаются без требования CSRF, как сейчас.
- `AuthRateLimitFilter`:
  - Добавляется отдельный лимит для `POST /api/auth/refresh`: 60 запросов в минуту с одного IP (чтобы не блокировать аудиторию за общим NAT, но защититься от спама).
- `SecurityConfig`:
  - `/api/auth/**` уже `permitAll()`, отдельного изменения правил доступа не требуется.

### 4.6. Фронтенд: прозрачный single-flight refresh (`client.ts` и `materials.ts`)
- В `frontend/src/shared/api/client.ts`:
  - Функция `refreshSession(): Promise<boolean>` с модульной переменной `inFlightRefresh: Promise<boolean> | null`.
  - Если `inFlightRefresh` уже идёт, все параллельные `401` ждут тот же промис.
  - Запрос `POST /api/auth/refresh` идёт с `credentials: "include"` и актуальным `X-CSRF-TOKEN` из cookie `ctf_csrf`.
  - На `200 OK` промис возвращает `true`; на `401` (невалидная/отозванная/просроченная refresh-сессия) возвращает `false`.
  - Сетевые ошибки, `5xx` и `403` (например, ошибка CSRF) при refresh **не** вызывают `notifyUnauthorized()` — пробрасывается ошибка, чтобы временный сбой сети, рестарт контейнера или сторонняя CSRF-проблема не выкинули игрока из валидной сессии.
  - Общий helper `fetchWithAuthRefresh(input, init, { skipRefresh, method })`:
    - При `401` (кроме `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, `/api/auth/logout`, `/api/users/me/password` и повторной попытки) вызывает `refreshSession()`.
    - Если refresh успешен — перечитывает актуальный `ctf_csrf` из cookie, обновляет `X-CSRF-TOKEN` (для mutating-методов) и **один раз** повторяет исходный запрос.
    - Если refresh вернул `false` — вызывает `notifyUnauthorized()`.
  - Используется в `apiRequest`, `downloadApiFile` и экспортируется (или используется через `apiFetch`) для `fetchViewBlob` в `frontend/src/shared/api/services/materials.ts`.
- `authStore.ts` / `authApi`:
  - `restoreSession()` при наличии `ctf_session` вызывает `authApi.getCurrentUser()` — если `ctf_access_token` уже истёк, `apiRequest` прозрачно обновит сессию через `/api/auth/refresh` и вернёт пользователя без редиректа на логин.
  - Если при `getCurrentUser()` сервер временно недоступен (`5xx`/сеть) во время refresh, пользователь видит ошибку соединения, а не принудительный logout.

## 5. Решения, принятые мной (можно скорректировать)
- Access TTL по умолчанию снижен с 1 часа до **30 минут**, refresh TTL по умолчанию — **30 дней** (rolling). Обе переменные имеют default и не ломают существующие `.env` на VPS.
- `ctf_refresh_token` ограничен `Path=/api/auth`, чтобы cookie не передавалась на обычные API-запросы.
- Grace-окно для конкурентной ротации вкладок — **30 секунд** (при попадании в окно выдаётся свежий `ctf_access_token` без отзыва семейства и без ротации `ctf_refresh_token`).
- `ctf_csrf` **не** меняется на `POST /api/auth/refresh` (только продлевается `maxAge`), чтобы исключить гонку между вкладками и повторяемыми mutating-запросами.
- Лимит `POST /api/auth/refresh` в `AuthRateLimitFilter` — **60 req/min/IP**.
- При `5xx`, `403` или сетевой ошибке во время refresh клиент **не** сбрасывает сессию.

## 6. Что остаётся на усмотрение реализации
- Точные имена Java-классов/пакета (в рамках `auth` и `common.security`) и helper-методов репозитория `RefreshTokenRepository`.
- Формулировки строк аудита и логов (без вывода сырых токенов или `token_hash`).
- Детали моков и структуры unit/integration тестов для бэкенда и фронтенда.

## 7. План проверки (высокоуровневый)
- **Backend:**
  - unit/integration тесты `RefreshTokenService` (создание, ротация, rolling expiry, истечение, logout-отзыв семейства, password-change отзыв, admin-reset отзыв, blocked user, grace-окно 30s, reuse detection после grace-окна).
  - тесты `AuthCookieAndCsrfTest` (атрибуты и `Path` для всех 4 cookie, `clearSessionCookies`, требование CSRF на `/api/auth/refresh` при отсутствии `ctf_access_token` и наличии `ctf_refresh_token`).
  - тесты `AuthRateLimitFilter` (лимит refresh).
  - проверка миграции `V48` и `./gradlew test`.
- **Frontend:**
  - тесты `client.ts` (single-flight: N параллельных `401` делают ровно 1 `POST /api/auth/refresh`, повтор с новым `X-CSRF-TOKEN`, отсутствие retry-лупа, отсутствие logout при `5xx`/сетевом сбое refresh, logout при `401` refresh, исключение `/api/users/me/password`).
  - `npm run build` и существующие тесты фронта.
