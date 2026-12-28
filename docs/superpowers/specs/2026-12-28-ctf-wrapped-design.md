# Итоги семестра / года (CTF Wrapped)

## 1. Цель и контекст
Добавить на платформу глубокую интерактивную фичу **«Итоги семестра» (CTF Wrapped)** в стиле Spotify Wrapped — пошаговые анимированные сторис с выразительным визуальным оформлением, персональным архетипом и дружелюбными остроумными цитатами под реальные цифры студента.

Главная особенность — Wrapped охватывает не только CTF и успеваемость, но и реальную культуру платформы:
- **Все 7 игр казино «Додеп»** (сколько потратил, сколько выиграл, чистый итог отдельно по `CTF`, `ЛР`, `КТ` и фишкам покера, любимая игра, крупнейший занос, самое болезненное падение, рекордный множитель в Краше, открытые кейсы и выигранные оценки).
- **«Качели баллов» (история правок)** — сколько раз менялись баллы за семестр с честным разделением на ручные правки преподавателя, промокоды и мутации казино (без задвоения).
- **CTF-охота, ритм активности, учёба и социальный след** — самые быстрые и самые упорные флаги, First Blood, 24-часовой профиль активности, место в группе/потоке, поздравление от преподавателя.
- **Сохранение на память** — клиентский PNG-постер (`1080×1350`) с выбором цветовой темы и отправка красиво оформленной сводки в Telegram.

## 2. Цели, не-цели и анти-цели

### Входит (Goals)
- Управление запуском из админки (тумблер доступа, название периода, опциональные даты `from`/`to`, аудитория по потокам/группам через существующий `AudienceScopeFields`, показ блока казино, показ баннера на дашборде, финальное поздравление от преподавателя).
- 11 интерактивных сторис-слайдов для студента (включая **2 отдельных слайда казино**: общий итог + интерактивный разбор по каждой из 7 игр) с плавными анимациями, навигацией кнопками/клавиатурой/свайпом и уважением `prefers-reduced-motion: reduce`.
- Детерминированный движок: 14 комбинированных архетипов, 2–4 микро-номинации и >40 вариантов цитат в лёгком дружелюбном юмористическом тоне.
- Клиентский рендеринг PNG-постера (`1080×1350`) через `<canvas>` с 4 темами оформления без новых npm-зависимостей.
- Отправка текстовой сводки (emoji + переносы строк, безопасное экранирование в боте) в Telegram через уже существующую очередь `telegram_notification_queue` с кулдауном 5 минут.
- Админский раздел `/admin/wrapped` с 3 вкладками: **«Настройки запуска»**, **«Зал славы»** (сводка по потоку/группе) и **«Просмотр по студентам»** (открытие Wrapped любого студента глазами студента, включая режим предпросмотра при `enabled = false`).

### Не входит (Non-goals)
- Замороженные снимки/архив прошлых семестров в БД после полного сброса (`AcademicResetService`).
- Отправка PNG-картинки через Telegram Bot API `sendPhoto` (в Telegram отправляется HTML-текст со ссылкой-кнопкой на `/participant/wrapped`).
- Публичные ссылки без авторизации (доступ только авторизованным пользователям согласно ролям).
- Фоновая музыка и звуковые эффекты.

### Анти-цели (Anti-goals)
- Задвоение мутаций казино или промокодов как «ручных правок преподавателя».
- Ошибки `NaN`, деление на ноль или пустые/сломанные слайды у неактивных студентов или при 0 игр в казино.
- Токсичный или обидный стёб над студентами с низкой оценкой или большим минусом в казино.
- Утечка персональной статистики одного студента другому (в «Зале славы» видны только роли `ADMIN` и `INSTRUCTOR`).
- N+1 запросы к БД при построении Wrapped или Зала славы.

