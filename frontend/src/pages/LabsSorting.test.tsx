import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradebookApi } from "@/shared/api/services/gradebook";
import { groupsApi } from "@/shared/api/services/groups";
import { labScoresApi, type LabScore } from "@/shared/api/services/labScores";
import { studentsApi } from "@/shared/api/services/students";
import type { Student } from "@/shared/types/education";
import { AdminLabsPage } from "./AdminPages";
import { ParticipantLabsPage } from "./ParticipantPages";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/features/gradebook/GradebookView", () => ({
  GradebookView: () => <div data-testid="gradebook-stub">Gradebook</div>,
}));

vi.mock("@/shared/api/services/labScores", () => ({
  labScoresApi: {
    getAllScores: vi.fn(),
    getParticipantScores: vi.fn(),
    setScore: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/gradebook", () => ({
  gradebookApi: {
    getGradebook: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    getAll: vi.fn(),
  },
}));

const makeScore = (studentId: string, studentName: string, score = 50): LabScore => ({
  studentId,
  studentCode: `ST-${studentId}`,
  studentName,
  groupName: "ИБ-101",
  status: "active",
  score,
  v1Coefficient: 0.35,
});

const makeStudent = (id: string, fullName: string): Student => ({
  id,
  fullName,
  nickname: `nick_${id}`,
  email: `${id}@example.com`,
  group: "ИБ-101",
  stream: "Поток 1",
  status: "active",
});

describe("Labs views alphabetical student sorting", () => {
  const unsortedScores: LabScore[] = [
    makeScore("1", "Яковлев Иван"),
    makeScore("2", "Ёлкин Сергей"),
    makeScore("3", "Егоров Андрей"),
    makeScore("4", "Абрамов Дмитрий"),
  ];

  const unsortedStudents: Student[] = [
    makeStudent("1", "Яковлев Иван"),
    makeStudent("2", "Ёлкин Сергей"),
    makeStudent("3", "Егоров Андрей"),
    makeStudent("4", "Абрамов Дмитрий"),
  ];

  const expectedOrder = [
    "Абрамов Дмитрий",
    "Егоров Андрей",
    "Ёлкин Сергей",
    "Яковлев Иван",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(labScoresApi.getAllScores).mockResolvedValue(unsortedScores);
    vi.mocked(labScoresApi.getParticipantScores).mockResolvedValue(unsortedScores);
    vi.mocked(studentsApi.getAll).mockResolvedValue(unsortedStudents);
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101" } as never]);
  });

  it("sorts AdminLabsPage summary table and modal student picker alphabetically", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <AdminLabsPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Сводная таблица баллов ЛР" }));

    await waitFor(() => expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0));

    const tableNames = Array.from(container.querySelectorAll("tbody tr")).map((tr) =>
      tr.querySelector("td:first-child")?.textContent?.trim(),
    );
    expect(tableNames).toEqual(expectedOrder);

    await user.click(screen.getByRole("button", { name: /Задать баллы/i }));
    const dialog = screen.getByRole("dialog");
    const select = within(dialog).getByRole("combobox");
    const optionTexts = Array.from(select.querySelectorAll("optgroup option")).map((opt) =>
      opt.textContent?.trim(),
    );
    expect(optionTexts.map((t) => t?.split(" (")[0])).toEqual(expectedOrder);
  });

  it("sorts ParticipantLabsPage summary table alphabetically", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <ParticipantLabsPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Сводная таблица ЛР" }));

    await waitFor(() => expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0));

    const tableNames = Array.from(container.querySelectorAll("tbody tr")).map((tr) =>
      tr.querySelector("td:first-child")?.textContent?.trim(),
    );
    expect(tableNames).toEqual(expectedOrder);
  });
});
