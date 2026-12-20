# Вопросы со свободным ответом (`TEXT`) и ручная проверка ответов преподавателем

**Дата:** 2026-12-19  
**Статус:** На согласовании

## 1. Цель и мотивация

Сейчас платформа поддерживает только автоматически проверяемые типы вопросов (`RADIO`, `CHECKBOX`, `SEQUENCE`). В контрольных точках (КТ) и обычных тестах нельзя задавать вопросы со свободным текстовым ответом, а преподаватель не может вручную проверять ответы студентов на уровне отдельных вопросов (отмечать «правильно / неправильно», снижать или повышать баллы за конкретный ответ).

Задача:
1. Добавить тип вопроса `TEXT` (свободный текстовый ввод) во все тесты и КТ.
2. Обеспечить ручную проверку ответов преподавателем:
   - ставить вердикт «Правильно» / «Неправильно» на любой вопрос попытки;
   - вручную задавать (повышать или понижать) балл за конкретный ответ;
   - пересчитывать итоговый балл попытки как сумму баллов за все вопросы.
3. При наличии хотя бы одного `TEXT`-вопроса в тесте/КТ переводить сданную попытку в статус `PENDING_REVIEW` («На проверке») и не учитывать её в рейтинге/ведомости до завершения проверки преподавателем.

## 2. Границы (Goals / Non-goals / Anti-goals)

### Цели
- Новый тип вопроса `TEXT` в конструкторе вопросов, API и экране прохождения теста.
- Сохранение исходного регистра и переносов строк для ответов `TEXT`.
- Новый статус попытки `PENDING_REVIEW` («На проверке») для тестов и КТ, содержащих хотя бы один `TEXT`-вопрос (включая автозакрытие по таймауту).
- Нормализованная таблица `quiz_attempt_answers` для хранения ответов студента, автооценки, ручного вердикта, начисленных баллов и комментария преподавателя.
- Метаданные проверки в `quiz_attempts`: `reviewed_by`, `reviewed_at`, `review_comment`.
- Интерфейс преподавателя для проверки попыток прямо из раздела «Тесты» (список попыток с фильтрами + карточка проверки попытки по вопросам).
- Возможность преподавателю открыть и скорректировать **любую** сданную попытку (`PENDING_REVIEW` и `COMPLETED`), в том числе в чисто автопроверяемых тестах.
- Отображение статуса «На проверке» студенту и в аналитике, а после завершения проверки — итогового балла и (при наличии) детального разбора по вопросам.
- Аудит-логирование ручной проверки и мгновенное обновление лидерборда (`broadcastUpdate`) после завершения/обновления проверки.

### Вне рамок (Non-goals)
- Автопроверка текстовых ответов по регулярным выражениям, ключевым словам или через LLM.
- Вложения файлов/изображений в ответы студентов.
- Несколько попыток на один тест (остаётся уникальная пара `quiz_id + student_id`).
- Отрицательные баллы за отдельный вопрос или отрицательный итоговый балл попытки.
- Изменение логики ручного override за всю КТ1–КТ4 в ведомости (`kt{1..4}ManualOverride` продолжает иметь приоритет над попыткой).

### Антицели
- Попадание «сырого» балла непроверенной попытки (`PENDING_REVIEW`) в рейтинг, лидерборд, `KtScoreCalculator`, `StudentScoreCalculator` или ведомость.
- Потеря или принудительное приведение к нижнему регистру свободных текстовых ответов студента.
- Слом сценария прохождения существующих автопроверяемых тестов без `TEXT`-вопросов.
- Утечка флага `isCorrect` / эталонных вариантов ответа студенту до момента, когда попытка переведена в `COMPLETED`.

## 3. Ограничения

