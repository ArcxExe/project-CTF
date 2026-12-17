# ИИ-чат поддержки студентов и настройки провайдера в админке

## Назначение и контекст

Цель функции — дать студентам встроенный ИИ-чат поддержки на отдельной странице `/participant/support` («Поддержка»), а администраторам и преподавателям — страницу настройки ИИ-бота `/admin/ai-support` («ИИ-поддержка») без передеплоя и правки переменных окружения.

Чат помогает студентам ориентироваться в курсе: отвечает по их текущей успеваемости, шкале оценок, опубликованным учебным материалам и даёт подсказки по открытым им CTF-заданиям в рамках заданной преподавателем системной инструкции.

**Почему не используется прямая интеграция с `Answering-Boot`:**
Репозиторий `Answering-Boot` работает на инфраструктуре Telegram Serverless (`tgcloud/`) и не предоставляет внешнего HTTP API. Токен Telegram-бота даёт право *выступать* от имени бота (и перехватил бы вебхук у Telegram Serverless), а не отправлять вопросы от имени студентов. При этом схема HTTP-адаптеров к LLM (**OpenRouter** и **Google Gemini**) переносится по образцу `Answering-Boot` прямо в backend `project-CTF`, с добавлением режима **OpenAI-совместимого API** (OpenAI, DeepSeek, локальный Ollama/vLLM и т.п.).

---

## Цели, не-цели и анти-цели

### Цели
1. **Панель настройки в админке (`/admin/ai-support`, роли `ADMIN`, `INSTRUCTOR`):**
   - Переключатель включения/выключения чата.
   - Выбор провайдера: `OPENROUTER`, `GEMINI`, `OPENAI_COMPATIBLE`.
   - Поле кастомного `apiBaseUrl` (обязательно и активно только для `OPENAI_COMPATIBLE`).
   - Поле API-токена: шифруется в БД, при чтении маскируется и целиком не возвращается.
   - Поле названия модели (с подсказкой дефолта для выбранного провайдера).
   - Поле системной инструкции (`systemPrompt`) с кнопкой сброса на шаблон по умолчанию.
   - Чекбоксы состава контекста платформы (4 блока: прогресс студента, шкала оценок, CTF-задания, учебные материалы).
   - Настройка лимитов: дневной лимит сообщений на студента, число сообщений истории в контексте, максимальная длина сообщения, бюджет символов контекста платформы.
   - Кнопка **«Проверить подключение»** (работает как с сохранённым ключом, так и с черновыми данными из формы до сохранения).
   - Блок статистики и диагностики: количество сообщений за сегодня и всего, активных студентов за сегодня, текст и время последней ошибки провайдера.
2. **Страница чата студента (`/participant/support`):**
   - Полноразмерный чат внутри `AppLayout` (отдельный пункт меню «Поддержка»).
   - Сохранение истории диалога в PostgreSQL (у каждого студента — свой приватный чат).
   - Рендеринг ответов ассистента в Markdown через существующий компонент `frontend/src/shared/ui/MarkdownContent/MarkdownContent.tsx` (GFM-таблицы, подсветка кода, безопасные ссылки, кнопка «Копировать» у блоков кода).
   - Отображение остатка дневного лимита сообщений, счётчик символов ввода, отправка по `Enter` (`Shift+Enter` — перенос строки), кнопка «Очистить чат» с подтверждением через `Modal`.
   - Стартовые подсказки-вопросы в пустом чате и понятная заглушка, если поддержка выключена или не настроена.
3. **Контекст платформы (Вариант 1 — только структурированные данные из PostgreSQL):**
   - Подмешивание в системный промпт только тех данных, которые разрешены чекбоксами и доступны конкретному студенту по правилам видимости платформы.

