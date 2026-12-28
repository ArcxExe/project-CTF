import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WrappedReport } from "@/shared/api/services/wrapped";
import { POSTER_THEMES, type PosterThemeId } from "./posterThemes";
import { downloadWrappedPoster, renderWrappedPoster } from "./renderWrappedPoster";

function createMockContext() {
  const linearGradientStops: Array<{ offset: number; color: string }> = [];
  const radialGradientStops: Array<{ offset: number; color: string }> = [];
  const numericCalls: Array<{ method: string; args: unknown[] }> = [];
  const drawnTexts: string[] = [];

  const recordNumeric =
    (method: string) =>
    (...args: unknown[]) => {
      numericCalls.push({ method, args });
    };

  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left" as CanvasTextAlign,
    textBaseline: "alphabetic" as CanvasTextBaseline,
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    createLinearGradient: vi.fn((...args: number[]) => {
      numericCalls.push({ method: "createLinearGradient", args });
      return {
        addColorStop: vi.fn((offset: number, color: string) => {
          numericCalls.push({ method: "linear.addColorStop", args: [offset, color] });
          linearGradientStops.push({ offset, color });
        }),
      };
    }),
    createRadialGradient: vi.fn((...args: number[]) => {
      numericCalls.push({ method: "createRadialGradient", args });
      return {
        addColorStop: vi.fn((offset: number, color: string) => {
          numericCalls.push({ method: "radial.addColorStop", args: [offset, color] });
          radialGradientStops.push({ offset, color });
        }),
      };
    }),
    fillRect: vi.fn(recordNumeric("fillRect")),
    strokeRect: vi.fn(recordNumeric("strokeRect")),
    clearRect: vi.fn(recordNumeric("clearRect")),
    fillText: vi.fn((text: string, ...args: number[]) => {
      drawnTexts.push(String(text));
      numericCalls.push({ method: "fillText", args: [text, ...args] });
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 14 })),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(recordNumeric("moveTo")),
    lineTo: vi.fn(recordNumeric("lineTo")),
    quadraticCurveTo: vi.fn(recordNumeric("quadraticCurveTo")),
    arcTo: vi.fn(recordNumeric("arcTo")),
    arc: vi.fn(recordNumeric("arc")),
    rect: vi.fn(recordNumeric("rect")),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
  };

  return {
    ctx,
    drawnTexts,
    linearGradientStops,
    radialGradientStops,
    numericCalls,
  };
}

function assertNoNaN(
  numericCalls: Array<{ method: string; args: unknown[] }>,
  drawnTexts: string[],
) {
  for (const call of numericCalls) {
    for (const arg of call.args) {
      if (typeof arg === "number") {
        expect(Number.isNaN(arg), `NaN passed to ${call.method}`).toBe(false);
        expect(Number.isFinite(arg), `Non-finite number passed to ${call.method}`).toBe(true);
      }
    }
  }
  for (const text of drawnTexts) {
    expect(text, `Drawn text contains NaN: "${text}"`).not.toContain("NaN");
    expect(text, `Drawn text contains undefined: "${text}"`).not.toContain("undefined");
  }
}