- Существующая колонка `quiz_attempts.status` имеет тип `VARCHAR(20)` — значение `PENDING_REVIEW` (14 символов) помещается без изменения типа.
- `quiz_attempts.score` уже имеет тип `DOUBLE PRECISION` (поддерживаются дробные баллы).
- Действует уникальное ограничение `uq_quiz_attempts_quiz_student (quiz_id, student_id)` и оптимистическая блокировка `@Version` в `quiz_attempts`.
- Flyway-миграции дошли до `V48` (а версии `V49` и `V50` зарезервированы в ветке `codex/rocket`); новая миграция — `V51__add_quiz_attempt_answers_and_review.sql`.
- Безопасность: проверка и редактирование оценок доступны только ролям `ADMIN` и `INSTRUCTOR`.
- Соблюдение `AGENTS.md`: локальный `git commit` в стиле Conventional Commits после прохождения тестов, без `git push`.

## 4. Рассмотренные подходы (Approaches)

1. **Подход 1 (выбран): отдельная таблица `quiz_attempt_answers` + поля проверки в `quiz_attempts`.**
   - Чистая реляционная схема, отдельная строка на `(attempt_id, question_id)`.
   - Хранятся и автооценка (`auto_is_correct`, `auto_points` / исходный расчёт), и ручная правка (`manual_is_correct`, `awarded_points`, `is_manually_graded`, `manual_comment`, `graded_by`, `graded_at`).
   - *Плюсы:* удобно считать непроверенные вопросы, безопасно обновлять отдельные ответы, прозрачно различать автопроверку и ручную оценку, легко показывать студенту разбор и расширять аналитику.
   - *Минусы:* одна новая миграция, сущность и репозиторий.

2. **Подход 2: JSONB-колонка `grading_details` внутри `quiz_attempts`.**
   - *Плюсы:* нет новой таблицы и JPA-сущности.
   - *Минусы:* слабее типизация, сложнее писать запросы/фильтры по непроверенным ответам и выше риск перезатереть часть оценок при частичном обновлении.

3. **Подход 3: только ручная правка общего `quiz_attempts.score`.**
   - *Отклонён:* не удовлетворяет требованию отмечать правильность и менять баллы за **каждый конкретный ответ**.

## 5. Модель данных и миграция (`V51`)

### 5.1. Изменения в `quiz_attempts`
Добавить колонки:
- `reviewed_by UUID NULL` (FK на `users(id)` `ON DELETE SET NULL`)
- `reviewed_at TIMESTAMPTZ NULL`
- `review_comment TEXT NULL`

### 5.2. Новая таблица `quiz_attempt_answers`
```sql
CREATE TABLE IF NOT EXISTS quiz_attempt_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
    selected_option_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    text_answer TEXT,
    auto_is_correct BOOLEAN,
    auto_points DOUBLE PRECISION NOT NULL DEFAULT 0,
    manual_is_correct BOOLEAN,
    awarded_points DOUBLE PRECISION NOT NULL DEFAULT 0,
    is_manually_graded BOOLEAN NOT NULL DEFAULT FALSE,
    manual_comment TEXT,
    graded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    graded_at TIMESTAMPTZ,
    CONSTRAINT uq_quiz_attempt_answers_attempt_question UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempt_answers_attempt_id ON quiz_attempt_answers(attempt_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempt_answers_question_id ON quiz_attempt_answers(question_id);
```

### 5.3. Статусы попытки (`QuizAttemptStatus`)
- `IN_PROGRESS` — студент проходит тест.
- `PENDING_REVIEW` — студент сдал работу (или истёк таймер) в тесте/КТ, где есть хотя бы один `TEXT`-вопрос; работа ждёт проверки преподавателем.
- `COMPLETED` — проверка завершена (автоматически, если нет `TEXT`-вопросов, либо преподавателем после ручной проверки); балл учитывается в рейтинге и ведомости.

## 6. Бизнес-логика и API (Backend)

### 6.1. Конструктор вопросов (`QuizService`)
- `ALLOWED_QUESTION_TYPES` расширяется до `Set.of("RADIO", "CHECKBOX", "SEQUENCE", "TEXT")`.
- Для `TEXT`-вопроса:
  - `addOption` возвращает `400 Bad Request` («Для вопроса со свободным ответом варианты не добавляются»).
