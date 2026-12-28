import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api/client";
import { wrappedApi, type WrappedReport } from "@/shared/api/services/wrapped";
import { ParticipantWrappedPage } from "./ParticipantWrappedPage";

vi.mock("@/shared/api/services/wrapped", () => ({
  wrappedApi: {
    getMyWrapped: vi.fn(),
    sendTelegram: vi.fn(),
  },
}));

vi.mock("@/features/wrapped/lib/renderWrappedPoster", () => ({
  downloadWrappedPoster: vi.fn(),
}));

function mockReducedMotion() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function createSampleReport(): WrappedReport {
  return {
    studentId: "student-1",
    fullName: "Иван Петров",
    groupName: "ИБ-201",
    periodTitle: "Осень 2026",
    periodFrom: "2026-09-01T00:00:00Z",
    periodTo: "2026-12-28T00:00:00Z",
    teacherNote: "Отличный рывок!",
    generatedAt: "2026-12-28T06:00:00Z",
    rhythm: {
      hourlyActivity: Array.from({ length: 24 }, () => 1),
      peakHour: 21,
      peakDayOfWeek: 4,
      peakDayName: "Четверг",
      nightActivityPercent: 25,
      activeDaysCount: 30,
      longestStreakDays: 7,
      totalEventsCount: 75,
    },
    ctf: {
      uniqueSolvedCount: 10,
      totalAttempts: 16,
      correctAttempts: 10,
      wrongAttempts: 6,
      accuracyPercent: 62.5,
      sniperSolvesCount: 4,
      firstBloodsCount: 1,
      fastestSolve: null,
      mostStubbornSolve: null,
      topCategory: "Web",
      categories: [{ category: "Web", solvedCount: 10 }],
    },
    study: {
      sScore: 76.2,
      cumulativeGrade: 4.1,
      examScore: null,
      finalGrade: 4,
      labScore: 38,
      labMax: 50,
      acceptedLabsCount: 6,
      labsTotalCount: 9,
      ktScore: 14,
      ctfScore: 15,
      groupRank: 5,
      groupTotal: 20,
      groupPercentile: 25,
      flowRank: null,
      flowTotal: null,
      quizzesCompleted: 4,
      quizAvgPercent: 84,
      quizBestPercent: 95,
      perfectQuizzesCount: 0,
      presentCount: 12,
      absentCount: 2,
      excusedCount: 0,
      attendancePercent: 85.7,
    },
    scoreSwings: {
      teacherChanges: {
        totalChanges: 5,
        positiveCount: 4,
        negativeCount: 1,
        ctfNetDelta: 3,
        labNetDelta: 6,
        ktChangesCount: 1,
        examChangesCount: 0,
        biggestBonus: null,
        biggestPenalty: null,
      },
      promoChanges: {
        redeemedCount: 1,
        bonusSummaries: ["+1 CTF"],
        ctfBonusTotal: 1,
        labBonusTotal: 0,
        ktBonusTotal: 0,
      },
      casinoChangesCount: 0,
      totalScoreSwingEvents: 6,
    },
    casino: null,
    social: {
      messagesToTeacher: 4,
      aiQuestionsCount: 7,
      promoCodesRedeemed: 1,
    },
    archetype: {
      code: "STEADY",
      title: "Уверенный темп",
      description: "Ровная дистанция без лишней суеты.",
      emoji: "🚀",
    },
    badges: [],
    quotes: {
      intro: "Привет!",
      rhythm: "Стабильно.",
      ctf: "Хорошая охота.",
      study: "Хорошая учёба.",
      swings: "Спокойно.",
      casino: "Без риска.",
      social: "На связи.",
      archetype: "Движешься уверенно.",
      summary: "Вперёд!",
    },
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ParticipantWrappedPage />
    </MemoryRouter>,
  );
}

describe("ParticipantWrappedPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReducedMotion();
  });

  it("shows loading state and then renders WrappedStoryPlayer on success", async () => {
    let resolveReport!: (value: WrappedReport) => void;
    vi.mocked(wrappedApi.getMyWrapped).mockReturnValueOnce(
      new Promise<WrappedReport>((resolve) => {
        resolveReport = resolve;
      }),
    );

    renderPage();
    expect(screen.getByRole("status")).toBeInTheDocument();

    resolveReport(createSampleReport());

    await waitFor(() => {
      expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    });
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
  });

  it("renders friendly unavailable card on 403", async () => {
    vi.mocked(wrappedApi.getMyWrapped).mockRejectedValueOnce(
      new ApiError("Недостаточно прав для выполнения операции.", 403),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Итоги семестра пока недоступны/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /На главную/i })).toHaveAttribute(
      "href",
      "/participant/dashboard",
    );
  });

  it("handles Telegram send success and starts cooldown", async () => {
    const user = userEvent.setup();
    vi.mocked(wrappedApi.getMyWrapped).mockResolvedValueOnce(createSampleReport());
    vi.mocked(wrappedApi.sendTelegram).mockResolvedValueOnce({
      queued: true,
      retryAfterSeconds: 300,
      message: "Сводка поставлена в очередь отправки в Telegram.",
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 9:/i });
    await user.click(segments[8]);
    await user.click(screen.getByRole("button", { name: /Отправить в Telegram/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Сводка поставлена в очередь отправки в Telegram."),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /300 с/i })).toBeDisabled();
  });

  it("handles Telegram 400 error with link to notifications settings", async () => {
    const user = userEvent.setup();
    vi.mocked(wrappedApi.getMyWrapped).mockResolvedValueOnce(createSampleReport());
    vi.mocked(wrappedApi.sendTelegram).mockRejectedValueOnce(
      new ApiError("Сначала привяжите Telegram в настройках уведомлений", 400),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 9:/i });
    await user.click(segments[8]);
    await user.click(screen.getByRole("button", { name: /Отправить в Telegram/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Сначала привяжите Telegram в настройках уведомлений"),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Привязать Telegram/i })).toHaveAttribute(
      "href",
      "/participant/notifications",
    );
  });

  it("handles Telegram 429 error with cooldown seconds", async () => {
    const user = userEvent.setup();
    vi.mocked(wrappedApi.getMyWrapped).mockResolvedValueOnce(createSampleReport());
    vi.mocked(wrappedApi.sendTelegram).mockRejectedValueOnce(
      new ApiError("Слишком много запросов. Подождите немного и попробуйте снова.", 429, {
        retryAfterSeconds: 120,
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 9:/i });
    await user.click(segments[8]);
    await user.click(screen.getByRole("button", { name: /Отправить в Telegram/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/120 с/);
    });
    expect(screen.getByRole("button", { name: /120 с/i })).toBeDisabled();
  });
});