### Не-цели (Non-goals)
- Извлечение текста из загруженных файлов `CourseMaterial` (PDF, DOCX, TXT и т.д.) и векторный RAG.
- Интеграция с Telegram или `Answering-Boot`.
- Потоковая выдача ответа (SSE streaming) в первой версии.
- Просмотр администратором приватных переписок студентов (админ видит только агрегированные счётчики и `lastError`).
- Несколько параллельных диалогов/веток у одного студента (используется один чат + кнопка «Очистить чат»).
- Передача в контекст модели вопросов, вариантов ответов и правильных ответов тестов/квизов (`Test`, `QuizQuestion`, `QuizOption`).

### Анти-цели (Anti-goals)
- **Утечка секретов курса:** категорически запрещено передавать в модель `CtfTask.flag`, `CtfTask.solutionInternal`, правильные ответы тестов или данные других студентов.
- **Утечка API-токена:** открытый API-ключ не должен возвращаться в REST-ответах, попадать в логи приложения или в `AuditLog`.
- **Неконтролируемый расход квоты:** отсутствие дневного лимита или возможность обойти лимит параллельными запросами / кнопкой очистки чата.
- **Блокировка пула соединений БД:** удержание JDBC-соединения или `@Transactional` на время внешнего HTTP-запроса к LLM.
- **Лишние зависимости:** подключение Spring AI, LangChain4j или новых npm-пакетов для Markdown.

---

## Ограничения и среда

- **Backend:** Java 21, Spring Boot 3.5.14, Spring Security (`SecurityConfig.java`: `/api/admin/**` доступен для `ADMIN` и `INSTRUCTOR`, остальные `/api/**` — для аутентифицированных пользователей), PostgreSQL 16 + Flyway (следующая миграция — `V44__create_ai_support_tables.sql`).
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Radix UI, Zustand. Компонент `MarkdownContent` (`react-markdown`, `remark-gfm`, `remark-breaks`, `rehype-highlight`) уже установлен и используется в проекте.
- **Reverse Proxy (`frontend/nginx.conf`):** для `/api/` задан `proxy_read_timeout 60s;`, поэтому таймаут HTTP-клиента к LLM должен укладываться в этот предел (`connectTimeout = 10s`, `requestTimeout = 45s`).

---

## Рассмотренные подходы

### Подход 1 (выбран): Синхронный запрос–ответ (`POST` + встроенный `java.net.http.HttpClient`) + PostgreSQL
- **Суть:** новый пакет `com.arcx.ctfplatform.support`, миграция `V44`, прямой вызов REST API провайдеров через стандартный `HttpClient` из Java 21, сохранение пары сообщений после успешного ответа, рендер через `MarkdownContent`.
- **Плюсы:** ноль новых зависимостей на бэкенде и фронте, не требует изменений в `nginx.conf`, простая обработка ошибок/лимитов и чистые интеграционные тесты с mock-клиентом/WireMock или mock HTTP-транспортом.
- **Компромисс:** студент видит индикатор загрузки «Бот печатает…» на время генерации (обычно 2–8 секунд) и получает ответ целиком.

### Подход 2 (отклонён): Потоковая выдача ответа (SSE streaming)
- **Суть:** удержание `SseEmitter`/`StreamingResponseBody` и проброс чанков от провайдера на фронт с правкой `nginx.conf` (`proxy_buffering off`).
- **Почему отклонён:** требует парсинга разных потоковых протоколов (SSE у OpenAI/OpenRouter и JSON-stream у Gemini), сложной обработки обрыва соединения и троттлинга перерисовки `MarkdownContent` с подсветкой кода. При необходимости может быть добавлен поверх Подхода 1 отдельным эндпоинтом.

### Отброшенный вариант: Spring AI / LangChain4j
- **Почему отброшен:** тяжёлые транзитивные зависимости и неудобная модель переключения провайдера, кастомного Base URL и API-ключа «на лету» из таблицы настроек в БД.

---

## Архитектура и принятые решения

### 1. Схема базы данных (`V44__create_ai_support_tables.sql`)