## 3. Рассмотренные подходы
- **Подход A — живой расчёт по запросу + таблица настроек `wrapped_config` (выбран пользователем).**
  Статистика собирается напрямую из PostgreSQL при открытии страницы (по существующим индексам `student_id`). Архетип и цитаты вычисляются детерминированно от `(studentId, periodTitle, slot)`, поэтому веб, PNG-постер и Telegram всегда показывают один и тот же результат. Если на последней паре довыставили экзамен или приняли лабу — итоги обновляются мгновенно без перегенерации.
- **Подход B — замороженные снимки `wrapped_snapshots` (отклонён).**
  Сохраняет архив после сброса прогресса, но мгновенно устаревает при любой поздней правке оценки и требует отдельного слоя инвалидации, версионирования и очистки при `FULL_SEMESTER_WIPE`.

## 4. Схема базы данных (`V85__create_wrapped_config.sql`)

```sql
CREATE TABLE IF NOT EXISTS wrapped_config (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    period_title VARCHAR(120) NOT NULL DEFAULT 'Осень 2026',
    period_from TIMESTAMPTZ,
    period_to TIMESTAMPTZ,
    visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL'
        CHECK (visibility_scope IN ('ALL', 'SCOPED')),
    target_flow_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    target_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    include_casino BOOLEAN NOT NULL DEFAULT TRUE,
    show_dashboard_banner BOOLEAN NOT NULL DEFAULT TRUE,
    teacher_note VARCHAR(500),
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO wrapped_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS wrapped_telegram_sends (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_sent_at TIMESTAMPTZ NOT NULL
);
```

- При `FULL_SEMESTER_WIPE` таблица `wrapped_telegram_sends` очищается автоматически через `ON DELETE CASCADE` при удалении пользователей; `wrapped_config` остаётся как настройка платформы.
- Ограничение `period_from <= period_to` (если обе даты заданы) валидируется на уровне сервиса и контроллера (`400 Bad Request` при нарушении).

## 5. Точные правила агрегации данных

### 5.1. Временное окно и часовой пояс
- Событийные таблицы фильтруются по `[periodFrom, periodTo]` включительно (`null` означает отсутствие границы с соответствующей стороны).
- Текущая ведомость (`GradebookService`) и посещаемость (`student_attendance`) отражают актуальное состояние текущего семестра.
- Часовой пояс для 24-часового графика, дня недели и подсчёта активных дней берётся из `${app.notifications.timezone:}` с fallback на `ZoneId.systemDefault()` (единый подход с `NotificationTimeFormatter`).

### 5.2. CTF-охота
- Учитываются только попытки из соревнований с `status != DRAFT` и `testMode == false` (проверка через `competitions`), попавшие в `[periodFrom, periodTo]`.
- `uniqueSolvedCount`: количество уникальных пар `(competition_id, task_id)` с `is_correct = true`.
- `totalAttempts`: общее количество попыток студента в выбранных соревнованиях; `wrongAttempts = totalAttempts - correctAttempts`; `accuracyPercent = totalAttempts > 0 ? round(correctAttempts * 100.0 / totalAttempts, 1) : 0`.
- `sniperSolvesCount`: число уникальных решённых пар `(competition_id, task_id)`, у которых до первой верной попытки студента не было ни одной неверной попытки.
- `firstBloodsCount`: число пар `(competition_id, task_id)`, где первая верная попытка студента совпадает с минимальным `submitted_at` среди всех верных попыток всех студентов по этой паре (при точном равенстве timestamp — ничья, засчитывается обоим).
- `fastestSolve`: минимум разности `firstCorrectSubmittedAt - student_task_opens.first_opened_at` среди пар, где запись открытия существует и разность лежит в `[1 сек, 7 дней]`. Возвращает `{ taskTitle, category, durationSeconds }`.
- `mostStubbornSolve`: решённая пара `(competition_id, task_id)` с максимальным числом попыток до первой верной включительно, при условии `attemptsBeforeSolve >= 2`. Возвращает `{ taskTitle, category, attemptsCount }`.
- `categories`: распределение уникальных решённых задач по `ctf_tasks.category` (пустые/null нормализуются в `"Другое"`), отсортировано по убыванию `solvedCount`; `topCategory` — первая категория.

