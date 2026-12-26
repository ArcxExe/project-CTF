# Student Submission History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each submission's CTF name (with test-mode indicator and deleted/missing fallback), add a live compact summary strip (`Всего`, `Верно`, `Неверно`, `Сумма`), and add client-side CTF/status filters and multi-key sorting inside the existing student profile card «История сабмитов CTF».

**Architecture:** Extend `GET /api/attempts/history` with `competitionTitle` (`comp.title`) on the already-joined `Competition` entity while preserving backwards-compatible constructors and API mapping. Put all filtering, sorting, CTF option building, and summary math in a pure frontend module (`frontend/src/shared/lib/attemptHistory.ts`), then render it via a focused card component (`frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.tsx`) mounted inside `ParticipantProfilePage.tsx`.

**Tech Stack:** Spring Boot (Java 17+, JPA/JPQL, JUnit 5, Jackson, Gradle `./gradlew`), React 18, TypeScript, Tailwind CSS, Vitest, Testing Library.

**Spec:** [2026-12-26-student-submission-history-design.md](file:///home/arcx/code/project-CTF/docs/superpowers/specs/2026-12-26-student-submission-history-design.md)

## Global Constraints

- Do not add pagination, new backend endpoints, or extra network requests on `ParticipantProfilePage`.
- Preserve backwards compatibility for `AttemptHistoryResponse` (keep existing 6-arg and 8-arg constructors) and `AttemptHistoryEntry` (`competitionTitle?: string | null`).
- Keep the card compact inside the existing right column of `lg:grid-cols-2` (`flex flex-col` on card, scrollable list filling remaining height with `flex-1 min-h-0 max-h-[420px] overflow-y-auto`).
- Reuse existing UI primitives (`Card`, `Badge`, `Button`, `ui-input`) and repo copy: `Без соревнования`, `Тестовое`, `(тестовое)`, `Сначала новые`, `Сначала старые`, `Баллы ↓`, `Баллы ↑`, `Сначала верные`, `Сначала неверные`, `По CTF (А–Я)`, `По заданию (А–Я)`.
- Do not touch or commit unrelated dirty files in the working tree.

## Review Focus

1. Deleted competition where `competitionId != null` and `competitionTitle == null` (or whitespace-only): must display `Без соревнования` and match the `NO_COMPETITION_FILTER` dropdown option.
2. Mixed rated and test competitions when `Все CTF` is selected: `Сумма` must sum only rated (`!testCompetition`) attempts and display the `зач.` marker with tooltip; when a specific test CTF is selected, `Сумма` sums that test CTF's points without `зач.`.
3. Invalid or empty `submittedAt` timestamp: timestamp parsing must fall back to `0` so comparators never return `NaN`.
4. Quick-filter status chips (`Верно` / `Неверно`): clicking an active chip toggles status back to `all`, and summary counts remain computed over the CTF slice (not collapsing the opposite count to `0`).
5. Correct attempt with `0` earned points vs incorrect attempt: `points_desc` / `points_asc` must map incorrect attempts to sort key `-1` so they stay after/before correct `0`-point attempts, breaking ties by `submittedAt DESC`.

---

### Task 1: Backend `competitionTitle` field and frontend API mapping

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/attempts/dto/AttemptHistoryResponse.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/attempts/repository/AttemptRepository.java:52-74`
- Create: `backend/src/test/java/com/arcx/ctfplatform/attempts/dto/AttemptHistoryResponseTest.java`
- Modify: `frontend/src/shared/api/services/attempts.ts`
- Create: `frontend/src/shared/api/services/attempts.test.ts`

**Interfaces:**
- Produces (backend): `AttemptHistoryResponse` record with 9th component `String competitionTitle` (plus 6-arg and 8-arg delegating constructors defaulting `competitionTitle` to `null`).
- Produces (frontend): `AttemptHistoryEntry.competitionTitle?: string | null` mapped in `attemptsApi.getHistory`.

- [ ] **Step 1: Write failing backend unit test `AttemptHistoryResponseTest`**

Test both backwards-compatible constructors (6-arg and 8-arg default `competitionTitle` to `null`), the 9-arg constructor normalizing `null` `earnedPoints` to `0` and preserving `competitionTitle`, and Jackson serialization including `competitionTitle` and `challengeId`.

- [ ] **Step 2: Run backend unit test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.attempts.dto.AttemptHistoryResponseTest`
Expected: FAIL (9-arg constructor / `competitionTitle` accessor does not exist).

- [ ] **Step 3: Update `AttemptHistoryResponse.java` and `AttemptRepository.java`**

In `AttemptHistoryResponse.java`, add `String competitionTitle` as the 9th record component, keep the 6-arg constructor delegating with `null, false, null`, and add an 8-arg constructor delegating with `null`.
In `AttemptRepository.java`, pass `comp.title` as the 9th argument in `findHistoryByStudentId` and `findHistoryByStudentIdAndTaskId`.

- [ ] **Step 4: Run backend unit tests**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.attempts.dto.AttemptHistoryResponseTest --tests com.arcx.ctfplatform.attempts.service.AttemptServiceTest`
Expected: PASS.

- [ ] **Step 5: Write failing frontend mapping test `frontend/src/shared/api/services/attempts.test.ts`**

Test `attemptsApi.getHistory` maps:
- non-empty `competitionTitle` string as trimmed/raw string,
- missing / `null` / blank `competitionTitle` as `null`,
- existing fields (`attemptId`, `challengeId`, `challengeTitle`, `correct`, `earnedPoints`, `submittedAt`, `competitionId`, `testCompetition`).

- [ ] **Step 6: Run frontend mapping test to verify it fails**

Run: `cd frontend && npm test -- src/shared/api/services/attempts.test.ts`
Expected: FAIL (`competitionTitle` is undefined).

- [ ] **Step 7: Update `frontend/src/shared/api/services/attempts.ts`**

Add `competitionTitle?: string | null;` to `AttemptHistoryEntry`. In `getHistory`, normalize `competitionTitle`: if `typeof item.competitionTitle === "string" && item.competitionTitle.trim()` use `item.competitionTitle.trim()`, else `null`.

- [ ] **Step 8: Run frontend mapping test to verify it passes**

Run: `cd frontend && npm test -- src/shared/api/services/attempts.test.ts`
Expected: PASS.

- [ ] **Step 9: Commit Task 1**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/attempts/dto/AttemptHistoryResponse.java \
  backend/src/main/java/com/arcx/ctfplatform/attempts/repository/AttemptRepository.java \
  backend/src/test/java/com/arcx/ctfplatform/attempts/dto/AttemptHistoryResponseTest.java \
  frontend/src/shared/api/services/attempts.ts \
  frontend/src/shared/api/services/attempts.test.ts
git commit -m "feat(attempts): include competitionTitle in attempt history API"
```

---

### Task 2: Pure attempt history filtering, sorting, and summary module

**Files:**
- Create: `frontend/src/shared/lib/attemptHistory.ts`
- Create: `frontend/src/shared/lib/attemptHistory.test.ts`

**Interfaces:**
- Consumes: `AttemptHistoryEntry` from `@/shared/api/services/attempts`.
- Produces:
  - Constants: `ALL_COMPETITIONS_FILTER = "__all__"`, `NO_COMPETITION_FILTER = "__none__"`, `NO_COMPETITION_LABEL = "Без соревнования"`, `DEFAULT_ATTEMPT_HISTORY_CONTROLS: AttemptHistoryControls = { competition: ALL_COMPETITIONS_FILTER, status: "all", sort: "newest" }`.
  - Types: `AttemptHistoryStatusFilter = "all" | "correct" | "incorrect"`, `AttemptHistorySortKey = "newest" | "oldest" | "points_desc" | "points_asc" | "correct_first" | "incorrect_first" | "ctf_asc" | "task_asc"`, `AttemptHistoryControls`, `AttemptHistoryCompetitionOption`, `AttemptHistorySummary`.
  - Functions:
    - `getAttemptCompetitionLabel(entry: AttemptHistoryEntry): string`
    - `buildAttemptCompetitionOptions(entries: AttemptHistoryEntry[]): AttemptHistoryCompetitionOption[]`
    - `filterAttemptsByCompetition(entries: AttemptHistoryEntry[], competition: string): AttemptHistoryEntry[]`
    - `filterAndSortAttemptHistory(entries: AttemptHistoryEntry[], controls: AttemptHistoryControls): AttemptHistoryEntry[]`
    - `computeAttemptHistorySummary(entries: AttemptHistoryEntry[], competition: string): AttemptHistorySummary` (`{ total, correct, incorrect, points, ratedOnly, hasMixedTestAttempts }`)
    - `hasActiveAttemptHistoryControls(controls: AttemptHistoryControls): boolean`

- [ ] **Step 1: Write failing unit tests in `frontend/src/shared/lib/attemptHistory.test.ts`**

Cover:
- `getAttemptCompetitionLabel`: normal title, `null` title with `competitionId` (deleted competition) → `Без соревнования`, blank title → `Без соревнования`, missing `competitionId` → `Без соревнования`.
- `buildAttemptCompetitionOptions`: deduplicates competitions, sorts titles with `ru` numeric collation, flags `testCompetition`, appends `NO_COMPETITION_FILTER` (`Без соревнования`) when any entry has no `competitionId` or blank `competitionTitle`.
- `filterAndSortAttemptHistory`:
  - filtering by `ALL_COMPETITIONS_FILTER`, specific `competitionId`, and `NO_COMPETITION_FILTER` (including entries with `competitionId != null` and `competitionTitle == null`);
  - filtering by `all` / `correct` / `incorrect`;
  - all 8 sort keys (`newest`, `oldest`, `points_desc`, `points_asc`, `correct_first`, `incorrect_first`, `ctf_asc`, `task_asc`), including `0`-point correct vs incorrect (`-1`), tie-break by `submittedAt DESC`, and invalid/empty `submittedAt` falling back to `0` without `NaN`.
- `computeAttemptHistorySummary`:
  - `ALL_COMPETITIONS_FILTER` with rated-only attempts → `ratedOnly: false`, `hasMixedTestAttempts: false`, sums all earned points;
  - `ALL_COMPETITIONS_FILTER` with mixed rated + test attempts → `ratedOnly: true`, `hasMixedTestAttempts: true`, `points` sums only `!testCompetition` while `total`/`correct`/`incorrect` count all attempts in slice;
  - specific test competition selected → `ratedOnly: false`, sums that test CTF's earned points;
  - specific rated competition selected → `ratedOnly: false`, sums that rated CTF's earned points.
- `hasActiveAttemptHistoryControls`: `false` for defaults, `true` when any field differs.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `cd frontend && npm test -- src/shared/lib/attemptHistory.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `frontend/src/shared/lib/attemptHistory.ts`**

Use `Date.parse` guarded by `Number.isFinite` (fallback `0`), `localeCompare(..., "ru", { numeric: true })` for `ctf_asc`, `task_asc`, and option sorting, and clean `hasCompetitionTitle` helper so missing/blank `competitionTitle` maps consistently to `NO_COMPETITION_FILTER` and `NO_COMPETITION_LABEL`.

- [ ] **Step 4: Run unit test to verify it passes**

Run: `cd frontend && npm test -- src/shared/lib/attemptHistory.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add frontend/src/shared/lib/attemptHistory.ts frontend/src/shared/lib/attemptHistory.test.ts
git commit -m "feat(frontend): add attempt history filter, sort, and summary helpers"
```

---

### Task 3: `StudentSubmissionHistoryCard` and `ParticipantProfilePage` integration

**Files:**
- Create: `frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.tsx`
- Create: `frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.test.tsx`
- Modify: `frontend/src/pages/ParticipantProfilePage.tsx:1-30,615-655`

**Interfaces:**
- Consumes: `AttemptHistoryEntry` from `@/shared/api/services/attempts`, helpers from `@/shared/lib/attemptHistory`, `Card`, `Badge`, `Button` from `@/shared/ui/...`.
- Produces: `StudentSubmissionHistoryCard` accepting `{ history: AttemptHistoryEntry[]; error?: string; onRetry: () => void }`.

- [ ] **Step 1: Write failing component tests in `frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.test.tsx`**

Test:
- Renders CTF names, `Тестовое` badge on test competition attempts, and `Без соревнования` fallback when `competitionTitle` is missing/null (including deleted competition with `competitionId`).
- Renders summary chips (`Всего`, `Верно`, `Неверно`, `Сумма`) matching the CTF slice; when `Все CTF` has mixed rated + test attempts, `Сумма` shows rated-only total with `зач.` label and tooltip, and switching to the test CTF updates `Сумма` to that CTF's total without `зач.`.
- Quick-filter chip click (`Верно` / `Неверно`) filters list rows while preserving the opposite count in the summary bar; clicking the active chip again resets status back to `all`.
- Sort dropdown reorders rows (e.g., `Баллы ↓`, `Сначала старые`, `По заданию (А–Я)`).
- Reset button (`Сбросить`) appears only when controls differ from default and restores defaults on click.
- Header badge shows `N` when unfiltered and `X / N` when filtered.
- Empty filtered state shows `По выбранным фильтрам сабмитов нет.`.
- Error state shows message and invokes `onRetry` when `Повторить` is clicked; empty history shows `Нет отправленных флагов или решений.`.

- [ ] **Step 2: Run component test to verify it fails**

Run: `cd frontend && npm test -- src/features/attempts/ui/StudentSubmissionHistoryCard.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `StudentSubmissionHistoryCard.tsx` and integrate into `ParticipantProfilePage.tsx`**

In `StudentSubmissionHistoryCard.tsx`:
- Reset `controls.competition` back to `ALL_COMPETITIONS_FILTER` if `history` changes and the selected competition option no longer exists.
- Render header (`История сабмитов CTF` + `Badge` showing `N` or `X / N`), clickable summary chips (`Всего`, `Верно`, `Неверно`, `Сумма` with optional `зач.` + `title="Тестовые попытки не входят в зачётный итог"` when `summary.ratedOnly`), compact filter/sort row using `<select className="ui-input ...">` + conditional `Сбросить` ghost button (`RotateCcw`), and scrollable list (`flex-1 min-h-0 max-h-[420px] overflow-y-auto divide-y divide-border pr-1`).
- Keep `Card` styled with `flex flex-col` so it aligns cleanly with «Личные данные и итоговая оценка» in `lg:grid-cols-2`.
- In `ParticipantProfilePage.tsx`, replace the inline history `<Card>` block (lines 615–653) with `<StudentSubmissionHistoryCard history={history} error={loadErrors.history} onRetry={() => void loadProfile()} />`.

- [ ] **Step 4: Run targeted frontend tests and build**

Run: `cd frontend && npm test -- src/features/attempts/ui/StudentSubmissionHistoryCard.test.tsx src/shared/lib/attemptHistory.test.ts src/shared/api/services/attempts.test.ts src/pages/ParticipantStudentUx.test.tsx && npm run build`
Expected: All tests PASS and build succeeds with exit code 0.

- [ ] **Step 5: Commit Task 3**

```bash
git add frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.tsx \
  frontend/src/features/attempts/ui/StudentSubmissionHistoryCard.test.tsx \
  frontend/src/pages/ParticipantProfilePage.tsx
git commit -m "feat(profile): add CTF label, summary, filters, and sorting to submission history"
```

---

## Final Verification

- Confirm `git status` shows no unintended modifications from this task (leave unrelated pre-existing dirty files untouched).
- Confirm all new backend and frontend tests pass and `frontend` builds cleanly.