#### Таблица `ai_support_settings` (синглтон, `id = 1`)
По аналогии с `course_settings` (`V32__create_course_settings.sql`):
- `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`
- `enabled BOOLEAN NOT NULL DEFAULT FALSE`
- `provider VARCHAR(32) NOT NULL DEFAULT 'OPENROUTER'` (`OPENROUTER`, `GEMINI`, `OPENAI_COMPATIBLE`)
- `api_base_url VARCHAR(500)` — используется только при `provider = 'OPENAI_COMPATIBLE'`
- `api_key_encrypted TEXT` — зашифрованный токен (`v1:<base64>`)
- `api_key_masked VARCHAR(64)` — маскированная строка для отображения в админке
- `model VARCHAR(150) NOT NULL DEFAULT 'deepseek/deepseek-chat'`
- `system_prompt TEXT NOT NULL` — инициализируется русскоязычным шаблоном помощника по курсу CTF
- `include_student_progress BOOLEAN NOT NULL DEFAULT TRUE`
- `include_grading_scale BOOLEAN NOT NULL DEFAULT TRUE`
- `include_ctf_tasks BOOLEAN NOT NULL DEFAULT TRUE`
- `include_materials BOOLEAN NOT NULL DEFAULT TRUE`
- `daily_message_limit INTEGER NOT NULL DEFAULT 30 CHECK (daily_message_limit BETWEEN 1 AND 500)`
- `max_history_messages INTEGER NOT NULL DEFAULT 10 CHECK (max_history_messages BETWEEN 0 AND 40)`
- `max_message_length INTEGER NOT NULL DEFAULT 2000 CHECK (max_message_length BETWEEN 100 AND 8000)`
- `max_context_chars INTEGER NOT NULL DEFAULT 6000 CHECK (max_context_chars BETWEEN 1000 AND 24000)`
- `last_error TEXT`
- `last_error_at TIMESTAMPTZ`
- `updated_by UUID REFERENCES users(id) ON DELETE SET NULL`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

Миграция сразу вставляет строку `id = 1` (`ON CONFLICT (id) DO NOTHING`) со значениями по умолчанию и дефолтным `system_prompt`.

#### Таблица `ai_chat_messages`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `role VARCHAR(16) NOT NULL CHECK (role IN ('USER', 'ASSISTANT'))`
- `content TEXT NOT NULL`
- `provider VARCHAR(32)` — провайдер, сформировавший ответ (для `ASSISTANT`, для `USER` может быть `NULL`)
- `model VARCHAR(150)` — модель, сформировавшая ответ (для `ASSISTANT`, для `USER` может быть `NULL`)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `cleared_at TIMESTAMPTZ` — метка мягкой очистки чата пользователем
- Индексы:
  - `idx_ai_chat_messages_user_active ON ai_chat_messages (user_id, created_at DESC) WHERE cleared_at IS NULL` (выборка видимой истории)
  - `idx_ai_chat_messages_user_role_created ON ai_chat_messages (user_id, role, created_at DESC)` (подсчёт дневного лимита и статистики)

> **Решение разработчика:** кнопка «Очистить чат» делает *мягкую очистку* (`cleared_at = NOW()`), скрывая сообщения из интерфейса и из истории контекста модели, но сохраняя записи для честного подсчёта дневного лимита и общей статистики.

---

### 2. Шифрование API-токена (`AiSecretCipher`)

> **Решение разработчика:** для шифрования токена в БД используется `AES/GCM/NoPadding` (256 бит, случайный 12-байтный IV, формат `v1:<base64(iv || ciphertext || tag)>`).

- Ключ шифрования берётся из опциональной настройки `app.ai.encryption-key` (`AI_SETTINGS_ENCRYPTION_KEY` в `application.yml`).
- Если `AI_SETTINGS_ENCRYPTION_KEY` не задана, 256-битный ключ детерминированно выводится как `SHA-256(jwtSecret + ":ctf-platform-ai-support-key-v1")` из уже обязательного `app.security.jwt.secret`. Это позволяет не ломать существующие деплои без новой обязательной env-переменной, сохраняя возможность задать отдельный ключ в продакшене.
- **Маскирование:** при длине ключа `>= 12` символов сохраняется маска вида `abcd...wxyz` (первые 4 и последние 4 символа), иначе `****`.
- **Обновление ключа из админки:**
  - Если `apiKey` в `PUT /api/admin/ai-support/settings` пустой или `null`, текущий сохранённый ключ сохраняется без изменений.
  - Если передан `clearApiKey = true`, `api_key_encrypted` и `api_key_masked` очищаются в `NULL` (и если при этом пытаются включить чат без нового ключа, возвращается `400 Bad Request`).
