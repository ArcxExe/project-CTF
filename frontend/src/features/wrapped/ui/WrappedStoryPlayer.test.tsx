import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CasinoGameDetail, WrappedReport } from "@/shared/api/services/wrapped";
import { downloadWrappedPoster } from "@/features/wrapped/lib/renderWrappedPoster";
import { WrappedStoryPlayer } from "./WrappedStoryPlayer";

vi.mock("@/features/wrapped/lib/renderWrappedPoster", () => ({
  downloadWrappedPoster: vi.fn(),
}));

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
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

function makeGamesBreakdown(): CasinoGameDetail[] {
  return [
    {
      code: "ROULETTE",
      title: "Рулетка",
      roundsCount: 12,
      winsCount: 5,
      lossesCount: 7,
      pushesCount: 0,
      winRatePercent: 41.7,
      byCurrency: {
        CTF: {
          wagered: 120,
          won: 90,
          lost: 80,
          net: 10,
          biggestWin: { gameCode: "ROULETTE", gameTitle: "Рулетка", amount: 50, unit: "CTF", at: null },
          biggestLoss: { gameCode: "ROULETTE", gameTitle: "Рулетка", amount: 30, unit: "CTF", at: null },
        },
      },
      highlights: {
        zeroHits: 2,
        totalBetsPlaced: 28,
        wonBetsCount: 11,
      },
      quote: "Зеро дважды улыбнулось прямо в глаза.",
    },
    {
      code: "DROP",
      title: "Кейсы",
      roundsCount: 6,
      winsCount: 4,
      lossesCount: 2,
      pushesCount: 0,
      winRatePercent: 66.7,
      byCurrency: {
        LAB: {
          wagered: 15,
          won: 22,
          lost: 9,
          net: 13,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        favoriteCaseTitle: "Семестровый сейф",
        examGradesWon: 1,
        maxRewardsWon: 2,
        resetsHit: 1,
      },
      quote: "Кейсы шуршали как свежие зачётки.",
    },
    {
      code: "POKER",
      title: "Покер",
      roundsCount: 19,
      winsCount: 11,
      lossesCount: 7,
      pushesCount: 1,
      winRatePercent: 57.9,
      byCurrency: {
        POKER_CHIPS: {
          wagered: 950,
          won: 620,
          lost: 410,
          net: 210,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        handsPlayed: 19,
        chipsWon: 620,
        chipsLost: 410,
        chipsNet: 210,
        biggestPotWin: 180,
        biggestPotLoss: 95,
        chipsDeposited: 300,
        chipsReturned: 250,
        chipsProfitWithdrawn: 160,
      },
      quote: "Блеф на ривере заслуживает отдельной главы.",
    },
    {
      code: "CRASH",
      title: "Краш",
      roundsCount: 9,
      winsCount: 6,
      lossesCount: 3,
      pushesCount: 0,
      winRatePercent: 66.7,
      byCurrency: {
        KT: {
          wagered: 9,
          won: 14,
          lost: 4,
          net: 10,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        maxMultiplier: 4.25,
        crashesCount: 3,
        cashoutsCount: 6,
      },
      quote: "Выход на 4.25x — стальные нервы.",
    },
    {
      code: "BLACKJACK",
      title: "Блэкджек",
      roundsCount: 8,
      winsCount: 4,
      lossesCount: 2,
      pushesCount: 2,
      winRatePercent: 50,
      byCurrency: {
        CTF: {
          wagered: 80,
          won: 100,
          lost: 40,
          net: 60,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        doubleDownsCount: 3,
        pushesCount: 2,
      },
      quote: "Дважды добрать на одиннадцати — красиво.",
    },
    {
      code: "SLOTS",
      title: "Слоты",
      roundsCount: 15,
      winsCount: 5,
      lossesCount: 10,
      pushesCount: 0,
      winRatePercent: 33.3,
      byCurrency: {
        CTF: {
          wagered: 75,
          won: 55,
          lost: 60,
          net: -5,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        maxMultiplier: 12,
        bonusHitsCount: 4,
      },
      quote: "Барабаны пообещали x12 и сдержали слово.",
    },
    {
      code: "WHEEL",
      title: "Колесо",
      roundsCount: 4,
      winsCount: 3,
      lossesCount: 1,
      pushesCount: 0,
      winRatePercent: 75,
      byCurrency: {
        LAB: {
          wagered: 8,
          won: 12,
          lost: 2,
          net: 10,
          biggestWin: null,
          biggestLoss: null,
        },
      },
      highlights: {
        examGradesWon: 2,
        bestExamGrade: 5,
      },
      quote: "Колесо фортуны подкручено на пятёрку.",
    },
  ];
}

function createFullReport(overrides: Partial<WrappedReport> = {}): WrappedReport {
  return {
    studentId: "student-1",
    fullName: "Алиса Смирнова",
    groupName: "ИБ-301",
    periodTitle: "Осень 2026",
    periodFrom: "2026-09-01T00:00:00Z",
    periodTo: "2026-12-28T00:00:00Z",
    teacherNote: "Блестящий семестр, так держать!",
    generatedAt: "2026-12-28T06:00:00Z",
    rhythm: {
      hourlyActivity: Array.from({ length: 24 }, (_, hour) => (hour === 23 ? 18 : hour % 4)),
      peakHour: 23,
      peakDayOfWeek: 5,
      peakDayName: "Пятница",
      nightActivityPercent: 42.5,
      activeDaysCount: 54,
      longestStreakDays: 11,
      totalEventsCount: 187,
    },
    ctf: {
      uniqueSolvedCount: 24,
      totalAttempts: 40,
      correctAttempts: 24,
      wrongAttempts: 16,
      accuracyPercent: 60,
      sniperSolvesCount: 9,
      firstBloodsCount: 3,
      fastestSolve: {
        taskTitle: "Быстрый XOR",
        category: "Crypto",
        durationSeconds: 95,
      },
      mostStubbornSolve: {
        taskTitle: "Упрямый SQLi",
        category: "Web",
        attemptsCount: 7,
      },
      topCategory: "Web",
      categories: [
        { category: "Web", solvedCount: 10 },
        { category: "Crypto", solvedCount: 8 },
        { category: "Pwn", solvedCount: 6 },
      ],
    },
    study: {
      sScore: 88.5,
      cumulativeGrade: 4.7,
      examScore: 5,
      finalGrade: 5,
      labScore: 46,
      labMax: 50,
      acceptedLabsCount: 8,
      labsTotalCount: 9,
      ktScore: 18.5,
      ctfScore: 24,
      groupRank: 2,
      groupTotal: 25,
      groupPercentile: 8,
      flowRank: 5,
      flowTotal: 110,
      quizzesCompleted: 6,
      quizAvgPercent: 91.2,
      quizBestPercent: 100,
      perfectQuizzesCount: 2,
      presentCount: 14,
      absentCount: 1,
      excusedCount: 1,
      attendancePercent: 93.3,
    },
    scoreSwings: {
      teacherChanges: {
        totalChanges: 14,
        positiveCount: 12,
        negativeCount: 2,
        ctfNetDelta: 6,
        labNetDelta: 11,
        ktChangesCount: 4,
        examChangesCount: 1,
        biggestBonus: {
          label: "ЛР №6",
          delta: 8,
          unit: "LAB",
          reason: "Чистая защита",
          at: "2026-11-12T10:00:00Z",
        },
        biggestPenalty: {
          label: "КТ №2",
          delta: -2,
          unit: "KT",
          reason: "Опоздание",
          at: "2026-10-15T10:00:00Z",
        },
      },
      promoChanges: {
        redeemedCount: 3,
        bonusSummaries: ["+2 CTF", "+1 ЛР"],
        ctfBonusTotal: 2,
        labBonusTotal: 1,
        ktBonusTotal: 0,
      },
      casinoChangesCount: 19,
      totalScoreSwingEvents: 36,
    },
    casino: {
      totalRounds: 73,
      totalWins: 38,
      totalLosses: 32,
      overallWinRatePercent: 52.1,
      favoriteGame: { code: "POKER", title: "Покер", rounds: 19 },
      byCurrency: {
        CTF: { wagered: 275, won: 245, lost: 180, net: 65, biggestWin: null, biggestLoss: null },
        LAB: { wagered: 23, won: 34, lost: 11, net: 23, biggestWin: null, biggestLoss: null },
        KT: { wagered: 9, won: 14, lost: 4, net: 10, biggestWin: null, biggestLoss: null },
        POKER_CHIPS: { wagered: 950, won: 620, lost: 410, net: 210, biggestWin: null, biggestLoss: null },
      },
      biggestWinByCurrency: {
        CTF: { gameCode: "BLACKJACK", gameTitle: "Блэкджек", amount: 60, unit: "CTF", at: null },
      },
      biggestLossByCurrency: {
        CTF: { gameCode: "ROULETTE", gameTitle: "Рулетка", amount: 30, unit: "CTF", at: null },
      },
      gamesBreakdown: makeGamesBreakdown(),
      maxCrashMultiplier: 4.25,
      casesOpened: 6,
      examGradesWon: 3,
      scoreChangesCount: 19,
      activityTimestamps: [],
    },
    social: {
      messagesToTeacher: 16,
      aiQuestionsCount: 22,
      promoCodesRedeemed: 3,
    },
    archetype: {
      code: "NIGHT_SNIPER",
      title: "Ночной снайпер",
      description: "Берёшь флаги с первой попытки, пока город спит.",
      emoji: "🎯",
    },
    badges: [
      { code: "SNIPER", label: "Снайпер", emoji: "🎯" },
      { code: "FIRST_BLOOD", label: "Первая кровь", emoji: "🩸" },
    ],
    quotes: {
      intro: "Готова вспомнить свой осенний забег?",
      rhythm: "Твои коммиты и флаги знают ночную смену.",
      ctf: "Шестьдесят процентов точности — серьёзный темп.",
      study: "Ведомость смотрит на тебя с уважением.",
      swings: "Баллы катались на американских горках, но в плюс.",
      casino: "В Додепе ты умеешь вовремя нажать паузу.",
      social: "Ты не молчишь и спрашиваешь по делу.",
      archetype: "Твоя суперсила — точный выстрел в тишине.",
      summary: "С таким финалом можно смело идти в следующий семестр!",
    },
    ...overrides,
  };
}

function createZeroActivityReport(): WrappedReport {
  return {
    studentId: "student-zero",
    fullName: "Новичок Тестовый",
    groupName: null,
    periodTitle: "Осень 2026",
    periodFrom: null,
    periodTo: null,
    teacherNote: null,
    generatedAt: "2026-12-28T06:00:00Z",
    rhythm: {
      hourlyActivity: Array.from({ length: 24 }, () => 0),
      peakHour: null,
      peakDayOfWeek: null,
      peakDayName: null,
      nightActivityPercent: 0,
      activeDaysCount: 0,
      longestStreakDays: 0,
      totalEventsCount: 0,
    },
    ctf: {
      uniqueSolvedCount: 0,
      totalAttempts: 0,
      correctAttempts: 0,
      wrongAttempts: 0,
      accuracyPercent: 0,
      sniperSolvesCount: 0,
      firstBloodsCount: 0,
      fastestSolve: null,
      mostStubbornSolve: null,
      topCategory: null,
      categories: [],
    },
    study: {
      sScore: 0,
      cumulativeGrade: 0,
      examScore: null,
      finalGrade: null,
      labScore: 0,
      labMax: 0,
      acceptedLabsCount: 0,
      labsTotalCount: 0,
      ktScore: 0,
      ctfScore: 0,
      groupRank: 0,
      groupTotal: 0,
      groupPercentile: 0,
      flowRank: null,
      flowTotal: null,
      quizzesCompleted: 0,
      quizAvgPercent: 0,
      quizBestPercent: 0,
      perfectQuizzesCount: 0,
      presentCount: 0,
      absentCount: 0,
      excusedCount: 0,
      attendancePercent: null,
    },
    scoreSwings: {
      teacherChanges: {
        totalChanges: 0,
        positiveCount: 0,
        negativeCount: 0,
        ctfNetDelta: 0,
        labNetDelta: 0,
        ktChangesCount: 0,
        examChangesCount: 0,
        biggestBonus: null,
        biggestPenalty: null,
      },
      promoChanges: {
        redeemedCount: 0,
        bonusSummaries: [],
        ctfBonusTotal: 0,
        labBonusTotal: 0,
        ktBonusTotal: 0,
      },
      casinoChangesCount: 0,
      totalScoreSwingEvents: 0,
    },
    casino: {
      totalRounds: 0,
      totalWins: 0,
      totalLosses: 0,
      overallWinRatePercent: 0,
      favoriteGame: null,
      byCurrency: {},
      biggestWinByCurrency: {},
      biggestLossByCurrency: {},
      gamesBreakdown: [],
      maxCrashMultiplier: null,
      casesOpened: 0,
      examGradesWon: 0,
      scoreChangesCount: 0,
      activityTimestamps: [],
    },
    social: {
      messagesToTeacher: 0,
      aiQuestionsCount: 0,
      promoCodesRedeemed: 0,
    },
    archetype: {
      code: "STEALTH",
      title: "Тихий наблюдатель",
      description: "Копишь силы для рывка в новом семестре.",
      emoji: "🌙",
    },
    badges: [],
    quotes: {
      intro: "Начинаем спокойно.",
      rhythm: "Ритм ещё впереди.",
      ctf: "Первый флаг уже ждёт.",
      study: "Зачётная книжка готова к победам.",
      swings: "Полный штиль.",
      casino: "Баллы остались нетронутыми.",
      social: "Всегда можно написать преподавателю.",
      archetype: "Главное — начать.",
      summary: "До встречи в следующем семестре!",
    },
  };
}

function renderPlayer(props: React.ComponentProps<typeof WrappedStoryPlayer>) {
  return render(
    <MemoryRouter>
      <WrappedStoryPlayer {...props} />
    </MemoryRouter>,
  );
}

describe("WrappedStoryPlayer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReducedMotion(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders 11 slides when casino has rounds and navigates via buttons, progress segments, and keyboard", async () => {
    const user = userEvent.setup();
    renderPlayer({ report: createFullReport() });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 11:/i });
    expect(segments).toHaveLength(11);
    expect(screen.getByText("1 / 11")).toBeInTheDocument();
    expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Следующий слайд" }));
    expect(screen.getByText("2 / 11")).toBeInTheDocument();
    expect(screen.getByText(/Пятница/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Предыдущий слайд" }));
    expect(screen.getByText("1 / 11")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("2 / 11")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("1 / 11")).toBeInTheDocument();

    await user.click(segments[5]);
    expect(screen.getByText("6 / 11")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Качели баллов" })).toBeInTheDocument();
    expect(screen.getByText("Преподаватель")).toBeInTheDocument();
    expect(screen.getByText("Промокоды")).toBeInTheDocument();
    expect(screen.getByText("Казино")).toBeInTheDocument();
    expect(screen.getByText("ЛР №6")).toBeInTheDocument();
    expect(screen.getByText("КТ №2")).toBeInTheDocument();
  });

  it("switches all 7 game tabs on slide 8 and updates metrics, currency table, highlights, and quote", async () => {
    const user = userEvent.setup();
    renderPlayer({ report: createFullReport() });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 11:/i });
    await user.click(segments[7]); // Slide 8
    expect(screen.getByText("8 / 11")).toBeInTheDocument();

    const expectedCases: Array<{
      tab: string;
      panelChecks: Array<string | RegExp>;
    }> = [
      {
        tab: "Рулетка",
        panelChecks: ["12", "120", "90", "80", "+10", "CTF", "2", "28", "11", /Зеро дважды/],
      },
      {
        tab: "Кейсы",
        panelChecks: ["6", "15", "22", "9", "+13", "ЛР", "Семестровый сейф", /Кейсы шуршали/],
      },
      {
        tab: "Покер",
        panelChecks: ["19", "950", "620", "410", "+210", "Фишки", "180", "95", "300", "250", "160", /Блеф на ривере/],
      },
      {
        tab: "Краш",
        panelChecks: ["9", "14", "4", "+10", "КТ", "4.25x", /Выход на 4.25x/],
      },
      {
        tab: "Блэкджек",
        panelChecks: ["8", "80", "100", "40", "+60", "CTF", "3", "2", /Дважды добрать/],
      },
      {
        tab: "Слоты",
        panelChecks: ["15", "75", "55", "60", "-5", "CTF", "x12", /Барабаны пообещали/],
      },
      {
        tab: "Колесо",
        panelChecks: ["4", "8", "12", "2", "+10", "ЛР", "5", /Колесо фортуны/],
      },
    ];

    for (const entry of expectedCases) {
      await user.click(screen.getByRole("tab", { name: new RegExp(entry.tab, "i") }));
      const panel = screen.getByRole("tabpanel");
      for (const expectedText of entry.panelChecks) {
        expect(within(panel).getAllByText(expectedText).length).toBeGreaterThan(0);
      }
    }
  });

  it("skips casino slides when casino is null (9 slides total)", () => {
    renderPlayer({ report: createFullReport({ casino: null }) });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 9:/i });
    expect(segments).toHaveLength(9);
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
  });

  it("shows Монах ведомости slide when casino has 0 rounds (10 slides total)", async () => {
    const user = userEvent.setup();
    renderPlayer({
      report: createFullReport({
        casino: {
          totalRounds: 0,
          totalWins: 0,
          totalLosses: 0,
          overallWinRatePercent: 0,
          favoriteGame: null,
          byCurrency: {},
          biggestWinByCurrency: {},
          biggestLossByCurrency: {},
          gamesBreakdown: [],
          maxCrashMultiplier: null,
          casesOpened: 0,
          examGradesWon: 0,
          scoreChangesCount: 0,
          activityTimestamps: [],
        },
      }),
    });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 10:/i });
    expect(segments).toHaveLength(10);
    await user.click(segments[6]); // Slide 7
    expect(screen.getByRole("heading", { name: "Монах ведомости" })).toBeInTheDocument();
  });

  it("handles zero-activity report cleanly without NaN or undefined across all slides", async () => {
    const user = userEvent.setup();
    const { container } = renderPlayer({ report: createZeroActivityReport() });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 10:/i });
    for (let i = 0; i < segments.length; i += 1) {
      await user.click(segments[i]);
      expect(container.textContent).not.toContain("NaN");
      expect(container.textContent).not.toContain("undefined");
    }
  });

  it("switches poster theme on final slide and triggers downloadWrappedPoster and onSendTelegram", async () => {
    const user = userEvent.setup();
    const onSendTelegram = vi.fn();
    const report = createFullReport();
    renderPlayer({ report, onSendTelegram });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 11:/i });
    await user.click(segments[10]);

    expect(screen.getByText("Блестящий семестр, так держать!")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Неон/i }));
    await user.click(screen.getByRole("button", { name: /Скачать PNG \(1080×1350\)/i }));
    expect(downloadWrappedPoster).toHaveBeenCalledWith(report, "neon");

    await user.click(screen.getByRole("button", { name: /Отправить в Telegram/i }));
    expect(onSendTelegram).toHaveBeenCalledTimes(1);
  });

  it("disables Telegram button and shows countdown during cooldown", async () => {
    const user = userEvent.setup();
    renderPlayer({
      report: createFullReport(),
      onSendTelegram: vi.fn(),
      telegramCooldownSeconds: 45,
    });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 11:/i });
    await user.click(segments[10]);

    const btn = screen.getByRole("button", { name: /45 с/i });
    expect(btn).toBeDisabled();
  });

  it("supports touch swipe navigation and optional admin preview badge / close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderPlayer({ report: createFullReport(), isAdminPreview: true, onClose });

    expect(screen.getByText(/Предпросмотр/)).toBeInTheDocument();

    const stage = screen.getByTestId("wrapped-stage");
    fireEvent.touchStart(stage, { touches: [{ clientX: 280, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 160, clientY: 205 }] });
    expect(screen.getByText("2 / 11")).toBeInTheDocument();

    fireEvent.touchStart(stage, { touches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 260, clientY: 210 }] });
    expect(screen.getByText("1 / 11")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not render a nested main landmark inside WrappedStoryPlayer", () => {
    const { container } = renderPlayer({ report: createFullReport() });
    expect(container.querySelector("main")).toBeNull();
    expect(screen.getByRole("region", { name: "Интро" })).toBeInTheDocument();
  });

  it("uses responsive grid-cols-2 sm:grid-cols-3 on rhythm slide with full-width weekday on mobile", async () => {
    const user = userEvent.setup();
    renderPlayer({ report: createFullReport() });

    await user.click(screen.getByRole("button", { name: "Следующий слайд" }));
    const grid = screen.getByTestId("rhythm-metrics-grid");
    expect(grid.className).toContain("grid-cols-2");
    expect(grid.className).toContain("sm:grid-cols-3");

    const dayLabel = screen.getByText("Пиковый день");
    const dayPill = dayLabel.parentElement;
    expect(dayPill?.className).toContain("col-span-2");
    expect(dayPill?.className).toContain("sm:col-span-1");
  });

  it("switches casino game tabs with ArrowRight/ArrowLeft/Home/End without changing story slide", async () => {
    const user = userEvent.setup();
    renderPlayer({ report: createFullReport() });

    const segments = screen.getAllByRole("button", { name: /^Слайд \d+ из 11:/i });
    await user.click(segments[7]); // Slide 8
    expect(screen.getByText("8 / 11")).toBeInTheDocument();

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(7);
    expect(tabs[0]).toHaveAttribute("tabindex", "0");
    expect(tabs[1]).toHaveAttribute("tabindex", "-1");

    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(screen.getByText("8 / 11")).toBeInTheDocument();
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("tabindex", "0");
    expect(tabs[0]).toHaveAttribute("tabindex", "-1");
    expect(tabs[1]).toHaveFocus();

    fireEvent.keyDown(tabs[1], { key: "ArrowLeft" });
    expect(screen.getByText("8 / 11")).toBeInTheDocument();
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveFocus();

    fireEvent.keyDown(tabs[0], { key: "End" });
    expect(tabs[6]).toHaveAttribute("aria-selected", "true");
    expect(tabs[6]).toHaveFocus();
    expect(screen.getByText("8 / 11")).toBeInTheDocument();

    fireEvent.keyDown(tabs[6], { key: "Home" });
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveFocus();
    expect(screen.getByText("8 / 11")).toBeInTheDocument();
  });
});
