# Configurable Global CTF Score Norm — Design Specification

## 1. Intent & Goals
- Change the default CTF score norm in `C = min(B_CTF / norm × 100, 100)` from hardcoded `800` to `40`.
- Allow `ADMIN` and `INSTRUCTOR` users to edit the global CTF norm directly from the **«Шкала оценок»** (`/admin/grading-scales`) page without code changes or restarts.
- Immediately recalculate `ctfCoeff`, `cPercent`, `sScore`, recommended grades, exports, and leaderboard projections across the system.

### Non-Goals
- Per-flow (`AcademicFlow`) or per-group overrides for the CTF norm.
- Making lab (`143`) or control point (`100`) norms configurable in this change.

## 2. Approaches Considered
- **Approach 1 (Selected): Typed singleton `course_settings` table + DTO propagation**
  - Store the global `ctf_norm` in a singleton PostgreSQL row (`id = 1`, `CHECK (ctf_norm >= 1 AND ctf_norm <= 100000)`, default `40`).
  - Expose `GET /api/grading-settings` (authenticated) and `PUT /api/admin/grading-settings` (`ADMIN` / `INSTRUCTOR`, with audit logging and `leaderboardService.broadcastUpdate()`).
  - Read `ctfNorm` in `StudentScoreCalculator`, `LeaderboardService`, `GradebookService`, `AdminAnalyticsService`, and `MetricsController`, and include `ctfNorm` in gradebook/analytics DTOs.
- **Approach 2 (Rejected): Generic key-value `app_settings` table** — loses SQL type safety and range constraints for a single numeric setting.
- **Approach 3 (Rejected): Environment / `application.yml` property** — requires editing config and restarting the backend.

## 3. Data Model (`V32__create_course_settings.sql`)
Table `course_settings`:
- `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`
- `ctf_norm INTEGER NOT NULL DEFAULT 40 CHECK (ctf_norm >= 1 AND ctf_norm <= 100000)`
- `updated_by UUID REFERENCES users(id) ON DELETE SET NULL`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

## 4. API & Frontend UX
- `GET /api/grading-settings` -> `{ ctfNorm, updatedAt }`
- `PUT /api/admin/grading-settings` with `{ ctfNorm }` -> validates integer `1..100000`, updates DB, logs `COURSE_SETTINGS_UPDATE`, triggers `leaderboardService.broadcastUpdate()`.
- On `/admin/grading-scales`, add an inline form in the normative formula card to view and update `ctfNorm`, and replace hardcoded `800` across `GradebookView`, `AdminAnalyticsPage`, and `ParticipantProfilePage` with the dynamic norm.