- **Защита целостности сданных попыток (решение автора дизайна):**
  - Если по тесту уже есть сданные попытки (`PENDING_REVIEW` или `COMPLETED`):
    - смена `type` существующего вопроса запрещается (`IllegalStateException`); редактирование `text`, `points` и `ordering` остаётся разрешённым;
    - удаление вопроса, на который уже есть записи в `quiz_attempt_answers`, запрещается (`IllegalStateException`: «Нельзя удалить вопрос, на который уже есть сданные ответы»);
    - добавление нового вопроса не затрагивает уже `COMPLETED` попытки (они остаются `COMPLETED`; при открытии такой попытки на проверку для нового вопроса отображается «Нет ответа»).
  - Если сданных попыток нет, переключение типа на `TEXT` разрешается (существующие варианты ответа игнорируются при оценивании, а `addOption` блокируется пока тип `TEXT`).

### 6.2. Прохождение и сдача (`QuizService`)
- **Сохранение черновика (`saveDraftAnswers`) и сдача (`submitAnswers`):**
  - Для `RADIO`, `CHECKBOX`, `SEQUENCE`: сохраняется текущая нормализация (`trim`, удаление пустых, `toLowerCase`).
  - Для `TEXT`: сохраняется `raw` текст с `trim()` **без** `toLowerCase`; берётся первый непустой элемент списка; ограничение длины `MAX_TEXT_ANSWER_LENGTH = 10_000` символов (при превышении — `IllegalArgumentException`).
- **Наличие ручной проверки:** `boolean requiresManualReview = questions.stream().anyMatch(q -> "TEXT".equalsIgnoreCase(q.getType()));`
- **Поведение `startQuiz`:** попытки со статусом `PENDING_REVIEW` считаются уже сданными (как и `COMPLETED`): повторно начать тест нельзя («Вы уже сдали этот тест, работа ожидает проверки»).
- **Поведение `enrichTimingMetadata`:** для `PENDING_REVIEW` и `COMPLETED` возвращается `remainingSeconds = 0L`.
- **Фиксация ответов при `submitAnswers` и `completeExpiredAttempt` (автозакрытие по таймауту):**
  - Для каждого вопроса теста создаётся (или обновляется) строка `quiz_attempt_answers`:
    - для `RADIO`/`CHECKBOX`/`SEQUENCE`: вычисляется `auto_is_correct` и `auto_points` (`q.points` если верно, иначе `0`); `awarded_points = auto_points`; `is_manually_graded = false`;
    - для `TEXT`: `text_answer` сохраняется с исходным регистром; `auto_is_correct = null`, `auto_points = 0`, `awarded_points = 0`, `is_manually_graded = false`.
  - Если `requiresManualReview == true`:
    - `status = PENDING_REVIEW`
    - `score = 0.0` (или сумма только `auto_points`? **Решение:** записывать сумму `auto_points` как черновой `attempt.score` **или** `0.0`? Чтобы исключить любые утечки предварительного балла в сторонние выборки, при `PENDING_REVIEW` в `attempt.score` хранится `0.0` до завершения проверки, а студенту в API `QuizAttemptResponse` балл скрывается / показывается «На проверке»; фактические `auto_points` по каждому вопросу уже лежат в `quiz_attempt_answers` и видны преподавателю!).
    - `broadcastLeaderboard()` **не** вызывается (в рейтинг ничего не попало).
    - Аудит: `QUIZ_SUBMIT` со значением `PENDING_REVIEW`.
  - Если `requiresManualReview == false`:
    - `status = COMPLETED`, `score = sum(auto_points)`, как и раньше + `broadcastLeaderboard()`.

### 6.3. Ручная проверка преподавателем (новые admin-эндпоинты)
В `AdminQuizController` (`/api/admin/quizzes`, `@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")`):

