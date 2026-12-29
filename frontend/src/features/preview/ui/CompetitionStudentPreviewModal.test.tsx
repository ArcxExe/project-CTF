import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Challenge } from "@/shared/api/services/challenges";
import type { Competition } from "@/shared/types/competition";
import type { Group } from "@/shared/types/education";
import { CompetitionStudentPreviewModal } from "./CompetitionStudentPreviewModal";

const groups: Group[] = [
  { id: "g-1", name: "ИБ-301", streamId: "f-1" },
  { id: "g-2", name: "ИБ-302", streamId: "f-2" },
];

const tasks: Challenge[] = [
  {
    id: "t-1",
    title: "SQL Injection 101",
    category: "Web",
    points: 100,
    baseScore: 100,
    difficulty: "easy",
    description: "Find the flag",
    createdAt: "2026-12-01T00:00:00Z",
  },
];

const competition: Competition = {
  id: "c-1",
  title: "Осень CTF",
  description: "Учебное соревнование",
  status: "active",
  startsAt: null,
  endsAt: null,
  taskIds: ["t-1"],
  ratingVisible: true,
  promoCodesEnabled: false,
  sumTestPoints: false,
  leaderboardHidden: false,
  hiddenStudentIds: [],
  visibilityScope: "TARGETED",
  targetGroupIds: ["g-1"],
};

describe("CompetitionStudentPreviewModal", () => {
  it("renders read-only banner, checks group visibility, and disables submit button", () => {
    const onClose = vi.fn();

    render(
      <CompetitionStudentPreviewModal
        open
        onClose={onClose}
        competition={competition}
        tasks={tasks}
        groups={groups}
      />,
    );

    expect(screen.getByText(/Отправка флагов и попыток отключена/i)).toBeTruthy();
    expect(screen.getByText("SQL Injection 101")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Отправка флагов отключена/i }).hasAttribute("disabled"),
    ).toBe(true);

    const groupSelect = screen.getByLabelText("Группа для предпросмотра");
    fireEvent.change(groupSelect, { target: { value: "g-1" } });
    expect(screen.getByText(/входит в список допущенных/i)).toBeTruthy();

    fireEvent.change(groupSelect, { target: { value: "g-2" } });
    expect(screen.getByText(/НЕ входит в список допущенных/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Выйти" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