### 5.3. Ритм активности
- Объединяются временные метки (`Instant`) из: `attempts.submitted_at`, `quiz_attempts` (`started_at`/`completed_at`), раундов казино (если `include_casino = true`: `lottery_spins.created_at`, `blackjack_rounds.created_at`, `crash_rounds.created_at`, `slot_rounds.created_at`, `roulette_spins.created_at`, `ctf_drop_openings.opened_at`, `poker_ledger.created_at` для `HAND`), а также защит/оценок ЛР (`student_lab_history.created_at` для несистемных источников).
- `hourlyActivity`: массив `int[24]` (индекс — локальный час `0..23`).
- `peakHour`: час с максимумом событий (при равенстве — более ранний; `null`, если событий нет).
- `peakDayOfWeek`: день недели `1..7` (ISO, пн=1) с максимумом событий + человекочитаемое русское название.
- `nightActivityPercent`: доля событий в интервале `22:00–05:59` (`0.0`, если событий нет).
- `activeDaysCount`: число уникальных локальных календарных дат с ≥ 1 событием.
- `longestStreakDays`: максимальная длина непрерывной серии уникальных активных календарных дат.

### 5.4. Учёба и положение в рейтинге
- Из `GradebookRowDto` студента: `sScore`, `cumulativeGrade`, `examScore`, `finalGrade` (`grade`), `labScore` (`totalLab`), `labMax` (`143`), `acceptedLabsCount` (из `student_labs` где `accepted = true`), `labsTotalCount` (`8`), `ktScore` (`totalKt`), `ctfScore`.
- Позиции:
  - `groupRank` / `groupTotal` / `groupPercentile` — вычисляются по `GradebookService.getGradebook(groupId, null)` с использованием standard competition ranking (`1, 1, 3`) по убыванию `sScore`. `groupPercentile = groupTotal > 0 ? round(groupRank * 100.0 / groupTotal, 1) : 100` (например, «Топ 8% группы»).
  - `flowRank` / `flowTotal` — аналогично по `GradebookService.getGradebook(null, flowId)` (если поток задан).
- Тесты (`quiz_attempts` со статусом `COMPLETED` в окне дат): `quizzesCompleted`, `quizAvgPercent`, `quizBestPercent`, `perfectQuizzesCount` (где результат ≥ `99.95%`).
- Посещаемость (`student_attendance`): `presentCount`, `absentCount`, `excusedCount`, `attendancePercent = total > 0 ? round(presentCount * 100.0 / total, 1) : null`, где `total = presentCount + absentCount` (уважительные пропуски `EXCUSED` исключаются из знаменателя, как в `AttendanceService`).

### 5.5. «Качели баллов» (строго без задвоения)
Все изменения разделяются на **3 непересекающиеся категории**:

1. **Ручные правки преподавателя (`teacherChanges`):**
   - **(a) `score_adjustments` (CTF):** записи с `created_by_user_id IS NOT NULL`, у которых `reason` (в нижнем регистре, case-insensitive) НЕ содержит системные маркеры: `промокод`, `додеп`, `покер`, `ctf-drop`, `ctf-дроп`, `лотерея`, `колесо`.
   - **(b) Лабораторные (`student_lab_history`):** записи, где `!source.isSystemSource()` и `delta != 0`. *Fallback:* если у студента 0 записей в `student_lab_history`, но есть записи в `lab_score_history`, использовать `lab_score_history` (где `new_score != old_score`).
   - **(c) Ведомость КТ/экзамена (`audit_logs`):** записи `action_type = 'GRADEBOOK_UPDATE'`, `target_object = 'STUDENT:' + studentId`, у которых изменились значения `kt=[...]` или `exam=...` (сравниваются `old_value` и `new_value`). Чисто лабораторные изменения в `GRADEBOOK_UPDATE` игнорируются, чтобы не дублировать `student_lab_history`.
   - Считается: `totalChanges`, `positiveCount`, `negativeCount`, `ctfNetDelta`, `labNetDelta`, `ktChangesCount`, `examChangesCount`, `biggestBonus` (`{ label, delta, unit, reason, at }`), `biggestPenalty` (`{ label, delta, unit, reason, at }`).

