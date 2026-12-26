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
});
