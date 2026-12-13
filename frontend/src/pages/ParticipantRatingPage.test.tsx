import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectSseStream } from "@/shared/api/client";
import { competitionsApi } from "@/shared/api/services/competitions";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import { scoreAdjustmentsApi } from "@/shared/api/services/scoreAdjustments";
import { ParticipantRatingPage } from "./ParticipantPages";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/features/auth/model/authStore", () => ({
  useAuthStore: () => ({
    currentUser: {
      id: "u-1",
      username: "ivan_nick",
      email: "ivan@example.com",
      fullName: "Иванов Иван Иванович",
      role: "participant",
      backendRole: "STUDENT",
      isBlocked: false,
      status: "active",
    },
  }),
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

vi.mock("@/shared/api/services/competitions", () => ({
  competitionsApi: {
    getAll: vi.fn(),
  },
  getCompetitionWindowState: () => ({ isWindowOpen: true }),
}));

vi.mock("@/shared/api/services/scoreAdjustments", () => ({
  scoreAdjustmentsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/leaderboard", () => ({
  leaderboardApi: {
    getAll: vi.fn(),
  },
}));

describe("ParticipantRatingPage CTF scoreboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(competitionsApi.getAll).mockResolvedValue([]);
    vi.mocked(scoreAdjustmentsApi.getAll).mockResolvedValue([]);
  });

  it("displays fullName (ФИО) instead of nickname from SSE INIT payload, falls back to username when null, and highlights current user", async () => {
    let initHandler: ((event: MessageEvent) => void) | undefined;
    vi.mocked(connectSseStream).mockImplementation((_url, options) => {
      initHandler = options?.events?.INIT;
      return vi.fn();
    });

    const user = userEvent.setup();
    render(<ParticipantRatingPage />);

    await user.click(screen.getByRole("button", { name: "Табло CTF и история корректировок" }));

    await waitFor(() => {
      expect(connectSseStream).toHaveBeenCalled();
    });

    act(() => {
      initHandler?.({
        data: JSON.stringify([
          {
            studentId: null,
            username: "petr_nick",
            fullName: "Петров Пётр Петрович",
            groupName: "БИСТ-22-1",
            ctfScore: 120,
            solvedCount: 2,
          },
          {
            studentId: "s-1",
            username: "ivan_nick",
            fullName: "Иванов Иван Иванович",
            groupName: "БИСТ-22-1",
            ctfScore: 100,
            solvedCount: 1,
          },
          {
            studentId: null,
            username: "anon_nick",
            fullName: null,
            groupName: "БИСТ-22-2",
            ctfScore: 50,
            solvedCount: 1,
          },
        ]),
      } as MessageEvent);
    });

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);
    expect(within(table).getByText("Петров Пётр Петрович")).toBeInTheDocument();
    expect(within(table).getByText("Иванов Иван Иванович")).toBeInTheDocument();
    expect(within(table).getByText("anon_nick")).toBeInTheDocument();
    expect(within(table).queryByText("petr_nick")).not.toBeInTheDocument();
    expect(within(table).queryByText("ivan_nick")).not.toBeInTheDocument();

    const ownCell = within(table).getByText("Иванов Иван Иванович");
    expect(ownCell.closest("tr")).toHaveClass("highlighted-row");
  });

  it("displays fullName (ФИО) instead of nickname from REST fallback", async () => {
    vi.mocked(connectSseStream).mockImplementation((_url, options) => {
      options?.onFallback?.();
      return vi.fn();
    });
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([
      {
        studentId: null,
        place: 1,
        participant: "sidor_nick",
        fullName: "Сидоров Сидор Сидорович",
        group: "БИСТ-22-1",
        score: 90,
        solved: 2,
        lPercent: 0,
        kPercent: 0,
        cPercent: 90,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
    ]);

    const user = userEvent.setup();
    render(<ParticipantRatingPage />);

    await user.click(screen.getByRole("button", { name: "Табло CTF и история корректировок" }));

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);
    expect(within(table).getByText("Сидоров Сидор Сидорович")).toBeInTheDocument();
    expect(within(table).queryByText("sidor_nick")).not.toBeInTheDocument();
  });
});
