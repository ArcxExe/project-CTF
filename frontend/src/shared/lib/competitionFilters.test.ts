import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMPETITION_FILTERS,
  filterAndSortCompetitions,
  getCompetitionStatusCounts,
  getCompetitionTasksCount,
  getCompetitionWindowCategory,
  hasActiveCompetitionFilters,
  isCompetitionVisibleToGroup,
  isCompetitionVisibleToStream,
  normalizeCompetitionStatus,
  type CompetitionFilterState,
} from "./competitionFilters";
import type { Competition } from "@/shared/types/competition";
import type { Group } from "@/shared/types/education";

const makeGroup = (overrides: Partial<Group> & Pick<Group, "id" | "name">): Group => ({
  ...overrides,
});

const makeCompetition = (
  overrides: Partial<Competition> & Pick<Competition, "id" | "title">,
): Competition => ({
  description: "",
  status: "draft",
  startsAt: null,
  endsAt: null,
  ratingVisible: true,
  promoCodesEnabled: false,
  sumTestPoints: false,
  leaderboardHidden: false,
  hiddenStudentIds: [],
  visibilityScope: "ALL",
  targetFlowIds: [],
  targetFlowNames: [],
  targetGroupIds: [],
  targetGroupNames: [],
  ...overrides,
});

const groups: Group[] = [
  makeGroup({ id: "g1", name: "БИСТ-26-1", streamId: "s1", streamName: "Поток 1" }),
  makeGroup({ id: "g2", name: "БИСТ-26-2", streamId: "s1", streamName: "Поток 1" }),
  makeGroup({ id: "g3", name: "КИБ-26-1", streamId: "s2", streamName: "Поток 2" }),
];

const now = new Date("2026-12-14T12:00:00.000Z");

