import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";

export const ALL_COMPETITIONS_FILTER = "__all__";
export const NO_COMPETITION_FILTER = "__none__";
export const NO_COMPETITION_LABEL = "Без соревнования";

export type AttemptHistoryStatusFilter = "all" | "correct" | "incorrect";

export type AttemptHistorySortKey =
  | "newest"
  | "oldest"
  | "points_desc"
  | "points_asc"
  | "correct_first"
  | "incorrect_first"
  | "ctf_asc"
  | "task_asc";

export interface AttemptHistoryControls {
  competition: string;
  status: AttemptHistoryStatusFilter;
  sort: AttemptHistorySortKey;
}

export const DEFAULT_ATTEMPT_HISTORY_CONTROLS: AttemptHistoryControls = {
  competition: ALL_COMPETITIONS_FILTER,
  status: "all",
  sort: "newest",
};

export interface AttemptHistoryCompetitionOption {
  value: string;
  label: string;
  title: string;
  testCompetition: boolean;
}

export interface AttemptHistorySummary {
  total: number;
  correct: number;
  incorrect: number;
  points: number;
  ratedOnly: boolean;
  hasMixedTestAttempts: boolean;
}

export const ATTEMPT_HISTORY_SORT_OPTIONS: ReadonlyArray<{
  value: AttemptHistorySortKey;
  label: string;
}> = [
  { value: "newest", label: "Сначала новые" },
  { value: "oldest", label: "Сначала старые" },
  { value: "points_desc", label: "Баллы ↓" },
  { value: "points_asc", label: "Баллы ↑" },
  { value: "correct_first", label: "Сначала верные" },
  { value: "incorrect_first", label: "Сначала неверные" },
  { value: "ctf_asc", label: "По CTF (А–Я)" },
  { value: "task_asc", label: "По заданию (А–Я)" },
];

const hasCompetitionTitle = (entry: AttemptHistoryEntry): boolean =>
  Boolean(entry.competitionId && entry.competitionTitle?.trim());

const parseTimestamp = (value: string): number => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getPointsSortKey = (entry: AttemptHistoryEntry): number =>
  entry.correct ? entry.earnedPoints : -1;

export const getAttemptCompetitionLabel = (entry: AttemptHistoryEntry): string =>
  hasCompetitionTitle(entry) ? entry.competitionTitle!.trim() : NO_COMPETITION_LABEL;

export const buildAttemptCompetitionOptions = (
  entries: AttemptHistoryEntry[],
): AttemptHistoryCompetitionOption[] => {
  const competitions = new Map<string, AttemptHistoryCompetitionOption>();
  let hasWithoutCompetition = false;

  for (const entry of entries) {
    if (!hasCompetitionTitle(entry)) {
      hasWithoutCompetition = true;
      continue;
    }
    const id = entry.competitionId!;
    if (!competitions.has(id)) {
      const title = entry.competitionTitle!.trim();
      const testCompetition = Boolean(entry.testCompetition);
      competitions.set(id, {
        value: id,
        title,
        label: testCompetition ? `${title} (тестовое)` : title,
        testCompetition,
      });
    }
  }

  const sorted = [...competitions.values()].sort((a, b) =>
    a.title.localeCompare(b.title, "ru", { numeric: true }),
  );

  if (hasWithoutCompetition) {
    sorted.push({
      value: NO_COMPETITION_FILTER,
      title: NO_COMPETITION_LABEL,
      label: NO_COMPETITION_LABEL,
      testCompetition: false,
    });
  }

  return sorted;
};

export const filterAttemptsByCompetition = (
  entries: AttemptHistoryEntry[],
  competition: string,
): AttemptHistoryEntry[] => {
  if (competition === ALL_COMPETITIONS_FILTER) {
    return entries;
  }
  if (competition === NO_COMPETITION_FILTER) {
    return entries.filter((entry) => !hasCompetitionTitle(entry));
  }
  return entries.filter(
    (entry) => hasCompetitionTitle(entry) && entry.competitionId === competition,
  );
};

export const filterAndSortAttemptHistory = (
  entries: AttemptHistoryEntry[],
  controls: AttemptHistoryControls,
): AttemptHistoryEntry[] => {
  const filteredByCompetition = filterAttemptsByCompetition(entries, controls.competition);
  const filtered = filteredByCompetition.filter((entry) => {
    if (controls.status === "correct") return entry.correct;
    if (controls.status === "incorrect") return !entry.correct;
    return true;
  });

  return [...filtered].sort((a, b) => {
    const timeA = parseTimestamp(a.submittedAt);
    const timeB = parseTimestamp(b.submittedAt);

    switch (controls.sort) {
      case "oldest":
        return timeA - timeB;
      case "points_desc":
        return getPointsSortKey(b) - getPointsSortKey(a) || timeB - timeA;
      case "points_asc":
        return getPointsSortKey(a) - getPointsSortKey(b) || timeB - timeA;
      case "correct_first":
        return Number(b.correct) - Number(a.correct) || timeB - timeA;
      case "incorrect_first":
        return Number(a.correct) - Number(b.correct) || timeB - timeA;
      case "ctf_asc":
        return (
          getAttemptCompetitionLabel(a).localeCompare(getAttemptCompetitionLabel(b), "ru", {
            numeric: true,
          }) || timeB - timeA
        );
      case "task_asc":
        return (
          a.challengeTitle.localeCompare(b.challengeTitle, "ru", { numeric: true }) ||
          timeB - timeA
        );
      case "newest":
      default:
        return timeB - timeA;
    }
  });
};

export const computeAttemptHistorySummary = (
  entries: AttemptHistoryEntry[],
  competition: string,
): AttemptHistorySummary => {
  const slice = filterAttemptsByCompetition(entries, competition);
  const correct = slice.filter((entry) => entry.correct).length;
  const incorrect = slice.length - correct;
  const hasTest = slice.some((entry) => Boolean(entry.testCompetition));
  const hasRated = slice.some((entry) => !entry.testCompetition);
  const hasMixedTestAttempts =
    competition === ALL_COMPETITIONS_FILTER && hasTest && hasRated;
  const ratedOnly = competition === ALL_COMPETITIONS_FILTER && hasTest;

  const points = slice.reduce((acc, entry) => {
    if (!entry.correct) return acc;
    if (ratedOnly && entry.testCompetition) return acc;
    return acc + entry.earnedPoints;
  }, 0);

  return {
    total: slice.length,
    correct,
    incorrect,
    points,
    ratedOnly,
    hasMixedTestAttempts,
  };
};

export const hasActiveAttemptHistoryControls = (
  controls: AttemptHistoryControls,
): boolean =>
  controls.competition !== DEFAULT_ATTEMPT_HISTORY_CONTROLS.competition ||
  controls.status !== DEFAULT_ATTEMPT_HISTORY_CONTROLS.status ||
  controls.sort !== DEFAULT_ATTEMPT_HISTORY_CONTROLS.sort;
