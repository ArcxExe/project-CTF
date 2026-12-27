# What-If Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an interactive, collapsible «Калькулятор „Что если?“» panel to the student dashboard's progress card so students can drag sliders (ЛР, КТ, CTF) and toggle «Все 8 ЛР зачтены» to immediately preview their `S%`, component percentages, grade targets, and final grade under their group/flow grading scale.

**Architecture:** Extend `StudentDashboardResponse` and `StudentDashboardService` with the student's real scoring parameters (`ktMax`, `ctfNorm`, `isEligible`, `lPercent`, `kPercent`, `cPercent`, `examScore`, and normalized `gradingScale` intervals from a shared `GradingService.resolveScaleIntervals` helper). Implement a pure TypeScript calculator (`whatIfCalculator.ts`) mirroring `StudentScoreCalculator` + `GradingService`, render a collapsible `WhatIfCalculator` component, and wire live forecast state into `ParticipantDashboardPage`.

**Tech Stack:** Java 21 / Spring Boot / JUnit 5 / Mockito (backend), React 18 / TypeScript / Tailwind CSS / Vitest / React Testing Library (frontend).

**Spec:** [docs/superpowers/specs/2026-12-28-what-if-calculator-design.md](file:///home/arcx/code/project-CTF/docs/superpowers/specs/2026-12-28-what-if-calculator-design.md)

## Global Constraints
- Formula must match `StudentScoreCalculator`: `S = 0.50·L% + 0.25·K% + 0.25·C%`, each percentage clamped to `[0, 100]` and rounded to 2 decimals.
- Honors rule for grade `5`: requires `L% >= 60` AND `K% >= 60`, otherwise capped at `4`.
- Eligibility rule: when `isEligible` is `false`, `cumulativeGrade` is `null` (недопуск), unless `examScore` overrides `finalGrade`.
- No separate «доп. баллы» slider; no server persistence; no predicted exam grade selector.
- Preserve backward compatibility of `StudentDashboardResponse` constructors.
- Hide calculator toggle button when `bindingStatus` is `UNLINKED`, `PENDING_BINDING_VERIFICATION`, `BLOCKED`, or `DISQUALIFIED`.
- Follow Conventional Commits; do NOT run `git push`.

## Review Focus
1. **Fractional custom scale (`0..1`) with gap between intervals** (e.g., `0.50–0.69` → 3, `0.70–0.84` → 4, `0.86–1.00` → 5): normalized to `0..100`, gap tolerance `1.0 + 1e-9` and gap fallback (`highest min <= s`, else `2`) must match `GradingService.calculateGrade`.
2. **Honors condition unmet at grade-5 score** (`S >= 85`, `L% < 60` or `K% < 60`): `cumulativeGrade` stays `4`, and UI explains which condition is missing.
3. **Current `ctfScore` exceeds `ctfNorm`** (e.g., `ctfScore = 60`, `ctfNorm = 40`): slider initializes clamped to `40` with `C% = 100%`, delta is `0` until changed, and a note states the student's actual CTF points exceed the norm.
4. **Zero/missing `ktMax` or optional fields from older API response**: `StudentDashboardService` defaults `ktMax` to `100.0` when `maxTotalKt <= 0`; `calculateWhatIf` guards division so `K%` never produces `NaN`/`Infinity`.
5. **Existing `examScore` override** (e.g., `examScore = 4` while simulated `cumulativeGrade` is `2`, `3`, or `5`): `cumulativeGrade` shows slider outcome while `finalGrade = max(cumulativeGrade, examScore)` with an exam note.

---

### Task 1: Backend — `GradingService.resolveScaleIntervals` and enriched `StudentDashboardResponse`

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/GradingService.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/dto/StudentDashboardResponse.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentDashboardService.java`
- Modify: `backend/src/test/java/com/arcx/ctfplatform/academic/service/GradingServiceTest.java`
- Modify: `backend/src/test/java/com/arcx/ctfplatform/academic/service/StudentDashboardServiceTest.java`

**Interfaces:**
- Produces in `GradingService`:
  - `public record ScaleInterval(double minScore, double maxScore, int grade) {}`
  - `public List<ScaleInterval> resolveScaleIntervals(UUID flowId, List<GradingScale> preloadedScales)` — returns applicable flow-specific (or global) scales normalized to `0..100` percentages and sorted ascending by `(minScore, maxScore)`, or `List.of()` when no custom scales apply.
- Produces in `StudentDashboardResponse`:
  - `public record GradingScaleInterval(double minScore, double maxScore, int grade) {}`
  - Additional trailing record components (with backward-compatible 16-arg and 17-arg delegating constructors):
    `double ktMax, int ctfNorm, boolean isEligible, double lPercent, double kPercent, double cPercent, Integer examScore, List<GradingScaleInterval> gradingScale`

- [ ] **Step 1: Add failing tests in `GradingServiceTest.java` and `StudentDashboardServiceTest.java`**
  - In `GradingServiceTest`:
    - `resolveScaleIntervalsNormalizesFractionalFlowScalesAndPrefersFlowOverGlobal`: flow-specific fractional scales (`0.00–0.49` → 2, `0.50–0.69` → 3, `0.70–0.84` → 4, `0.85–1.00` → 5) plus global scales -> returns only flow scales multiplied by `100.0`, sorted ascending.
    - `resolveScaleIntervalsFallsBackToGlobalAndEmptyList`: no flow match falls back to global; empty input returns `List.of()`.
    - `resolveScaleIntervalsPreservesPercentScalesWithGap`: percent scales (`50–69` → 3, `70–84` → 4, `86–100` → 5) returned unchanged and sorted ascending.
  - In `StudentDashboardServiceTest`:
    - Update `aggregatesDashboardData()` assertions to verify `ktMax == 40.0`, `ctfNorm == 40`, `isEligible == true`, `lPercent == 62.94`, `kPercent == 62.5`, `cPercent == 80.0`, `examScore == null`, `gradingScale.isEmpty()`.
    - Add `populatesCalculatorDefaultsWhenKtMaxIsZeroAndExposesExamScoreAndFlowScale()`: `maxTotalKt = 0.0`, `ctfNorm = 0`, `examScore = 4`, flow scale `[GradingScaleInterval(90.0, 100.0, 5)]` -> asserts `ktMax == 100.0`, `ctfNorm == 40`, `examScore == 4`, `gradingScale == [GradingScaleInterval(90.0, 100.0, 5)]`.
    - In `handlesPendingBindingStudent()`: asserts `isEligible == false`, `ktMax == 100.0`, `ctfNorm == 40`, `gradingScale.isEmpty()`.

- [ ] **Step 2: Run backend tests to verify they fail**
  - Run: `./gradlew test --tests "com.arcx.ctfplatform.academic.service.GradingServiceTest" --tests "com.arcx.ctfplatform.academic.service.StudentDashboardServiceTest"` (cwd: `/home/arcx/code/project-CTF/backend`)
  - Expected: compilation failure (`resolveScaleIntervals` and new `StudentDashboardResponse` components missing).

- [ ] **Step 3: Implement `ScaleInterval` / `resolveScaleIntervals` in `GradingService.java`**
  - Reuse `resolveApplicableScales(flowId, preloadedScales)`, extract shared `isFractionalScale(List<GradingScale>)` helper so `calculateGrade` and `resolveScaleIntervals` share the exact same normalization (`factor = isFractionalScale ? 100.0 : 1.0`) and ascending sort by `(minCoefficient, maxCoefficient)`. Round `minScore` and `maxScore` via `StudentScoreCalculator.roundToTwoDecimals`.

- [ ] **Step 4: Extend `StudentDashboardResponse.java` and `StudentDashboardService.java`**
  - Add `GradingScaleInterval` record and 8 new trailing components on `StudentDashboardResponse`, keeping the existing 16-arg and 17-arg constructors delegating with safe defaults (`100.0, 40, false, 0.0, 0.0, 0.0, null, List.of()`).
  - In `StudentDashboardService`:
    - For `UNLINKED` and `PENDING_BINDING_VERIFICATION`/`BLOCKED`: pass defaults (`100.0`, `StudentScoreCalculator.DEFAULT_CTF_NORM`, `false`, `0.0`, `0.0`, `0.0`, `null`, `List.of()`).
    - For active students: read `rawMaxKt = gradebookRowOpt.map(GradebookRowDto::maxTotalKt).orElse(100.0)`, set `ktMax = rawMaxKt > 0 ? rawMaxKt : 100.0`, `ctfNorm = (int) StudentScoreCalculator.sanitizeCtfNorm(gradebookRowOpt.map(GradebookRowDto::ctfNorm).orElse(StudentScoreCalculator.DEFAULT_CTF_NORM))`, `isEligible = gradebookRowOpt.map(GradebookRowDto::isEligible).orElse(false)`, `lPercent`, `kPercent`, `cPercent`, `examScore`, and map `safeList(gradingService.resolveScaleIntervals(flowId, allValidScales))` into `List<GradingScaleInterval>`.

- [ ] **Step 5: Run backend tests to verify they pass**
  - Run: `./gradlew test --tests "com.arcx.ctfplatform.academic.service.GradingServiceTest" --tests "com.arcx.ctfplatform.academic.service.StudentDashboardServiceTest"` (cwd: `/home/arcx/code/project-CTF/backend`)
  - Expected: PASS.

- [ ] **Step 6: Commit Task 1**
  - `git add backend/src/main/java/com/arcx/ctfplatform/academic/service/GradingService.java backend/src/main/java/com/arcx/ctfplatform/academic/dto/StudentDashboardResponse.java backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentDashboardService.java backend/src/test/java/com/arcx/ctfplatform/academic/service/GradingServiceTest.java backend/src/test/java/com/arcx/ctfplatform/academic/service/StudentDashboardServiceTest.java`
  - `git commit -m "feat(backend): expose grading scale and score context in student dashboard"`

---

### Task 2: Frontend — `studentDashboard.ts` types and pure `whatIfCalculator.ts`

**Files:**
- Modify: `frontend/src/shared/api/services/studentDashboard.ts`
- Create: `frontend/src/features/grading/whatIfCalculator.ts`
- Create: `frontend/src/features/grading/whatIfCalculator.test.ts`

**Interfaces:**
- Produces in `studentDashboard.ts`:
  - `export interface GradingScaleInterval { minScore: number; maxScore: number; grade: number; }`
  - Optional fields on `StudentDashboardResponse`:
    `ktMax?: number; ctfNorm?: number; isEligible?: boolean; lPercent?: number; kPercent?: number; cPercent?: number; examScore?: number | null; gradingScale?: GradingScaleInterval[];`
- Produces in `whatIfCalculator.ts`:
  - `export interface WhatIfInput { labScore: number; ktScore: number; ctfScore: number; isEligible: boolean; }`
  - `export interface WhatIfContext { labMax: number; ktMax: number; ctfNorm: number; examScore: number | null; gradingScale: GradingScaleInterval[]; }`
  - `export interface WhatIfResult { lPercent: number; kPercent: number; cPercent: number; sScore: number; cumulativeGrade: number | null; finalGrade: number | null; nextGrade: number | null; pointsToNextGrade: number | null; gradeTargets: StudentDashboardGradeTarget[]; missingHonorsLabs: boolean; missingHonorsKt: boolean; }`
  - `export function resolveWhatIfContext(data: StudentDashboardResponse): WhatIfContext`
  - `export function createInitialWhatIfInput(data: StudentDashboardResponse, context: WhatIfContext): WhatIfInput`
  - `export function calculateWhatIf(input: WhatIfInput, context: WhatIfContext): WhatIfResult`
  - `export function isWhatIfModified(input: WhatIfInput, initial: WhatIfInput): boolean`

- [ ] **Step 1: Write failing unit tests in `frontend/src/features/grading/whatIfCalculator.test.ts`**
  - Cover:
    1. Default scale `50/70/85`: `lab=90/143`, `kt=25/40`, `ctf=32/40`, `isEligible=true` -> `lPercent=62.94`, `kPercent=62.5`, `cPercent=80`, `sScore=67.1`, `cumulativeGrade=3`, `finalGrade=3`, `nextGrade=4`, `pointsToNextGrade=2.9`.
    2. Honors rule unmet at grade-5 score: `lab=143/143, kt=50/100, ctf=40/40` (`L=100%, K=50%, C=100%, S=87.5`) -> `cumulativeGrade=4`, `missingHonorsLabs=false`, `missingHonorsKt=true`, `nextGrade=5`, `pointsToNextGrade=0`. Also `lab=80/143, kt=100/100, ctf=40/40` with custom threshold where grade 5 starts at `75` (`S=77.97`) -> `missingHonorsLabs=true`, `missingHonorsKt=false`, `cumulativeGrade=4`.
    3. Eligibility rule: `isEligible=false`, `examScore=null` -> `cumulativeGrade=null`, `finalGrade=null`, `nextGrade=3`, all `gradeTargets` have `achieved=false`.
    4. Custom scale with gap (`50–69` → 3, `70–84` → 4, `86–100` → 5):
       - `S=69.5` matches grade 3 (boundary gap `<= 1.0 + 1e-9` uses `s < nextMin`).
       - `S=85.0` falls in gap between 84 and 86 -> assigns highest interval with `min <= 85.0` (grade 4).
       - `S=40.0` below lowest `min` -> grade 2.
    5. `ctfScore > ctfNorm` in `createInitialWhatIfInput`: `ctfScore=60, ctfNorm=40` -> initializes `input.ctfScore = 40`, `isWhatIfModified(initial, initial) === false`, `cPercent = 100`.
    6. Zero/missing `ktMax` in `resolveWhatIfContext`: defaults to `100`, `kPercent = 0` without `NaN`/`Infinity` when `ktMax === 0` is passed directly to `calculateWhatIf`.
    7. Existing `examScore = 4`: when simulated `cumulativeGrade = 2` -> `finalGrade = 4`; when `cumulativeGrade = 5` -> `finalGrade = 5`; when `isEligible = false` -> `cumulativeGrade = null`, `finalGrade = 4`.

- [ ] **Step 2: Run Vitest to verify tests fail**
  - Run: `npx vitest run src/features/grading/whatIfCalculator.test.ts` (cwd: `/home/arcx/code/project-CTF/frontend`)
  - Expected: FAIL (module not found).

- [ ] **Step 3: Update `studentDashboard.ts` and implement `whatIfCalculator.ts`**
  - Implement rounding (`Math.round((v + Number.EPSILON) * 100) / 100`) and clamp helpers matching `gradebookPreview.ts`.
  - Use `BOUNDARY_GAP_TOLERANCE = 1.0 + 1e-9`.
  - For `gradeTargets`: compute targets for `[3, 4, 5]`; when `gradingScale` is non-empty, use the matching interval's `minScore` for each grade (falling back to default `50/70/85` only when `gradingScale` is empty or the grade itself isn't in a custom scale — matching `StudentDashboardService.resolveThresholdForGrade`). When assigning `cumulativeGrade`, strictly follow `GradingService.calculateGrade` (never fall back to `50/70/85` if `gradingScale` is non-empty).

- [ ] **Step 4: Run Vitest to verify tests pass**
  - Run: `npx vitest run src/features/grading/whatIfCalculator.test.ts` (cwd: `/home/arcx/code/project-CTF/frontend`)
  - Expected: PASS.

- [ ] **Step 5: Commit Task 2**
  - `git add frontend/src/shared/api/services/studentDashboard.ts frontend/src/features/grading/whatIfCalculator.ts frontend/src/features/grading/whatIfCalculator.test.ts`
  - `git commit -m "feat(frontend): add What-If score calculator logic and dashboard types"`

---

### Task 3: Frontend — `WhatIfCalculator.tsx` and `ParticipantDashboardPage.tsx` integration

**Files:**
- Create: `frontend/src/features/grading/WhatIfCalculator.tsx`
- Modify: `frontend/src/pages/ParticipantDashboardPage.tsx`
- Modify: `frontend/src/pages/ParticipantDashboardPage.test.tsx`

**Interfaces:**
- Consumes from Task 2: `resolveWhatIfContext`, `createInitialWhatIfInput`, `calculateWhatIf`, `isWhatIfModified`, `WhatIfContext`, `WhatIfInput`, `WhatIfResult`.
- Produces `WhatIfCalculator` component:
  ```tsx
  export interface WhatIfCalculatorProps {
    input: WhatIfInput;
    initialInput: WhatIfInput;
    context: WhatIfContext;
    result: WhatIfResult;
    actualCtfScore: number;
    onChange: (next: WhatIfInput) => void;
    onReset: () => void;
  }
  ```

- [ ] **Step 1: Write failing tests in `ParticipantDashboardPage.test.tsx`**
  - Cover:
    1. Toggle button **«Калькулятор „Что если?“»** is collapsed by default on active student dashboard; clicking it reveals the 3 labeled sliders/inputs (`Лабораторные (ЛР)`, `Контрольные точки (КТ)`, `CTF`), checkbox `Все 8 ЛР зачтены`, and disabled `Сбросить`.
    2. Changing slider/number inputs recalculates displayed `S`, badge (`Прогноз`), grade badge, and targets `3/4/5` live (e.g., increasing KT from 25 to 35 pushes `S` above 70 and grade from `3` to `4`). Clicking `Сбросить` restores actual values and hides `Прогноз`.
    3. Unchecking `Все 8 ЛР зачтены` switches forecast to недопуск (and shows hint about mandatory 8 labs); checking it restores the grade.
    4. Shows honors warning note (`ЛР ≥ 60%` / `КТ ≥ 60%`) when `S` reaches grade-5 threshold without meeting `L%`/`K%`.
    5. Shows note when `examScore` is present (`С учётом экзамена (оценка 4): итог ...`).
    6. Shows note when actual `ctfScore > ctfNorm` (e.g., `60 > 40`).
    7. Hides the toggle button when `bindingStatus` is `PENDING_BINDING_VERIFICATION`, `UNLINKED`, `BLOCKED`, or `DISQUALIFIED`.

- [ ] **Step 2: Run Vitest to verify new tests fail**
  - Run: `npx vitest run src/pages/ParticipantDashboardPage.test.tsx` (cwd: `/home/arcx/code/project-CTF/frontend`)
  - Expected: FAIL (`Калькулятор «Что если?»` button not found).

- [ ] **Step 3: Implement `WhatIfCalculator.tsx` and integrate into `ParticipantDashboardPage.tsx`**
  - In `WhatIfCalculator.tsx`:
    - Styled with existing Tailwind tokens (`border-border`, `bg-muted`, `bg-surface`, `text-foreground`, `text-muted-foreground`, `text-primary`, `accent-primary`).
    - 3 rows (ЛР step `1`, КТ step `0.5` when `ktMax <= 50` else `1`, CTF step `1`), each with `<input type="range">`, synced `<input type="number">`, and readout of `L%`/`K%`/`C%` plus contribution to `S` (`0.50·L%`, `0.25·K%`, `0.25·C%`).
    - Note below CTF slider when `actualCtfScore > context.ctfNorm`.
    - Checkbox `Все 8 ЛР зачтены` with short explanation when unchecked.
    - Honors condition line when `result.missingHonorsLabs || result.missingHonorsKt`.
    - Exam override note when `context.examScore !== null`.
    - `Сбросить` button disabled when `!isWhatIfModified(input, initialInput)`.
  - In `ParticipantDashboardPage.tsx`:
    - Hide calculator toggle for `UNLINKED`, `PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED`.
    - When `isCalculatorOpen && isModified`, show `Прогноз` badge, signed delta vs actual `data.totalScore` (e.g., `+6.4`), and drive the progress bar, headline message, current/forecast grade badge, and `3/4/5` target cards from `whatIfResult`.
    - Also allow the student to collapse the panel (returning the card display to actual server data) or reset via `Сбросить`.

- [ ] **Step 4: Run frontend tests and build/typecheck**
  - Run: `npx vitest run src/features/grading/whatIfCalculator.test.ts src/pages/ParticipantDashboardPage.test.tsx && npm run build` (cwd: `/home/arcx/code/project-CTF/frontend`)
  - Expected: All tests PASS and production build succeeds with zero TypeScript errors.

- [ ] **Step 5: Commit Task 3**
  - `git add frontend/src/features/grading/WhatIfCalculator.tsx frontend/src/pages/ParticipantDashboardPage.tsx frontend/src/pages/ParticipantDashboardPage.test.tsx`
  - `git commit -m "feat(dashboard): add interactive What-If grade calculator"`
