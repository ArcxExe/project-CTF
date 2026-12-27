# CTF Wrapped (Итоги семестра) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реализовать «Итоги семестра / CTF Wrapped» — 11 интерактивных сторис-слайдов для студентов с полным разбором 7 игр казино «Додеп», историей правок баллов без задвоения, детерминированными архетипами и дружелюбными цитатами, клиентским PNG-постером (`1080×1350`), отправкой сводки в Telegram и админской панелью управления + Залом славы.

**Architecture:** Живой расчёт по запросу в Spring Boot 4.2 + PostgreSQL (`wrapped_config` и `wrapped_telegram_sends` в `V85`), разделённый на независимые агрегаторы (казино по 7 играм, качели баллов, CTF/учёба/ритм/соц. след, детерминированный движок нарратива). Отправка в Telegram переиспользует существующую очередь `telegram_notification_queue` и `NotificationsPersistedEvent`. На фронтенде — переиспользуемый React + Tailwind сторис-плеер (`WrappedStoryPlayer`), клиентский `<canvas>` PNG-экспорт в 4 темах и админка `/admin/wrapped` из 3 вкладок.

**Tech Stack:** Java 21, Spring Boot 4.2, PostgreSQL, Flyway, JdbcClient/JPA, JUnit 5 + Mockito; React 18, TypeScript, Tailwind CSS, Vitest + Testing Library; Node.js (`telegram/tgcloud/lib/chat.js`, `node --test`).

**Spec:** `docs/superpowers/specs/2026-12-28-ctf-wrapped-design.md`

## Global Constraints

- Не добавлять новые Gradle-, npm- или Node-зависимости.
- Сводка в Telegram (`WRAPPED_SUMMARY`) отправляется как plain text (emoji + переносы строк, без сырых HTML-тегов); безусловный `escapeHtml(...)` в `telegram/tgcloud/lib/chat.js` остаётся без изменений.
- Правки баллов от казино и промокодов не должны попадать в счётчик ручных правок преподавателя (`teacherChanges`).
- Валюты `CTF`, `LAB`, `KT` и `POKER_CHIPS` не смешиваются и не сравниваются напрямую в сыром виде.
- Тон всех цитат и номинаций — лёгкий дружелюбный юмор без токсичного стёба над низкими оценками или минусом в казино.
- Уважать `prefers-reduced-motion: reduce` (мгновенный рендер без анимаций и бегущих счётчиков).
- RBAC: студент видит только свой Wrapped при `enabled = true` и попадании в `AudienceScope` (для `UNLINKED`, `PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED` — `available: false` на `/status`, `403` на `/me`); `ROLE_ADMIN` и `ROLE_INSTRUCTOR` имеют доступ к настройкам, Залу славы (только `ACTIVE` студенты, без привязки к `visibility_scope`) и предпросмотру любого студента (даже при `enabled = false`).
- Не трогать и не включать в коммиты посторонние незакоммиченные файлы в рабочем каталоге (в частности `frontend/src/features/grading/WhatIfCalculator.tsx`, `frontend/src/pages/ParticipantDashboardPage.*` до задачи 10 — в задаче 10 аккуратно добавлять только баннер Wrapped).

## Review Focus

1. Системные записи в `score_adjustments` с разным регистром (`"CTF-drop · ..."`, `"Обмен фишек в покере"`, `"Промокод"`, `"Колесо «Додеп»"`, а также `createdByUserId == null`) не должны попадать в `teacherChanges` — проверяется тестом в **Task 3**.
2. Кейсы `ctf_drop_openings` с оплатой в одной валюте (`source = LAB`) и наградой в другой (`prize = ADD_CTF`), плюс игнорирование `pending = true` и корректное сложение `price` и дополнительного `lost` — проверяется тестом в **Task 2**.
3. Конфликт архетипов казино при смешанных знаках валют (`netLab = -15`, `netCtf = -50`, `netKt = +0.5`, `totalRounds >= 20`) — должен классифицироваться через нормализованный баланс как `HIGH_ROLLER_SPONSOR`, а не `HIGH_ROLLER_WINNER` — проверяется тестом в **Task 4**.
4. Отправка в Telegram без привязки (`400`), повторный клик внутри 5-минутного кулдауна (`429` с `retryAfterSeconds`) и спецсимволы `< > &` в `teacherNote`/цитатах — проверяется тестами в **Task 5**.
5. Студент с нулевой активностью (0 флагов, 0 лаб, 0 тестов, 0 игр казино) и группа из 1 студента (`groupRank = 1`, `groupTotal = 1`, `groupPercentile = 100`) — отсутствие `NaN`, деления на ноль и падений при рендере слайдов и `<canvas>` PNG — проверяется тестами в **Tasks 3, 4, 7, 8**.