2. **Промокоды (`promoChanges`):**
   - Из `promo_code_claims` (попадающих в окно дат): `redeemedCount`, список/сумма выданных бонусов.

3. **Казино-мутации (`casinoChangesCount`):**
   - Отдельный счётчик ненулевых изменений баллов из 7 игр казино (не смешивается с `teacherChanges`).

`totalScoreSwingEvents = teacherChanges.totalChanges + promoChanges.redeemedCount + casinoChangesCount`.

### 5.6. Казино «Додеп» (все 7 игр)
Если `wrapped_config.include_casino = false`, блок `casino` возвращается как `null` и слайд казино скрывается.
Если `include_casino = true`, агрегируются **все 7 игр** в окне `[periodFrom, periodTo]`:

| Игра | Таблица / фильтр | Как считаются `wagered` / `won` / `lost` |
|------|------------------|------------------------------------------|
| Колесо (`WHEEL`) | `lottery_spins` | Как в `LotteryRatingService.addSpin`: `stake_amount` идёт в `wagered`, а `allocations` / `applied_delta` и ставка разносятся в `won` / `lost` так, чтобы итог совпадал с существующей вкладкой рейтинга «Додеп». |
| Блэкджек (`BLACKJACK`) | `blackjack_rounds` (`finished_at IS NOT NULL`) | `wagered += stake`; `delta` и `transfers` разносятся по **net-delta** логике `LotteryRatingService.addRound` (`delta > 0` → `won`, `delta < 0` → `lost`). |
| Краш (`CRASH`) | `crash_rounds` (`finished_at IS NOT NULL`) | `wagered += stake`; `delta` и `transfers` разносятся как в `addRound`; отслеживается `maxCrashMultiplier` среди успешных выходов (`outcome IN ('MANUAL','AUTO','CAP')`). |
| Слоты (`SLOTS`) | `slot_rounds` (`finished_at IS NOT NULL`) | `wagered += stake`; `delta` и `transfers` разносятся как в `addRound`. |
| Рулетка (`ROULETTE`) | `roulette_spins` | `wagered += total_stake`; `total_delta` и `transfers` разносятся как в `addRound`. |
| Кейсы (`DROP`) | `ctf_drop_openings` (`pending = false`) | `price` (в `source`) всегда идёт в `wagered` и `lost`; дополнительное поле `lost` (при `SUB_*` / `LAB_ONE` / `KT_ONE` / `LAB_ALL` / `KT_ALL` / `BOTH_ALL`) добавляется к потерям соответствующей валюты (`Prize.category()`, для `BOTH_ALL` — `source`); `gained` (и `allocations` при наличии) идёт в `won` по `Prize.category()`. `casesOpened++`; если `new_grade > coalesce(old_grade, 0)` — учитывать в `examGradesWon`. |
| Покер (`POKER`) | `poker_ledger` (`event IN ('HAND','DEPOSIT','RETURN','PROFIT')`) | `HAND`: `delta > 0` → `won`, `delta < 0` → `lost`, `Math.abs(delta)` → `wagered` (в отдельной единице `POKER_CHIPS`); `DEPOSIT`/`RETURN`/`PROFIT` учитываются отдельно как переводы фишек и не смешиваются с `CTF`/`LAB`/`KT`. |

