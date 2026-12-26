import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { adminCompetitionsApi, competitionsApi, toBackendPayload, toCompetition } from "./competitions";

vi.mock("@/shared/api/client", () => ({
  apiRequest: vi.fn(),
}));

describe("competitions API service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("derives taskIds and tasksCount from summary and full payloads", () => {
    const summary = toCompetition({
      id: "c-1",
      title: "Summary CTF",
      description: null,
      startDate: null,
      endDate: null,
      status: "ACTIVE",
      createdAt: null,
      sumTestPoints: false,
      leaderboardHidden: false,
      hiddenStudentIds: [],
      tasks: [],
      taskIds: ["t-1", "t-2"],
      tasksCount: 2,
    });
    expect(summary.tasks).toEqual([]);
    expect(summary.taskIds).toEqual(["t-1", "t-2"]);
    expect(summary.tasksCount).toBe(2);

    const full = toCompetition({
      id: "c-2",
      title: "Full CTF",
      description: "Desc",
      startDate: null,
      endDate: null,
      status: "DRAFT",
      createdAt: null,
      sumTestPoints: false,
      leaderboardHidden: false,
      hiddenStudentIds: [],
      tasks: [
        {
          id: "t-3",
          title: "Task 3",
          description: "",
          category: "WEB",
          difficulty: "easy",
          baseScore: 100,
          createdAt: "2026-01-01T00:00:00Z",
          isFirstBloodOnly: false,
          maxScore: 100,
          taskType: "FLAG",
          attachments: [],
        },
      ],
    });
    expect(full.taskIds).toEqual(["t-3"]);
    expect(full.tasksCount).toBe(1);
  });

  it("deduplicates concurrent adminCompetitionsApi.getAll() calls and passes includeTasks=false for public summary", async () => {
    let resolvePending: (val: unknown[]) => void = () => {};
    vi.mocked(apiRequest).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    const p1 = adminCompetitionsApi.getAll();
    const p2 = adminCompetitionsApi.getAll();
    expect(vi.mocked(apiRequest)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiRequest)).toHaveBeenCalledWith("/api/admin/competitions");

    resolvePending([]);
    await Promise.all([p1, p2]);

    vi.mocked(apiRequest).mockResolvedValueOnce([]);
    await competitionsApi.getAll({ includeTasks: false });
    expect(vi.mocked(apiRequest)).toHaveBeenLastCalledWith("/api/competitions?includeTasks=false");
  });

  it("maps visibilityScope, targetFlowIds, and targetGroupIds to and from backend", () => {
    const mapped = toCompetition({
      id: "c-scoped",
      title: "Scoped CTF",
      description: null,
      startDate: null,
      endDate: null,
      status: "ACTIVE",
      createdAt: null,
      sumTestPoints: false,
      leaderboardHidden: false,
      hiddenStudentIds: [],
      tasks: [],
      visibilityScope: "TARGETED",
      targetFlowIds: ["f-1"],
      targetFlowNames: ["Поток 1"],
      targetGroupIds: ["g-1", "g-2"],
      targetGroupNames: ["ГР-1", "ГР-2"],
    });
    expect(mapped.visibilityScope).toBe("TARGETED");
    expect(mapped.targetFlowIds).toEqual(["f-1"]);
    expect(mapped.targetGroupIds).toEqual(["g-1", "g-2"]);
    expect(mapped.targetGroupNames).toEqual(["ГР-1", "ГР-2"]);

    const backendPayload = toBackendPayload({
      title: "Scoped CTF",
      status: "active",
      sumTestPoints: false,
      leaderboardHidden: false,
      hiddenStudentIds: [],
      visibilityScope: "TARGETED",
      targetFlowIds: ["f-1"],
      targetGroupIds: ["g-1", "g-2"],
    });
    expect(backendPayload.visibilityScope).toBe("TARGETED");
    expect(backendPayload.targetFlowIds).toEqual(["f-1"]);
    expect(backendPayload.targetGroupIds).toEqual(["g-1", "g-2"]);
  });

  it("maps testMode flag to and from backend", () => {
    const mapped = toCompetition({
      id: "c-test",
      title: "Test CTF",
      description: null,
      startDate: null,
      endDate: null,
      status: "ACTIVE",
      createdAt: null,
      sumTestPoints: false,
      leaderboardHidden: false,
      testMode: true,
      hiddenStudentIds: [],
      tasks: [],
    });
    expect(mapped.testMode).toBe(true);

    const payload = toBackendPayload({
      title: "Test CTF",
      status: "active",
      sumTestPoints: false,
      leaderboardHidden: false,
      testMode: true,
      hiddenStudentIds: [],
    });
    expect(payload.testMode).toBe(true);
  });

  it("maps accessLocked and requiredTests from backend response", () => {
    const mapped = toCompetition({
      id: "c-gated",
      title: "Gated CTF",
      description: null,
      startDate: null,
      endDate: null,
      status: "ACTIVE",
      createdAt: null,
      sumTestPoints: false,
      leaderboardHidden: false,
      accessLocked: true,
      requiredTests: [
        {
          testId: "t-1",
          title: "Entry Test",
          passingScore: 50,
          bestScore: 35.5,
          attemptStatus: "COMPLETED",
          passed: false,
        },
      ],
      hiddenStudentIds: [],
      tasks: [],
      tasksCount: 4,
    });
    expect(mapped.accessLocked).toBe(true);
    expect(mapped.tasksCount).toBe(4);
    expect(mapped.requiredTests).toEqual([
      {
        testId: "t-1",
        title: "Entry Test",
        passingScore: 50,
        bestScore: 35.5,
        attemptStatus: "COMPLETED",
        passed: false,
      },
    ]);
  });
});