---

### Task 1: Flyway-миграция и сервис конфигурации кампании (`wrapped_config`)

**Files:**
- Create: `backend/src/main/resources/db/migration/V85__create_wrapped_config.sql`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedConfigDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedConfigUpdateRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedConfigService.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedConfigServiceTest.java`

**Interfaces:**
- Produces:
  - `WrappedConfigDto(boolean enabled, String periodTitle, Instant periodFrom, Instant periodTo, String visibilityScope, List<UUID> targetFlowIds, List<UUID> targetGroupIds, boolean includeCasino, boolean showDashboardBanner, String teacherNote, Instant updatedAt)`
  - `WrappedConfigUpdateRequest(boolean enabled, String periodTitle, Instant periodFrom, Instant periodTo, String visibilityScope, List<UUID> targetFlowIds, List<UUID> targetGroupIds, boolean includeCasino, boolean showDashboardBanner, String teacherNote)`
  - `WrappedConfigService.getConfig() -> WrappedConfigDto`
  - `WrappedConfigService.updateConfig(WrappedConfigUpdateRequest request, User actor) -> WrappedConfigDto`
  - `WrappedConfigService.isStudentEligible(WrappedConfigDto config, Student student, Map<UUID, AcademicGroup> groupMap) -> boolean`

- [ ] **Step 1: Write the failing test**

```java
// backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedConfigServiceTest.java
// Assertions to include:
// 1. updateConfig_rejectsPeriodFromAfterPeriodTo() -> throws IllegalArgumentException
// 2. updateConfig_rejectsInvalidVisibilityScopeAndOverlongTeacherNote() -> throws IllegalArgumentException
// 3. updateConfig_savesNormalizedConfigAndLogsAuditEvent("WRAPPED_CONFIG_UPDATE")
// 4. isStudentEligible_respectsEnabledAllAndScopedFlowAndGroup()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedConfigServiceTest`
Expected: FAIL (classes not found)

- [ ] **Step 3: Create `V85__create_wrapped_config.sql`, DTOs, and `WrappedConfigService`**

Create single-row `wrapped_config` (`id = 1`, `enabled = FALSE`, `period_title = 'Осень 2026'`, `period_from`, `period_to`, `visibility_scope IN ('ALL','SCOPED')`, `target_flow_ids jsonb`, `target_group_ids jsonb`, `include_casino = TRUE`, `show_dashboard_banner = TRUE`, `teacher_note VARCHAR(500)`, `updated_by`, `updated_at`) and `wrapped_telegram_sends(user_id PRIMARY KEY ON DELETE CASCADE, last_sent_at)`. Implement `WrappedConfigService` using `JdbcClient` + Jackson `ObjectMapper` (`tools.jackson.databind.ObjectMapper`, as in the rest of the repo) and `AuditService`. In `isStudentEligible`, return `false` when `!config.enabled()` or student is null/not `ACTIVE`; for `SCOPED`, check `targetFlowIds` (via `student.getGroupId()` -> `groupMap`) and `targetGroupIds`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedConfigServiceTest`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/resources/db/migration/V85__create_wrapped_config.sql backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedConfigDto.java backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedConfigUpdateRequest.java backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedConfigService.java backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedConfigServiceTest.java
git commit -m "feat(wrapped): add config migration V85 and WrappedConfigService"
```

---

