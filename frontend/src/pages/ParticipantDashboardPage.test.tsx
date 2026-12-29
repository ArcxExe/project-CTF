import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  studentDashboardApi,
  type StudentDashboardResponse,
} from "@/shared/api/services/studentDashboard";
import { wrappedApi } from "@/shared/api/services/wrapped";
import { ParticipantDashboardPage } from "./ParticipantDashboardPage";

vi.mock("@/shared/api/services/studentDashboard", () => ({
  studentDashboardApi: {
    getDashboard: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/wrapped", () => ({
  wrappedApi: {
    getStatus: vi.fn(),
  },
}));

const sampleDashboard: StudentDashboardResponse = {
  fullName: "Иванов Иван",
  groupName: "ИУ5-61Б",
  bindingStatus: "ACTIVE",
  totalScore: 67.1,
  currentGrade: 3,
  nextGrade: 4,
  pointsToNextGrade: 2.9,
  gradeTargets: [
    { grade: 3, threshold: 50, pointsRemaining: 0, achieved: true },
    { grade: 4, threshold: 70, pointsRemaining: 2.9, achieved: false },
    { grade: 5, threshold: 85, pointsRemaining: 17.9, achieved: false },
  ],
  labScore: 90,
  labMax: 143,
  ctfScore: 32,
  ktScore: 25,
  ktMax: 40,
  ctfNorm: 40,
  isEligible: true,
  lPercent: 62.94,
  kPercent: 62.5,
  cPercent: 80,
  examScore: null,
  gradingScale: [],
  activeCompetitions: [
    {
      id: "comp-1",
      title: "Весенний CTF",
      startsAt: "2026-04-01T10:00:00Z",
      endsAt: "2026-05-01T10:00:00Z",
      status: "ACTIVE",
      solvedCount: 3,
      totalTasks: 10,
      testMode: false,
    },
  ],
  upcomingCompetitions: [
    {
      id: "comp-2",
      title: "Тренировочный CTF",
      startsAt: "2026-05-10T10:00:00Z",
      endsAt: "2026-05-15T10:00:00Z",
      status: "ACTIVE",
      solvedCount: 0,
      totalTasks: 5,
      testMode: true,
    },
  ],
  availableTests: [
    {
      id: "test-1",
      title: "Контрольная точка 2",
      endsAt: null,
      remainingAttempts: 1,
      inProgress: true,
      timeLimitMinutes: 45,
    },
  ],
  labsSummary: {
    completedCount: 5,
    totalCount: 8,
    pendingCount: 2,
  },
  recentMaterials: [
    {
      id: "mat-1",
      title: "Лекция 5: Криптография",
      categoryName: "Лекция",
      createdAt: "2026-04-12T08:00:00Z",
    },
  ],
};

describe("ParticipantDashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ items: [] });
    vi.mocked(wrappedApi.getStatus).mockResolvedValue({
      available: false,
      showBanner: false,
      periodTitle: "",
      telegramLinked: false,
    });
  });

  it("renders all five dashboard cards with progress, competitions, tests, labs, and materials", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Что делать сейчас")).toBeInTheDocument();
    expect(screen.getByText(/Иванов Иван · ИУ5-61Б/)).toBeInTheDocument();
    expect(screen.getByText(/Текущая оценка: 3/)).toBeInTheDocument();
    expect(screen.getByText(/До оценки «4» не хватает 2.9 балла/)).toBeInTheDocument();
    expect(screen.getByText("67.1 / 100 баллов")).toBeInTheDocument();
    expect(screen.getByText("Оценка «3»")).toBeInTheDocument();
    expect(screen.getByText("Достигнута")).toBeInTheDocument();
    expect(screen.getByText("Оценка «4»")).toBeInTheDocument();
    expect(screen.getByText("Не хватает 2.9 балла")).toBeInTheDocument();
    expect(screen.getByText("Оценка «5»")).toBeInTheDocument();
    expect(screen.getByText("Не хватает 17.9 балла")).toBeInTheDocument();
    expect(screen.getByText("Весенний CTF")).toBeInTheDocument();
    expect(screen.getByText(/Решено 3 из 10/)).toBeInTheDocument();
    expect(screen.getByText("Тренировочный CTF")).toBeInTheDocument();
    expect(screen.getByText("Контрольная точка 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Продолжить/i })).toHaveAttribute(
      "href",
      "/participant/test/test-1",
    );
    expect(screen.getByText(/Зачтено 5 из 8/)).toBeInTheDocument();
    expect(screen.getByText(/Ожидает подтверждения: 2/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Перейти/i })).toHaveAttribute(
      "href",
      "/participant/rating?tab=labs",
    );
    expect(screen.getByText("Лекция 5: Криптография")).toBeInTheDocument();
    expect(screen.queryByText(/Ожидается подтверждение привязки/)).not.toBeInTheDocument();
  });

  it("renders binding warning banner and empty states for pending binding verification", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      bindingStatus: "PENDING_BINDING_VERIFICATION",
      currentGrade: null,
      activeCompetitions: [],
      upcomingCompetitions: [],
      availableTests: [],
      recentMaterials: [],
      labsSummary: { completedCount: 0, totalCount: 8, pendingCount: 0 },
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Ожидается подтверждение привязки")).toBeInTheDocument();
    expect(
      screen.getByText(/Сейчас нет активных или запланированных соревнований/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Все опубликованные тесты уже пройдены или пока не открыты/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Опубликованных материалов пока нет/i)).toBeInTheDocument();
  });

  it("renders error state and retries loading when clicking retry", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard)
      .mockRejectedValueOnce(new Error("Ошибка сети"))
      .mockResolvedValueOnce(sampleDashboard);

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Не удалось загрузить сводку студента")).toBeInTheDocument();
    expect(screen.getByText("Ошибка сети")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("Весенний CTF")).toBeInTheDocument();
  });

  it("renders required test badge for locked active competition", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      activeCompetitions: [
        {
          ...sampleDashboard.activeCompetitions[0],
          accessLocked: true,
        },
      ],
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Требуется тест")).toBeInTheDocument();
    expect(
      screen.getByText("Доступ к задачам откроется после прохождения теста"),
    ).toBeInTheDocument();
  });

  it("shows honors threshold note when score reaches grade 5 threshold without L/K requirement", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      totalScore: 88,
      currentGrade: 4,
      nextGrade: 5,
      pointsToNextGrade: 0,
      gradeTargets: [
        { grade: 3, threshold: 50, pointsRemaining: 0, achieved: true },
        { grade: 4, threshold: 70, pointsRemaining: 0, achieved: true },
        { grade: 5, threshold: 85, pointsRemaining: 0, achieved: false },
      ],
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("Баллов достаточно для «5», нужно также ЛР ≥ 60% и КТ ≥ 60%"),
    ).toBeInTheDocument();
    expect(screen.getByText("Нужно ЛР ≥ 60% и КТ ≥ 60%")).toBeInTheDocument();
  });

  it("opens What-If calculator collapsed by default and recalculates grade live with reset", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    const toggleButton = await screen.findByRole("button", { name: /Калькулятор «Что если\?»/i });
    expect(screen.queryByLabelText("Лабораторные (ЛР)")).not.toBeInTheDocument();

    await user.click(toggleButton);

    const labSlider = screen.getByRole("slider", { name: "Лабораторные (ЛР)" });
    const ktSlider = screen.getByRole("slider", { name: "Контрольные точки (КТ)" });
    const ctfSlider = screen.getByRole("slider", { name: "CTF" });
    const eligibleCheckbox = screen.getByRole("checkbox", { name: /Все 8 ЛР зачтены/i });
    const resetButton = screen.getByRole("button", { name: /Сбросить/i });

    expect(labSlider).toBeInTheDocument();
    expect(ktSlider).toBeInTheDocument();
    expect(ctfSlider).toBeInTheDocument();
    expect(eligibleCheckbox).toBeChecked();
    expect(resetButton).toBeDisabled();

    // Raise KT from 25 to 35 (ktMax 40): K% = 87.5%, S = 31.47 + 21.875 + 20 = 73.35 -> grade 4
    fireEvent.change(ktSlider, { target: { value: "35" } });

    expect(await screen.findByText("Прогноз")).toBeInTheDocument();
    expect(screen.getByText("73.35 / 100 баллов")).toBeInTheDocument();
    expect(screen.getByText(/Прогноз оценки: 4/i)).toBeInTheDocument();
    expect(resetButton).toBeEnabled();

    await user.click(resetButton);
    expect(screen.queryByText("Прогноз")).not.toBeInTheDocument();
    expect(screen.getByText("67.1 / 100 баллов")).toBeInTheDocument();
    expect(resetButton).toBeDisabled();
  });

  it("switches forecast to ineligible when unchecking mandatory 8 labs", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: /Калькулятор «Что если\?»/i }));
    const checkbox = screen.getByRole("checkbox", { name: /Все 8 ЛР зачтены/i });

    await user.click(checkbox);
    expect(screen.getByText("Прогноз: недопуск")).toBeInTheDocument();
    expect(screen.getByText(/Без зачёта всех 8 обязательных ЛР/i)).toBeInTheDocument();

    await user.click(checkbox);
    expect(screen.queryByText("Прогноз")).not.toBeInTheDocument();
  });

  it("shows honors condition note when score reaches grade 5 without L% or K% >= 60%", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: /Калькулятор «Что если\?»/i }));
    fireEvent.change(screen.getByRole("slider", { name: "Лабораторные (ЛР)" }), {
      target: { value: "143" },
    });
    fireEvent.change(screen.getByRole("slider", { name: "Контрольные точки (КТ)" }), {
      target: { value: "20" },
    });
    fireEvent.change(screen.getByRole("slider", { name: "CTF" }), {
      target: { value: "40" },
    });

    // L=100%, K=50%, C=100%, S=87.5 -> grade 4, missing K% >= 60%
    expect(screen.getByText("87.5 / 100 баллов")).toBeInTheDocument();
    expect(screen.getByText(/Не выполнено условие для «5»:.*КТ ≥ 60%/i)).toBeInTheDocument();
  });

  it("shows examScore override note and over-norm CTF note inside calculator", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      ctfScore: 60,
      ctfNorm: 40,
      examScore: 4,
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: /Калькулятор «Что если\?»/i }));
    expect(
      screen.getByText(/Накопительная: 4 · С учётом экзамена \(оценка 4\): итог 4/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/уже 60 б\. при норме 40/i)).toBeInTheDocument();

    // Lower KT so cumulative drops to 2 while exam stays 4 -> headline and targets stay consistent with finalGrade 4
    fireEvent.change(screen.getByRole("slider", { name: "Контрольные точки (КТ)" }), {
      target: { value: "0" },
    });
    expect(
      screen.getByText(/Накопительная: 3 · С учётом экзамена \(оценка 4\): итог 4/i),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider", { name: "Лабораторные (ЛР)" }), {
      target: { value: "0" },
    });
    expect(
      screen.getByText(/Накопительная: 2 · С учётом экзамена \(оценка 4\): итог 4/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Прогноз оценки: 4/i)).toBeInTheDocument();
    expect(screen.getByText(/До оценки «5» не хватает/i)).toBeInTheDocument();
  });

  it("allows clearing and typing decimal values in numeric inputs and preserves fractional range step", async () => {
    const user = userEvent.setup();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      ktScore: 25.5,
      ktMax: 100,
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: /Калькулятор «Что если\?»/i }));
    const ktNumberInput = screen.getByRole("spinbutton", {
      name: "Контрольные точки (КТ) (значение)",
    }) as HTMLInputElement;
    const ktSlider = screen.getByRole("slider", {
      name: "Контрольные точки (КТ)",
    }) as HTMLInputElement;

    // Fractional actual score keeps fine slider step so thumb does not snap to integer
    expect(ktSlider.getAttribute("step")).toBe("0.01");

    await user.clear(ktNumberInput);
    expect(ktNumberInput.value).toBe("");

    await user.type(ktNumberInput, "12.5");
    expect(ktNumberInput.value).toBe("12.5");
    expect(ktSlider.value).toBe("12.5");

    await user.tab();
    expect(ktNumberInput.value).toBe("12.5");
  });

  it.each(["PENDING_BINDING_VERIFICATION", "UNLINKED", "BLOCKED", "DISQUALIFIED"])(
    "hides calculator button when bindingStatus is %s",
    async (bindingStatus) => {
      vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
        ...sampleDashboard,
        bindingStatus,
        currentGrade: null,
      });

      render(
        <MemoryRouter>
          <ParticipantDashboardPage />
        </MemoryRouter>,
      );

      expect(await screen.findByText("Прогресс и цель до следующей оценки")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Калькулятор «Что если\?»/i }),
      ).not.toBeInTheDocument();
    },
  );

  it("renders CTF Wrapped banner when available and showBanner are true", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);
    vi.mocked(wrappedApi.getStatus).mockResolvedValue({
      available: true,
      showBanner: true,
      periodTitle: "Осень 2026",
      telegramLinked: true,
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    const bannerLink = await screen.findByRole("link", { name: /Осень 2026 — итоги готовы!/i });
    expect(bannerLink).toHaveAttribute("href", "/participant/wrapped");
    expect(screen.getByText(/Открыть итоги/i)).toBeInTheDocument();
  });

  it("falls back to default heading when wrapped periodTitle is blank", async () => {
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);
    vi.mocked(wrappedApi.getStatus).mockResolvedValue({
      available: true,
      showBanner: true,
      periodTitle: "   ",
      telegramLinked: false,
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    const bannerLink = await screen.findByRole("link", { name: /Ваши итоги семестра готовы!/i });
    expect(bannerLink).toHaveAttribute("href", "/participant/wrapped");
  });

  it.each([
    { available: false, showBanner: true },
    { available: true, showBanner: false },
    { available: false, showBanner: false },
  ])(
    "hides CTF Wrapped banner when available=$available and showBanner=$showBanner",
    async ({ available, showBanner }) => {
      vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue(sampleDashboard);
      vi.mocked(wrappedApi.getStatus).mockResolvedValue({
        available,
        showBanner,
        periodTitle: "Осень 2026",
        telegramLinked: false,
      });

      render(
        <MemoryRouter>
          <ParticipantDashboardPage />
        </MemoryRouter>,
      );

      expect(await screen.findByText("Что делать сейчас")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /итоги готовы!/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Открыть итоги/i)).not.toBeInTheDocument();
    },
  );

  it("renders live ongoing class banner linking directly to schedule session", async () => {
    const now = Date.now();
    vi.mocked(studentDashboardApi.getDashboard).mockResolvedValue({
      ...sampleDashboard,
      currentSession: {
        id: "sched-42",
        sessionType: "PRACTICE",
        cycleNumber: 3,
        title: "Веб-уязвимости",
        location: "Ауд. 402",
        description: "Практика по SQLi",
        startsAt: new Date(now - 10 * 60_000).toISOString(),
        endsAt: new Date(now + 45 * 60_000).toISOString(),
        myAttendanceStatus: null,
        canCheckIn: true,
        materialsCount: 2,
      },
    });
    vi.mocked(wrappedApi.getStatus).mockResolvedValue({
      available: false,
      showBanner: false,
      periodTitle: "Осень 2026",
      telegramLinked: false,
    });

    render(
      <MemoryRouter>
        <ParticipantDashboardPage />
      </MemoryRouter>,
    );

    const banner = await screen.findByTestId("current-class-banner");
    expect(banner).toHaveAttribute("href", "/participant/schedule?session=sched-42");
    expect(banner).toHaveTextContent("Идёт сейчас");
    expect(banner).toHaveTextContent("Веб-уязвимости");
    expect(banner).toHaveTextContent(/Осталось \d+ мин/);
  });
});
