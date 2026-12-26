import { describe, expect, it } from "vitest";
import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";
import {
  ALL_COMPETITIONS_FILTER,
  DEFAULT_ATTEMPT_HISTORY_CONTROLS,
  NO_COMPETITION_FILTER,
  NO_COMPETITION_LABEL,
  buildAttemptCompetitionOptions,
  computeAttemptHistorySummary,
  filterAndSortAttemptHistory,
  getAttemptCompetitionLabel,
  hasActiveAttemptHistoryControls,
} from "./attemptHistory";

const makeEntry = (overrides: Partial<AttemptHistoryEntry>): AttemptHistoryEntry => ({
  attemptId: "a-default",
  challengeId: "t-1",
  challengeTitle: "Задание 1",
  correct: true,
  earnedPoints: 10,
  submittedAt: "2026-12-26T12:00:00Z",
  competitionId: "c-spring",
  competitionTitle: "CTF Весна",
  testCompetition: false,
  ...overrides,
});

describe("attemptHistory helpers", () => {
  describe("getAttemptCompetitionLabel", () => {
    it("returns competitionTitle when present and falls back to Без соревнования otherwise", () => {
      expect(getAttemptCompetitionLabel(makeEntry({ competitionTitle: "CTF Осень" }))).toBe(
        "CTF Осень",
      );
      expect(
        getAttemptCompetitionLabel(makeEntry({ competitionId: "deleted-id", competitionTitle: null })),
      ).toBe(NO_COMPETITION_LABEL);
      expect(
        getAttemptCompetitionLabel(makeEntry({ competitionId: "blank-id", competitionTitle: "   " })),
      ).toBe(NO_COMPETITION_LABEL);
      expect(
        getAttemptCompetitionLabel(makeEntry({ competitionId: null, competitionTitle: null })),
      ).toBe(NO_COMPETITION_LABEL);
    });
  });

  describe("buildAttemptCompetitionOptions", () => {
    it("deduplicates, sorts by Russian numeric order, marks test competitions, and appends Без соревнования when needed", () => {
      const entries = [
        makeEntry({ attemptId: "1", competitionId: "c-10", competitionTitle: "CTF 10" }),
        makeEntry({ attemptId: "2", competitionId: "c-2", competitionTitle: "CTF 2", testCompetition: true }),
        makeEntry({ attemptId: "3", competitionId: "c-2", competitionTitle: "CTF 2", testCompetition: true }),
        makeEntry({ attemptId: "4", competitionId: "deleted", competitionTitle: null }),
      ];

      expect(buildAttemptCompetitionOptions(entries)).toEqual([
        { value: "c-2", label: "CTF 2 (тестовое)", title: "CTF 2", testCompetition: true },
        { value: "c-10", label: "CTF 10", title: "CTF 10", testCompetition: false },
        { value: NO_COMPETITION_FILTER, label: "Без соревнования", title: "Без соревнования", testCompetition: false },
      ]);
    });

    it("omits Без соревнования when all attempts have a competition title", () => {
      const entries = [makeEntry({ attemptId: "1", competitionId: "c-1", competitionTitle: "CTF 1" })];
      expect(buildAttemptCompetitionOptions(entries)).toHaveLength(1);
    });
  });

  describe("filterAndSortAttemptHistory", () => {
    const sample = [
      makeEntry({
        attemptId: "old-rated",
        challengeTitle: "Задание 10",
        correct: true,
        earnedPoints: 0,
        submittedAt: "2026-12-26T10:00:00Z",
        competitionId: "c-rated",
        competitionTitle: "CTF Б",
      }),
      makeEntry({
        attemptId: "wrong-latest",
        challengeTitle: "Задание 2",
        correct: false,
        earnedPoints: 0,
        submittedAt: "2026-12-26T13:00:00Z",
        competitionId: "c-test",
        competitionTitle: "CTF А",
        testCompetition: true,
      }),
      makeEntry({
        attemptId: "high-mid",
        challengeTitle: "Задание 1",
        correct: true,
        earnedPoints: 50,
        submittedAt: "2026-12-26T12:00:00Z",
        competitionId: "c-rated",
        competitionTitle: "CTF Б",
      }),
      makeEntry({
        attemptId: "deleted-comp",
        challengeTitle: "Задание 3",
        correct: true,
        earnedPoints: 5,
        submittedAt: "not-a-date",
        competitionId: "c-deleted",
        competitionTitle: null,
      }),
    ];

    it("filters by competitionId including NO_COMPETITION_FILTER for missing/deleted competition titles", () => {
      expect(
        filterAndSortAttemptHistory(sample, {
          ...DEFAULT_ATTEMPT_HISTORY_CONTROLS,
          competition: "c-rated",
        }).map((e) => e.attemptId),
      ).toEqual(["high-mid", "old-rated"]);

      expect(
        filterAndSortAttemptHistory(sample, {
          ...DEFAULT_ATTEMPT_HISTORY_CONTROLS,
          competition: NO_COMPETITION_FILTER,
        }).map((e) => e.attemptId),
      ).toEqual(["deleted-comp"]);
    });

    it("filters by status", () => {
      expect(
        filterAndSortAttemptHistory(sample, {
          ...DEFAULT_ATTEMPT_HISTORY_CONTROLS,
          status: "incorrect",
        }).map((e) => e.attemptId),
      ).toEqual(["wrong-latest"]);

      expect(
        filterAndSortAttemptHistory(sample, {
          ...DEFAULT_ATTEMPT_HISTORY_CONTROLS,
          status: "correct",
        }).map((e) => e.attemptId),
      ).toEqual(["high-mid", "old-rated", "deleted-comp"]);
    });

    it("sorts safely across invalid timestamps and all sort keys including 0-point correct vs incorrect", () => {
      const ids = (sort: typeof DEFAULT_ATTEMPT_HISTORY_CONTROLS.sort) =>
        filterAndSortAttemptHistory(sample, { ...DEFAULT_ATTEMPT_HISTORY_CONTROLS, sort }).map(
          (e) => e.attemptId,
        );

      expect(ids("newest")).toEqual(["wrong-latest", "high-mid", "old-rated", "deleted-comp"]);
      expect(ids("oldest")).toEqual(["deleted-comp", "old-rated", "high-mid", "wrong-latest"]);
      expect(ids("points_desc")).toEqual(["high-mid", "deleted-comp", "old-rated", "wrong-latest"]);
      expect(ids("points_asc")).toEqual(["wrong-latest", "old-rated", "deleted-comp", "high-mid"]);
      expect(ids("correct_first")).toEqual(["high-mid", "old-rated", "deleted-comp", "wrong-latest"]);
      expect(ids("incorrect_first")).toEqual(["wrong-latest", "high-mid", "old-rated", "deleted-comp"]);
      expect(ids("ctf_asc")).toEqual(["deleted-comp", "wrong-latest", "high-mid", "old-rated"]);
      expect(ids("task_asc")).toEqual(["high-mid", "wrong-latest", "deleted-comp", "old-rated"]);
    });

    it("breaks ties in points_desc by submittedAt DESC", () => {
      const tied = [
        makeEntry({ attemptId: "t-old", earnedPoints: 10, submittedAt: "2026-12-26T10:00:00Z" }),
        makeEntry({ attemptId: "t-new", earnedPoints: 10, submittedAt: "2026-12-26T12:00:00Z" }),
      ];
      expect(
        filterAndSortAttemptHistory(tied, {
          ...DEFAULT_ATTEMPT_HISTORY_CONTROLS,
          sort: "points_desc",
        }).map((e) => e.attemptId),
      ).toEqual(["t-new", "t-old"]);
    });
  });

  describe("computeAttemptHistorySummary", () => {
    const mixed = [
      makeEntry({ attemptId: "r1", competitionId: "c-r", competitionTitle: "Rated", testCompetition: false, correct: true, earnedPoints: 7 }),
      makeEntry({ attemptId: "r2", competitionId: "c-r", competitionTitle: "Rated", testCompetition: false, correct: false, earnedPoints: 0 }),
      makeEntry({ attemptId: "t1", competitionId: "c-t", competitionTitle: "Test", testCompetition: true, correct: true, earnedPoints: 4 }),
    ];

    it("sums only rated points and flags ratedOnly when ALL is selected with mixed test attempts", () => {
      expect(computeAttemptHistorySummary(mixed, ALL_COMPETITIONS_FILTER)).toEqual({
        total: 3,
        correct: 2,
        incorrect: 1,
        points: 7,
        ratedOnly: true,
        hasMixedTestAttempts: true,
      });
    });

    it("sums only rated points (0) and flags ratedOnly when ALL has only test attempts", () => {
      const testOnly = mixed.filter((e) => e.testCompetition);
      expect(computeAttemptHistorySummary(testOnly, ALL_COMPETITIONS_FILTER)).toEqual({
        total: 1,
        correct: 1,
        incorrect: 0,
        points: 0,
        ratedOnly: true,
        hasMixedTestAttempts: false,
      });
    });

    it("does not flag ratedOnly when no test attempts exist", () => {
      const ratedOnly = mixed.filter((e) => !e.testCompetition);
      expect(computeAttemptHistorySummary(ratedOnly, ALL_COMPETITIONS_FILTER)).toEqual({
        total: 2,
        correct: 1,
        incorrect: 1,
        points: 7,
        ratedOnly: false,
        hasMixedTestAttempts: false,
      });
    });

    it("sums test CTF points without ratedOnly when the test CTF is explicitly selected", () => {
      expect(computeAttemptHistorySummary(mixed, "c-t")).toEqual({
        total: 1,
        correct: 1,
        incorrect: 0,
        points: 4,
        ratedOnly: false,
        hasMixedTestAttempts: false,
      });
    });

    it("sums rated CTF points without ratedOnly when the rated CTF is explicitly selected", () => {
      expect(computeAttemptHistorySummary(mixed, "c-r")).toEqual({
        total: 2,
        correct: 1,
        incorrect: 1,
        points: 7,
        ratedOnly: false,
        hasMixedTestAttempts: false,
      });
    });
  });

  describe("hasActiveAttemptHistoryControls", () => {
    it("returns false for defaults and true when any control changes", () => {
      expect(hasActiveAttemptHistoryControls(DEFAULT_ATTEMPT_HISTORY_CONTROLS)).toBe(false);
      expect(hasActiveAttemptHistoryControls({ ...DEFAULT_ATTEMPT_HISTORY_CONTROLS, competition: "c-1" })).toBe(true);
      expect(hasActiveAttemptHistoryControls({ ...DEFAULT_ATTEMPT_HISTORY_CONTROLS, status: "correct" })).toBe(true);
      expect(hasActiveAttemptHistoryControls({ ...DEFAULT_ATTEMPT_HISTORY_CONTROLS, sort: "oldest" })).toBe(true);
    });
  });
});