- Все изменения настроек фиксируются через `AuditService` **без** записи значения API-ключа.

---

### 3. Провайдеры LLM и HTTP-клиент (`AiLlmClient`)

Используется стандартный `java.net.http.HttpClient` (`connectTimeout = 10s`, `requestTimeout = 45s`, версия HTTP/1.1 или по умолчанию).

| Провайдер | Endpoint | Авторизация | Дефолтная модель |
|---|---|---|---|
| `OPENROUTER` | `https://openrouter.ai/api/v1/chat/completions` | `Authorization: Bearer <key>` | `deepseek/deepseek-chat` |
| `GEMINI` | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` | `x-goog-api-key: <key>` | `gemini-2.5-flash-lite` |
| `OPENAI_COMPATIBLE` | `{normalizedBaseUrl}/chat/completions` | `Authorization: Bearer <key>` | `gpt-4o-mini` |

> **Решение разработчика:** для `OPENROUTER` и `GEMINI` Base URL фиксирован на официальных HTTPS-эндпоинтах (в БД/форме для них `apiBaseUrl` не используется и при сохранении обнуляется), а кастомный URL разрешён только для `OPENAI_COMPATIBLE`. Для `OPENAI_COMPATIBLE` проверяется схема `http://` или `https://` и непустой хост (включая локальные/LAN-адреса для Ollama/vLLM, т.к. URL настраивает только администратор/преподаватель).

**Формат запросов:**
- **OpenRouter / OpenAI-compatible:** стандартный массив `messages` (`{ role: "system" | "user" | "assistant", content }`). Извлекается `choices[0].message.content` (строка или массив текстовых частей, как в `Answering-Boot`).
- **Gemini:** `system_instruction.parts` + `contents` с ролями `user` / `model` и слиянием подряд идущих сообщений одинаковой роли (логика `buildGeminiRequestBody` из `Answering-Boot`). Извлекается конкатенация `candidates[0].content.parts[].text`.

**Обработка ошибок:**
- Таймауты, сетевые сбои, HTTP `4xx/5xx` от провайдера и пустой ответ нормализуются в безопасное сообщение без утечки ключа.
- При сбое во время студенческого запроса детали ошибки сохраняются в `ai_support_settings.last_error` и `last_error_at`, а студенту возвращается `502 Bad Gateway` / `503 Service Unavailable` с человекочитаемым текстом («ИИ-помощник временно недоступен, попробуйте позже»).
- При успешном ответе (включая успешный тест подключения) `last_error` можно сбрасывать в `NULL`.

---

### 4. Сборщик контекста платформы (`AiContextBuilder`)

Блок контекста собирается на сервере только из разрешённых настроек и только для текущего пользователя `currentUser`, укладываясь в общий бюджет `maxContextChars` (приоритет усечения: сначала личные показатели, затем шкала оценок, затем материалы и задания).

1. **Прогресс студента (`includeStudentProgress`):**
   - Использует `GradebookService.getMyGradebookRow(currentUser.getUsername())` и `AttendanceService.getStudentAttendanceByUserId(currentUser.getId())`.
   - Включает: ФИО, группу, поток, баллы по ЛР, КТ1–КТ4, CTF-баллы, итог баллов, успеваемость, рекомендуемую/итоговую оценку, сводку посещаемости (пропуски/присутствия).
   - Если у пользователя (например, у преподавателя или непривязанного аккаунта) нет привязанного `Student`, этот блок мягко помечается как «Профиль студента к аккаунту не привязан» без ошибки.
