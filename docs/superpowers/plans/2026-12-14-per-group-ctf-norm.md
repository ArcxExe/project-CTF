# Индивидуальный норматив CTF на уровне учебной группы — План реализации

> **Spec:** [2026-12-14-per-group-ctf-norm-design.md](file:///home/arcx/code/project-CTF/docs/superpowers/specs/2026-12-14-per-group-ctf-norm-design.md)

## Задачи
- [x] **Шаг 1:** Сохранить дизайн-спецификацию и документ плана.
- [x] **Шаг 2:** Добавить миграцию `V41`, поле `ctfNorm` в `AcademicGroup`, DTO, сервис (аудит + `broadcastUpdate()`) и тесты `AcademicGroupControllerTest`, `AcademicGroupServiceTest`.
- [x] **Шаг 3:** Перевести расчёты (`LeaderboardService`, `GradebookService`, `AdminAnalyticsService`, `AdminProgressService`, `LotteryService`, `MetricsController`) на норматив группы студента, удалить `CourseSettings*` и `GradingSettingsController*`, обновить backend-тесты.
- [x] **Шаг 4:** Обновить frontend (`gradingSettings.ts`, `education.ts`, `groups.ts`, `AdminPages.tsx`, `AdminGradingScalePage.tsx`, `GradebookView.tsx`, `AdminAnalyticsPage.tsx`, `ParticipantProfilePage.tsx`) и frontend-тесты.
- [x] **Шаг 5:** Выполнить полный прогон проверок (`./gradlew test bootJar --no-daemon`, `npm test && npm run build`), убедиться в отсутствии мёртвых ссылок и создать локальный коммит.