> **Принятые решения по учёту (по результатам ревью):**
> - **Единый смысл `won`/`lost`:** как и в существующем `LotteryRatingService`, `wagered` — всегда сумма ставок (gross), `won` — сумма положительных исходов, `lost` — сумма потерь, `net = won - lost`. Это гарантирует совпадение цифр с вкладкой рейтинга «Додеп». В UI столбцы называются `Поставил / Выигрыш / Проиграл / Итог` с подсказкой.
> - **Без сравнения несовместимых валют:** `POKER_CHIPS` не участвует в `biggestWin` / `biggestLoss` рейтинговых валют. Вместо одного неоднозначного числа возвращаются `biggestWinByCurrency` и `biggestLossByCurrency` (отдельно для `CTF`, `LAB`, `KT`), а покер отображается отдельной строкой/карточкой фишек.

Для каждой валюты (`CTF`, `LAB`, `KT`, отдельно `POKER_CHIPS`) возвращается `CurrencySummary(wagered, won, lost, net = won - lost, biggestWin, biggestLoss)`.

#### Детализация по каждой игре (`CasinoGameDetailDto`)
В `gamesBreakdown` возвращается полная статистика по каждой из 7 игр, где `roundsCount > 0` (отсортировано по убыванию `roundsCount`):
- Общие поля: `code` (`ROULETTE | DROP | POKER | CRASH | BLACKJACK | SLOTS | WHEEL`), `title`, `roundsCount`, `winsCount`, `lossesCount`, `pushesCount` (для Блэкджека), `winRatePercent`, `byCurrency` (карта `CTF | LAB | KT | POKER_CHIPS -> CurrencySummary`), `quote` (персональная дружелюбная мини-цитата конкретно под результат этой игры, выбирается детерминированно).
- Фирменные факты игры (`highlights`):
  - **Рулетка (`ROULETTE`):** `zeroHits` (`pocket IN ('0','00')`), `totalBetsPlaced`, `wonBetsCount` (из JSONB `bets`).
  - **Кейсы (`DROP`):** `favoriteCaseTitle`, `examGradesWon`, `maxRewardsWon` (`LAB_MAX` / `KT_MAX`), `resetsHit` (`LAB_ONE` / `KT_ONE` / `LAB_ALL` / `KT_ALL` / `BOTH_ALL`).
  - **Покер (`POKER`):** `handsPlayed`, `chipsWon`, `chipsLost`, `chipsNet`, `biggestPotWin`, `biggestPotLoss`, `chipsDeposited` (`DEPOSIT`), `chipsReturned` (`RETURN`), `chipsProfitWithdrawn` (`PROFIT`).
  - **Краш (`CRASH`):** `maxMultiplier` (среди `MANUAL` / `AUTO` / `CAP`), `crashesCount` (`CRASH`), `cashoutsCount`.
  - **Блэкджек (`BLACKJACK`):** `doubleDownsCount` (руки с `multiplier == 2`), `pushesCount`.
  - **Слоты (`SLOTS`):** `maxMultiplier` (`draw.multiplier`), `bonusHitsCount` (`draw.bonus != null`).
  - **Колесо (`WHEEL`):** `examGradesWon`, `bestExamGrade`.

Дополнительные сводные поля блока `casino`:
- `totalRounds`: сумма раундов во всех 7 играх (если `0` — фронтенд показывает дружелюбный слайд «Монах ведомости»).
- `favoriteGame`: игра с наибольшим числом раундов (`{ code, title, rounds }`).
- `gamesBreakdown`: `List<CasinoGameDetailDto>` (подробный разбор каждой сыгранной игры).
- `maxCrashMultiplier`: `Double | null`.
- `casesOpened`: `int`.
- `examGradesWon`: `int`.

### 5.7. Социальный след
- `messagesToTeacher`: количество строк `chat_messages` студента с `from_teacher = false` в окне дат.
- `aiQuestionsCount`: количество строк `ai_chat_messages` студента с `role = 'USER'` в окне дат.
- `promoCodesRedeemed`: количество активированных промокодов в окне дат.