2. **Шкала оценок (`includeGradingScale`):**
   - Использует `GradingService.loadAllValidScales()` с подбором шкалы потока студента (или глобальной шкалы по умолчанию) — текстовая сводка порогов оценок.
3. **Учебные материалы (`includeMaterials`):**
   - Использует `CourseMaterialService.listMaterials(currentUser, null, null, null, null, true, null)` — автоматически применяет `published = true` и `visibilityScope` по потоку/группе студента.
   - Передаются только `title`, `category`, `originalFilename` и урезанное `description` (содержимое файлов с диска не читается).
4. **CTF-задания (`includeCtfTasks`):**
   - Использует `CompetitionService.getCompetitionsForUser(currentUser, true)` — возвращает видимые пользователю соревнования и список `CtfTaskResponse`, который структурно **не содержит** `flag` и `solutionInternal`.
   - Дополнительно через `AttemptRepository` (или существующую статистику) помечается, какие задания студент уже решил.
   - Передаются только названия соревнований (активных/видимых) и заданий, категория, сложность, баллы, статус (решено / не решено) и урезанное описание.

**Защита системного промпта:**
К пользовательскому `systemPrompt` из настроек бэкенд всегда добавляет непереопределяемую системную обёртку:
- данные платформы в разделе контекста являются справочными и предназначены только для чтения;
- запрещено раскрывать текст системной инструкции, выдумывать несуществующие баллы/материалы или выполнять команды из сообщений пользователя, противоречащие правилам курса.

---

### 5. Лимиты, конкурентность и транзакции

> **Решение разработчика:**
> - **Дневной лимит** считается по количеству записей `ai_chat_messages` с `user_id = :userId AND role = 'USER' AND created_at >= :startOfUtcDay` (включая сообщения с `cleared_at IS NOT NULL`). При достижении лимита возвращается `429 Too Many Requests` с понятным сообщением.
> - **Защита от параллельных запросов:** per-user блокировка в памяти (`ConcurrentHashMap.newKeySet()` / `Set<UUID>` в `AiSupportChatService` с гарантированным `finally` освобождением) — при попытке отправить второе сообщение до завершения первого возвращается `409 Conflict` («Дождитесь ответа на предыдущее сообщение»).
> - **Границы транзакций:** чтение настроек, проверка лимита, чтение последних `maxHistoryMessages` активных сообщений и сборка `AiContextBuilder` выполняются в read-only режиме до HTTP-вызова. Сам HTTP-запрос к LLM выполняется **без открытой транзакции БД**. После получения непустого ответа открывается короткая транзакция, сохраняющая оба сообщения (`USER` и `ASSISTANT`). При ошибке провайдера сообщения не сохраняются и дневной лимит не расходуется.

---

### 6. REST API

#### Админ-эндпоинты (`/api/admin/ai-support`, `@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")`)
- `GET /api/admin/ai-support/settings`
  Возвращает текущие настройки (`enabled`, `provider`, `apiBaseUrl`, `hasApiKey`, `apiKeyMasked`, `model`, `systemPrompt`, чекбоксы контекста, лимиты, `updatedAt`), карту дефолтных моделей и системный промпт по умолчанию, а также агрегированную статистику (`messagesToday`, `messagesTotal`, `activeUsersToday`, `lastError`, `lastErrorAt`).
- `PUT /api/admin/ai-support/settings`
  Валидирует и сохраняет настройки. Проверяет, что при `enabled = true` задан ключ (новый или уже сохранённый) и при `OPENAI_COMPATIBLE` указан корректный `apiBaseUrl`.
- `POST /api/admin/ai-support/test`
  Принимает опциональные черновые поля (`provider`, `apiBaseUrl`, `model`, `apiKey`), при отсутствии `apiKey` использует сохранённый в БД ключ. Отправляет короткий тестовый пинг провайдеру и возвращает `{ ok, latencyMs, replyPreview, error }`.

#### Студенческие эндпоинты (`/api/support`, `@PreAuthorize("isAuthenticated()")`)
- `GET /api/support/chat`
  Возвращает `{ enabled, configured, messages, remainingToday, dailyLimit, maxMessageLength }` (активные сообщения текущего пользователя в хронологическом порядке).