### Task 2: Агрегатор всех 7 игр казино «Додеп» (`WrappedCasinoAggregator`)

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedCasinoDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedCasinoAggregator.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedCasinoAggregatorTest.java`

**Interfaces:**
- Produces:
  - `enum CasinoGameCode { ROULETTE, DROP, POKER, CRASH, BLACKJACK, SLOTS, WHEEL }`
  - `CurrencySummary(double wagered, double won, double lost, double net, CasinoHighlight biggestWin, CasinoHighlight biggestLoss)`
  - `CasinoHighlight(String gameCode, String gameTitle, double amount, String unit, Instant at)`
  - `CasinoGameDetailDto(CasinoGameCode code, String title, int roundsCount, int winsCount, int lossesCount, int pushesCount, double winRatePercent, Map<String, CurrencySummary> byCurrency, Map<String, Object> highlights, String quote)`
  - `WrappedCasinoDto(int totalRounds, int totalWins, int totalLosses, double overallWinRatePercent, FavoriteGame favoriteGame, Map<String, CurrencySummary> byCurrency, Map<String, CasinoHighlight> biggestWinByCurrency, Map<String, CasinoHighlight> biggestLossByCurrency, List<CasinoGameDetailDto> gamesBreakdown, Double maxCrashMultiplier, int casesOpened, int examGradesWon, List<Instant> activityTimestamps)`
  - `WrappedCasinoAggregator.aggregateForStudent(UUID studentId, Instant from, Instant to) -> WrappedCasinoDto`
  - `WrappedCasinoAggregator.aggregateForStudents(Collection<UUID> studentIds, Instant from, Instant to) -> Map<UUID, WrappedCasinoDto>`

- [ ] **Step 1: Write the failing test**

```java
// backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedCasinoAggregatorTest.java
// Assertions to include:
// 1. aggregatesAllSevenGamesWithExactPerCurrencyTotalsAndGameHighlights()
//    - ROULETTE: zeroHits (pocket '0'/'00'), totalBetsPlaced, wonBetsCount
//    - DROP: paid in LAB (price=6.0) winning ADD_CTF (gained=20.0) + ignores pending=true; accounts extra lost for LAB_ONE/BOTH_ALL; tracks favoriteCaseTitle, examGradesWon, maxRewardsWon, resetsHit
//    - POKER: HAND chips kept strictly in POKER_CHIPS (never added to CTF/LAB/KT); DEPOSIT/RETURN/PROFIT tracked in highlights
//    - CRASH: maxMultiplier counts MANUAL/AUTO/CAP only, ignores CRASH
//    - BLACKJACK: doubleDownsCount (multiplier==2) and pushesCount
//    - SLOTS: maxMultiplier and bonusHitsCount (draw.bonus != null)
//    - WHEEL: matches LotteryRatingService.addSpin semantics, tracks examGradesWon and bestExamGrade
// 2. returnsEmptyZeroedSummaryWhenStudentHasNoGames()
// 3. respectsPeriodFromAndPeriodToBoundaries()
// 4. keepsBiggestWinAndLossSeparatedByCurrencyAndExcludesPokerChipsFromRatingHighlights()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedCasinoAggregatorTest`
Expected: FAIL

- [ ] **Step 3: Implement `WrappedCasinoDto` and `WrappedCasinoAggregator`**

Use `JdbcClient` with batched `WHERE student_id IN (...)` queries across `lottery_spins`, `blackjack_rounds`, `crash_rounds`, `slot_rounds`, `roulette_spins`, `ctf_drop_openings`, and `poker_ledger` so both single-student and Hall of Fame modes run in constant query count (7 queries max). Reuse `LotteryRatingService`-compatible net-delta logic for `transfers` JSONB arrays on `BLACKJACK`, `CRASH`, `SLOTS`, and `ROULETTE`. For `DROP`, debit `price` in `source`, add extra `lost` in `Prize.category()` (or `source` for `BOTH_ALL`), and credit `gained` (and `allocations` when present) in `Prize.category()`. Keep `POKER_CHIPS` isolated from `CTF`/`LAB`/`KT`. Leave `quote` empty string here (`WrappedNarrativeEngine` populates it in Task 4).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedCasinoAggregatorTest`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedCasinoDto.java backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedCasinoAggregator.java backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedCasinoAggregatorTest.java
git commit -m "feat(wrapped): add 7-game casino aggregator with per-game breakdown"
```

---

