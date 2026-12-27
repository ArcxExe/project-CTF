# Дизайн: Переработка системы уведомлений студента (сайт + Telegram)

**Дата:** 2026-12-27  
**Статус:** Утверждён пользователем  
**Ветка:** `feat/telegram-student-notifications`

## 1. Цель и мотивация
Студент должен своевременно узнавать об изменениях своих оценок, результатах проверок и событиях курса (открытие тестов, запуск/напоминания CTF), не заходя постоянно на сайт и не запоминая расписание вручную. Уведомления работают согласованно на сайте и в Telegram-боте.

## 2. Область применения и ограничения
- **Аудитория:** студенты (`STUDENT`). Из массовых рассылок исключаются статусы `BLOCKED` и `PENDING_BINDING_VERIFICATION`.
- **Не входят в объём:** уведомления о действиях самого студента (активация промокодов, мини-игры/лотерея) — `PromoCodeService` не меняется.
- **Обратная совместимость:** двусторонний чат преподаватель↔студент (`chat_telegram_queue`, ответы через Reply в Telegram, `protect_content`) и старый тип `SCORE_ADJUSTMENT` сохраняются без поломок.

## 3. Рассмотренные подходы
- **Подход A (выбран):** эволюционная переработка поверх существующих таблиц `notifications`, `chat_telegram_queue` и `telegram_notification_queue` — расширяем типы событий, добавляем планировщик CTF с таблицей дедупликации, таблицу гранулярных настроек студента, обновляем интерфейс сайта и форматирование/доставку Telegram.
- **Подход B (отклонён):** объединение чата и событий в единый Outbox — высокий риск сломать Telegram reply и `protect_content` без пользы для студента.
- **Подход C (отклонён):** минимальный патч без настроек по категориям, тостов и страницы истории — не закрывает целевой UX.

## 4. Типы событий и триггеры (Backend)
- **Тесты (`TESTS`):**
  - `TEST_OPENED` — публикация теста (`createTest`, переход в `PUBLISHED` в `updateTest`, а также расширение аудитории опубликованного теста только для новых студентов). Ссылка: `/participant/test/{id}`.
  - `TEST_ATTEMPT_GRANTED` — выдача дополнительной попытки/пересдачи (`QuizReviewService.grantExtraAttempt` при увеличении `extraAttempts`). Ссылка: `/participant/test/{id}`.
  - `QUIZ_REVIEWED` — первичная проверка («Тест проверен», балл `X из Y` + комментарий) и перепроверка уже завершённой попытки («Баллы за тест обновлены», `было → стало из Y` + комментарий). Ссылка: `/participant/test/{quizId}`.
- **CTF и напоминания (`CTF`):**
  - `COMPETITION_SCHEDULED` — анонс при создании/активации CTF с `startDate > now + 60 мин`.
  - `COMPETITION_STARTING_SOON` — напоминание за 1 час до `startDate` (либо сразу, если до старта ≤ 1 ч).
  - `COMPETITION_OPENED` — фактическое открытие CTF (`startDate <= now` или при наступлении `startDate` через планировщик; при расширении аудитории — только новым студентам).
  - `COMPETITION_ENDING_SOON` — напоминание за 1 час до `endDate`.
  - Ссылка: `/participant/competitions/{id}`.
  - Планировщик `CompetitionNotificationScheduler` (`@Scheduled(fixedRate = 60_000)`) + таблица дедупликации `competition_notification_dispatches(competition_id, event_type, target_time)`.
- **Оценки и баллы:**
  - `LAB_UPDATED` (`LABS`) — фикс `GradebookService.updateLabDetail` (одно уведомление после `acceptedOverride`), единая ссылка `/participant/rating?tab=labs`.
  - `KT_SCORE_UPDATED` (`KT`) — отдельный тип для изменений КТ1–КТ4.
  - `CTF_SCORE_UPDATED` (`CTF_SCORE`) — корректировки баллов CTF с названием соревнования (если привязано) и причиной; `SCORE_ADJUSTMENT` остаётся как legacy-алиас в категории `CTF_SCORE`.
  - `EXAM_GRADE_UPDATED` (`EXAM`) — выставление, изменение (с текстовым названием оценки) и снятие оценки за экзамен в ведомости.
- **Прочее:** `MATERIAL_PUBLISHED` (`MATERIALS`), `BINDING_STATUS` и `SYSTEM` (`SYSTEM`).

## 5. Хранение и API настроек (`V84`)
- Таблица `student_notification_preferences`: 8 категорий (`tests`, `ctf`, `labs`, `kt`, `ctf_score`, `exam`, `materials`, `chat`) × каналы `site_toast` и `telegram`, плюс общий тумблер `site_toasts_enabled`.
- На сайте история в колокольчике пишется всегда.
- Значения по умолчанию для новых студентов: все включены, кроме `site_toast_materials = false`.
- Мягкая миграция из `chat_telegram_links.notify_chat / notify_grades / notify_events`.
- API `/api/notifications`:
  - `GET /api/notifications?unreadOnly=&category=&page=&size=` (`category`: `all`, `tests`, `ctf`, `grades`, `other`)
  - `DELETE /api/notifications/{id}`
  - `DELETE /api/notifications/read`
  - `GET / PUT /api/notifications/preferences`

## 6. Интерфейс сайта (Frontend)
- Расширение `toastStore` и `Toaster` опциональными `description`, `actionLabel`, `onClick` (без зависимости от Router внутри `Toaster`).
- `NotificationBell`: фильтры по категориям, кнопка настроек `⚙️`, «Очистить прочитанные», переход на `/participant/notifications`, живые SSE-тосты с учётом настроек студента.
- `ParticipantNotificationsPage` (`/participant/notifications`): полная лента с фильтрами/удалением/пагинацией и вкладкой настроек.
- `NotificationPreferencesPanel` — единая матрица настроек в модалке колокольчика, на странице уведомлений и в `StudentTelegramCard` в профиле.

## 7. Telegram-бот (`telegram/`)
- HTML-форматирование (`parse_mode: 'HTML'`) с безопасным экранированием `&`, `<`, `>`, иконками для всех новых типов и контекстными кнопками перехода.
- Подключение `deliverEvents` в Serverless-задаче `telegram/tgcloud/tasks/deliver.js` и локальном адаптере `telegram/local-adapter.mjs`.
- Часовой пояс дат CTF настраивается через `APP_TIMEZONE` (по умолчанию системный часовой пояс сервера).
