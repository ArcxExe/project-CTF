import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { attemptsApi } from "./attempts";

vi.mock("@/shared/api/client", () => ({
  apiRequest: vi.fn(),
}));

describe("attemptsApi.getHistory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps competitionTitle, trimming valid strings and normalizing missing or blank values to null", async () => {
    vi.mocked(apiRequest).mockResolvedValue([
      {
        attemptId: "a-1",
        challengeId: "t-1",
        challengeTitle: "Задание 1",
        correct: true,
        earnedPoints: 3,
        submittedAt: "2026-12-26T11:20:00Z",
        competitionId: "c-1",
        competitionTitle: "  CTF Весна 2026  ",
        testCompetition: false,
      },
      {
        attemptId: "a-2",
        challengeId: "t-2",
        challengeTitle: "Задание 2",
        correct: false,
        earnedPoints: 0,
        submittedAt: "2026-12-26T11:15:00Z",
        competitionId: "c-2",
        competitionTitle: "   ",
        testCompetition: true,
      },
      {
        attemptId: "a-3",
        taskId: "t-3",
        taskTitle: "Задание 3",
        isCorrect: true,
        scoreAwarded: 5,
        submittedAt: "2026-12-26T11:10:00Z",
        competitionId: null,
      },
    ]);

    const result = await attemptsApi.getHistory();

    expect(apiRequest).toHaveBeenCalledWith("/api/attempts/history");
    expect(result).toEqual([
      {
        attemptId: "a-1",
        challengeId: "t-1",
        taskId: "t-1",
        challengeTitle: "Задание 1",
        correct: true,
        isCorrect: true,
        earnedPoints: 3,
        submittedAt: "2026-12-26T11:20:00Z",
        competitionId: "c-1",
        competitionTitle: "CTF Весна 2026",
        testCompetition: false,
      },
      {
        attemptId: "a-2",
        challengeId: "t-2",
        taskId: "t-2",
        challengeTitle: "Задание 2",
        correct: false,
        isCorrect: false,
        earnedPoints: 0,
        submittedAt: "2026-12-26T11:15:00Z",
        competitionId: "c-2",
        competitionTitle: null,
        testCompetition: true,
      },
      {
        attemptId: "a-3",
        challengeId: "t-3",
        taskId: "t-3",
        challengeTitle: "Задание 3",
        correct: true,
        isCorrect: true,
        earnedPoints: 5,
        submittedAt: "2026-12-26T11:10:00Z",
        competitionId: null,
        competitionTitle: null,
        testCompetition: false,
      },
    ]);
  });
});