1. `GET /api/admin/quizzes/tests/{testId}/attempts?status={ALL|PENDING_REVIEW|COMPLETED}&groupId={uuid}&search={string}`
   - Возвращает список сданных попыток (`PENDING_REVIEW`, `COMPLETED`; по желанию `IN_PROGRESS` не включать или по отдельному флагу) с полями:
     - `attemptId`, `quizId`, `studentId`, `studentName`, `studentCode`, `groupName`
     - `status`, `startedAt`, `completedAt`, `autoClosedByTimeout`
     - `score`, `maxScore`
     - `totalQuestions`, `textQuestionsCount`, `ungradedQuestionsCount`
     - `reviewedByName`, `reviewedAt`, `hasManualKtOverride` (предупреждение, если в ведомости для соответствующего слота КТ1–КТ4 включён ручной override)
2. `GET /api/admin/quizzes/attempts/{attemptId}/review`
   - Возвращает детали попытки и массив всех вопросов в порядке `ordering`:
     - данные вопроса (`id`, `type`, `text`, `points`, `ordering`)
     - варианты ответа (с `isCorrect`, `sequenceOrder` для справки преподавателя)
     - ответ студента (`selectedOptionIds`, `textAnswer`)
     - оценка (`autoIsCorrect`, `autoPoints`, `manualIsCorrect`, `awardedPoints`, `isManuallyGraded`, `manualComment`, `gradedByName`, `gradedAt`)
   - **Обратная совместимость (legacy `COMPLETED` попытки без строк в `quiz_attempt_answers`):** при чтении сервис «на лету» восстанавливает представление ответов и `autoIsCorrect`/`autoPoints` из `attempt.draftAnswers`, ничего не ломая и не требуя сложной backfill-миграции.
3. `PUT /api/admin/quizzes/attempts/{attemptId}/review`
   - Тело запроса:
     ```json
     {
       "answers": [
         {
           "questionId": "uuid",
           "isCorrect": true,
           "awardedPoints": 4.5,
           "comment": "Хороший ответ, но не указан один нюанс"
         }
       ],
       "reviewComment": "Общий комментарий (необязательно)",
       "finalize": true
     }
     ```
   - Правила валидации:
     - Попытка должна существовать и иметь статус `PENDING_REVIEW` или `COMPLETED` (не `IN_PROGRESS`).
     - `awardedPoints`: конечное число `>= 0` (допускаются дробные, округляется до 2 знаков; допускается значение **выше** `question.points` как бонус!).
     - Если передан `isCorrect` и **не** передан `awardedPoints`: автоматически ставится `question.points` (при `true`) или `0.0` (при `false`).
     - Если передан `awardedPoints` без `isCorrect`: `manualIsCorrect` считается `true`, если `awardedPoints > 0`, иначе `false` (или оставляется переданное значение `isCorrect`, если оно явно указано — приоритет у явного `isCorrect`).
     - Все `questionId` должны принадлежать тесту этой попытки.
     - Для legacy-попыток без строк в `quiz_attempt_answers` строки сначала материализуются из `draftAnswers`, затем поверх применяются правки преподавателя.
     - **Проверка полноты оценки при `finalize = true` (решение автора дизайна):** если в тесте есть `TEXT`-вопросы, для которых в итоговом состоянии после применения запроса всё ещё `isManuallyGraded == false` (вопрос не оценён преподавателем), бэкенд отклоняет финализацию (`IllegalStateException`: «Оцените все вопросы со свободным ответом перед завершением проверки»). В UI кнопка «Завершить проверку» также показывает предупреждение/неактивна, пока не оценены все текстовые вопросы.
   - Поведение при `finalize = true` (или при сохранении уже `COMPLETED`-попытки):
     - `attempt.status = COMPLETED`
     - `attempt.score = roundToTwoDecimals(sum of awardedPoints across all test questions)`
     - `attempt.reviewedBy = currentUser.id`, `attempt.reviewedAt = now`, `attempt.reviewComment = ...`
     - `broadcastLeaderboard()`
     - Аудит-событие `QUIZ_MANUAL_REVIEW` (старый статус/балл → новый статус/балл).
   - Поведение при `finalize = false` (черновик проверки для `PENDING_REVIEW`):
     - Правки по вопросам сохраняются в `quiz_attempt_answers`, статус остаётся `PENDING_REVIEW`, `attempt.score` остаётся `0.0`, рейтинг не трогается.

