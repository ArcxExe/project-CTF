import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantCtfPage } from "./ParticipantCtfPage";
import { competitionsApi } from "@/shared/api/services/competitions";
import { attemptsApi } from "@/shared/api/services/attempts";
import type { Competition } from "@/shared/types/competition";
import type { Challenge } from "@/shared/api/services/challenges";

vi.mock("@/shared/api/services/competitions", () => ({
  competitionsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/attempts", () => ({
  attemptsApi: {
    getHistory: vi.fn(),
  },
}));

const makeTask = (id: string, title: string, category: string): Challenge => ({
  id,
  title,
  description: `Description for ${title}`,
  category,
  difficulty: "easy",
  baseScore: 100,
  points: 100,
  createdAt: "2026-12-01T10:00:00Z",
});

const makeCompetition = (
  id: string,
  title: string,
  tasks: Challenge[],
  endsAt: string | null = null,
): Competition => ({
  id,
  title,
  description: `Description for ${title}`,
  status: "active",
  startsAt: "2026-12-01T10:00:00Z",
  endsAt,
  ratingVisible: true,
  promoCodesEnabled: true,
  sumTestPoints: false,
  leaderboardHidden: false,
  hiddenStudentIds: [],
  tasks,
});

describe("ParticipantCtfPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(attemptsApi.getHistory).mockResolvedValue([]);
  });

  it("does not render CTF selector when only one active competition has tasks", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Single", [makeTask("t1", "Task 1", "Web")]),
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("CTF Single")).toBeInTheDocument();
    expect(screen.queryByRole("tablist", { name: "Выбор соревнования CTF" })).not.toBeInTheDocument();
  });

  it("renders CTF selector when multiple active competitions have tasks and filters by selected CTF", async () => {
    const user = userEvent.setup();
    const futureEnd = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition(
        "c1",
        "CTF Тренировочный",
        [makeTask("t1", "Train Web Task", "Web"), makeTask("t2", "Train Crypto Task", "Crypto")],
      ),
      makeCompetition(
        "c2",
        "CTF Финал",
        [makeTask("t3", "Final Forensics Task", "Forensics")],
        futureEnd,
      ),
    ]);

    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      {
        attemptId: "a1",
        challengeId: "t1",
        challengeTitle: "Train Web Task",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-10T10:00:00Z",
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const ctfTablist = await screen.findByRole("tablist", { name: "Выбор соревнования CTF" });
    expect(ctfTablist).toBeInTheDocument();

    const tabs = within(ctfTablist).getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveTextContent("Все CTF");
    expect(tabs[0]).toHaveTextContent("1/3");
    expect(tabs[1]).toHaveTextContent("CTF Тренировочный");
    expect(tabs[1]).toHaveTextContent("1/2");
    expect(tabs[2]).toHaveTextContent("CTF Финал");
    expect(tabs[2]).toHaveTextContent("0/1");

    expect(screen.getByText("Решено 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CTF Тренировочный" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CTF Финал" })).toBeInTheDocument();

    await user.click(tabs[2]);

    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Решено 0 из 1")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "CTF Тренировочный" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CTF Финал" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("До завершения:");

    const topicTablist = screen.getByRole("tablist", { name: "Выбор темы заданий" });
    expect(within(topicTablist).getByRole("tab", { name: /Forensics/ })).toBeInTheDocument();
    expect(within(topicTablist).queryByRole("tab", { name: /Crypto/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Сбросить фильтры/i }));

    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Решено 1 из 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CTF Тренировочный" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CTF Финал" })).toBeInTheDocument();
  });

  it("toggles competition description visibility independently and persists across remounts", async () => {
    const user = userEvent.setup();

    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Первый", [makeTask("t1", "Task 1", "Web")]),
      makeCompetition("c2", "CTF Второй", [makeTask("t2", "Task 2", "Crypto")]),
    ]);

    const { unmount } = render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Description for CTF Первый")).toBeInTheDocument();
    expect(screen.getByText("Description for CTF Второй")).toBeInTheDocument();

    const hideButtons = screen.getAllByRole("button", { name: "Скрыть описание" });
    await user.click(hideButtons[0]);

    expect(screen.queryByText("Description for CTF Первый")).not.toBeInTheDocument();
    expect(screen.getByText("Description for CTF Второй")).toBeInTheDocument();

    unmount();

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Description for CTF Второй")).toBeInTheDocument();
    expect(screen.queryByText("Description for CTF Первый")).not.toBeInTheDocument();

    const showButton = screen.getByRole("button", { name: "Показать описание" });
    await user.click(showButton);

    expect(screen.getByText("Description for CTF Первый")).toBeInTheDocument();
  });

  it("shows badge, notice, and accurate solved count for a single active testMode competition", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        ...makeCompetition("c-test", "CTF Практика", [makeTask("t1", "Practice Task", "Web")]),
        testMode: true,
      },
    ]);
    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      {
        attemptId: "a-test",
        challengeId: "t1",
        challengeTitle: "Practice Task",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-26T10:00:00Z",
        competitionId: "c-test",
        testCompetition: true,
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("CTF Практика")).toBeInTheDocument();
    expect(screen.getByText("Тестовое CTF")).toBeInTheDocument();
    expect(
      screen.getByText("Тестовое CTF: баллы условные и не учитываются в общем рейтинге, ведомости и играх."),
    ).toBeInTheDocument();
    expect(screen.getByText("Решено 1 из 1")).toBeInTheDocument();
  });

  it("isolates solved counts when a shared task is solved only in a testMode competition", async () => {
    const sharedTask = makeTask("shared-1", "Shared Task", "Web");
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        ...makeCompetition("c-test", "Тест", [sharedTask]),
        testMode: true,
      },
      {
        ...makeCompetition("c-rated", "Боевой", [sharedTask]),
        testMode: false,
      },
    ]);
    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      {
        attemptId: "a-test",
        challengeId: "shared-1",
        challengeTitle: "Shared Task",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-26T10:00:00Z",
        competitionId: "c-test",
        testCompetition: true,
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const ctfTablist = await screen.findByRole("tablist", { name: "Выбор соревнования CTF" });
    const tabs = within(ctfTablist).getAllByRole("tab");
    expect(tabs[0]).toHaveTextContent("1/2");
    expect(tabs[1]).toHaveTextContent("Тест (тестовое)");
    expect(tabs[1]).toHaveTextContent("1/1");
    expect(tabs[2]).toHaveTextContent("Боевой");
    expect(tabs[2]).toHaveTextContent("0/1");

    const topicTablist = screen.getByRole("tablist", { name: "Выбор темы заданий" });
    const webChip = within(topicTablist).getByRole("tab", { name: /Web/ });
    expect(webChip).toHaveTextContent("1/2");
    expect(webChip).not.toHaveTextContent("✓");
  });

  it("does not count legacy attempts without competitionId as solved inside a testMode competition", async () => {
    const sharedTask = makeTask("shared-1", "Shared Task", "Web");
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        ...makeCompetition("c-test", "Тест", [sharedTask]),
        testMode: true,
      },
      {
        ...makeCompetition("c-rated", "Боевой", [sharedTask]),
        testMode: false,
      },
    ]);
    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      {
        attemptId: "a-legacy",
        challengeId: "shared-1",
        challengeTitle: "Shared Task",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-26T10:00:00Z",
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const ctfTablist = await screen.findByRole("tablist", { name: "Выбор соревнования CTF" });
    const tabs = within(ctfTablist).getAllByRole("tab");
    expect(tabs[0]).toHaveTextContent("1/2");
    expect(tabs[1]).toHaveTextContent("Тест (тестовое)");
    expect(tabs[1]).toHaveTextContent("0/1");
    expect(tabs[2]).toHaveTextContent("Боевой");
    expect(tabs[2]).toHaveTextContent("1/1");
  });

  it("renders blurred locked gate with required test link for a single locked competition", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        ...makeCompetition("c-locked", "CTF Допуск", []),
        tasksCount: 5,
        accessLocked: true,
        requiredTests: [
          {
            testId: "t-req-1",
            title: "Входной тест",
            passingScore: 50,
            bestScore: null,
            attemptStatus: "NOT_STARTED",
            passed: false,
          },
        ],
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const gate = await screen.findByTestId("locked-ctf-gate-c-locked");
    expect(gate).toBeInTheDocument();
    expect(within(gate).getByText("Доступ к «CTF Допуск» ограничен")).toBeInTheDocument();
    expect(within(gate).getByText("Пройдите тест на проходной балл, чтобы открыть задания CTF.")).toBeInTheDocument();
    expect(within(gate).getByText("Входной тест")).toBeInTheDocument();
    expect(within(gate).getByText("Проходной балл: 50 · Не пройден")).toBeInTheDocument();
    expect(within(gate).getByRole("link", { name: "Пройти тест" })).toHaveAttribute(
      "href",
      "/participant/test/t-req-1",
    );
    expect(screen.queryByText("По выбранным фильтрам задания не найдены.")).not.toBeInTheDocument();
    expect(screen.getByText("Требуется допуск")).toBeInTheDocument();
  });

  it("shows statuses for multiple required tests on a locked competition", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      {
        ...makeCompetition("c-multi", "CTF Мульти", []),
        tasksCount: 4,
        accessLocked: true,
        requiredTests: [
          {
            testId: "t-ok",
            title: "Тест 1",
            passingScore: 40,
            bestScore: 55,
            attemptStatus: "COMPLETED",
            passed: true,
          },
          {
            testId: "t-pending",
            title: "Тест 2",
            passingScore: 50,
            bestScore: null,
            attemptStatus: "PENDING_REVIEW",
            passed: false,
          },
          {
            testId: "t-fail",
            title: "Тест 3",
            passingScore: 60,
            bestScore: 49.5,
            attemptStatus: "COMPLETED",
            passed: false,
          },
        ],
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const gate = await screen.findByTestId("locked-ctf-gate-c-multi");
    expect(
      within(gate).getByText("Пройдите все обязательные тесты на проходной балл, чтобы открыть задания CTF."),
    ).toBeInTheDocument();
    expect(within(gate).getByText("Пройден · 55 / 40 б.")).toBeInTheDocument();
    expect(
      within(gate).getByText("Проходной балл: 50 · Ожидает проверки преподавателем"),
    ).toBeInTheDocument();
    expect(
      within(gate).getByText("Проходной балл: 60 · Набрано 49.5 б. (недостаточно)"),
    ).toBeInTheDocument();
    expect(within(gate).getByRole("link", { name: "Статус проверки" })).toHaveAttribute(
      "href",
      "/participant/test/t-pending",
    );
    expect(within(gate).getByRole("link", { name: "Результат" })).toHaveAttribute(
      "href",
      "/participant/test/t-fail",
    );
  });

  it("renders both unlocked competition tasks and locked competition gate in selector ribbon", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c-open", "Открытый CTF", [makeTask("t1", "Open Web Task", "Web")]),
      {
        ...makeCompetition("c-closed", "Закрытый CTF", []),
        tasksCount: 3,
        accessLocked: true,
        requiredTests: [
          {
            testId: "t-gate",
            title: "Допуск",
            passingScore: 50,
            bestScore: null,
            attemptStatus: "NOT_STARTED",
            passed: false,
          },
        ],
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    const ctfTablist = await screen.findByRole("tablist", { name: "Выбор соревнования CTF" });
    const tabs = within(ctfTablist).getAllByRole("tab");
    expect(tabs[1]).toHaveTextContent("Открытый CTF");
    expect(tabs[1]).toHaveTextContent("0/1");
    expect(tabs[2]).toHaveTextContent("Закрытый CTF");
    expect(tabs[2]).toHaveTextContent("Закрыто");

    expect(screen.getByText("Open Web Task")).toBeInTheDocument();
    expect(screen.getByTestId("locked-ctf-gate-c-closed")).toBeInTheDocument();
  });

  it("filters by difficulty chips, syncs query params, shows failed attempts badge, and sets task link aria-label", async () => {
    const user = userEvent.setup();
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Filter", [
        { ...makeTask("t1", "Easy Task", "Web"), difficulty: "easy" },
        { ...makeTask("t2", "Hard Task", "Crypto"), difficulty: "hard" },
        { ...makeTask("t3", "Solved Hard", "Crypto"), difficulty: "hard" },
      ]),
    ]);
    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      {
        attemptId: "a1",
        challengeId: "t2",
        challengeTitle: "Hard Task",
        correct: false,
        earnedPoints: 0,
        submittedAt: "2026-12-10T10:00:00Z",
        competitionId: "c1",
      },
      {
        attemptId: "a2",
        challengeId: "t2",
        challengeTitle: "Hard Task",
        correct: false,
        earnedPoints: 0,
        submittedAt: "2026-12-10T10:01:00Z",
        competitionId: "c1",
      },
      {
        attemptId: "a3",
        challengeId: "t3",
        challengeTitle: "Solved Hard",
        correct: false,
        earnedPoints: 0,
        submittedAt: "2026-12-10T10:00:00Z",
        competitionId: "c1",
      },
      {
        attemptId: "a4",
        challengeId: "t3",
        challengeTitle: "Solved Hard",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-10T10:02:00Z",
        competitionId: "c1",
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Easy Task")).toBeInTheDocument();
    expect(screen.getByText("2 неверные")).toBeInTheDocument();
    expect(screen.queryByText("1 неверная")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Открыть задание «Hard Task»" })).toBeInTheDocument();

    const difficultyGroup = screen.getByRole("group", { name: "Фильтр по сложности" });
    const hardChip = within(difficultyGroup).getByRole("button", { name: "Сложная" });
    expect(hardChip).toHaveAttribute("aria-pressed", "false");

    await user.click(hardChip);
    expect(hardChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Easy Task")).not.toBeInTheDocument();
    expect(screen.getByText("Hard Task")).toBeInTheDocument();
    expect(screen.getByText("Solved Hard")).toBeInTheDocument();
  });

  it("shows failed attempt badges with Russian pluralization, continue label, and accessible links", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Попытки", [
        makeTask("t1", "One Fail", "Web"),
        makeTask("t2", "Two Fails", "Web"),
        makeTask("t5", "Five Fails", "Web"),
        makeTask("t-solved", "Solved After Fails", "Web"),
        makeTask("t-fresh", "Fresh Task", "Web"),
      ]),
    ]);

    const makeFail = (attemptId: string, challengeId: string, challengeTitle: string) => ({
      attemptId,
      challengeId,
      challengeTitle,
      correct: false,
      earnedPoints: 0,
      submittedAt: "2026-12-10T10:00:00Z",
      competitionId: "c1",
    });

    vi.mocked(attemptsApi.getHistory).mockResolvedValue([
      makeFail("f1", "t1", "One Fail"),
      makeFail("f2-1", "t2", "Two Fails"),
      makeFail("f2-2", "t2", "Two Fails"),
      makeFail("f5-1", "t5", "Five Fails"),
      makeFail("f5-2", "t5", "Five Fails"),
      makeFail("f5-3", "t5", "Five Fails"),
      makeFail("f5-4", "t5", "Five Fails"),
      makeFail("f5-5", "t5", "Five Fails"),
      makeFail("fs-1", "t-solved", "Solved After Fails"),
      {
        attemptId: "fs-ok",
        challengeId: "t-solved",
        challengeTitle: "Solved After Fails",
        correct: true,
        earnedPoints: 100,
        submittedAt: "2026-12-10T10:05:00Z",
        competitionId: "c1",
      },
    ]);

    render(
      <MemoryRouter>
        <ParticipantCtfPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("CTF Попытки")).toBeInTheDocument();

    expect(screen.getByText("1 неверная")).toBeInTheDocument();
    expect(screen.getByText("2 неверные")).toBeInTheDocument();
    expect(screen.getByText("5 неверных")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Открыть задание «One Fail»" })).toHaveTextContent(
      "Продолжить →",
    );
    expect(screen.getByRole("link", { name: "Открыть задание «Two Fails»" })).toHaveTextContent(
      "Продолжить →",
    );
    expect(screen.getByRole("link", { name: "Открыть задание «Five Fails»" })).toHaveTextContent(
      "Продолжить →",
    );

    const solvedHeading = screen.getByRole("heading", { name: "Solved After Fails" });
    const solvedCard = solvedHeading.closest(".ui-card") ?? solvedHeading.parentElement?.parentElement?.parentElement?.parentElement;
    expect(solvedCard).not.toBeNull();
    expect(within(solvedCard as HTMLElement).getByText("✓ Решено")).toBeInTheDocument();
    expect(within(solvedCard as HTMLElement).queryByText(/неверн/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Открыть задание «Solved After Fails»" }),
    ).toHaveTextContent("Открыть →");

    const freshLink = screen.getByRole("link", { name: "Открыть задание «Fresh Task»" });
    expect(freshLink).toHaveTextContent("Открыть →");
  });
});
