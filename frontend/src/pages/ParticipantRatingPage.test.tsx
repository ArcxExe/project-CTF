import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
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

const defaultCurrentUser = {
  id: "u-1",
  username: "ivan_nick",
  email: "ivan@example.com",
  fullName: "Иванов Иван Иванович",
  role: "participant",
  backendRole: "STUDENT",
  isBlocked: false,
  status: "active",
};

let mockCurrentUser: Record<string, unknown> = { ...defaultCurrentUser };

vi.mock("@/features/auth/model/authStore", () => ({
  useAuthStore: () => ({
    currentUser: mockCurrentUser,
  }),
}));

vi.mock("@/features/gradebook/GradebookView", () => ({
  GradebookView: () => <div data-testid="gradebook-stub">Gradebook</div>,
}));

vi.mock("@/features/labs/ParticipantLabsView", () => ({
  ParticipantLabsView: () => <div data-testid="participant-labs-stub">ParticipantLabs</div>,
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
    mockCurrentUser = { ...defaultCurrentUser };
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

    const tablist = screen.getByRole("tablist", { name: "Разделы рейтинга" });
    const gradebookTab = within(tablist).getByRole("tab", { name: /Ведомость курса/i });
    const ctfTab = within(tablist).getByRole("tab", { name: "Табло CTF и история корректировок" });
    expect(gradebookTab).toHaveAttribute("aria-selected", "true");
    expect(ctfTab).toHaveAttribute("aria-selected", "false");

    await user.click(ctfTab);
    expect(ctfTab).toHaveAttribute("aria-selected", "true");
    expect(gradebookTab).toHaveAttribute("aria-selected", "false");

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

    await user.click(screen.getByRole("tab", { name: "Табло CTF и история корректировок" }));

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);
    expect(within(table).getByText("Сидоров Сидор Сидорович")).toBeInTheDocument();
    expect(within(table).queryByText("sidor_nick")).not.toBeInTheDocument();
  });

  it("does not hide general 'Все соревнования' leaderboard when one individual competition is frozen", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        id: "c-frozen",
        title: "Замороженный CTF",
        description: "",
        status: "active",
        startsAt: "2026-12-01T10:00:00Z",
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: true,
        sumTestPoints: false,
        leaderboardHidden: true,
        hiddenStudentIds: [],
      },
      {
        id: "c-open",
        title: "Открытый CTF",
        description: "",
        status: "active",
        startsAt: "2026-12-01T10:00:00Z",
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: true,
        sumTestPoints: false,
        leaderboardHidden: false,
        hiddenStudentIds: [],
      },
    ]);
    vi.mocked(connectSseStream).mockImplementation((_url, options) => {
      options?.onFallback?.();
      return vi.fn();
    });
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([
      {
        studentId: "s-1",
        place: 1,
        participant: "ivan_nick",
        fullName: "Иванов Иван Иванович",
        group: "БИСТ-22-1",
        score: 150,
        solved: 3,
        lPercent: 0,
        kPercent: 0,
        cPercent: 100,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
    ]);

    const user = userEvent.setup();
    render(<ParticipantRatingPage />);

    await user.click(screen.getByRole("tab", { name: "Табло CTF и история корректировок" }));

    expect(
      await screen.findByText("Рейтинг временно заморожен организаторами"),
    ).toBeInTheDocument();

    const select = screen.getByLabelText("Соревнование CTF");
    await user.selectOptions(select, "");

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);
    expect(within(table).getByText("Иванов Иван Иванович")).toBeInTheDocument();
    expect(screen.queryByText("Рейтинг временно заморожен организаторами")).not.toBeInTheDocument();
  });

  it("renders all 3 tabs safely outside Router and opens labs tab via click, initialTab, or ?tab=labs", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/participant/rating");
    const { unmount } = render(<ParticipantRatingPage />);

    const tablist = screen.getByRole("tablist", { name: "Разделы рейтинга" });
    const gradebookTab = within(tablist).getByRole("tab", { name: /Ведомость курса/i });
    const ctfTab = within(tablist).getByRole("tab", { name: "Табло CTF и история корректировок" });
    const labsTab = within(tablist).getByRole("tab", { name: "Лабораторные" });

    expect(gradebookTab).toHaveAttribute("aria-selected", "true");
    expect(ctfTab).toHaveAttribute("aria-selected", "false");
    expect(labsTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByTestId("gradebook-stub")).toBeInTheDocument();

    await user.click(labsTab);
    expect(labsTab).toHaveAttribute("aria-selected", "true");
    expect(gradebookTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByTestId("participant-labs-stub")).toBeInTheDocument();
    unmount();

    const { unmount: unmount2 } = render(<ParticipantRatingPage initialTab="labs" />);
    expect(screen.getByTestId("participant-labs-stub")).toBeInTheDocument();
    unmount2();

    window.history.replaceState({}, "", "/participant/rating?tab=labs");
    render(<ParticipantRatingPage />);
    expect(screen.getByTestId("participant-labs-stub")).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });

  it("synchronizes active tab with ?tab= URL query param when rendered inside Router", async () => {
    const user = userEvent.setup();
    const LocationProbe = () => {
      const location = useLocation();
      return <div data-testid="location-search">{location.search}</div>;
    };

    render(
      <MemoryRouter initialEntries={["/participant/rating?tab=labs"]}>
        <ParticipantRatingPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("participant-labs-stub")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=labs");

    await user.click(screen.getByRole("tab", { name: /Ведомость курса/i }));
    expect(screen.getByTestId("gradebook-stub")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=gradebook");

    await user.click(screen.getByRole("tab", { name: "Табло CTF и история корректировок" }));
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=ctf");
  });

  it("supports search, group filter, jump-to-my-position, avoids fullName collision, and syncs ?ctf=", async () => {
    const user = userEvent.setup();
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        id: "c1",
        title: "CTF 1",
        description: "",
        status: "active",
        startsAt: "2026-12-01T10:00:00Z",
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: true,
        sumTestPoints: false,
        leaderboardHidden: false,
        hiddenStudentIds: [],
      },
      {
        id: "c2",
        title: "CTF 2",
        description: "",
        status: "active",
        startsAt: "2026-12-01T10:00:00Z",
        endsAt: null,
        ratingVisible: true,
        promoCodesEnabled: true,
        sumTestPoints: false,
        leaderboardHidden: false,
        hiddenStudentIds: [],
      },
    ]);
    vi.mocked(connectSseStream).mockImplementation((_url, options) => {
      options?.onFallback?.();
      return vi.fn();
    });
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([
      {
        studentId: "s-other",
        place: 1,
        participant: "other_ivan",
        fullName: "Иванов Иван Иванович",
        group: "БИСТ-22-2",
        score: 200,
        solved: 2,
        lPercent: 0,
        kPercent: 0,
        cPercent: 100,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
      {
        studentId: "s-me",
        place: 2,
        participant: "ivan_nick",
        fullName: "Иванов Иван Иванович",
        group: "БИСТ-22-1",
        score: 100,
        solved: 1,
        lPercent: 0,
        kPercent: 0,
        cPercent: 50,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
    ]);

    const LocationProbe = () => {
      const location = useLocation();
      return <div data-testid="location-search">{location.search}</div>;
    };

    render(
      <MemoryRouter initialEntries={["/participant/rating?tab=ctf&ctf=c2"]}>
        <ParticipantRatingPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).not.toHaveClass("highlighted-row");
    expect(rows[1]).toHaveClass("highlighted-row");

    const myPosBtn = screen.getByRole("button", { name: "Моя позиция (#2)" });
    await user.selectOptions(screen.getByLabelText("Группа"), "БИСТ-22-2");
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(1);

    await user.click(myPosBtn);
    expect(within(table).getAllByRole("row").slice(1)).toHaveLength(2);
    expect(screen.getByLabelText("Группа")).toHaveValue("");

    await user.selectOptions(screen.getByLabelText("Соревнование CTF"), "c1");
    expect(screen.getByTestId("location-search")).toHaveTextContent("ctf=c1");
  });

  it("supports sorting on scoreboard columns and matches strictly by studentId when both are present", async () => {
    mockCurrentUser = {
      ...defaultCurrentUser,
      studentId: "s-real",
    };

    vi.mocked(connectSseStream).mockImplementation((_url, options) => {
      options?.onFallback?.();
      return vi.fn();
    });
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([
      {
        studentId: "s-other",
        place: 1,
        participant: "ivan_nick",
        fullName: "Иванов Иван Иванович",
        group: "БИСТ-22-1",
        score: 200,
        solved: 4,
        lPercent: 0,
        kPercent: 0,
        cPercent: 100,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
      {
        studentId: "s-real",
        place: 2,
        participant: "real_ivan",
        fullName: "Настоящий Иван",
        group: "БИСТ-22-2",
        score: 80,
        solved: 2,
        lPercent: 0,
        kPercent: 0,
        cPercent: 50,
        sScore: 0,
        isEligible: false,
        recommendedGrade: null,
      },
    ]);

    const user = userEvent.setup();
    render(<ParticipantRatingPage />);

    await user.click(screen.getByRole("tab", { name: "Табло CTF и история корректировок" }));

    const table = await screen.findAllByRole("table").then((tables) => tables[0]);

    // Strict studentId match highlights s-real, NOT s-other with same name/username
    const otherRow = within(table).getByText("Иванов Иван Иванович").closest("tr");
    const realRow = within(table).getByText("Настоящий Иван").closest("tr");
    expect(otherRow).not.toHaveClass("highlighted-row");
    expect(realRow).toHaveClass("highlighted-row");

    // Sort by Баллы CTF ascending: Настоящий Иван (80) before Иванов Иван Иванович (200)
    const scoreSortBtn = within(table).getByRole("button", { name: "Баллы CTF" });
    await user.click(scoreSortBtn);
    const bodyRows = within(table).getAllByRole("row").slice(1);
    expect(within(bodyRows[0]).getByText("Настоящий Иван")).toBeInTheDocument();
    expect(within(bodyRows[1]).getByText("Иванов Иван Иванович")).toBeInTheDocument();
  });
});