### 6.4. Просмотр разбора студентом (`QuizController`)
- `GET /api/quizzes/{quizId}/my-review` (`@PreAuthorize("hasRole('STUDENT')")`)
  - Возвращает `404`/`400`, если попытки нет или она `IN_PROGRESS`.
  - Для `PENDING_REVIEW`: возвращает статус `PENDING_REVIEW`, дату сдачи и список вопросов с **только** собственными ответами студента (без `isCorrect`, `autoIsCorrect`, `awardedPoints`, `manualIsCorrect`, `reviewComment`, `score`).
  - Для `COMPLETED`: возвращает итоговый `score`, `maxScore`, `reviewComment`, `reviewedAt` и по каждому вопросу: ответ студента, итоговый вердикт (`manualIsCorrect ?? autoIsCorrect`), `awardedPoints`, `maxPoints = question.points`, `manualComment` (не раскрывая скрытые правильные варианты, если вопрос `RADIO`/`CHECKBOX`/`SEQUENCE`? **Решение:** не раскрывать правильные варианты ответов — показывать только ответ студента, «Верно / Неверно / Частично», начисленные баллы и комментарий преподавателя).

### 6.5. Интеграция с существующими сервисами
- `KtScoreCalculator`:
  - Попытки в статусе `PENDING_REVIEW` уже исключены (фильтр строго по `QuizAttemptStatus.COMPLETED`).
  - **Бонусные баллы не завышают максимум для одногруппников (утверждено пользователем):** в `KtScoreCalculator.computeMaxProfile(...)` для активного КТ-теста с настроенными вопросами (`qSum > 0`) потолок `testMax` фиксируется равным `(double) qSum` (вместо `Math.max((double) qSum, maxAttempt)`). Таким образом, если преподаватель начислил студенту бонус выше суммы баллов вопросов (например, 27 из 25), `maxKt` остаётся 25 и не снижает `K%` остальных студентов. При `qSum == 0` (нет вопросов с баллами > 0) сохраняется прежний fallback на `maxAttempt`.
- `StudentScoreCalculator`, `GradebookService`:
  - Уже фильтруют строго по `QuizAttemptStatus.COMPLETED` → `PENDING_REVIEW` автоматически исключается до завершения проверки.
  - **Дробные баллы (решение автора дизайна):** `quiz_attempts.score`, `quiz_attempt_answers.awarded_points`, `KtScoreCalculator` и `GradebookService` хранят и считают точные дробные значения (округление до 2 знаков). В `AdminAnalyticsService.StudentTestAnalytics.score` (`int`) и `StudentScoreCalculator` для режима `sumTestPoints` (`int`) сохраняется текущее округление до целого, чтобы не ломать существующие контракты API и CTF-скоринг.
- `AdminAnalyticsService`:
  - `PENDING_REVIEW` учитывается как отдельная строка со статусом `"PENDING_REVIEW"`, `score = 0`, `percentage = 0`, длительность считается `completedAt - startedAt`.
  - В сравнении двух попыток (`pickPreferredAttempt`) приоритет: `COMPLETED` > `PENDING_REVIEW` > `IN_PROGRESS`.
- `QuizService.autoSubmitExpired` / `QuizScheduler`: переиспользует `completeExpiredAttempt`, поэтому истёкшая попытка в тесте с `TEXT` автоматически уходит в `PENDING_REVIEW`.

## 7. Интерфейс (Frontend)

### 7.1. Конструктор вопросов (`AdminPages.tsx` + `TestConstructorModal.tsx`)
- В выпадающем списке типа вопроса добавить `<option value="TEXT">Свободный ответ (текст)</option>`.
- Когда в `TestConstructorModal` выбран вопрос типа `TEXT`, панель вариантов ответов заменяется понятной подсказкой: «Это вопрос со свободным текстовым ответом — студент вводит текст, а преподаватель проверяет ответ и выставляет баллы вручную.»
- В списке вопросов корректно отображать метку типа (например, `TEXT` / «Свободный ответ»).

