import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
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

vi.mock("@/features/labs/AdminLabsCreditsTab", () => ({
  AdminLabsCreditsTab: () => <div data-testid="admin-labs-credits-stub">AdminLabsCreditsTab</div>,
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
    getAdminHistory: vi.fn(),
    getBalance: vi.fn(),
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
    vi.mocked(scoreAdjustmentsApi.getAdminHistory).mockResolvedValue({
      items: [],
      historyInfo: { total: 0, pageSize: 100, players: [] },
    });
    vi.mocked(scoreAdjustmentsApi.getBalance).mockResolvedValue({
      studentId: "student-1",
      competitionId: null,
      actualBalance: 10,
      displayedBalance: 10,
      adjustmentsSum: 0,
      disqualified: false,
    });
    vi.mocked(scoreAdjustmentsApi.createAdjustment).mockResolvedValue(undefined);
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

  it("supports group filter, surname search, negative balance preview, and submits adjustment", async () => {
    const user = userEvent.setup();
    vi.mocked(leaderboardApi.getAll).mockResolvedValue([]);
    vi.mocked(studentsApi.getAll).mockResolvedValue([
      makeStudent({ id: "student-1", fullName: "Иванов Иван", nickname: "ivan", group: "БИСТ-22-1" }),
      makeStudent({ id: "student-2", fullName: "Петров Пётр", nickname: "petr", group: "БИСТ-22-2" }),
    ]);
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([
      {
        id: "comp-1",
        title: "Осень CTF",
        description: "",
        status: "active",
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
    vi.mocked(scoreAdjustmentsApi.getBalance).mockResolvedValue({
      studentId: "student-2",
      competitionId: "comp-1",
      actualBalance: -20,
      displayedBalance: 0,
      adjustmentsSum: -20,
      disqualified: false,
    });

    render(<AdminRatingPage />);
    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));

    await waitFor(() => expect(capturedSseOptions).toBeDefined());
    act(() => {
      capturedSseOptions?.events?.INIT?.(new MessageEvent("INIT", { data: "[]" }));
    });

    await user.click(await screen.findByRole("button", { name: "Корректировка баллов" }));
    const dialog = await screen.findByRole("dialog");

    const studentSelect = within(dialog).getByLabelText("Студент");
    expect(within(studentSelect).getByText(/Иванов Иван · БИСТ-22-1/)).toBeInTheDocument();
    expect(within(studentSelect).getByText(/Петров Пётр · БИСТ-22-2/)).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText("Фильтр по группе в модалке"), "БИСТ-22-2");
    expect(studentSelect).toHaveValue("student-2");

    await user.type(within(dialog).getByPlaceholderText("Фамилия, ФИО, ник или группа"), "петр");
    expect(within(dialog).getByText("Найдено: 1")).toBeInTheDocument();

    await waitFor(() => {
      expect(scoreAdjustmentsApi.getBalance).toHaveBeenCalledWith("student-2", "comp-1");
      expect(within(dialog).getByText("-20 б.")).toBeInTheDocument();
      expect(within(dialog).getByText(/в рейтинге отображается: 0 б\./)).toBeInTheDocument();
    });

    const pointsInput = within(dialog).getByLabelText(/Баллы/);
    await user.type(pointsInput, "-10");
    expect(within(dialog).getByText("-30 б.")).toBeInTheDocument();
    expect(within(dialog).getByText(/в рейтинге станет: 0 б\./)).toBeInTheDocument();

    await user.clear(pointsInput);
    await user.type(pointsInput, "25");
    expect(within(dialog).getByText("5 б.")).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText("Соревнование"), "");
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getBalance).toHaveBeenCalledWith("student-2", undefined);
    });

    await user.type(within(dialog).getByLabelText("Причина корректировки"), "Бонус за разбор");
    const historyCallsBeforeSubmit = vi.mocked(scoreAdjustmentsApi.getAdminHistory).mock.calls.length;
    await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(scoreAdjustmentsApi.createAdjustment).toHaveBeenCalledWith({
        studentId: "student-2",
        competitionId: undefined,
        points: 25,
        reason: "Бонус за разбор",
      });
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenCalledTimes(historyCallsBeforeSubmit + 1);
    });
  });

  it("filters, sorts, paginates, and resets adjustment history like dodep", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([
      {
        id: "comp-1",
        title: "Осень CTF",
        description: "",
        status: "active",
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
    vi.mocked(scoreAdjustmentsApi.getAdminHistory).mockResolvedValue({
      items: [
        {
          id: "adj-1",
          studentId: "student-1",
          studentName: "Иванов Иван",
          username: "ivan_nick",
          competitionId: "comp-1",
          competitionTitle: "Осень CTF",
          groupId: "g-1",
          groupName: "БИСТ-22-1",
          points: -15,
          reason: "Штраф",
          createdAt: "2026-12-20T10:00:00Z",
        },
      ],
      historyInfo: {
        total: 150,
        pageSize: 100,
        players: [
          { id: "student-1", name: "Иванов Иван", groupId: "g-1", groupName: "БИСТ-22-1" },
          { id: "student-2", name: "Петров Пётр", groupId: "g-2", groupName: "БИСТ-22-2" },
        ],
      },
    });

    render(<AdminRatingPage />);
    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));

    await waitFor(() => expect(capturedSseOptions).toBeDefined());
    act(() => {
      capturedSseOptions?.events?.INIT?.(new MessageEvent("INIT", { data: "[]" }));
    });

    const historyTable = await screen.findByRole("table", { name: "История корректировок баллов" });
    expect(within(historyTable).getByText("Иванов Иван")).toBeInTheDocument();
    expect(within(historyTable).getByText("БИСТ-22-1 · ivan_nick")).toBeInTheDocument();
    expect(within(historyTable).getByText("Осень CTF")).toBeInTheDocument();
    expect(within(historyTable).getByText("-15")).toBeInTheDocument();

    const filters = screen.getByRole("group", { name: "Фильтры истории корректировок" });
    await user.selectOptions(within(filters).getByLabelText("Фильтр по группе"), "g-1");
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ groupId: "g-1" }),
      );
    });

    await user.selectOptions(within(filters).getByLabelText("Фильтр по соревнованию"), "__none__");
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ groupId: "g-1", withoutCompetition: true }),
      );
    });

    await user.selectOptions(within(filters).getByLabelText("Тип корректировки"), "NEGATIVE");
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ direction: "NEGATIVE" }),
      );
    });

    await user.selectOptions(within(filters).getByLabelText("Сортировка истории"), "POINTS_DESC");
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ order: "POINTS_DESC" }),
      );
    });

    await user.click(within(filters).getByRole("button", { name: "Далее" }));
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
      );
    });

    await user.click(within(filters).getByRole("button", { name: "Сбросить фильтры" }));
    await waitFor(() => {
      expect(scoreAdjustmentsApi.getAdminHistory).toHaveBeenLastCalledWith(
        expect.objectContaining({ order: "NEWEST", page: undefined, groupId: undefined }),
      );
    });
  });

  it("renders all 3 tabs safely outside Router and opens labs tab via initialTab or ?tab=labs", () => {
    window.history.replaceState({}, "", "/admin/rating");
    const { unmount } = render(<AdminRatingPage />);

    expect(
      screen.getByRole("button", { name: "Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Лабораторные и зачёты" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("gradebook-stub")).toBeInTheDocument();
    unmount();

    const { unmount: unmount2 } = render(<AdminRatingPage initialTab="labs" />);
    expect(screen.getByTestId("admin-labs-credits-stub")).toBeInTheDocument();
    unmount2();

    window.history.replaceState({}, "", "/admin/rating?tab=labs");
    render(<AdminRatingPage />);
    expect(screen.getByTestId("admin-labs-credits-stub")).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });

  it("synchronizes active tab with ?tab= URL query param when rendered inside Router", async () => {
    const user = userEvent.setup();
    const LocationProbe = () => {
      const location = useLocation();
      return <div data-testid="location-search">{location.search}</div>;
    };

    render(
      <MemoryRouter initialEntries={["/admin/rating?tab=labs"]}>
        <AdminRatingPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("admin-labs-credits-stub")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=labs");

    await user.click(
      screen.getByRole("button", { name: "Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)" }),
    );
    expect(screen.getByTestId("gradebook-stub")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=gradebook");

    await user.click(screen.getByRole("button", { name: "Табло CTF и корректировки баллов" }));
    expect(screen.getByTestId("location-search")).toHaveTextContent("?tab=ctf");
  });
});