### Task 3: Агрегаторы «качелей баллов», CTF, ритма, учёбы и соц. следа

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedReportDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedScoreSwingsAggregator.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedMetricsAggregator.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedScoreSwingsAggregatorTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedMetricsAggregatorTest.java`

**Interfaces:**
- Consumes: `WrappedCasinoDto` (Task 2)
- Produces:
  - `WrappedReportDto` containing `studentId`, `fullName`, `groupName`, `periodTitle`, `periodFrom`, `periodTo`, `teacherNote`, `generatedAt`, `rhythm` (`RhythmDto`), `ctf` (`CtfStatsDto`), `study` (`StudyStatsDto`), `scoreSwings` (`ScoreSwingsDto`), `casino` (`WrappedCasinoDto` nullable), `social` (`SocialStatsDto`), `archetype` (`ArchetypeDto`), `badges` (`List<WrappedBadgeDto>`), `quotes` (`WrappedQuotesDto`).
  - `WrappedScoreSwingsAggregator.aggregateForStudent(UUID studentId, Instant from, Instant to, int casinoChangesCount) -> ScoreSwingsDto`
  - `WrappedScoreSwingsAggregator.aggregateForStudents(Collection<UUID> studentIds, Instant from, Instant to, Map<UUID, Integer> casinoChangesByStudent) -> Map<UUID, ScoreSwingsDto>`
  - `WrappedMetricsAggregator.aggregateRhythm(List<Instant> timestamps, ZoneId zoneId) -> RhythmDto`
  - `WrappedMetricsAggregator.aggregateCtfForStudents(Collection<UUID> studentIds, Instant from, Instant to) -> Map<UUID, CtfStatsDto>`
  - `WrappedMetricsAggregator.aggregateSocialForStudents(Collection<UUID> studentIds, Instant from, Instant to) -> Map<UUID, SocialStatsDto>`
  - `WrappedMetricsAggregator.computeRank(double targetScore, List<Double> allScores) -> RankResult(int rank, int total, double percentile)`

- [ ] **Step 1: Write the failing tests**

```java
// WrappedScoreSwingsAggregatorTest:
// 1. excludesSystemScoreAdjustmentsCaseInsensitivelyAndNullAuthors()
//    - ignores "CTF-drop · Case", "Обмен фишек в покере", "Промокод ...", "Колесо «Додеп»", "лотерея", and createdByUserId == null
//    - keeps manual adjustment "Бонус за защиту" (+8) in teacherChanges
// 2. separatesStudentLabHistoryFromSystemSourcesAndFallsBackToLabScoreHistoryOnlyWhenEmpty()
// 3. parsesGradebookUpdateAuditLogsForKtAndExamOnlyWithoutDoubleCountingLabs()
// 4. countsPromoClaimsSeparatelyAndComputesTotalSwingEvents()

// WrappedMetricsAggregatorTest:
// 1. ctfStats_ignoresDraftAndTestModeCompetitions_handlesFirstBloodTies_sniper_fastestIn1sTo7d_andStubborn()
// 2. rhythm_computesPeakHourPeakDayNightPercentActiveDaysAndLongestStreakInConfiguredZone()
// 3. computeRank_usesStandardCompetitionRanking113AndHandlesSingleStudentGroup()
// 4. emptyActivity_producesZeroesAndNullsWithNoNaN()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && ./gradlew test --tests 'com.arcx.ctfplatform.wrapped.service.Wrapped*AggregatorTest'`
Expected: FAIL

- [ ] **Step 3: Implement `WrappedReportDto`, `WrappedScoreSwingsAggregator`, and `WrappedMetricsAggregator`**

- `WrappedScoreSwingsAggregator`: case-insensitive filter on `score_adjustments.reason` for markers `промокод`, `додеп`, `покер`, `ctf-drop`, `ctf-дроп`, `лотерея`, `колесо` and require `created_by_user_id IS NOT NULL`; query `student_lab_history` excluding system sources (`LOTTERY, BLACKJACK, ROULETTE, SLOTS, CRASH, DROP, POKER, PROMO_CODE`), falling back to `lab_score_history` per student only when that student has 0 rows in `student_lab_history`; parse `audit_logs` (`action_type = 'GRADEBOOK_UPDATE'`, `target_object = 'STUDENT:<id>'`) comparing `kt=[...]` and `exam=...` only; count `promo_code_claims` inside `[from, to]`.
- `WrappedMetricsAggregator`: batched queries for `attempts` joined with `competitions` (`status != 'DRAFT' AND test_mode = false`) and `ctf_tasks`, global earliest correct timestamp per `(competition_id, task_id)` for First Blood ties, `student_task_opens` filtered to `[1s, 7d]`, `chat_messages` (`from_teacher = false`), `ai_chat_messages` (`role = 'USER'`), `promo_code_claims`. Zone resolved from `${app.notifications.timezone:}` (fallback `ZoneId.systemDefault()`). Standard competition ranking `1, 1, 3` with safe `groupTotal == 1 -> percentile = 100.0`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && ./gradlew test --tests 'com.arcx.ctfplatform.wrapped.service.Wrapped*AggregatorTest'`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedReportDto.java backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedScoreSwingsAggregator.java backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedMetricsAggregator.java backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedScoreSwingsAggregatorTest.java backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedMetricsAggregatorTest.java
git commit -m "feat(wrapped): add score swings and CTF/rhythm/social aggregators"
```

---