describe("competitionFilters", () => {
  it("normalizes legacy statuses and counts competitions by status", () => {
    expect(normalizeCompetitionStatus("active")).toBe("active");
    expect(normalizeCompetitionStatus("published")).toBe("active");
    expect(normalizeCompetitionStatus("draft")).toBe("draft");
    expect(normalizeCompetitionStatus("completed")).toBe("completed");
    expect(normalizeCompetitionStatus("archived")).toBe("completed");

    const list: Competition[] = [
      makeCompetition({ id: "c1", title: "A", status: "active" }),
      makeCompetition({ id: "c2", title: "B", status: "published" }),
      makeCompetition({ id: "c3", title: "C", status: "draft" }),
      makeCompetition({ id: "c4", title: "D", status: "completed" }),
      makeCompetition({ id: "c5", title: "E", status: "archived" }),
    ];

    expect(getCompetitionStatusCounts(list)).toEqual({
      all: 5,
      active: 2,
      draft: 1,
      completed: 2,
    });

    const filtered = filterAndSortCompetitions(
      list,
      { ...DEFAULT_COMPETITION_FILTERS, status: "active" },
      groups,
      now,
    );
    expect(filtered.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("evaluates effective group visibility including narrowed flows and ALL", () => {
    const allComp = makeCompetition({ id: "all", title: "Для всех", visibilityScope: "ALL" });
    const stream1Comp = makeCompetition({
      id: "s1-only",
      title: "Поток 1",
      visibilityScope: "TARGETED",
      targetFlowIds: ["s1"],
    });
    const narrowedComp = makeCompetition({
      id: "narrowed",
      title: "Сужено до g1",
      visibilityScope: "TARGETED",
      targetFlowIds: ["s1"],
      targetGroupIds: ["g1"],
    });
    const stream2Comp = makeCompetition({
      id: "s2-only",
      title: "Поток 2",
      visibilityScope: "TARGETED",
      targetFlowIds: ["s2"],
    });

    expect(isCompetitionVisibleToGroup(allComp, "g1", groups)).toBe(true);
    expect(isCompetitionVisibleToGroup(stream1Comp, "g1", groups)).toBe(true);
    expect(isCompetitionVisibleToGroup(stream1Comp, "g2", groups)).toBe(true);
    expect(isCompetitionVisibleToGroup(stream1Comp, "g3", groups)).toBe(false);

    // Narrowed flow: s1 is narrowed because g1 (in s1) is explicitly targeted -> g2 must NOT see it
    expect(isCompetitionVisibleToGroup(narrowedComp, "g1", groups)).toBe(true);
    expect(isCompetitionVisibleToGroup(narrowedComp, "g2", groups)).toBe(false);
    expect(isCompetitionVisibleToGroup(stream2Comp, "g1", groups)).toBe(false);

    // Combining groupId with scope: "TARGETED" hides ALL competitions
    const list = [allComp, stream1Comp, narrowedComp, stream2Comp];
    const targetedForG2 = filterAndSortCompetitions(
      list,
      { ...DEFAULT_COMPETITION_FILTERS, groupId: "g2", scope: "TARGETED" },
      groups,
      now,
    );
    expect(targetedForG2.map((c) => c.id)).toEqual(["s1-only"]);
  });

  it("evaluates stream visibility for ALL, direct flow targets, and child group targets", () => {
    const allComp = makeCompetition({ id: "all", title: "All", visibilityScope: "ALL" });
    const flowComp = makeCompetition({
      id: "flow",
      title: "Flow 1",
      visibilityScope: "TARGETED",
      targetFlowIds: ["s1"],
    });
    const groupInFlowComp = makeCompetition({
      id: "grp",
      title: "Group in Flow 1",
      visibilityScope: "TARGETED",
      targetGroupIds: ["g2"],
    });
    const otherFlowComp = makeCompetition({
      id: "other",
      title: "Flow 2",
      visibilityScope: "TARGETED",
      targetFlowIds: ["s2"],
      targetGroupIds: ["g3"],
    });

    expect(isCompetitionVisibleToStream(allComp, "s1", groups)).toBe(true);
    expect(isCompetitionVisibleToStream(flowComp, "s1", groups)).toBe(true);
    expect(isCompetitionVisibleToStream(groupInFlowComp, "s1", groups)).toBe(true);
    expect(isCompetitionVisibleToStream(otherFlowComp, "s1", groups)).toBe(false);
  });

  it("filters by submission window category", () => {
    const openComp = makeCompetition({
      id: "open",
      title: "Open",
      status: "active",
      startsAt: "2026-12-14T10:00:00.000Z",
      endsAt: "2026-12-14T15:00:00.000Z",
    });
    const notStartedComp = makeCompetition({
      id: "upcoming",
      title: "Upcoming",
      status: "active",
      startsAt: "2026-12-15T10:00:00.000Z",
      endsAt: "2026-12-16T10:00:00.000Z",
    });
    const endedComp = makeCompetition({
      id: "ended",
      title: "Ended",
      status: "active",
      startsAt: "2026-12-10T10:00:00.000Z",
      endsAt: "2026-12-12T10:00:00.000Z",
    });
    const closedComp = makeCompetition({
      id: "closed",
      title: "Closed",
      status: "draft",
      startsAt: "2026-12-14T10:00:00.000Z",
      endsAt: "2026-12-14T15:00:00.000Z",
    });

    expect(getCompetitionWindowCategory(openComp, now)).toBe("open");
    expect(getCompetitionWindowCategory(notStartedComp, now)).toBe("not_started");
    expect(getCompetitionWindowCategory(endedComp, now)).toBe("ended");
    expect(getCompetitionWindowCategory(closedComp, now)).toBe("closed");

    const list = [openComp, notStartedComp, endedComp, closedComp];
    expect(
      filterAndSortCompetitions(
        list,
        { ...DEFAULT_COMPETITION_FILTERS, windowState: "open" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["open"]);
    expect(
      filterAndSortCompetitions(
        list,
        { ...DEFAULT_COMPETITION_FILTERS, windowState: "closed" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["closed"]);
  });

  it("matches search across title, description, targetFlowNames, and targetGroupNames", () => {
    const c1 = makeCompetition({
      id: "c1",
      title: "Осенний CTF",
      description: "Базовые задания по Linux",
    });
    const c2 = makeCompetition({
      id: "c2",
      title: "Рубежный контроль",
      visibilityScope: "TARGETED",
      targetGroupNames: ["БИСТ-26-1"],
      targetFlowNames: ["Поток 1"],
    });

    expect(
      filterAndSortCompetitions(
        [c1, c2],
        { ...DEFAULT_COMPETITION_FILTERS, search: "linux" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c1"]);

    expect(
      filterAndSortCompetitions(
        [c1, c2],
        { ...DEFAULT_COMPETITION_FILTERS, search: "бист-26-1" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c2"]);
  });

  it("sorts by all sort keys with null/invalid dates last and without mutating input", () => {
    const cEarly = makeCompetition({
      id: "c-early",
      title: "Бета",
      status: "draft",
      startsAt: "2026-12-01T10:00:00.000Z",
      endsAt: "2026-12-20T10:00:00.000Z",
      createdAt: "2026-11-01T10:00:00.000Z",
      tasksCount: 5,
    });
    const cLate = makeCompetition({
      id: "c-late",
      title: "Альфа",
      status: "active",
      startsAt: "2026-12-10T10:00:00.000Z",
      endsAt: "2026-12-15T10:00:00.000Z",
      createdAt: "2026-11-10T10:00:00.000Z",
      tasksCount: 2,
    });
    const cNoDates = makeCompetition({
      id: "c-nodate",
      title: "Якорь",
      status: "completed",
      startsAt: null,
      endsAt: null,
      createdAt: undefined,
      taskIds: ["t1", "t2", "t3", "t4", "t5", "t6"],
    });
    const cInvalidDate = makeCompetition({
      id: "c-invalid",
      title: "Гамма",
      status: "active",
      startsAt: "not-a-date",
      endsAt: "not-a-date",
      createdAt: "2026-11-05T10:00:00.000Z",
      tasksCount: 0,
    });

    const original = [cNoDates, cEarly, cInvalidDate, cLate];
    const snapshotIds = original.map((c) => c.id);

    expect(getCompetitionTasksCount(cNoDates)).toBe(6);

    // status_active_first: active (cLate with date > cInvalidDate without start), then draft, then completed
    expect(
      filterAndSortCompetitions(original, DEFAULT_COMPETITION_FILTERS, groups, now).map(
        (c) => c.id,
      ),
    ).toEqual(["c-late", "c-invalid", "c-early", "c-nodate"]);

    // Input array was not mutated
    expect(original.map((c) => c.id)).toEqual(snapshotIds);

    // start_desc: null/invalid last
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "start_desc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-late", "c-early", "c-invalid", "c-nodate"]);

    // start_asc: null/invalid last
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "start_asc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-early", "c-late", "c-invalid", "c-nodate"]);

    // end_asc: null/invalid last
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "end_asc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-late", "c-early", "c-invalid", "c-nodate"]);

    // created_desc: null/undefined last
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "created_desc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-late", "c-invalid", "c-early", "c-nodate"]);

    // title_asc
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "title_asc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-late", "c-early", "c-invalid", "c-nodate"]);

    // tasks_desc
    expect(
      filterAndSortCompetitions(
        original,
        { ...DEFAULT_COMPETITION_FILTERS, sortBy: "tasks_desc" },
        groups,
        now,
      ).map((c) => c.id),
    ).toEqual(["c-nodate", "c-early", "c-late", "c-invalid"]);
  });

  it("detects active filters accurately", () => {
    expect(hasActiveCompetitionFilters(DEFAULT_COMPETITION_FILTERS)).toBe(false);
    expect(
      hasActiveCompetitionFilters({ ...DEFAULT_COMPETITION_FILTERS, search: "   " }),
    ).toBe(false);

    const cases: Partial<CompetitionFilterState>[] = [
      { status: "draft" },
      { scope: "TARGETED" },
      { streamId: "s1" },
      { groupId: "g1" },
      { windowState: "open" },
      { search: "ctf" },
      { sortBy: "title_asc" },
    ];
    for (const patch of cases) {
      expect(hasActiveCompetitionFilters({ ...DEFAULT_COMPETITION_FILTERS, ...patch })).toBe(true);
    }
  });
});
