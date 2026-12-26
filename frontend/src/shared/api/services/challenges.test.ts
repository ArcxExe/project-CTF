import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { challengesApi } from "./challenges";

vi.mock("@/shared/api/client", () => ({
  apiRequest: vi.fn(),
  downloadApiFile: vi.fn(),
}));

describe("challengesApi competition scoping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("includes competitionId in submitFlag body when provided and omits it when absent", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      challengeId: "t1",
      correct: true,
      message: "ok",
      pointsAdded: 100,
    });

    await challengesApi.submitFlag("t1", "CTF{x}", "comp-test");
    expect(apiRequest).toHaveBeenNthCalledWith(1, "/api/challenges/t1/submit", {
      method: "POST",
      body: JSON.stringify({ flag: "CTF{x}", competitionId: "comp-test" }),
    });

    await challengesApi.submitFlag("t1", "CTF{x}");
    expect(apiRequest).toHaveBeenNthCalledWith(2, "/api/challenges/t1/submit", {
      method: "POST",
      body: JSON.stringify({ flag: "CTF{x}" }),
    });

    await challengesApi.submitFlag("t1", "CTF{x}", "   ");
    expect(apiRequest).toHaveBeenNthCalledWith(3, "/api/challenges/t1/submit", {
      method: "POST",
      body: JSON.stringify({ flag: "CTF{x}" }),
    });
  });

  it("appends competitionId query param in getById when provided and omits it when absent", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      id: "t1",
      title: "Shared",
      description: "",
      category: "Web",
      difficulty: "easy",
      baseScore: 100,
      createdAt: "2026-12-01T10:00:00Z",
    });

    await challengesApi.getById("t1", "comp-test");
    expect(apiRequest).toHaveBeenNthCalledWith(1, "/api/challenges/t1?competitionId=comp-test");

    await challengesApi.getById("t1");
    expect(apiRequest).toHaveBeenNthCalledWith(2, "/api/challenges/t1");

    await challengesApi.getById("t1", "   ");
    expect(apiRequest).toHaveBeenNthCalledWith(3, "/api/challenges/t1");
  });
});