### Task 4: Детерминированный движок архетипов, бейджей и дружелюбных цитат

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedNarrativeEngine.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedNarrativeEngineTest.java`

**Interfaces:**
- Consumes: `RhythmDto`, `CtfStatsDto`, `StudyStatsDto`, `ScoreSwingsDto`, `WrappedCasinoDto`, `SocialStatsDto`
- Produces:
  - `WrappedNarrativeEngine.enrich(UUID studentId, String periodTitle, boolean includeCasino, RhythmDto rhythm, CtfStatsDto ctf, StudyStatsDto study, ScoreSwingsDto swings, WrappedCasinoDto casino, SocialStatsDto social) -> NarrativeResult(ArchetypeDto archetype, List<WrappedBadgeDto> badges, WrappedQuotesDto quotes, List<CasinoGameDetailDto> gamesWithQuotes)`

- [ ] **Step 1: Write the failing test**

```java
// WrappedNarrativeEngineTest:
// 1. sameStudentAndPeriodAlwaysProducesIdenticalArchetypeAndQuotes()
// 2. highRollerWithMixedLossesAndTinyKtGain_isClassifiedAsSponsorNotWinner()
//    (totalRounds=25, netLab=-15, netCtf=-50, netKt=+0.5 -> HIGH_ROLLER_SPONSOR)
// 3. zeroActivityStudent_getsSteadyClimberAndNonEmptyFriendlyQuotes()
// 4. zeroCasinoGamesWithIncludeCasinoTrue_getsAcademicMonkWhenAcceptedLabsGte5()
// 5. assignsGameSpecificQuotesForAllSevenCasinoGames()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedNarrativeEngineTest`
Expected: FAIL

- [ ] **Step 3: Implement `WrappedNarrativeEngine`**

Implement the 14 prioritized archetypes from spec §5.8 using `normalizedCasinoNet = (netLab / 143.0) + (netKt / 100.0) + (netCtf / 100.0)` (never including `POKER_CHIPS`). Use SHA-256 hash of `studentId + ":" + periodTitle + ":" + slot` modulo pool size for deterministic selection. Include 3–4 friendly, humorous Russian quote variants per slide slot and per casino game (`ROULETTE`, `DROP`, `POKER`, `CRASH`, `BLACKJACK`, `SLOTS`, `WHEEL`), plus up to 4 micro-badges. Zero offensive/toxic phrasing.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.wrapped.service.WrappedNarrativeEngineTest`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedNarrativeEngine.java backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedNarrativeEngineTest.java
git commit -m "feat(wrapped): add deterministic archetypes, badges, and friendly quotes engine"
```

---

### Task 5: `WrappedService`, REST-контроллеры и поддержка `WRAPPED_SUMMARY` в Telegram-боте

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedStatusDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedHallOfFameDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/dto/WrappedTelegramSendResponse.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/service/WrappedService.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/controller/WrappedController.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/wrapped/controller/AdminWrappedController.java`
- Modify: `telegram/tgcloud/lib/chat.js:4-36`
- Modify: `telegram/test/chat.test.js`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/service/WrappedServiceTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/wrapped/controller/WrappedControllerTest.java`

**Interfaces:**
- Consumes: `WrappedConfigService`, `WrappedCasinoAggregator`, `WrappedScoreSwingsAggregator`, `WrappedMetricsAggregator`, `WrappedNarrativeEngine`, `GradebookService`, `StudentAttendanceRepository`, `QuizAttemptRepository`, `StudentLabRepository`, `NotificationsPersistedEvent`.
- Produces:
  - `GET /api/wrapped/status` -> `WrappedStatusDto(boolean available, boolean showBanner, String periodTitle, boolean telegramLinked)`
  - `GET /api/wrapped/me` -> `WrappedReportDto` (`403` when disabled or outside scope or non-`ACTIVE`)
  - `POST /api/wrapped/me/send-telegram` -> `WrappedTelegramSendResponse(boolean queued, long retryAfterSeconds, String message)` (`400` if no Telegram link, `429` with `retryAfterSeconds` within 5-min cooldown)
  - `GET /api/admin/wrapped/config` -> `WrappedConfigDto`
  - `PUT /api/admin/wrapped/config` -> `WrappedConfigDto`
  - `GET /api/admin/wrapped/hall-of-fame?flowId=&groupId=` -> `WrappedHallOfFameDto` (`ACTIVE` students only, ignores `visibility_scope`)
  - `GET /api/admin/wrapped/students/{studentId}` -> `WrappedReportDto` (works even when `enabled = false`)

- [ ] **Step 1: Write the failing tests**

- `WrappedServiceTest`:
  - `status_returnsUnavailableForUnlinkedPendingBlockedDisqualifiedOrDisabled()`
  - `getMyWrapped_throwsForbiddenWhenDisabledOrOutOfScope()`
  - `sendTelegram_returns400WhenTelegramNotLinked_429DuringCooldown_andEnqueuesPlainTextSummaryWithoutHtmlTagsEvenWithSpecialChars()`
  - `hallOfFame_includesOnlyActiveStudentsAndIgnoresVisibilityScope()`
  - `adminPreview_worksEvenWhenCampaignDisabled()`
