import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  studentDashboardApi,
  type StudentDashboardResponse,
} from "@/shared/api/services/studentDashboard";
import { ParticipantDashboardPage } from "./ParticipantDashboardPage";

vi.mock("@/shared/api/services/studentDashboard", () => ({
  studentDashboardApi: {
    getDashboard: vi.fn(),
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
});