function createSampleReport(overrides: Partial<WrappedReport> = {}): WrappedReport {
  return {
    studentId: "student-1",
    fullName: "Алиса Смирнова",
    groupName: "ИБ-301",
    periodTitle: "Осень 2026",
    periodFrom: "2026-09-01",
    periodTo: "2026-12-28",
    teacherNote:
      "Отличный семестр! Уверенно закрыли все лабораторные и показали характер на финальных флагах.",
    generatedAt: "2026-12-28T00:00:00Z",
    rhythm: {
      hourlyActivity: Array.from({ length: 24 }, (_, i) => (i === 23 ? 12 : 2)),
      peakHour: 23,
      peakDayOfWeek: 5,
      peakDayName: "Пятница",
      nightActivityPercent: 34.5,
      activeDaysCount: 48,
      longestStreakDays: 11,
      totalEventsCount: 185,
    },
    ctf: {
      uniqueSolvedCount: 27,
      totalAttempts: 40,
      correctAttempts: 27,
      wrongAttempts: 13,
      accuracyPercent: 67.5,
      sniperSolvesCount: 14,
      firstBloodsCount: 3,
      fastestSolve: {
        taskTitle: "RSA Baby",
        category: "Crypto",
        durationSeconds: 95,
      },
      mostStubbornSolve: {
        taskTitle: "Kernel Panic",
        category: "Pwn",
        attemptsCount: 9,
      },
      topCategory: "Crypto",
      categories: [
        { category: "Crypto", solvedCount: 11 },
        { category: "Web", solvedCount: 9 },
      ],
    },
    study: {
      sScore: 91.4,
      cumulativeGrade: 4.8,
      examScore: 28,
      finalGrade: 5,
      labScore: 136,
      labMax: 143,
      acceptedLabsCount: 8,
      labsTotalCount: 8,
      ktScore: 42,
      ctfScore: 30,
      groupRank: 2,
      groupTotal: 24,
      groupPercentile: 95.8,
      flowRank: 5,
      flowTotal: 110,
      quizzesCompleted: 6,
      quizAvgPercent: 88.5,
      quizBestPercent: 100,
      perfectQuizzesCount: 2,
      presentCount: 15,
      absentCount: 1,
      excusedCount: 0,
      attendancePercent: 93.8,
    },
    scoreSwings: {
      teacherChanges: {
        totalChanges: 5,
        positiveCount: 4,
        negativeCount: 1,
        ctfNetDelta: 12,
        labNetDelta: 5,
        ktChangesCount: 1,
        examChangesCount: 0,
        biggestBonus: null,
        biggestPenalty: null,
      },
      promoChanges: {
        redeemedCount: 2,
        bonusSummaries: ["+5 CTF"],
        ctfBonusTotal: 5,
        labBonusTotal: 0,
        ktBonusTotal: 0,
      },
      casinoChangesCount: 3,
      totalScoreSwingEvents: 10,
    },
    casino: {
      totalRounds: 42,
      totalWins: 22,
      totalLosses: 18,
      overallWinRatePercent: 52.4,
      favoriteGame: {
        code: "CRASH",
        title: "Краш",
        rounds: 16,
      },
      byCurrency: {},
      biggestWinByCurrency: {},
      biggestLossByCurrency: {},
      gamesBreakdown: [],
      maxCrashMultiplier: 6.4,
      casesOpened: 5,
      examGradesWon: 0,
      scoreChangesCount: 3,
      activityTimestamps: [],
    },
    social: {
      messagesToTeacher: 7,
      aiQuestionsCount: 19,
      promoCodesRedeemed: 2,
    },
    archetype: {
      code: "NIGHT_HUNTER",
      title: "Ночной охотник",
      description: "Лучшие флаги сдаются после полуночи.",
      emoji: "🦉",
    },
    badges: [
      { code: "SNIPER", label: "Снайпер", emoji: "🎯" },
      { code: "LAB_MASTER", label: "8/8 ЛР", emoji: "🧪" },
    ],
    quotes: {
      intro: "Семестр прошёл ярко.",
      rhythm: "Ночь — твоё время.",
      ctf: "27 флагов в копилке.",
      study: "Почти максимум по лабам.",
      swings: "Баллы летали в обе стороны.",
      casino: "Краш держал в напряжении.",
      social: "С ИИ на короткой ноге.",
      archetype: "Настоящий ночной охотник.",
      summary: "Сильный финиш и заслуженная пятёрка!",
    },
    ...overrides,
  };
}

function createZeroActivityReport(): WrappedReport {
  return {
    studentId: "student-zero",
    fullName: "Иван Нулевой",
    groupName: null,
    periodTitle: "Осень 2026",
    periodFrom: null,
    periodTo: null,
    teacherNote: null,
    generatedAt: "2026-12-28T00:00:00Z",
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
      labMax: 143,
      acceptedLabsCount: 0,
      labsTotalCount: 8,
      ktScore: 0,
      ctfScore: 0,
      groupRank: 1,
      groupTotal: 1,
      groupPercentile: 100,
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
    casino: null,
    social: {
      messagesToTeacher: 0,
      aiQuestionsCount: 0,
      promoCodesRedeemed: 0,
    },
    archetype: {
      code: "RELIABLE_FIGHTER",
      title: "Надёжный боец",
      description: "Спокойный старт — залог большого прорыва.",
      emoji: "🛡️",
    },
    badges: [],
    quotes: {
      intro: "Начало положено.",
      rhythm: "Всё ещё впереди.",
      ctf: "Первый флаг ждёт тебя.",
      study: "Время покорять лабы.",
      swings: "Ведомость ждёт перемен.",
      casino: "Без лишнего риска.",
      social: "Всегда на связи.",
      archetype: "Надёжный боец.",
      summary: "Главные победы впереди!",
    },
  };
}

describe("POSTER_THEMES", () => {
  it("defines all 4 approved prototype themes with exact palette values", () => {
    expect(Object.keys(POSTER_THEMES)).toEqual(["aurora", "neon", "gold", "ice"]);

    expect(POSTER_THEMES.aurora).toMatchObject({
      id: "aurora",
      label: "Аврора",
      gradient: ["#0b1026", "#143652", "#0f766e"],
      orbs: ["#14b8a6", "#6366f1"],
      accent: "#5eead4",
    });

    expect(POSTER_THEMES.neon).toMatchObject({
      id: "neon",
      label: "Неон",
      gradient: ["#160a2a", "#4c1d95", "#be185d"],
      orbs: ["#ec4899", "#8b5cf6"],
      accent: "#f9a8d4",
    });

    expect(POSTER_THEMES.gold).toMatchObject({
      id: "gold",
      label: "Золото Додепа",
      gradient: ["#1b1206", "#451a03", "#92400e"],
      orbs: ["#f59e0b", "#fb7185"],
      accent: "#fcd34d",
    });

    expect(POSTER_THEMES.ice).toMatchObject({
      id: "ice",
      label: "Лёд",
      gradient: ["#081529", "#1e3a8a", "#0284c7"],
      orbs: ["#38bdf8", "#818cf8"],
      accent: "#bae6fd",
    });
  });
});