- `WrappedControllerTest` (MockMvc or standalone controller test): verifies exact HTTP statuses (`200`, `400`, `403`, `429`) and role annotations (`ROLE_STUDENT` on `/api/wrapped/**`, `ADMIN`/`INSTRUCTOR` on `/api/admin/wrapped/**`).
- `telegram/test/chat.test.js`: verifies `eventNotification({ type: 'WRAPPED_SUMMARY', title: '...', body: '<b>test</b>', link: '/participant/wrapped', chatId: 42 }, origin)` uses `✨`, button `'Открыть итоги семестра'`, and escapes `< >` in `body`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && ./gradlew test --tests 'com.arcx.ctfplatform.wrapped.service.WrappedServiceTest' --tests 'com.arcx.ctfplatform.wrapped.controller.WrappedControllerTest'`
Expected: FAIL

- [ ] **Step 3: Implement DTOs, `WrappedService`, controllers, and `telegram/tgcloud/lib/chat.js` entries**

In `WrappedService.sendToTelegram`, build a clean plain-text message with emoji and line breaks (no raw HTML tags), insert into `telegram_notification_queue` (`type = 'WRAPPED_SUMMARY'`, `link = '/participant/wrapped'`), upsert `wrapped_telegram_sends`, and publish `NotificationsPersistedEvent(Set.of(userId), true)`. In `telegram/tgcloud/lib/chat.js`, add only `WRAPPED_SUMMARY: '✨'` to `eventIcons` and `WRAPPED_SUMMARY: 'Открыть итоги семестра'` to `eventButtonLabels` (keep `escapeHtml` intact).

- [ ] **Step 4: Run backend and telegram tests to verify they pass**

Run: `cd backend && ./gradlew test --tests 'com.arcx.ctfplatform.wrapped.**' && cd ../telegram && node --test test/chat.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/wrapped/ backend/src/test/java/com/arcx/ctfplatform/wrapped/ telegram/tgcloud/lib/chat.js telegram/test/chat.test.js
git commit -m "feat(wrapped): add WrappedService, REST API, and Telegram summary delivery"
```

---

### Task 6: Фронтенд API-сервис и хук статуса

**Files:**
- Create: `frontend/src/shared/api/services/wrapped.ts`
- Create: `frontend/src/features/wrapped/model/useWrappedStatus.ts`
- Test: `frontend/src/features/wrapped/model/useWrappedStatus.test.ts`

**Interfaces:**
- Produces:
  - TypeScript types matching Tasks 1–5 (`WrappedConfig`, `WrappedStatus`, `WrappedReport`, `WrappedCasino`, `CasinoGameDetail`, `CurrencySummary`, `WrappedHallOfFame`, `WrappedTelegramSendResponse`).
  - `wrappedApi`: `getStatus()`, `getMyWrapped()`, `sendTelegram()`, `getConfig()`, `updateConfig(payload)`, `getHallOfFame(params?)`, `getStudentWrapped(studentId)`.
  - `useWrappedStatus()`: returns `{ status: WrappedStatus | null, isLoading: boolean, refresh: () => Promise<void> }`.

- [ ] **Step 1: Write the failing test**

`useWrappedStatus.test.ts`: verifies it loads status once on mount, returns `{ available: false }` gracefully if the request rejects, and updates when `refresh()` is called.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/features/wrapped/model/useWrappedStatus.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `wrapped.ts` and `useWrappedStatus.ts`**

Use existing `apiRequest` from `@/shared/api/client`. Keep `useWrappedStatus` lightweight and silent on errors (never toast on background status checks).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/features/wrapped/model/useWrappedStatus.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/shared/api/services/wrapped.ts frontend/src/features/wrapped/model/useWrappedStatus.ts frontend/src/features/wrapped/model/useWrappedStatus.test.ts
git commit -m "feat(frontend): add wrapped API client and status hook"
```

---

### Task 7: Генератор PNG-постера `1080×1350` на `<canvas>`

**Files:**
- Create: `frontend/src/features/wrapped/lib/posterThemes.ts`
- Create: `frontend/src/features/wrapped/lib/renderWrappedPoster.ts`
- Test: `frontend/src/features/wrapped/lib/renderWrappedPoster.test.ts`

