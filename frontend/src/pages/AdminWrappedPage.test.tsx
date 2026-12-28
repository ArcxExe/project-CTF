import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import {
  wrappedApi,
  type WrappedConfig,
  type WrappedHallOfFame,
  type WrappedReport,
} from "@/shared/api/services/wrapped";
import type { Group, Stream, Student } from "@/shared/types/education";
import { AdminWrappedPage } from "./AdminWrappedPage";

vi.mock("@/shared/api/services/wrapped", () => ({
  wrappedApi: {
    getConfig: vi.fn(),
    updateConfig: vi.fn(),
    getHallOfFame: vi.fn(),
    getStudentWrapped: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/streams", () => ({
  streamsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getAll: vi.fn(),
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

const sampleStreams: Stream[] = [
  { id: "flow-1", name: "Поток Альфа", groupsCount: 1, studentsCount: 10 },
  { id: "flow-2", name: "Поток Бета", groupsCount: 1, studentsCount: 12 },
];

const sampleGroups: Group[] = [
  { id: "group-1", name: "ИБ-201", streamId: "flow-1", streamName: "Поток Альфа" },
  { id: "group-2", name: "ИБ-202", streamId: "flow-2", streamName: "Поток Бета" },
];

const sampleStudents: Student[] = [
  {
    id: "student-1",
    fullName: "Иван Петров",
    nickname: "ipetrov",
    email: "ivan@example.com",
    studentCode: "ST-001",
    groupId: "group-1",
    group: "ИБ-201",
    streamId: "flow-1",
    stream: "Поток Альфа",
    status: "active",
  },
  {
    id: "student-2",
    fullName: "Мария Соколова",
    nickname: "msokolova",
    email: "maria@example.com",
    studentCode: "ST-002",
    groupId: "group-2",
    group: "ИБ-202",
    streamId: "flow-2",
    stream: "Поток Бета",
    status: "active",
  },
];

const sampleConfig: WrappedConfig = {
  enabled: false,
  periodTitle: "Осень 2026",
  periodFrom: "2026-09-01T00:00:00.000Z",
  periodTo: "2026-12-28T00:00:00.000Z",
  visibilityScope: "ALL",
  targetFlowIds: [],
  targetGroupIds: [],
  includeCasino: true,
  showDashboardBanner: true,
  teacherNote: "Старое пожелание",
  updatedAt: "2026-12-20T10:00:00.000Z",
};

const sampleHallOfFame: WrappedHallOfFame = {
  periodTitle: "Осень 2026",
  periodFrom: "2026-09-01T00:00:00.000Z",
  periodTo: "2026-12-28T00:00:00.000Z",
  includeCasino: true,
  flowId: null,
  groupId: null,
  studentsCount: 22,
  summary: {
    totalCtfSolves: 145,
    totalFirstBloods: 12,
    totalAcceptedLabs: 88,
    avgSScore: 74.5,
    avgAccuracyPercent: 68.2,
    totalCasinoRounds: 54,
    totalScoreSwingEvents: 39,
  },
  nominations: [
    {
      code: "CTF_KING",
      title: "Король флагов",
      emoji: "👑",
      leaders: [
        {
          studentId: "student-1",
          fullName: "Иван Петров",
          groupName: "ИБ-201",
          value: 19,
          formattedValue: "19 флагов",
          detail: "Точность 82%",
        },
        {
          studentId: "student-2",
          fullName: "Мария Соколова",
          groupName: "ИБ-202",
          value: 16,
          formattedValue: "16 флагов",
          detail: null,
        },
      ],
    },
  ],
  generatedAt: "2026-12-28T06:00:00.000Z",
};

function createStudentReport(studentId: string, fullName: string, groupName: string): WrappedReport {
  return {
    studentId,
    fullName,
    groupName,
    periodTitle: "Осень 2026",
    periodFrom: "2026-09-01T00:00:00.000Z",
    periodTo: "2026-12-28T00:00:00.000Z",
    teacherNote: "Отличная работа!",
    generatedAt: "2026-12-28T06:00:00.000Z",
    rhythm: {
      hourlyActivity: Array.from({ length: 24 }, () => 1),
      peakHour: 20,
      peakDayOfWeek: 3,
      peakDayName: "Среда",
      nightActivityPercent: 18,
      activeDaysCount: 25,
      longestStreakDays: 6,
      totalEventsCount: 60,
    },
    ctf: {
      uniqueSolvedCount: 12,
      totalAttempts: 18,
      correctAttempts: 12,
      wrongAttempts: 6,
      accuracyPercent: 66.7,
      sniperSolvesCount: 5,
      firstBloodsCount: 2,
      fastestSolve: null,
      mostStubbornSolve: null,
      topCategory: "Crypto",
      categories: [{ category: "Crypto", solvedCount: 12 }],
    },
    study: {
      sScore: 81.4,
      cumulativeGrade: 4.4,
      examScore: null,
      finalGrade: 4,
      labScore: 42,
      labMax: 50,
      acceptedLabsCount: 7,
      labsTotalCount: 9,
      ktScore: 15,
      ctfScore: 18,
      groupRank: 2,
      groupTotal: 15,
      groupPercentile: 13.3,
      flowRank: 4,
      flowTotal: 30,
      quizzesCompleted: 5,
      quizAvgPercent: 88,
      quizBestPercent: 100,
      perfectQuizzesCount: 1,
      presentCount: 14,
      absentCount: 1,
      excusedCount: 0,
      attendancePercent: 93.3,
    },
    scoreSwings: {
      teacherChanges: {
        totalChanges: 4,
        positiveCount: 4,
        negativeCount: 0,
        ctfNetDelta: 2,
        labNetDelta: 5,
        ktChangesCount: 1,
        examChangesCount: 0,
        biggestBonus: null,
        biggestPenalty: null,
      },
      promoChanges: {
        redeemedCount: 1,
        bonusSummaries: ["+2 CTF"],
        ctfBonusTotal: 2,
        labBonusTotal: 0,
        ktBonusTotal: 0,
      },
      casinoChangesCount: 0,
      totalScoreSwingEvents: 5,
    },
    casino: null,
    social: {
      messagesToTeacher: 3,
      aiQuestionsCount: 5,
      promoCodesRedeemed: 1,
    },
    archetype: {
      code: "SNIPER",
      title: "Точный снайпер",
      description: "Минимум лишних попыток.",
      emoji: "🎯",
    },
    badges: [],
    quotes: {
      intro: "Привет!",
      rhythm: "Стабильный ритм.",
      ctf: "Сильная охота.",
      study: "Хороший прогресс.",
      swings: "Ровный рост.",
      casino: "Спокойно.",
      social: "На связи.",
      archetype: "Метко!",
      summary: "Отлично!",
    },
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminWrappedPage />
    </MemoryRouter>,
  );
}

describe("AdminWrappedPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ items: [] });
    mockReducedMotion();
    vi.mocked(streamsApi.getAll).mockResolvedValue(sampleStreams);
    vi.mocked(groupsApi.getAll).mockResolvedValue(sampleGroups);
    vi.mocked(studentsApi.getAll).mockResolvedValue(sampleStudents);
    vi.mocked(wrappedApi.getConfig).mockResolvedValue(sampleConfig);
    vi.mocked(wrappedApi.updateConfig).mockImplementation(async (payload) => ({
      ...payload,
      updatedAt: "2026-12-28T07:00:00.000Z",
    }));
    vi.mocked(wrappedApi.getHallOfFame).mockResolvedValue(sampleHallOfFame);
    vi.mocked(wrappedApi.getStudentWrapped).mockResolvedValue(
      createStudentReport("student-1", "Иван Петров", "ИБ-201"),
    );
  });

  it("loads and updates campaign config including AudienceScopeFields mapping", async () => {
    const user = userEvent.setup();
    renderPage();

    const periodTitleInput = await screen.findByLabelText(/Название периода/i);
    expect(periodTitleInput).toHaveValue("Осень 2026");

    const enabledCheckbox = screen.getByLabelText(/Открыть доступ студентам/i);
    expect(enabledCheckbox).not.toBeChecked();
    await user.click(enabledCheckbox);

    await user.clear(periodTitleInput);
    await user.type(periodTitleInput, "Весна 2027");

    const teacherNoteInput = screen.getByLabelText(/Поздравление преподавателя/i);
    await user.clear(teacherNoteInput);
    await user.type(teacherNoteInput, "Молодцы, так держать!");

    const includeCasinoCheckbox = screen.getByLabelText(/Включить слайды казино/i);
    expect(includeCasinoCheckbox).toBeChecked();
    await user.click(includeCasinoCheckbox);

    const bannerCheckbox = screen.getByLabelText(/Показывать баннер на дашборде/i);
    expect(bannerCheckbox).toBeChecked();
    await user.click(bannerCheckbox);

    await user.selectOptions(screen.getByLabelText(/Кому доступно/i), "TARGETED");
    await user.click(screen.getByRole("checkbox", { name: /^Поток Альфа$/i }));
    await user.click(screen.getByRole("checkbox", { name: /ИБ-202/i }));

    await user.click(screen.getByRole("button", { name: /Сохранить настройки/i }));

    await waitFor(() => {
      expect(wrappedApi.updateConfig).toHaveBeenCalledTimes(1);
    });

    expect(wrappedApi.updateConfig).toHaveBeenCalledWith({
      enabled: true,
      periodTitle: "Весна 2027",
      periodFrom: sampleConfig.periodFrom,
      periodTo: sampleConfig.periodTo,
      visibilityScope: "SCOPED",
      targetFlowIds: ["flow-1"],
      targetGroupIds: ["group-2"],
      includeCasino: false,
      showDashboardBanner: false,
      teacherNote: "Молодцы, так держать!",
    });

    expect(useToastStore.getState().items.some((t) => t.variant === "success")).toBe(true);
  });

  it("switches to Hall of Fame tab, filters by flow and group, and renders nomination leaders", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Название периода/i);

    await user.click(screen.getByRole("tab", { name: /Зал славы/i }));

    await waitFor(() => {
      expect(wrappedApi.getHallOfFame).toHaveBeenCalledWith({});
    });

    expect(await screen.findByText("Король флагов")).toBeInTheDocument();
    expect(screen.getByText("Иван Петров")).toBeInTheDocument();
    expect(screen.getByText("19 флагов")).toBeInTheDocument();
    expect(screen.getByText(/Точность 82%/)).toBeInTheDocument();
    expect(screen.getByText("145")).toBeInTheDocument();

    const hofPanel = screen.getByRole("tabpanel", { name: /Зал славы/i });
    const flowSelect = within(hofPanel).getByLabelText(/Поток/i);
    await user.selectOptions(flowSelect, "flow-1");

    await waitFor(() => {
      expect(wrappedApi.getHallOfFame).toHaveBeenLastCalledWith({ flowId: "flow-1" });
    });

    const groupSelect = within(hofPanel).getByLabelText(/Группа/i);
    expect(within(groupSelect).queryByRole("option", { name: "ИБ-202" })).not.toBeInTheDocument();
    await user.selectOptions(groupSelect, "group-1");

    await waitFor(() => {
      expect(wrappedApi.getHallOfFame).toHaveBeenLastCalledWith({
        flowId: "flow-1",
        groupId: "group-1",
      });
    });
  });

  it("switches to Student Preview tab, searches students, and opens WrappedStoryPlayer in preview mode", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Название периода/i);

    await user.click(screen.getByRole("tab", { name: /Просмотр по студентам/i }));

    expect(await screen.findByText("Иван Петров")).toBeInTheDocument();
    expect(screen.getByText("Мария Соколова")).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Поиск по ФИО/i);
    await user.type(searchInput, "Мария");

    expect(screen.queryByText("Иван Петров")).not.toBeInTheDocument();
    expect(screen.getByText("Мария Соколова")).toBeInTheDocument();

    vi.mocked(wrappedApi.getStudentWrapped).mockResolvedValueOnce(
      createStudentReport("student-2", "Мария Соколова", "ИБ-202"),
    );

    await user.click(screen.getByRole("button", { name: /Открыть Wrapped/i }));

    await waitFor(() => {
      expect(wrappedApi.getStudentWrapped).toHaveBeenCalledWith("student-2");
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Предпросмотр")).toBeInTheDocument();
    expect(within(dialog).getByText("Мария Соколова")).toBeInTheDocument();
    expect(within(dialog).getByText("1 / 9")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("shows validation error and blocks save when periodFrom is after periodTo", async () => {
    const user = userEvent.setup();
    renderPage();

    const fromInput = await screen.findByLabelText(/Начало периода/i);
    const toInput = screen.getByLabelText(/Окончание периода/i);

    await user.clear(fromInput);
    await user.type(fromInput, "2026-12-30T10:00");
    await user.clear(toInput);
    await user.type(toInput, "2026-12-01T10:00");

    await user.click(screen.getByRole("button", { name: /Сохранить настройки/i }));

    expect(
      await screen.findByText(/Дата начала периода не может быть позже даты окончания/i),
    ).toBeInTheDocument();
    expect(wrappedApi.updateConfig).not.toHaveBeenCalled();
  });

  it("opens preview when clicking a leader name in Hall of Fame and restores focus on close", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Название периода/i);
    await user.click(screen.getByRole("tab", { name: /Зал славы/i }));

    const leaderButton = await screen.findByRole("button", { name: "Иван Петров" });
    expect(leaderButton).toHaveClass("block", "max-w-full", "truncate");

    await user.click(leaderButton);

    await waitFor(() => {
      expect(wrappedApi.getStudentWrapped).toHaveBeenCalledWith("student-1");
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Предпросмотр")).toBeInTheDocument();
    expect(within(dialog).getByText("Иван Петров")).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(leaderButton).toHaveFocus();
    });
  });

  it("moves DOM focus across tabs on ArrowRight, ArrowLeft, Home, and End", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Название периода/i);

    const settingsTab = screen.getByRole("tab", { name: /Настройки запуска/i });
    const hofTab = screen.getByRole("tab", { name: /Зал славы/i });
    const studentsTab = screen.getByRole("tab", { name: /Просмотр по студентам/i });

    settingsTab.focus();
    expect(settingsTab).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(hofTab).toHaveAttribute("aria-selected", "true");
    expect(hofTab).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(studentsTab).toHaveAttribute("aria-selected", "true");
    expect(studentsTab).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(hofTab).toHaveAttribute("aria-selected", "true");
    expect(hofTab).toHaveFocus();

    await user.keyboard("{End}");
    expect(studentsTab).toHaveAttribute("aria-selected", "true");
    expect(studentsTab).toHaveFocus();

    await user.keyboard("{Home}");
    expect(settingsTab).toHaveAttribute("aria-selected", "true");
    expect(settingsTab).toHaveFocus();
  });
});
