# Дизайн: видимость ответов после теста и настройка пересдач

## Назначение и мотивация
Добавить в тесты две настройки:
1. Управление видимостью вопросов и ответов после сдачи (`showAnswersAfterSubmit` и опциональный срок `answersVisibleUntil`). При скрытых ответах студент видит только итоговый балл, общий комментарий и комментарии преподавателя по номерам заданий («Задание 1. ...»).
2. Настраиваемое количество попыток (`maxAttempts`, по умолчанию `1`) и выдачу дополнительных попыток конкретному студенту (`test_student_attempt_grants`). В зачёт (ведомость, рейтинг, аналитика, допуск к CTF) идёт **последняя завершённая попытка** — она перезаписывает предыдущий результат, даже если набрано меньше баллов.

## Рассмотренные подходы
- **Хранение истории попыток (выбран):** снять `UNIQUE (quiz_id, student_id)` в `quiz_attempts`, заменить его частичным уникальным индексом только для `status = 'IN_PROGRESS'`, добавить `attempt_number` и отдельную таблицу `test_student_attempt_grants`.
  - *Плюсы:* сохраняется история всех попыток, ответов и комментариев; параллельный запуск двух попыток по-прежнему запрещён на уровне БД.
- **Перезапись старой попытки (отклонён):** теряется история предыдущих ответов и оценок преподавателя.
- **Скрытие ответов только на фронтенде (отклонён):** тексты вопросов, варианты и ответы утекали бы через `GET /api/quizzes/{quizId}/my-review`.

## Цели и не-цели
- **Цели:**
  - `V76__test_review_visibility_and_retakes.sql`: колонки `show_answers_after_submit`, `answers_visible_until`, `max_attempts` в `tests`; `attempt_number` в `quiz_attempts`; частичный уникальный индекс `uq_quiz_attempts_in_progress`; таблица `test_student_attempt_grants`.
  - Единый селектор `QuizAttemptSelector` для выбора последней завершённой/сданной попытки во всех расчётах: `KtScoreCalculator`, `StudentScoreCalculator`, `CompetitionAccessService`, `AdminAnalyticsService`.
  - На бэкенде в `QuizReviewService.getStudentReview` при `!answersVisible` очищать тексты вопросов, описания, варианты, ответы студента, вердикты и баллы за отдельные задания; для `PENDING_REVIEW` возвращать пустой список, для `COMPLETED` — только задания с непустым комментарием преподавателя (`questionNumber` + `manualComment`).
  - Эндпоинты выдачи и просмотра доп. попыток в `AdminQuizController` и поддержка `?attemptId=` в `GET /api/quizzes/{quizId}/my-review`.
  - В админке: поля настроек в форме теста, бейджи в таблице, отображение номера/лимита попыток и кнопка `+1 попытка` + панель выдачи любому студенту в `QuizReviewModal`.
  - У студента: счётчик попыток, кнопка «Пройти повторно» (с предупреждением, что новая попытка перезапишет результат), переключатель между прошлыми попытками и корректное отображение скрытого разбора.
- **Не-цели:**
  - Автоматический сброс ранее выставленного ручного override для КТ в ведомости.
  - Изменение логики начисления баллов за CTF-задачи внутри теста.

## Поведение по слоям
- **БД:** миграция `V76__test_review_visibility_and_retakes.sql`.
- **Сущности и репозитории:** `Test` (новые поля), `QuizAttempt` (удалён `@UniqueConstraint`, добавлен `attemptNumber`), `TestStudentAttemptGrant`, `TestStudentAttemptGrantRepository`, `QuizAttemptSelector`.
- **Расчёты и допуск:** везде для одной пары `(student, test)` используется последняя попытка со статусом `COMPLETED`.
- **Сервисы тестов:** `TestService`, `QuizService`, `QuizReviewService`, `StudentDashboardService`, `AcademicResetService`.
- **Фронтенд:** `tests.ts`, `AdminPages.tsx`, `QuizReviewModal.tsx`, `ParticipantPages.tsx`, `ParticipantTestRunnerPage.tsx`.