**Interfaces:**
- Consumes: `WrappedReport` (Task 6)
- Produces:
  - `type PosterThemeId = "aurora" | "neon" | "gold" | "ice"`
  - `POSTER_THEMES: Record<PosterThemeId, PosterTheme>`
  - `renderWrappedPoster(canvas: HTMLCanvasElement, report: WrappedReport, themeId: PosterThemeId) -> void`
  - `downloadWrappedPoster(report: WrappedReport, themeId: PosterThemeId) -> void`

- [ ] **Step 1: Write the failing test**

`renderWrappedPoster.test.ts`: mock `HTMLCanvasElement.prototype.getContext` and verify:
1. Sets canvas dimensions to `1080 × 1350` and draws gradients, name, archetype, metrics, and watermark for all 4 theme IDs.
2. Handles a zero-activity student report (`casino = null`, `teacherNote = null`, `groupName = null`, `finalGrade = null`) without throwing or passing `NaN` to draw calls.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/features/wrapped/lib/renderWrappedPoster.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `posterThemes.ts` and `renderWrappedPoster.ts`**

Draw the 4 themes matching the approved prototype (`aurora`, `neon`, `gold`, `ice`), soft glowing orbs, 2×2 metric cards (`ОЦЕНКА`, `ФЛАГИ`, `ДОДЕП` / `АКТИВНЫЕ ДНИ`, `ПРАВКИ БАЛЛОВ`), wrapped teacher note if present, and footer `CTF Платформа · <periodTitle>`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/features/wrapped/lib/renderWrappedPoster.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/wrapped/lib/posterThemes.ts frontend/src/features/wrapped/lib/renderWrappedPoster.ts frontend/src/features/wrapped/lib/renderWrappedPoster.test.ts
git commit -m "feat(frontend): add 1080x1350 canvas poster generator with 4 themes"
```

---

### Task 8: Иммерсивный 11-слайдовый сторис-плеер и страница участника

**Files:**
- Create: `frontend/src/features/wrapped/ui/wrapped.css`
- Create: `frontend/src/features/wrapped/ui/slides/WrappedSlideParts.tsx`
- Create: `frontend/src/features/wrapped/ui/slides/CasinoSlides.tsx` (`CasinoOverviewSlide`, `CasinoGamesSlide`, `CasinoMonkSlide`)
- Create: `frontend/src/features/wrapped/ui/WrappedStoryPlayer.tsx`
- Create: `frontend/src/pages/ParticipantWrappedPage.tsx`
- Test: `frontend/src/features/wrapped/ui/WrappedStoryPlayer.test.tsx`
- Test: `frontend/src/pages/ParticipantWrappedPage.test.tsx`

**Interfaces:**
- Consumes: `WrappedReport`, `POSTER_THEMES`, `downloadWrappedPoster`, `wrappedApi.sendTelegram`
- Produces:
  - `WrappedStoryPlayer({ report, isAdminPreview?, onClose?, onSendTelegram?, telegramCooldownSeconds? })`
  - `ParticipantWrappedPage`

- [ ] **Step 1: Write the failing tests**

- `WrappedStoryPlayer.test.tsx`:
  - Renders 11 slides when `casino` has rounds, navigates with Next/Prev buttons, progress segment buttons, and `ArrowRight`/`ArrowLeft` keys.
  - On slide 8 (`CasinoGamesSlide`), switching tabs between `Рулетка`, `Кейсы`, `Покер`, `Краш`, `Блэкджек`, `Слоты`, `Колесо` updates displayed rounds, spent/won/lost/net totals, game-specific highlights, and quote.
  - Skips casino slides when `report.casino === null` (9 slides total) and shows «Монах ведомости» slide when `report.casino.totalRounds === 0` (10 slides total).
  - Handles zero-activity report cleanly without `NaN` in DOM text.
  - Switches poster theme on the final slide and triggers `downloadWrappedPoster` + `onSendTelegram` callback.
- `ParticipantWrappedPage.test.tsx`:
  - Shows loading state, renders `WrappedStoryPlayer` on success, renders friendly unavailable card on `403`, and handles Telegram send success / `400` / `429` error messages.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx vitest run src/features/wrapped/ui/WrappedStoryPlayer.test.tsx src/pages/ParticipantWrappedPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement `wrapped.css`, slides, `WrappedStoryPlayer.tsx`, and `ParticipantWrappedPage.tsx`**

Match the approved interactive prototype aesthetic: rich aurora/mesh gradients unique per slide, subtle grid overlay, animated counters respecting `prefers-reduced-motion`, holographic archetype card with shimmer, swipe touch handling, keyboard arrows, clickable top progress segments, `tabular-nums`, and mobile-friendly layout (`~360px` safe).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npx vitest run src/features/wrapped/ui/WrappedStoryPlayer.test.tsx src/pages/ParticipantWrappedPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/wrapped/ui/ frontend/src/pages/ParticipantWrappedPage.tsx frontend/src/pages/ParticipantWrappedPage.test.tsx
git commit -m "feat(frontend): add 11-slide WrappedStoryPlayer and ParticipantWrappedPage"
```

