# Дизайн: допуск к CTF по обязательным связанным тестам (`requiredForCtfAccess`)

## Назначение и мотивация
Позволить преподавателю явно помечать опубликованные тесты, привязанные к соревнованию, как обязательные для допуска к этому CTF. Студент получает доступ к задачам соревнования и отправке флагов только после завершения **всех** видимых ему обязательных тестов (статус `COMPLETED`) с баллом не ниже проходного (`score >= passingScore`). Если преподавателю нужно вручную допустить студента, он может начислить дополнительный балл за вопрос при проверке работы.

## Рассмотренные подходы
1. **Вариант А (выбран):** вычислять допуск на лету на бэкенде через единый сервис `CompetitionAccessService` по флагу `tests.required_for_ctf_access`, видимости теста (`AudienceScope`) и попыткам `QuizAttempt`.
   - *Плюсы:* нет рассинхронизации при изменении проходного балла, добавлении/снятии обязательных тестов или корректировке оценки на проверке; защита работает на всех API и в контексте ИИ-помощника.
   - *Минусы:* при наличии обязательных тестов для активных соревнований требуется один дополнительный запрос попыток студента.
2. **Вариант Б (отклонён):** отдельная таблица выданных допусков.
   - *Минусы:* нужно инвалидировать и пересчитывать кэш при любом изменении теста, проходного балла, статуса или ручной проверки.
3. **Вариант В (отклонён):** проверка и скрытие только на фронтенде.
   - *Минусы:* задачи и отправка флагов оставались бы доступны напрямую через API (`/api/competitions`, `/api/challenges`, `/api/challenges/{id}/submit`).

## Цели и не-цели
- **Цели:**
  - Колонка `required_for_ctf_access BOOLEAN NOT NULL DEFAULT FALSE` в таблице `tests` (миграция `V75`).
  - Автоматический сброс флага в `false`, если у теста снята привязка к соревнованию (`competitionId = null`).
  - Учёт только `PUBLISHED` тестов, видимых студенту по `AudienceScope` (поток/группа).
  - Требование прохождения **всех** обязательных тестов (`status == COMPLETED` и `score >= passingScore`, без округления вверх).
  - Серверная блокировка задач в `CompetitionService`, `CtfTaskService` (и, соответственно, `AiContextBuilder`), `AttemptService` (`403 AccessDeniedException`), а также флаг `accessLocked` в `StudentDashboardService`.
  - На `/participant/ctf`: заблюренная шапка CTF и заглушка карточек заданий с центрированной карточкой-оверлеем, списком обязательных тестов, их статусом/баллами и кнопкой перехода к каждому тесту.
- **Не-цели:**
  - Отдельная кнопка «ручной обход допуска» для студента (преподаватель может скорректировать баллы в проверке теста).
  - Блокировка доступа для ролей `ADMIN` / `INSTRUCTOR`.
  - Изменение расчёта баллов (`sumTestPoints`) — существующая логика не меняется.

## Поведение по слоям
- **БД:** `V75__add_test_required_for_ctf_access.sql` добавляет `required_for_ctf_access BOOLEAN NOT NULL DEFAULT FALSE`.
- **Тесты (`Test`, `TestRequest`, `TestResponse`, `TestService`):**
  - Флаг `requiredForCtfAccess` хранится в сущности `Test`, возвращается в `TestResponse`, сохраняется в `createTest` / `updateTest` (принудительно `false`, если `competitionId == null`) и копируется в `cloneTest` (клон создаётся в `DRAFT`).
- **Сервис допуска (`CompetitionAccessService`, `RequiredTestAccessDto`):**
  - Проверяет только `PUBLISHED` тесты с `requiredForCtfAccess = true`, привязанные к соревнованию и видимые студенту по `AudienceScope`.
  - Если подходящих обязательных тестов нет — возвращает `UNLOCKED`, не обращаясь к `QuizAttemptRepository`.
  - `bestScore` передаётся как `Double` (без округления вверх); `passed` истинно только при `COMPLETED` и `bestScore >= passingScore`.
- **Соревнования, задачи, попытки, дашборд:**
  - `CompetitionResponse` дополняется полями `accessLocked` и `requiredTests`. При `accessLocked = true` студенту возвращаются пустые `tasks`/`taskIds` и сохраняется `tasksCount` (для открытого окна).
  - `CtfTaskService` исключает задачи из заблокированных CTF и возвращает `403` при прямом запросе.
  - `AttemptService` отклоняет сдачу флага с `AccessDeniedException("Competition access requires passing prerequisite tests")` (в `GlobalExceptionHandler` локализовано на русский).
  - `StudentDashboardResponse.CompetitionSummary` получает поле `accessLocked`.
- **Фронтенд:**
  - Админка тестов: чекбокс «Требуется для допуска к CTF» под выбором соревнования и бейдж «Допуск к CTF» в таблице.
  - `/participant/ctf`: компонент `LockedCompetitionGate` (CSS Grid наложение без обрезки на мобильных экранах), значок замка в переключателе соревнований.
  - `/participant/competitions`, `/participant/dashboard`, `/participant/test`, `/participant/test/:testId`: отображение статуса допуска и прямые переходы к нужному тесту / открытому CTF.
