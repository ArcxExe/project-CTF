# Per-CTF Analytics & Solving Duration — Design Specification

## 1. Intent & Goals
- Allow `ADMIN` and `INSTRUCTOR` users on `/admin/analytics` to inspect results for a specific CTF competition (`Competition`): which students solved how many tasks/points, their attempts, and how long it took.
- Show per-CTF breakdown and duration in the individual student card (`Задания CTF` tab).
- Show explicit start time (`Начало`), completion/solve time (`Завершение` / `Решение`), and spent time (`Потрачено времени`) for both tests/KT and CTF tasks/competitions.

### Non-Goals
- Changing scoring formulas, grading scales, or leaderboard ranking rules.
- Tracking active/idle browser time (only elapsed wall-clock time between first open/start and solve/completion).

## 2. Approaches Considered
- **Variant 1 (Selected): Persist first task open in `student_task_opens` + `competition.startDate` fallback**
  - Store `(student_id, task_id, first_opened_at)` in a new PostgreSQL table `student_task_opens` when an eligible student first opens an unsolved task (`GET /api/challenges/{id}`).
  - Calculate task solving duration as `solvedAt - firstOpenedAt`, falling back to `competition.startDate` (or earliest attempt when `firstAttemptAt < solvedAt`) for historical solves before the migration.
  - For tests/KT, use existing `quiz_attempts.started_at` and `quiz_attempts.completed_at` (`completedAt - startedAt` for `COMPLETED`, `now - startedAt` for `IN_PROGRESS`).
- **Variant 2 (Rejected): Existing timestamps only (`competition.startDate` / `submitted_at`)**
  - Cannot distinguish when a student actually opened a task in open-ended or long-running CTF competitions.

## 3. Data Model (`V33__create_student_task_opens.sql`)
Table `student_task_opens`:
- `id UUID PRIMARY KEY`
- `student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE`
- `task_id UUID NOT NULL REFERENCES ctf_tasks(id) ON DELETE CASCADE`
- `first_opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `CONSTRAINT uq_student_task_opens_student_task UNIQUE (student_id, task_id)`

Cleared alongside `attempts` in `AcademicResetService`.

## 4. API & Frontend UX
- `GET /api/admin/analytics/ctf-competitions?competitionId=&groupId=&flowId=` — returns sorted `competitions` summaries, `selectedCompetitionId`, `selectedCompetition`, per-student `students` rows (with nested `tasks`), and per-task `tasks` analytics (including `avgSolveDurationSeconds`).
- Extend `/api/admin/analytics/student-tests` with `startedAt`, `completedAt`, `durationSeconds`.
- Extend `/api/admin/analytics/student-challenges` with `competitionIds`, `competitionTitles`, `startedAt`, `solvedAt`, `durationSeconds`.
- On `/admin/analytics`, add the «Аналитика по CTF-соревнованиям» card with competition selector, student search, per-student and per-task tabs, and expandable per-student task breakdown; update the individual student card and tests table with start, finish, and duration columns.