---

### Task 9: Админская страница `/admin/wrapped` (настройки, Зал славы, просмотр по студентам)

**Files:**
- Create: `frontend/src/pages/AdminWrappedPage.tsx`
- Test: `frontend/src/pages/AdminWrappedPage.test.tsx`

**Interfaces:**
- Consumes: `wrappedApi`, `AudienceScopeFields`, `WrappedStoryPlayer`, `streams`/`groups`/`students` API services.
- Produces: `AdminWrappedPage` with 3 tabs: «Настройки запуска», «Зал славы», «Просмотр по студентам».

- [ ] **Step 1: Write the failing test**

`AdminWrappedPage.test.tsx`:
1. Loads and updates campaign config (toggle enabled, period title, teacher note, `includeCasino`, `showDashboardBanner`, `AudienceScopeFields`).
2. Switches to «Зал славы» tab, filters by flow/group, and renders nomination leader cards.
3. Switches to «Просмотр по студентам» tab, selects a student, fetches their report via `wrappedApi.getStudentWrapped(id)`, and opens `WrappedStoryPlayer` in preview mode.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/pages/AdminWrappedPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement `AdminWrappedPage.tsx`**

Follow existing admin page conventions (`PageHeader`, `Card`, `Button`, `Input`, `Modal`, `AudienceScopeFields`, `useToastStore`).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/pages/AdminWrappedPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/AdminWrappedPage.tsx frontend/src/pages/AdminWrappedPage.test.tsx
git commit -m "feat(frontend): add AdminWrappedPage with settings, hall of fame, and student preview"
```

---

### Task 10: Интеграция роутера, сайдбара, баннера на главной и полная проверка

**Files:**
- Modify: `frontend/src/app/router.tsx`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.test.tsx`
- Modify: `frontend/src/pages/ParticipantDashboardPage.tsx`
- Modify: `frontend/src/pages/ParticipantDashboardPage.test.tsx`

- [ ] **Step 1: Add routes in `router.tsx`**

Register lazy routes: `/admin/wrapped` -> `AdminWrappedPage`, `/participant/wrapped` -> `ParticipantWrappedPage`.

- [ ] **Step 2: Add sidebar links in `AppLayout.tsx`**

- Admin (`Оценки и аналитика`): `{ to: "/admin/wrapped", label: "Итоги семестра", icon: Sparkles }`.
- Participant: show `{ to: "/participant/wrapped", label: "Итоги семестра", icon: Sparkles }` only when `useWrappedStatus().status?.available === true`.

- [ ] **Step 3: Add Wrapped banner in `ParticipantDashboardPage.tsx`**

Show a compact, vivid gradient CTA banner linking to `/participant/wrapped` when `status?.available && status?.showBanner`. Do not modify any unrelated What-If calculator code present in the file.

- [ ] **Step 4: Update `AppLayout.test.tsx` and `ParticipantDashboardPage.test.tsx`**

- Update admin nav link count in `AppLayout.test.tsx` from `18` to `19` and verify the student Wrapped link appears only when `wrappedApi.getStatus()` resolves `{ available: true }`.
- Add test in `ParticipantDashboardPage.test.tsx` verifying the Wrapped banner renders when `available && showBanner` and stays hidden otherwise.

- [ ] **Step 5: Run full verification suite**

Run:
- `cd frontend && npm test && npm run build`
- `cd backend && ./gradlew test --tests 'com.arcx.ctfplatform.wrapped.**'`
- `cd telegram && node --test test/chat.test.js`
Expected: all PASS, build exits 0.

- [ ] **Step 6: Commit only Task 10 files (do NOT commit unrelated working-tree changes)**

```bash
git add frontend/src/app/router.tsx frontend/src/widgets/AppLayout/AppLayout.tsx frontend/src/widgets/AppLayout/AppLayout.test.tsx frontend/src/pages/ParticipantDashboardPage.tsx frontend/src/pages/ParticipantDashboardPage.test.tsx
git commit -m "feat(frontend): wire CTF Wrapped routes, nav links, and dashboard banner"
```