### 7.2. Новый экран / модалка проверки попыток (`QuizReviewModal` в `features/tests/ui/`)
- В таблице тестов в `AdminPages.tsx` добавить кнопку **«Проверка»** рядом с «Вопросы» (опционально с индикатором числа попыток «На проверке»).
- В окне проверки — две панели (на мобильном — вкладки по аналогии с `TestConstructorModal`):
  1. **Список попыток:** фильтр по статусу (`Все` / `На проверке` / `Проверено`), поиск по ФИО/коду, фильтр по группе. В каждой строке: ФИО, группа, статус-бейдж, балл (`—` для `PENDING_REVIEW`, `score / maxScore` для `COMPLETED`), счётчик непроверенных вопросов.
  2. **Проверка выбранной попытки:**
     - Заголовок с ФИО, группой, статусом, временем прохождения, суммой баллов в реальном времени (`Σ / maxScore`).
     - Предупреждение, если у студента в ведомости включён ручной override для соответствующей КТ1–КТ4 (чтобы преподаватель понимал, почему рейтинг не обновится автоматически).
     - Карточка для каждого вопроса:
       - тип, формулировка, максимум баллов вопроса (`q.points`);
       - ответ студента (для `TEXT` — аккуратный блок с `whitespace-pre-wrap`; для `RADIO`/`CHECKBOX`/`SEQUENCE` — выбранные варианты с пометкой верных);
       - бейдж автооценки (если применимо) и статуса «Изменено вручную»;
       - кнопки быстрого вердикта: **«Правильно»** (ставит `q.points`), **«Неправильно»** (ставит `0`);
       - числовое поле **«Баллы за ответ»** (`type="number"`, `step="0.25"`, `min="0"`, без верхнего ограничения `max`, чтобы можно было ставить бонус выше `q.points`);
       - текстовое поле «Комментарий преподавателя» (опционально).
     - Общий комментарий к попытке и кнопки:
       - для `PENDING_REVIEW`: «Сохранить черновик» (`finalize: false`) и **«Завершить проверку»** (`finalize: true`);
       - для `COMPLETED`: **«Сохранить изменения»** (`finalize: true`).

### 7.3. Студент (`ParticipantTestRunnerPage.tsx`, `ParticipantPages.tsx`)
- В `ParticipantTestRunnerPage.tsx`:
  - Для `TEXT`-вопросов рендерить `<textarea>` (с `whitespace-pre-wrap`, сохранением черновика в `localStorage` и на сервер, блокировкой по истечении таймера).
  - В `sanitizeHydratedAnswers` не фильтровать ответы `TEXT`-вопросов по `question.options` (сохранять строку как есть, без потери регистра).
  - Подсчёт прогресса (`answeredCount`) засчитывает `TEXT`-вопрос отвеченным, если `text.trim().length > 0`.
  - При `status === "PENDING_REVIEW"`: остановить таймер, очистить `localStorage`-черновик, показать карточку «Работа отправлена и ожидает проверки преподавателем» без отображения баллов.
  - При `status === "COMPLETED"`: показать итоговый балл и (подгружая `/api/quizzes/{quizId}/my-review`) секцию с разбором по вопросам: ответ студента, статус (Верно / Неверно / Частично), начисленные баллы и комментарий преподавателя (если есть).
- В `ParticipantPages.tsx`:
  - Для `PENDING_REVIEW` отображать бейдж «На проверке» (tone `warning`), текст статуса «Ожидает проверки преподавателем», кнопку «Смотреть статус» (вместо «Начать тест» / «Продолжить тест»).

### 7.4. Аналитика (`AdminAnalyticsPage.tsx`)
- Добавить отображение бейджа `PENDING_REVIEW` («На проверке») в таблице и мобильных карточках.

## 8. Оставлено на усмотрение исполнителя

- Точный формат бейджа/иконки для счётчика непроверенных попыток на странице «Тесты» (загружать пачкой одним лёгким запросом или по открытию модалки).
- Разбивка `QuizReviewModal` на подкомпоненты (`AttemptList`, `AttemptQuestionCard`).
- Мелкие детали оформления и адаптивной вёрстки (в рамках существующих UI-компонентов и дизайн-системы проекта).