### 5.8. Движок архетипов и цитат (дружелюбный тон)
- Все цитаты пишутся в **лёгком дружелюбном юмористическом стиле** без обидного стёба над низкими оценками или минусами в казино.
- Детерминированный выбор варианта цитаты: `index = Math.floorMod(sha256Int(studentId + ":" + periodTitle + ":" + slot), variants.size())`.
- **14 архетипов** (выбирается первый подошедший по приоритету; для оценки общего итога казино используется нормализованный рейтинг-баланс `normalizedCasinoNet = (netLab / 143.0) + (netKt / 100.0) + (netCtf / 100.0)` — `POKER_CHIPS` не участвуют):
  1. `HIGH_ROLLER_WINNER` — `totalRounds >= 15` и `normalizedCasinoNet > 0` («Хайроллер-везунчик»).
  2. `HIGH_ROLLER_SPONSOR` — `totalRounds >= 20` и `normalizedCasinoNet < 0` («Главный спонсор Додепа» — мягкая ироничная цитата про яркие эмоции и шанс камбэка).
  3. `CRASH_PILOT` — любимая игра `CRASH` и `maxCrashMultiplier >= 3.0` («Пилот ракеты»).
  4. `NIGHT_OWL_HACKER` — `nightActivityPercent >= 45` и `uniqueSolvedCount >= 5` («Ночная сова»).
  5. `FIRST_BLOOD_HUNTER` — `firstBloodsCount >= 2` («Охотник за первой кровью»).
  6. `SNIPER` — `uniqueSolvedCount >= 5` и `accuracyPercent >= 80` («Снайпер флагов»).
  7. `PERSISTENT_FIGHTER` — `mostStubbornSolve.attemptsCount >= 6` («Мастер камбэков»).
  8. `ACADEMIC_MONK` — `include_casino = true`, `totalRounds == 0`, `acceptedLabsCount >= 5` («Монах ведомости»).
  9. `GRADE_SWING_LEGEND` — `teacherChanges.totalChanges >= 8` («Звезда правок»).
  10. `QUIZ_EXCELLENT` — `perfectQuizzesCount >= 2` («Повелитель тестов»).
  11. `IRON_ATTENDANCE` — `attendancePercent >= 90` и `presentCount >= 4` («Железная посещаемость»).
  12. `CURIOUS_EXPLORER` — `aiQuestionsCount >= 10 || messagesToTeacher >= 10` («Любознательный исследователь»).
  13. `TOP_SCHOLAR` — `finalGrade >= 5` («Отличник семестра»).
  14. `STEADY_CLIMBER` — fallback для всех остальных («Надёжный боец»).
- В дополнение к главному архетипу вычисляются **2–4 микро-номинации** (например: `⚡ Молния`, `🩸 Первая кровь`, `🎰 В плюсе у Додепа`, `🦉 Ночной дозор`, `🧪 Все лабы`, `🎟️ Охотник за промокодами`).
- Возвращается словарь персональных цитат `quotes`: `intro`, `rhythm`, `ctf`, `study`, `swings`, `casino`, `social`, `archetype`, `summary`.

## 6. API-контракт и безопасность

### 6.1. Студенческие эндпоинты (требуется `ROLE_STUDENT`)
- `GET /api/wrapped/status`
  Лёгкий эндпоинт для сайдбара и баннера на дашборде:
  `{ available: boolean, showBanner: boolean, periodTitle: string, telegramLinked: boolean }`.
  Для `UNLINKED`, `PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED`, при `enabled = false` или вне `AudienceScope` возвращает `available: false, showBanner: false`.
- `GET /api/wrapped/me`
  Возвращает полный `WrappedReportDto`. При `enabled = false` или вне `AudienceScope` — `403 Forbidden`.
