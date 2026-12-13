import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectSseStream } from "@/shared/api/client";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import { scoreAdjustmentsApi } from "@/shared/api/services/scoreAdjustments";
import { studentsApi } from "@/shared/api/services/students";
import type { Student } from "@/shared/types/education";
import { AdminRatingPage } from "./AdminPages";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/features/gradebook/GradebookView", () => ({
  GradebookView: () => <div data-testid="gradebook-stub">Gradebook</div>,
}));

vi.mock("@/shared/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/client")>();
  return {
    ...actual,
    connectSseStream: vi.fn(),
  };
});

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/competitions", () => ({
  adminCompetitionsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/scoreAdjustments", () => ({
  scoreAdjustmentsApi: {
    getAll: vi.fn(),
    createAdjustment: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/leaderboard", () => ({
  leaderboardApi: {
    getAll: vi.fn(),
  },
}));

const makeStudent = (overrides: Partial<Student>): Student => ({
  id: "s-1",
  fullName: "Иванов Иван Иванович",
  nickname: "ivan_nick",
  email: "ivan@example.com",
  group: "БИСТ-22-1",
  stream: "Поток 1",
  status: "active",
  ...overrides,
});

describe("AdminRatingPage", () => {
  let capturedSseOptions: Parameters<typeof connectSseStream>[1] | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedSseOptions = undefined;

    vi.mocked(connectSseStream).mockImplementation((_path, options) => {
      capturedSseOptions = options;
      return vi.fn();
    });

    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([]);
    vi.mocked(scoreAdjustmentsApi.getAll).mockResolvedValue([]);
    vi.mocked(studentsApi.getAll).mockResolvedValue([
      makeStudent({
        id: "student-1",
        fullName: "Иванов Иван Иванович",
        nickname: "ivan_nick",
      }),
      makeStudent({
        id: "student-2",
        fullName: "Студент",
        nickname: "placeholder_nick",
      }),
    ]);
  });

  it("displays student fullName instead of nickname in CTF rating table on SSE INIT", async () => {
    const user = userEvent.setup();
    render(<AdminRatingPage />);

    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));

    await waitFor(() => {
      expect(studentsApi.getAll).toHaveBeenCalled();
      expect(capturedSseOptions).toBeDefined();
    });

    act(() => {
      capturedSseOptions?.events?.INIT?.(
        new MessageEvent("INIT", {
          data: JSON.stringify([
            {
              studentId: "student-1",
              username: "ivan_nick",
              groupName: "БИСТ-22-1",
              ctfScore: 100,
              solvedCount: 4,
              lPercent: 80,
              kPercent: 75,
              cPercent: 100,
              sScore: 85,
              isEligible: true,
              recommendedGrade: 5,
            },
          ]),
        }),
      );
    });

    const tables = await screen.findAllByRole("table");
    const ctfTable = tables[0];
    expect(within(ctfTable).getByText("Иванов Иван Иванович")).toBeInTheDocument();
    expect(within(ctfTable).queryByText("ivan_nick")).not.toBeInTheDocument();
  });

  it("displays fullName on REST fallback and falls back to username when fullName is placeholder or missing", async () => {
    const user = userEvent.setup();
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([
      {
        studentId: "student-1",
        place: 1,
        participant: "ivan_nick",
        group: "БИСТ-22-1",
        score: 120,
        solved: 5,
        lPercent: 90,
        kPercent: 85,
        cPercent: 100,
        sScore: 91,
        isEligible: true,
        recommendedGrade: 5,
      },
      {
        studentId: "student-2",
        place: 2,
        participant: "placeholder_nick",
        group: "БИСТ-22-1",
        score: 50,
        solved: 2,
        lPercent: 60,
        kPercent: 50,
        cPercent: 50,
        sScore: 54,
        isEligible: false,
        recommendedGrade: null,
      },
      {
        studentId: "unknown-student",
        place: 3,
        participant: "unmapped_nick",
        group: "Без группы",
        score: 10,
        solved: 1,
        lPercent: 0,
        kPercent: 0,
        cPercent: 25,
        sScore: 6.25,
        isEligible: false,
        recommendedGrade: null,
      },
    ]);

    render(<AdminRatingPage />);

    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));

    await waitFor(() => {
      expect(studentsApi.getAll).toHaveBeenCalled();
      expect(capturedSseOptions?.onFallback).toBeDefined();
    });

    act(() => {
      capturedSseOptions?.onFallback?.();
    });

    const tables = await screen.findAllByRole("table");
    const ctfTable = tables[0];

    await waitFor(() => {
      expect(within(ctfTable).getByText("Иванов Иван Иванович")).toBeInTheDocument();
    });

    expect(within(ctfTable).queryByText("ivan_nick")).not.toBeInTheDocument();
    expect(within(ctfTable).getByText("placeholder_nick")).toBeInTheDocument();
    expect(within(ctfTable).getByText("unmapped_nick")).toBeInTheDocument();
  });

  it("hides CTF (C, %) column and switches SSE competitionId when selecting a competition", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([
      {
        id: "comp-1",
        title: "CTF Группы 1+2",
        description: "",
        status: "active",
        startsAt: null,
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: false,
        sumTestPoints: false,
        leaderboardHidden: false,
        hiddenStudentIds: [],
        visibilityScope: "TARGETED",
        targetGroupNames: ["БИСТ-22-1", "БИСТ-22-2"],
      },
      {
        id: "comp-2",
        title: "Прошедший CTF",
        description: "",
        status: "completed",
        startsAt: null,
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: false,
        sumTestPoints: false,
        leaderboardHidden: false,
        hiddenStudentIds: [],
        visibilityScope: "ALL",
      },
    ]);

    render(<AdminRatingPage />);

    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));

    await waitFor(() => {
      expect(connectSseStream).toHaveBeenCalledWith(
        "/api/leaderboard/live?competitionId=comp-1",
        expect.anything(),
      );
    });

    act(() => {
      capturedSseOptions?.events?.INIT?.(
        new MessageEvent("INIT", {
          data: JSON.stringify([
            {
              studentId: "student-1",
              username: "ivan_nick",
              groupName: "БИСТ-22-1",
              ctfScore: 100,
              solvedCount: 4,
              lPercent: 80,
              kPercent: 75,
              cPercent: 100,
              sScore: 85,
              isEligible: true,
              recommendedGrade: 5,
            },
          ]),
        }),
      );
    });

    expect(screen.queryByText("CTF (C, %)")).not.toBeInTheDocument();

    const selector = screen.getByLabelText("Соревнование CTF");
    await user.selectOptions(selector, "comp-2");

    await waitFor(() => {
      expect(connectSseStream).toHaveBeenCalledWith(
        "/api/leaderboard/live?competitionId=comp-2",
        expect.anything(),
      );
    });
  });
});
