import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { labsApi, type StudentLabsOverviewDto } from "@/shared/api/services/labs";
import { ParticipantLabsView } from "./ParticipantLabsView";

vi.mock("@/shared/api/services/labs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/labs")>();
  return {
    ...actual,
    labsApi: {
      ...actual.labsApi,
      getMyLabs: vi.fn(),
    },
  };
});

const makeOverview = (): StudentLabsOverviewDto => ({
  studentId: "s-1",
  fullName: "Иванов Иван",
  studentCode: "ST-1",
  groupId: "g-1",
  groupName: "БИСТ-22-1",
  studentStatus: "active",
  totalScore: 143,
  maxTotalScore: 143,
  lPercent: 100,
  acceptedLabsCount: 0,
  pendingConfirmationCount: 6,
  notStartedCount: 1,
  isEligible: false,
  labs: [
    {
      labNumber: 1,
      score: 10,
      maxScore: 10,
      rawScore: 5,
      maxRawScore: 5,
      defenseScore: 5,
      maxDefenseScore: 5,
      penaltyCoefficient: 1,
      accepted: false,
      status: "needs_confirm",
      history: [
        {
          id: "h-1",
          labNumber: 1,
          source: "BLACKJACK",
          oldScore: 6,
          newScore: 10,
          delta: 4,
          oldAccepted: false,
          newAccepted: false,
          reason: "Блэкджек «Додеп»",
          actorUserId: null,
          actorName: "Система",
          createdAt: "2026-12-20T12:00:00Z",
        },
      ],
    },
    {
      labNumber: 2,
      score: 12,
      maxScore: 12,
      rawScore: 6,
      maxRawScore: 6,
      defenseScore: 6,
      maxDefenseScore: 6,
      penaltyCoefficient: 1,
      accepted: false,
      status: "needs_confirm",
      history: [],
    },
    {
      labNumber: 3,
      score: 12,
      maxScore: 12,
      rawScore: 6,
      maxRawScore: 6,
      defenseScore: 6,
      maxDefenseScore: 6,
      penaltyCoefficient: 1,
      accepted: true,
      status: "accepted",
      history: [
        {
          id: "h-2",
          labNumber: 3,
          source: "ADMIN_CREDIT",
          oldScore: 12,
          newScore: 12,
          delta: 0,
          oldAccepted: false,
          newAccepted: true,
          reason: "Защита принята очно",
          actorUserId: null,
          actorName: "Преподаватель",
          createdAt: "2026-12-21T10:00:00Z",
        },
      ],
    },
    {
      labNumber: 4,
      score: 0,
      maxScore: 15,
      rawScore: 0,
      maxRawScore: 7,
      defenseScore: 0,
      maxDefenseScore: 8,
      penaltyCoefficient: 1,
      accepted: false,
      status: "not_started",
      history: [],
    },
  ],
});