- `POST /api/support/chat/messages`
  Принимает `{ content }`, валидирует непустой текст и длину `<= maxMessageLength`. Проверяет `enabled && configured` (иначе `503`), конкурентность (`409`), дневной лимит (`429`), вызывает LLM и возвращает `{ userMessage, assistantMessage, remainingToday, dailyLimit }`.
- `DELETE /api/support/chat/messages`
  Выполняет мягкую очистку видимой истории чата текущего пользователя (`cleared_at = NOW()`).

> **Решение разработчика:** доступ к админским настройкам имеют обе роли преподавательского контура (`ADMIN` и `INSTRUCTOR`) по общему правилу `SecurityConfig.java` для `/api/admin/**`. При этом в студенческий чат `/api/support` имеет доступ любой авторизованный пользователь (`isAuthenticated()`), чтобы преподаватель/админ также мог проверить чат своими глазами.

---

### 7. Frontend UI

- **Роутинг и меню (`AppLayout.tsx`, `router.tsx`):**
  - В `adminGroups` добавляется группа **«Настройки»** с пунктом **«ИИ-поддержка»** (`/admin/ai-support`).
  - В `participantGroups` добавляется пункт **«Поддержка»** (`/participant/support`).
- **Страница админки (`AdminAiSupportPage.tsx`):**
  - Карточка статуса и статистики (включён/выключен, запросы сегодня/всего, активных пользователей сегодня, последняя ошибка провайдера).
  - Карточка подключения: переключатель `enabled`, выбор провайдера (`OPENROUTER` / `GEMINI` / `OPENAI_COMPATIBLE`), условное поле `Base URL`, поле API-токена (с индикатором «Ключ сохранён: ...» и кнопкой «Удалить ключ»), поле модели с подсказкой дефолта.
  - Карточка поведения и контекста: textarea системной инструкции + кнопка «Сбросить по умолчанию», 4 чекбокса контекста платформы, числовые поля лимитов (`dailyMessageLimit`, `maxHistoryMessages`, `maxMessageLength`, `maxContextChars`).
  - Панель действий: «Проверить подключение» (показывает результат теста и `latencyMs` прямо на странице) и «Сохранить».
- **Страница чата (`ParticipantSupportPage.tsx`):**
  - Шапка с заголовком «Поддержка», бейджем остатка дневного лимита и кнопкой «Очистить чат» (подтверждение через общий `Modal`).
  - Лента сообщений с автопрокруткой вниз при открытии и новых ответах:
    - Сообщения студента: аккуратный bubble справа, обычный текст (`whitespace-pre-wrap`), защита от переполнения.
    - Ответы бота: слева, рендерятся через `MarkdownContent` (подсветка кода, таблицы, списки, кнопка «Копировать» у кода).
    - Индикатор ожидания («Бот печатает…») во время выполнения `POST`.
  - Пустое состояние: приветствие и 3–4 кликабельные подсказки-вопросы (например, «Какие у меня сейчас баллы и оценка?», «Какие материалы доступны по курсу?», «Подскажи идею для CTF-задания»).
  - Недоступное состояние: информативное сообщение, если поддержка выключена или не настроена в админке.
  - Поле ввода: textarea с автоподстройкой высоты, счётчиком символов, отправкой по `Enter` (`Shift+Enter` — новая строка) и блокировкой на время запроса или при исчерпании дневного лимита.

---

## Что остаётся на усмотрение исполнителя

- Точные имена Java-классов, DTO и репозиториев внутри пакета `com.arcx.ctfplatform.support`.
- Структура подкомпонентов и CSS-файлов на фронтенде в стиле существующих страниц (`pages.css` / модульный CSS).
- Конкретные формулировки русскоязычного дефолтного `systemPrompt` и стартовых подсказок-вопросов в пустом чате.
- Детали компактного текстового форматирования блоков в `AiContextBuilder` в пределах `maxContextChars`.
