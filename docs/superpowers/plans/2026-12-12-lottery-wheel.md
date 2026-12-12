# Lottery Wheel («Додеп») Implementation Plan

**Goal:** Implement a configurable lottery wheel («Додеп») on branch `feat/lottery-wheel` — admin configuration + spin log (`/admin/lottery`) and student wheel + betting + reward application (`/participant/lottery`) integrated with CTF, Lab (ЛР 1–8), KT (КТ 1–4), and Exam Grade (`examScore`) scoring.

**Architecture:** Dedicated backend module `com.arcx.ctfplatform.lottery` + Flyway migration `V37__create_lottery_tables.sql`, direct transactional integration into `ScoreAdjustment`, `StudentLab`/`LabScoreService`, `Student.kt1..kt4`, `Student.examScore`, `AuditService`, `LeaderboardService`, and `AcademicResetService`. Custom SVG wheel component on React/TypeScript frontend.

## Tasks
1. **Docs & Branch:** Create `feat/lottery-wheel` branch, save design spec and plan.
2. **Database Migration:** Add `V37__create_lottery_tables.sql` (`lottery_config`, `lottery_rewards`, `lottery_spins` + partial unique index + starter seed).
3. **Backend Domain & Persistence:** Add entities, enums, repositories, and DTOs under `com.arcx.ctfplatform.lottery`.
4. **Backend Service, Scheduler, Controllers & Reset:** Implement `LotteryService`, `LotteryScheduler`, `AdminLotteryController`, `LotteryController`, and `AcademicResetService` integration.
5. **Backend Tests:** Add `LotteryServiceTest`, `LotteryControllerTest`, and `AcademicResetServiceTest` coverage; run `./gradlew test`.
6. **Frontend Types, API & Wheel:** Add `shared/types/lottery.ts`, `shared/api/services/lottery.ts`, and `features/lottery/ui/LotteryWheel.tsx`.
7. **Frontend Pages & Navigation:** Add `AdminLotteryPage.tsx`, `ParticipantLotteryPage.tsx`, and wire `AppLayout.tsx` + `router.tsx`.
8. **Frontend Tests & Verification:** Update `AppLayout.test.tsx`, add `AdminLotteryPage.test.tsx` and `ParticipantLotteryPage.test.tsx`, run `npm test` and `npm run build`.