describe("ParticipantLabsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders 3 KPI cards without duplicated gradebook tab button", async () => {
    vi.mocked(labsApi.getMyLabs).mockResolvedValue(makeOverview());

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(screen.getByText("143.00 / 143.00")).toBeInTheDocument();
    });

    expect(screen.getByText("0 / 4")).toBeInTheDocument();
    expect(screen.getByText("Нет допуска")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Ведомость ЛР 1–8 и КТ 1–4 (по регламенту)" }),
    ).not.toBeInTheDocument();
  });

  it("uses actual lab count from overview for 3-lab curriculum instead of hardcoded 8", async () => {
    const threeLabsOverview: StudentLabsOverviewDto = {
      ...makeOverview(),
      totalScore: 34,
      maxTotalScore: 34,
      lPercent: 100,
      acceptedLabsCount: 3,
      pendingConfirmationCount: 0,
      notStartedCount: 0,
      isEligible: true,
      labs: makeOverview().labs.slice(0, 3).map((l) => ({ ...l, accepted: true, status: "accepted" })),
    };
    vi.mocked(labsApi.getMyLabs).mockResolvedValueOnce(threeLabsOverview);

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(screen.getByText("34.00 / 34.00")).toBeInTheDocument();
    });
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    expect(screen.getByText(/по ЛР 1–3\./)).toBeInTheDocument();
    expect(screen.getByText("Допущен")).toBeInTheDocument();

    const ineligibleOverview: StudentLabsOverviewDto = {
      ...threeLabsOverview,
      acceptedLabsCount: 2,
      notStartedCount: 1,
      isEligible: false,
      labs: threeLabsOverview.labs.map((l, idx) =>
        idx === 2 ? { ...l, score: 0, accepted: false, status: "not_started" } : l,
      ),
    };
    vi.mocked(labsApi.getMyLabs).mockResolvedValueOnce(ineligibleOverview);

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
    });
    expect(screen.getByText("Для допуска необходимо получить зачёт по всем 3 ЛР.")).toBeInTheDocument();
  });

  it("filters lab cards by status tabs", async () => {
    const user = userEvent.setup();
    vi.mocked(labsApi.getMyLabs).mockResolvedValue(makeOverview());

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(screen.getByText("143.00 / 143.00")).toBeInTheDocument();
    });

    const labList = screen.getByRole("region", { name: "Список лабораторных работ" });
    expect(within(labList).getByRole("button", { name: /ЛР 1/i })).toBeInTheDocument();
    expect(within(labList).getByRole("button", { name: /ЛР 3/i })).toBeInTheDocument();
    expect(within(labList).getByRole("button", { name: /ЛР 4/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ожидают зачёта/i }));
    expect(within(labList).getByRole("button", { name: /ЛР 1/i })).toBeInTheDocument();
    expect(within(labList).queryByRole("button", { name: /ЛР 3/i })).not.toBeInTheDocument();
    expect(within(labList).queryByRole("button", { name: /ЛР 4/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Не сдано/i }));
    expect(within(labList).getByRole("button", { name: /ЛР 4/i })).toBeInTheDocument();
    expect(within(labList).queryByRole("button", { name: /ЛР 1/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Зачтено/i }));
    expect(within(labList).getByRole("button", { name: /ЛР 3/i })).toBeInTheDocument();
    expect(within(labList).queryByRole("button", { name: /ЛР 4/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Все/i }));
    expect(within(labList).getByRole("button", { name: /ЛР 1/i })).toBeInTheDocument();
    expect(within(labList).getByRole("button", { name: /ЛР 3/i })).toBeInTheDocument();
    expect(within(labList).getByRole("button", { name: /ЛР 4/i })).toBeInTheDocument();
  });

  it("shows breakdown and history when selecting a lab card, and legacy message when history is empty", async () => {
    const user = userEvent.setup();
    vi.mocked(labsApi.getMyLabs).mockResolvedValue(makeOverview());

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(screen.getByText("143.00 / 143.00")).toBeInTheDocument();
    });

    const labList = screen.getByRole("region", { name: "Список лабораторных работ" });
    await user.click(within(labList).getByRole("button", { name: /ЛР 1/i }));

    expect(screen.getByText("Выполнение")).toBeInTheDocument();
    expect(screen.getByText("Защита")).toBeInTheDocument();
    expect(screen.getByText("Блэкджек")).toBeInTheDocument();
    expect(screen.getByText("Блэкджек «Додеп»")).toBeInTheDocument();
    expect(screen.getByText("+4.00")).toBeInTheDocument();
    expect(screen.getByText("6.00 → 10.00")).toBeInTheDocument();

    await user.click(within(labList).getByRole("button", { name: /ЛР 2/i }));
    expect(
      screen.getByText("Оценка выставлена до включения детального журнала изменений"),
    ).toBeInTheDocument();
  });

  it("displays clean empty state when getMyLabs returns null", async () => {
    vi.mocked(labsApi.getMyLabs).mockResolvedValue(null);

    render(<ParticipantLabsView />);

    await waitFor(() => {
      expect(
        screen.getByText("Профиль студента ещё не привязан или не активен"),
      ).toBeInTheDocument();
    });
  });
});
