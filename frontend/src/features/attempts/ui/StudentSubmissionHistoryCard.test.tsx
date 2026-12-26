import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AttemptHistoryEntry } from "@/shared/api/services/attempts";
import { StudentSubmissionHistoryCard } from "./StudentSubmissionHistoryCard";

const historyFixture: AttemptHistoryEntry[] = [
  {
    attemptId: "a-1",
    challengeId: "t-1",
    challengeTitle: "Задание 1",
    correct: true,
    earnedPoints: 7,
    submittedAt: "2026-12-26T11:20:00Z",
    competitionId: "c-rated",
    competitionTitle: "CTF Весна",
    testCompetition: false,
  },
  {
    attemptId: "a-2",
    challengeId: "t-2",
    challengeTitle: "Задание 2",
    correct: true,
    earnedPoints: 4,
    submittedAt: "2026-12-26T11:15:00Z",
    competitionId: "c-test",
    competitionTitle: "Тренировочный CTF",
    testCompetition: true,
  },
  {
    attemptId: "a-3",
    challengeId: "t-3",
    challengeTitle: "Задание 3",
    correct: false,
    earnedPoints: 0,
    submittedAt: "2026-12-26T11:10:00Z",
    competitionId: "c-deleted",
    competitionTitle: null,
    testCompetition: false,
  },
];

describe("StudentSubmissionHistoryCard", () => {
  it("shows CTF labels, test badge, fallback for missing title, and rated-only sum when ALL is mixed", async () => {
    const user = userEvent.setup();
    render(<StudentSubmissionHistoryCard history={historyFixture} onRetry={vi.fn()} />);

    const list = screen.getByRole("list");
    expect(within(list).getByText("CTF Весна")).toBeInTheDocument();
    expect(within(list).getByText("Тренировочный CTF")).toBeInTheDocument();
    expect(within(list).getByText("Тестовое")).toBeInTheDocument();
    expect(within(list).getByText("Без соревнования")).toBeInTheDocument();

    const summary = screen.getByLabelText("Сводка сабмитов");
    expect(within(summary).getByText("3")).toBeInTheDocument();
    expect(within(summary).getByText("2")).toBeInTheDocument();
    expect(within(summary).getByText("1")).toBeInTheDocument();
    expect(within(summary).getByText("+7 б.")).toBeInTheDocument();
    expect(within(summary).getByText("зач.")).toHaveAttribute(
      "title",
      "Тестовые попытки не входят в зачётный итог",
    );

    await user.selectOptions(screen.getByLabelText("Фильтр по CTF"), "c-test");
    expect(within(summary).getByText("+4 б.")).toBeInTheDocument();
    expect(within(summary).queryByText("зач.")).not.toBeInTheDocument();
    expect(screen.getByText("1 / 3")).toBeInTheDocument();
  });

  it("toggles quick status chips without collapsing the opposite summary count", async () => {
    const user = userEvent.setup();
    render(<StudentSubmissionHistoryCard history={historyFixture} onRetry={vi.fn()} />);

    const summary = screen.getByLabelText("Сводка сабмитов");
    const correctChip = within(summary).getByRole("button", { name: /Верно/ });
    const incorrectChip = within(summary).getByRole("button", { name: /Неверно/ });

    await user.click(correctChip);
    expect(correctChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.queryByText("Задание 3")).not.toBeInTheDocument();
    expect(within(summary).getByText("1")).toBeInTheDocument();

    const header = screen.getByText("История сабмитов CTF").parentElement!;
    await user.click(correctChip);
    expect(correctChip).toHaveAttribute("aria-pressed", "false");
    expect(within(header).getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Задание 3")).toBeInTheDocument();

    await user.click(incorrectChip);
    expect(screen.getByText("Задание 3")).toBeInTheDocument();
    expect(screen.queryByText("Задание 1")).not.toBeInTheDocument();
  });

  it("sorts rows, shows reset button only when modified, and restores defaults on reset", async () => {
    const user = userEvent.setup();
    render(<StudentSubmissionHistoryCard history={historyFixture} onRetry={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /Сбросить/ })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Сортировка сабмитов"), "oldest");
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getByText("Задание 3")).toBeInTheDocument();
    expect(within(items[2]).getByText("Задание 1")).toBeInTheDocument();

    const resetBtn = screen.getByRole("button", { name: /Сбросить/ });
    await user.click(resetBtn);
    const resetItems = screen.getAllByRole("listitem");
    expect(within(resetItems[0]).getByText("Задание 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Сбросить/ })).not.toBeInTheDocument();
  });

  it("uses compact responsive select sizing so controls do not stack at full width on desktop", () => {
    render(<StudentSubmissionHistoryCard history={historyFixture} onRetry={vi.fn()} />);

    expect(screen.getByLabelText("Фильтр по CTF")).toHaveClass("sm:flex-1", "sm:w-auto");
    expect(screen.getByLabelText("Фильтр по результату")).toHaveClass("sm:w-auto");
    expect(screen.getByLabelText("Сортировка сабмитов")).toHaveClass("sm:w-auto");
  });

  it("shows rated-only 0 sum with зач. when history has only test attempts under ALL", async () => {
    const user = userEvent.setup();
    render(<StudentSubmissionHistoryCard history={[historyFixture[1]]} onRetry={vi.fn()} />);

    const summary = screen.getByLabelText("Сводка сабмитов");
    expect(within(summary).getByText("0 б.")).toBeInTheDocument();
    expect(within(summary).getByText("зач.")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Фильтр по CTF"), "c-test");
    expect(within(summary).getByText("+4 б.")).toBeInTheDocument();
    expect(within(summary).queryByText("зач.")).not.toBeInTheDocument();
  });

  it("shows filtered empty state, default empty state, and retryable error state", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <StudentSubmissionHistoryCard
        history={[historyFixture[0]]}
        onRetry={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("Фильтр по результату"), "incorrect");
    expect(screen.getByText("По выбранным фильтрам сабмитов нет.")).toBeInTheDocument();

    rerender(<StudentSubmissionHistoryCard history={[]} onRetry={vi.fn()} />);
    expect(screen.getByText("Нет отправленных флагов или решений.")).toBeInTheDocument();

    const onRetry = vi.fn();
    rerender(
      <StudentSubmissionHistoryCard history={[]} error="Ошибка загрузки" onRetry={onRetry} />,
    );
    expect(screen.getByText("Ошибка загрузки")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Повторить" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
