import { describe, expect, it } from "vitest";
import type { Challenge } from "@/shared/api/services/challenges";
import { filterAndSortTasks } from "./ctfTasks";

const makeTask = (id: string, title: string, difficulty?: string, points = 100): Challenge => ({
  id,
  title,
  description: `Description ${title}`,
  category: "Web",
  difficulty: difficulty ?? "",
  baseScore: points,
  points,
  createdAt: "2026-12-01T10:00:00Z",
});

describe("filterAndSortTasks difficultyFilter", () => {
  const tasks: Challenge[] = [
    makeTask("1", "Easy EN", "easy", 100),
    makeTask("2", "Easy RU", "лёгкая", 120),
    makeTask("3", "Easy RU alt", "Легкая", 110),
    makeTask("4", "Medium EN", "medium", 200),
    makeTask("5", "Medium RU", "Средняя", 250),
    makeTask("6", "Hard EN", "hard", 400),
    makeTask("7", "Hard RU", "Сложная", 450),
    makeTask("8", "Unknown", "insane", 500),
    makeTask("9", "Missing", undefined, 50),
  ];

  const baseOptions = {
    categoryKey: "",
    searchQuery: "",
    statusFilter: "all" as const,
    sortBy: "default" as const,
    solvedIds: new Set<string>(),
  };

  it("returns all tasks when difficultyFilter is omitted or 'all'", () => {
    expect(filterAndSortTasks(tasks, baseOptions)).toHaveLength(tasks.length);
    expect(filterAndSortTasks(tasks, { ...baseOptions, difficultyFilter: "all" })).toHaveLength(
      tasks.length,
    );
  });

  it("filters normalized easy difficulty (english & russian labels)", () => {
    const result = filterAndSortTasks(tasks, { ...baseOptions, difficultyFilter: "easy" });
    expect(result.map((t) => t.id)).toEqual(["1", "2", "3"]);
  });

  it("filters normalized medium difficulty", () => {
    const result = filterAndSortTasks(tasks, { ...baseOptions, difficultyFilter: "medium" });
    expect(result.map((t) => t.id)).toEqual(["4", "5"]);
  });

  it("filters normalized hard difficulty", () => {
    const result = filterAndSortTasks(tasks, { ...baseOptions, difficultyFilter: "hard" });
    expect(result.map((t) => t.id)).toEqual(["6", "7"]);
  });

  it("combines difficultyFilter with statusFilter and sorting", () => {
    const solvedIds = new Set(["1"]);
    const result = filterAndSortTasks(tasks, {
      ...baseOptions,
      difficultyFilter: "easy",
      statusFilter: "unsolved",
      sortBy: "points-desc",
      solvedIds,
    });
    expect(result.map((t) => t.id)).toEqual(["2", "3"]);
  });
});
