import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { challengesApi } from "@/shared/api/services/challenges";
import { adminCompetitionsApi, competitionsApi } from "@/shared/api/services/competitions";
import { groupsApi } from "@/shared/api/services/groups";
import { studentsApi } from "@/shared/api/services/students";
import {
  SEARCH_INDEX_TTL_MS,
  loadCommandSearchIndex,
  resetCommandSearchIndexCache,
} from "./searchIndex";

const studentFixtures = [
  {
    id: "st-1",
    fullName: "Иванов Иван",
    nickname: "ivanov",
    email: "i@example.com",
    studentCode: "STD-10",
    group: "ИБ-21",
    stream: "2026",
    status: "active" as const,
  },
];

const groupFixtures = [{ id: "gr-1", name: "ИБ-21" }];

const competitionFixtures = [
  {
    id: "comp-1",
    title: "Весенний CTF",
    description: "",
    status: "active" as const,
    startsAt: null,
    endsAt: null,
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    tasks: [],
  },
];

const taskFixtures = [
  {
    id: "task-1",
    title: "SQL Injection",
    description: "",
    category: "web",
    baseScore: 100,
    points: 100,
    createdAt: "2026-01-01T00:00:00Z",
    taskCode: "WEB-1",
    bankId: "GLOBAL",
    pool: "MAIN",
  },
];

describe("loadCommandSearchIndex", () => {
  beforeEach(() => {
    resetCommandSearchIndexCache();
    vi.spyOn(studentsApi, "getAll").mockResolvedValue(studentFixtures);
    vi.spyOn(groupsApi, "getAll").mockResolvedValue(groupFixtures);
    vi.spyOn(adminCompetitionsApi, "getAll").mockResolvedValue(competitionFixtures);
    vi.spyOn(competitionsApi, "getAll").mockResolvedValue(competitionFixtures);
    vi.spyOn(challengesApi, "getAll").mockResolvedValue(taskFixtures);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetCommandSearchIndexCache();
  });

  it("fetches students, groups, admin competitions, and tasks for admin", async () => {
    const snapshot = await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    expect(studentsApi.getAll).toHaveBeenCalledTimes(1);
    expect(groupsApi.getAll).toHaveBeenCalledTimes(1);
    expect(adminCompetitionsApi.getAll).toHaveBeenCalledTimes(1);
    expect(challengesApi.getAll).toHaveBeenCalledTimes(1);
    expect(competitionsApi.getAll).not.toHaveBeenCalled();

    expect(snapshot.errors).toEqual([]);
    expect(snapshot.items.find((i) => i.category === "student")?.to).toBe(
      "/admin/students?search=%D0%98%D0%B2%D0%B0%D0%BD%D0%BE%D0%B2%20%D0%98%D0%B2%D0%B0%D0%BD",
    );
    expect(snapshot.items.find((i) => i.category === "group")?.to).toBe(
      "/admin/groups?search=%D0%98%D0%91-21",
    );
    expect(snapshot.items.find((i) => i.category === "competition")?.to).toBe(
      "/admin/competitions?search=%D0%92%D0%B5%D1%81%D0%B5%D0%BD%D0%BD%D0%B8%D0%B9%20CTF",
    );
    expect(snapshot.items.find((i) => i.category === "task")?.to).toBe(
      "/admin/tasks?search=SQL%20Injection",
    );
  });

  it("fetches only public competitions and challenges for participant (never admin APIs)", async () => {
    const snapshot = await loadCommandSearchIndex(
      { userId: "u1", role: "participant" },
      { now: 1000 },
    );
    expect(competitionsApi.getAll).toHaveBeenCalledWith({ includeTasks: false });
    expect(challengesApi.getAll).toHaveBeenCalledTimes(1);
    expect(studentsApi.getAll).not.toHaveBeenCalled();
    expect(groupsApi.getAll).not.toHaveBeenCalled();
    expect(adminCompetitionsApi.getAll).not.toHaveBeenCalled();

    expect(snapshot.items.some((i) => i.category === "student" || i.category === "group")).toBe(false);
    expect(snapshot.items.find((i) => i.category === "competition")?.to).toBe(
      "/participant/competitions/comp-1",
    );
    expect(snapshot.items.find((i) => i.category === "task")?.to).toBe(
      "/participant/tasks/task-1",
    );
  });

  it("reuses cached snapshot within 60s TTL and refreshes after TTL expires", async () => {
    await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    await loadCommandSearchIndex(
      { userId: "a1", role: "admin" },
      { now: 1000 + SEARCH_INDEX_TTL_MS - 1 },
    );
    expect(studentsApi.getAll).toHaveBeenCalledTimes(1);

    await loadCommandSearchIndex(
      { userId: "a1", role: "admin" },
      { now: 1000 + SEARCH_INDEX_TTL_MS + 1 },
    );
    expect(studentsApi.getAll).toHaveBeenCalledTimes(2);
  });

  it("invalidates cache when userId or role changes", async () => {
    await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    const participantSnapshot = await loadCommandSearchIndex(
      { userId: "u2", role: "participant" },
      { now: 2000 },
    );
    expect(competitionsApi.getAll).toHaveBeenCalledTimes(1);
    expect(participantSnapshot.items.some((i) => i.category === "student")).toBe(false);
  });

  it("preserves successful categories and reports failed category names when one API rejects", async () => {
    vi.mocked(studentsApi.getAll).mockRejectedValueOnce(new Error("boom"));
    const snapshot = await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    expect(snapshot.errors).toEqual(["Студенты"]);
    expect(snapshot.items.some((i) => i.category === "group")).toBe(true);
    expect(snapshot.items.some((i) => i.category === "competition")).toBe(true);
    expect(snapshot.items.some((i) => i.category === "task")).toBe(true);
    expect(snapshot.items.some((i) => i.category === "student")).toBe(false);
  });

  it("does not cache an all-failed snapshot so the next open retries automatically", async () => {
    vi.mocked(studentsApi.getAll).mockRejectedValueOnce(new Error("down"));
    vi.mocked(groupsApi.getAll).mockRejectedValueOnce(new Error("down"));
    vi.mocked(adminCompetitionsApi.getAll).mockRejectedValueOnce(new Error("down"));
    vi.mocked(challengesApi.getAll).mockRejectedValueOnce(new Error("down"));

    const failed = await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    expect(failed.items).toEqual([]);
    expect(failed.errors).toEqual(["Студенты", "Группы", "Соревнования", "Задания"]);

    const recovered = await loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 2000 });
    expect(recovered.errors).toEqual([]);
    expect(recovered.items.length).toBeGreaterThan(0);
    expect(studentsApi.getAll).toHaveBeenCalledTimes(2);
  });

  it("ignores stale request completion when a newer scope already populated cache", async () => {
    let resolveAdminStudents!: (value: typeof studentFixtures) => void;
    vi.mocked(studentsApi.getAll).mockImplementationOnce(
      () => new Promise((resolve) => { resolveAdminStudents = resolve; }),
    );

    const adminPromise = loadCommandSearchIndex({ userId: "a1", role: "admin" }, { now: 1000 });
    await loadCommandSearchIndex({ userId: "u2", role: "participant" }, { now: 1500 });

    resolveAdminStudents(studentFixtures);
    await adminPromise;

    vi.mocked(competitionsApi.getAll).mockClear();
    const cachedParticipant = await loadCommandSearchIndex(
      { userId: "u2", role: "participant" },
      { now: 2000 },
    );
    expect(competitionsApi.getAll).not.toHaveBeenCalled();
    expect(cachedParticipant.items.some((i) => i.category === "student")).toBe(false);
  });
});