describe("renderWrappedPoster", () => {
  let mockState: ReturnType<typeof createMockContext>;

  beforeEach(() => {
    mockState = createMockContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => mockState.ctx as unknown as CanvasRenderingContext2D,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<PosterThemeId>(["aurora", "neon", "gold", "ice"])(
    "renders 1080x1350 poster with theme %s, metrics, teacher note, and watermark",
    (themeId) => {
      const canvas = document.createElement("canvas");
      const report = createSampleReport();
      const theme = POSTER_THEMES[themeId];

      renderWrappedPoster(canvas, report, themeId);

      expect(canvas.width).toBe(1080);
      expect(canvas.height).toBe(1350);

      expect(mockState.ctx.createLinearGradient).toHaveBeenCalled();
      expect(mockState.linearGradientStops.map((s) => s.color)).toEqual(
        expect.arrayContaining([...theme.gradient]),
      );

      const orbRgb = (hex: string) => {
        const clean = hex.replace("#", "");
        const r = Number.parseInt(clean.slice(0, 2), 16);
        const g = Number.parseInt(clean.slice(2, 4), 16);
        const b = Number.parseInt(clean.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b},`;
      };

      expect(mockState.ctx.createRadialGradient).toHaveBeenCalled();
      expect(
        mockState.radialGradientStops.some((s) => s.color.startsWith(orbRgb(theme.orbs[0]))),
      ).toBe(true);
      expect(
        mockState.radialGradientStops.some((s) => s.color.startsWith(orbRgb(theme.orbs[1]))),
      ).toBe(true);

      const allText = mockState.drawnTexts.join(" ");
      expect(allText).toContain("Алиса Смирнова");
      expect(allText).toContain("ИБ-301");
      expect(allText).toContain("Ночной охотник");
      expect(allText).toContain("ОЦЕНКА");
      expect(allText).toContain("ФЛАГИ");
      expect(allText).toContain("ДОДЕП");
      expect(allText).toContain("ПРАВКИ БАЛЛОВ");
      expect(allText).toContain("27");
      expect(allText).toContain("42");
      expect(allText).toContain("10");
      expect(allText).toContain("Отличный семестр!");
      expect(allText).toContain("CTF Платформа · Осень 2026");

      assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
    },
  );

  it("shows АКТИВНЫЕ ДНИ instead of ДОДЕП when casino is null or has 0 rounds", () => {
    const canvas = document.createElement("canvas");
    const reportWithoutCasino = createSampleReport({ casino: null });

    renderWrappedPoster(canvas, reportWithoutCasino, "aurora");

    const allText = mockState.drawnTexts.join(" ");
    expect(allText).toContain("АКТИВНЫЕ ДНИ");
    expect(allText).not.toContain("ДОДЕП");
    expect(allText).toContain("48");
    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });

  it("shows АКТИВНЫЕ ДНИ instead of ДОДЕП when casino is non-null with totalRounds = 0", () => {
    const canvas = document.createElement("canvas");
    const sample = createSampleReport();
    const reportWithZeroRounds = createSampleReport({
      casino: {
        ...sample.casino!,
        totalRounds: 0,
        totalWins: 0,
        totalLosses: 0,
        overallWinRatePercent: 0,
        favoriteGame: null,
      },
    });

    renderWrappedPoster(canvas, reportWithZeroRounds, "neon");

    const allText = mockState.drawnTexts.join(" ");
    expect(allText).toContain("АКТИВНЫЕ ДНИ");
    expect(allText).not.toContain("ДОДЕП");
    expect(allText).toContain("48");
    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });

  it("truncates a 120-char periodTitle in header and footer within available bounds without splitting emojis", () => {
    const canvas = document.createElement("canvas");
    const longPeriodTitle =
      "Осенний семестр 2026 🚀 Очень длинное название периода итогов курса по информационной безопасности и CTF дисциплине!🔥";
    expect(Array.from(longPeriodTitle).length).toBeGreaterThanOrEqual(115);
    const paddedTitle = longPeriodTitle.padEnd(120, "!");
    expect(paddedTitle.length).toBeGreaterThanOrEqual(120);

    const report = createSampleReport({ periodTitle: paddedTitle });
    renderWrappedPoster(canvas, report, "aurora");

    const pillWidth = Math.max(170, Math.ceil(mockState.ctx.measureText("CTF WRAPPED").width) + 44);
    const headerMaxWidth = 1080 - 72 * 2 - pillWidth - 24;

    const headerDrawCall = mockState.numericCalls.find(
      (call) =>
        call.method === "fillText" &&
        call.args[1] === 1080 - 72 &&
        call.args[2] === 99,
    );
    expect(headerDrawCall).toBeDefined();
    const drawnHeaderPeriod = String(headerDrawCall?.args[0] ?? "");
    expect(drawnHeaderPeriod.endsWith("…")).toBe(true);
    expect(mockState.ctx.measureText(drawnHeaderPeriod).width).toBeLessThanOrEqual(headerMaxWidth);
    expect(drawnHeaderPeriod).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
    );

    const badgeEmojis = report.badges.map((b) => b.emoji).join(" ");
    const badgeReservedWidth = Math.ceil(mockState.ctx.measureText(badgeEmojis).width) + 24;
    const footerMaxWidth = 1080 - 72 * 2 - badgeReservedWidth;

    const footerDrawCall = mockState.numericCalls.find(
      (call) =>
        call.method === "fillText" &&
        call.args[1] === 72 &&
        call.args[2] === 1274,
    );
    expect(footerDrawCall).toBeDefined();
    const drawnFooterWatermark = String(footerDrawCall?.args[0] ?? "");
    expect(drawnFooterWatermark.startsWith("CTF Платформа · ")).toBe(true);
    expect(drawnFooterWatermark.endsWith("…")).toBe(true);
    expect(mockState.ctx.measureText(drawnFooterWatermark).width).toBeLessThanOrEqual(
      footerMaxWidth,
    );
    expect(drawnFooterWatermark).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
    );

    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });

  it("never splits surrogate-pair emojis when truncating an unspaced periodTitle", () => {
    const canvas = document.createElement("canvas");
    // 50 rocket emojis (each is 2 UTF-16 code units, 100 chars total) without spaces
    const emojiTitle = "🚀".repeat(60);
    const report = createSampleReport({ periodTitle: emojiTitle });

    renderWrappedPoster(canvas, report, "ice");

    const headerDrawCall = mockState.numericCalls.find(
      (call) =>
        call.method === "fillText" &&
        call.args[1] === 1080 - 72 &&
        call.args[2] === 99,
    );
    const drawnHeaderPeriod = String(headerDrawCall?.args[0] ?? "");
    expect(drawnHeaderPeriod.endsWith("…")).toBe(true);
    expect(drawnHeaderPeriod).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
    );
    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });

  it("handles a zero-activity student report without throwing or passing NaN", () => {
    const canvas = document.createElement("canvas");
    const zeroReport = createZeroActivityReport();

    expect(() => renderWrappedPoster(canvas, zeroReport, "ice")).not.toThrow();

    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1350);

    const allText = mockState.drawnTexts.join(" ");
    expect(allText).toContain("Иван Нулевой");
    expect(allText).toContain("Надёжный боец");
    expect(allText).toContain("АКТИВНЫЕ ДНИ");
    expect(allText).toContain("CTF Платформа · Осень 2026");
    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });

  it("sanitizes unexpected NaN numeric values without leaking NaN to canvas", () => {
    const canvas = document.createElement("canvas");
    const brokenReport = createSampleReport({
      study: {
        ...createSampleReport().study,
        sScore: Number.NaN,
        finalGrade: Number.NaN,
      },
      ctf: {
        ...createSampleReport().ctf,
        accuracyPercent: Number.NaN,
      },
    });

    expect(() => renderWrappedPoster(canvas, brokenReport, "gold")).not.toThrow();
    assertNoNaN(mockState.numericCalls, mockState.drawnTexts);
  });
});

describe("downloadWrappedPoster", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders to an offscreen 1080x1350 canvas and triggers a PNG download", () => {
    const mockState = createMockContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => mockState.ctx as unknown as CanvasRenderingContext2D,
    );
    const toDataUrlSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/png;base64,iVBORw0KGgo=");

    const clickSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    const createdAnchors: HTMLAnchorElement[] = [];

    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === "a") {
        const anchor = el as HTMLAnchorElement;
        anchor.click = clickSpy;
        createdAnchors.push(anchor);
      }
      return el;
    });

    const report = createSampleReport();
    downloadWrappedPoster(report, "neon");

    expect(toDataUrlSpy).toHaveBeenCalledWith("image/png");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(createdAnchors).toHaveLength(1);
    expect(createdAnchors[0].download).toMatch(/\.png$/);
    expect(createdAnchors[0].href).toContain("data:image/png");
  });
});