- `POST /api/wrapped/me/send-telegram`
  - Проверяет доступность Wrapped (`403` если закрыт).
  - Проверяет наличие активной привязки `chat_telegram_links` (`enabled = true`, `chat_id IS NOT NULL`) — иначе `400 Bad Request` (`"Сначала привяжите Telegram в настройках уведомлений"`).
  - Проверяет кулдаун 5 минут по `wrapped_telegram_sends` — иначе `429 Too Many Requests` с `{ message, retryAfterSeconds }`.
  - Вставляет запись в `telegram_notification_queue` с `type = 'WRAPPED_SUMMARY'`, компактной **plain-text** сводкой (emoji и переносы строк без сырых HTML-тегов: архетип, оценка, `S`-балл, флаги, First Blood, лабы, итог в казино, цитата, поздравление преподавателя) и `link = '/participant/wrapped'`, обновляет `wrapped_telegram_sends` и публикует `NotificationsPersistedEvent` для мгновенного пробуждения бота.

### 6.2. Админские эндпоинты (`ROLE_ADMIN` или `ROLE_INSTRUCTOR`)
- `GET /api/admin/wrapped/config` — текущая конфигурация `wrapped_config`.
- `PUT /api/admin/wrapped/config` — валидация и сохранение (с `auditService.logEvent(..., "WRAPPED_CONFIG_UPDATE", ...)`).
- `GET /api/admin/wrapped/hall-of-fame?flowId=&groupId=` — сводка **«Зал славы»** по потоку/группе (общая статистика + топ-лидеры по номинациям: *Король First Blood*, *Самый быстрый солв*, *Ночная сова*, *Снайпер*, *Главный везунчик Додепа*, *Главный спонсор Додепа*, *Рекордсмен по правкам баллов*). *Решение по ревью:* учитываются только студенты со статусом `ACTIVE` (исключая `PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED`); `wrapped_config.visibility_scope` игнорируется — фильтрация определяется явными параметрами `flowId`/`groupId` преподавателя.
- `GET /api/admin/wrapped/students/{studentId}` — полный `WrappedReportDto` любого студента (работает даже при `enabled = false` для предпросмотра преподавателем).

### 6.3. Интеграция с Telegram-ботом
В `telegram/tgcloud/lib/chat.js`:
- добавить `WRAPPED_SUMMARY: '✨'` в `eventIcons`;
- добавить `WRAPPED_SUMMARY: 'Открыть итоги семестра'` в `eventButtonLabels`.
- Безусловный `escapeHtml(...)` в `eventNotification()` сохраняется без изменений (бэкенд отправляет чистый текст с emoji и переносами строк, что исключает появление сырых тегов и XSS-риск).
- В `TelegramBridge.claimEvents` `CASE q.type ... ELSE true END` уже пропускает новые типы событий автоматически, поэтому дополнительная миграция настроек уведомлений не требуется.

## 7. Визуальный дизайн и UX фронтенда

### 7.1. Размещение и навигация
- Маршрут студента: `/participant/wrapped` — полноэкранный иммерсивный сторис-плеер `WrappedStoryPlayer` (переиспользуется в админском предпросмотре).
- Пункт меню «Итоги семестра» (иконка `Sparkles`) в `AppLayout.tsx` — у студента показывается только при `available: true`; у админа всегда в группе «Оценки и аналитика» (`/admin/wrapped`).
- Яркий аккуратный баннер на `ParticipantDashboardPage` при `available && showBanner` с переходом к `/participant/wrapped`.

