import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { studentsApi, type AdminStudentAttempt } from "@/shared/api/services/students";
import type { Student } from "@/shared/types/education";
import { StudentAttemptsModal } from "./StudentAttemptsModal";

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getStudentAttempts: vi.fn(),
  },
}));

const sampleStudent: Student = {
  id: "s-1",
  fullName: "Иванов Иван",
  group: "ИБ-101",
  stream: "Поток 1",
  nickname: "ivan",
  email: "ivan@example.com",
  status: "active",
};

const sampleAttempts: AdminStudentAttempt[] = [
  {
    id: "a-1",
    taskId: "t-1",
    taskTitle: "SQL Injection 101",
    competitionId: "c-1",
    competitionTitle: "Неделя 1",
    submittedFlag: "CTF{correct_flag}",
    isCorrect: true,
    scoreAwarded: 150,
    submittedAt: "2026-05-01T10:05:00Z",
    signals: [],
  },
  {
    id: "a-2",
    taskId: "t-2",
    taskTitle: "Crypto RSA",
    competitionId: "c-1",
    competitionTitle: "Неделя 1",
    submittedFlag: "CTF{wrong_shared}",
    isCorrect: false,
    scoreAwarded: 0,
    submittedAt: "2026-05-01T10:00:20Z",
    signals: ["Частые попытки (4 за 30 с)", "Совпадение неверного флага с другим студентом"],
  },
];

describe("StudentAttemptsModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(studentsApi.getStudentAttempts).mockResolvedValue(sampleAttempts);
  });

  it("loads and renders attempts with anti-cheat signal badges", async () => {
    render(<StudentAttemptsModal student={sampleStudent} onClose={vi.fn()} />);

    const dialog = await screen.findByRole("dialog", { name: "Попытки студента: Иванов Иван" });
    expect(await within(dialog).findByText("SQL Injection 101")).toBeInTheDocument();
    expect(within(dialog).getByText("CTF{correct_flag}")).toBeInTheDocument();
    expect(within(dialog).getByText("Crypto RSA")).toBeInTheDocument();
    expect(within(dialog).getByText("CTF{wrong_shared}")).toBeInTheDocument();
    expect(within(dialog).getByText("Частые попытки (4 за 30 с)")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Совпадение неверного флага с другим студентом"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Сигналов: 1")).toBeInTheDocument();
  });

  it("filters attempts by result and task search", async () => {
    const user = userEvent.setup();
    render(<StudentAttemptsModal student={sampleStudent} onClose={vi.fn()} />);

    const dialog = await screen.findByRole("dialog", { name: "Попытки студента: Иванов Иван" });
    expect(await within(dialog).findByText("SQL Injection 101")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Неверно" }));
    expect(within(dialog).queryByText("SQL Injection 101")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Crypto RSA")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Верно" }));
    expect(within(dialog).getByText("SQL Injection 101")).toBeInTheDocument();
    expect(within(dialog).queryByText("Crypto RSA")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Все" }));
    const search = within(dialog).getByPlaceholderText(/Название задания/i);
    await user.type(search, "rsa");
    expect(within(dialog).queryByText("SQL Injection 101")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Crypto RSA")).toBeInTheDocument();
  });

  it("renders error state with retry button when request fails", async () => {
    const user = userEvent.setup();
    vi.mocked(studentsApi.getStudentAttempts)
      .mockRejectedValueOnce(new Error("Ошибка сервера"))
      .mockResolvedValueOnce(sampleAttempts);

    render(<StudentAttemptsModal student={sampleStudent} onClose={vi.fn()} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ошибка сервера");

    await user.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() => {
      expect(screen.getByText("SQL Injection 101")).toBeInTheDocument();
    });
  });

  it("renders empty state when student has no attempts", async () => {
    vi.mocked(studentsApi.getStudentAttempts).mockResolvedValue([]);
    render(<StudentAttemptsModal student={sampleStudent} onClose={vi.fn()} />);

    expect(
      await screen.findByText("У студента пока нет отправленных попыток."),
    ).toBeInTheDocument();
  });
});