### 7.2. Эстетика слайдов (11 слайдов)
1. **Интро** — приветствие, период, число активных дней (aurora/mesh-градиент индиго-изумруд с мягкой сеткой).
2. **Твой ритм** — 24-часовой столбчатый график активности, пиковый час и день недели, доля ночных событий.
3. **CTF-охота** — флаги, точность, снайперские солвы, First Blood, самый быстрый и самый упорный флаг.
4. **Любимая категория** — горизонтальные полосы по категориям задач и цитата.
5. **Учёба** — лабы `X/8` (`labScore/143`), тесты КТ, идеальные 100%, посещаемость.
6. **Качели баллов** — всего изменений, чёткое разделение «Преподаватель / Промокоды / Казино», карточки самого крупного плюса и минуса с причинами.
7. **Казино «Додеп» — Общий счёт** — всего игр, общий винрейт, любимая игра, таблица «Поставил / Выиграл / Проиграл / Итог» по валютам (`CTF`, `ЛР`, `КТ`, фишки покера) и общая цитата. *(При 0 игр — слайд «Монах ведомости»; при `include_casino = false` слайды 7–8 пропускаются.)*
8. **Разбор по каждой игре** — интерактивные вкладки/пилюли всех сыгранных игр (Рулетка, Кейсы, Покер, Краш, Блэкджек, Слоты, Колесо) и полная карточка выбранной игры: число игр, победы/поражения и винрейт, поставил/выиграл/проиграл/итог по валютам, фирменные факты игры (`highlights`) и персональная мини-цитата.
9. **Социальный след** — вопросы ИИ, сообщения преподавателю, промокоды.
10. **Архетип семестра** — голографическая карточка титула, 2–4 микро-бейджа и главная цитата.
11. **Финальный постер** — оценка, `S`-балл, место в группе/потоке, поздравление преподавателя, **переключатель 4 тем постера** (*«Аврора»*, *«Неон»*, *«Золото Додепа»*, *«Лёд»*), кнопка **«Скачать PNG (1080×1350)»** и **«Отправить в Telegram»**.

Механика плеера:
- Верхние сегменты прогресса (кликабельные для перехода к любому слайду).
- Навигация кликом по левой/правой зоне, кнопками `←`/`→`, клавишами `ArrowLeft`/`ArrowRight`, свайпом на мобильных.
- Плавные CSS-анимации появления и счётчиков (при `prefers-reduced-motion: reduce` — мгновенное отображение без анимации).
- Клиентский PNG-экспорт на `<canvas>` с `1080×1350`, градиентным фоном выбранной темы, аккуратной сеткой метрик, архетипом, цитатой и водяным знаком `CTF Платформа · <период>`.

### 7.3. Админка (`/admin/wrapped`)
3 вкладки:
- **Настройки запуска:** переключатель «Открыть студентам», название периода, опциональные даты начала/конца, `AudienceScopeFields`, чекбоксы «Показывать блок казино» и «Показывать баннер на главной», текстовое поле поздравления от преподавателя (до 500 символов).
- **Зал славы:** фильтры по потоку/группе, карточки рекордсменов и сводные цифры.
- **Просмотр по студентам:** поиск студента и открытие его `WrappedStoryPlayer` в модальном/полноэкранном режиме предпросмотра.

## 8. Граничные случаи и обработка ошибок
- **Студент без активности:** нули, `null` для `fastestSolve`/`mostStubbornSolve`/`peakHour`, Friendly-архетип «Надёжный боец» без `NaN` или пустых блоков.
- **Один студент в группе:** `groupRank = 1`, `groupTotal = 1`, `groupPercentile = 100`.
- **Вызов `send-telegram` с непривязанным Telegram:** `400` с понятной ссылкой в настройки уведомлений.
- **Частые клики по `send-telegram`:** `429` с отображением оставшихся секунд кулдауна.
- **Очистка истории игр в казино (студент скрыл личную историю):** `*_history_clears` НЕ удаляют строки из БД, поэтому Wrapped всегда видит честную полную статистику.
- **Батчевая загрузка:** при формировании `hall-of-fame` запросы выполняются батчами по `studentIds` без N+1.

## 9. На усмотрение исполнителя
- Точные тайминги/easing CSS-анимаций и декоративные акценты на слайдах.
- Полный текстовый пул дополнительных вариантов цитат (по 3–4 варианта на каждый слот и архетип) в рамках утверждённого дружелюбного юмора.
- Детали вёрстки карточек и фильтров на вкладке «Зал славы» и «Просмотр по студентам».
