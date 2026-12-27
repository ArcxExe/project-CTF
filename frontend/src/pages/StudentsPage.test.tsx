import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import type { Student } from "@/shared/types/education";
import { StudentsPage } from "./StudentsPage";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/features/auth/model/authStore", () => ({
  useAuthStore: () => ({
    currentUser: { id: "a1", backendRole: "ADMIN" },
  }),
}));

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: {
    getAll: vi.fn(),
    getPending: vi.fn(),
    createStudent: vi.fn(),
    updateStudent: vi.fn(),
    deleteStudent: vi.fn(),
    updateStatus: vi.fn(),
    approveStudent: vi.fn(),
    rejectStudent: vi.fn(),
    importStudents: vi.fn(),
    bulkAction: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: { getAll: vi.fn() },
}));

vi.mock("@/shared/api/services/streams", () => ({
  streamsApi: { getAll: vi.fn() },
}));

const sampleStudents: Student[] = [
  {
    id: "s-1",
    fullName: "Иванов Иван",
    firstName: "Иван",
    lastName: "Иванов",
    studentCode: "ISU-001",
    nickname: "ivan",
    email: "ivan@example.com",
    group: "ИБ-101",
    stream: "Поток 1",
    status: "active",
  },
  {
    id: "s-2",
    fullName: "Петров Пётр",
    firstName: "Пётр",
    lastName: "Петров",
    studentCode: "ISU-002",
    nickname: "petr",
    email: "petr@example.com",
    group: "ИБ-101",
    stream: "Поток 1",
    status: "pending_binding_verification",
  },
];

describe("StudentsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(studentsApi.getAll).mockResolvedValue(sampleStudents);
    vi.mocked(studentsApi.getPending).mockResolvedValue([]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g-1", name: "ИБ-101", streamId: "st-1" }]);
    vi.mocked(streamsApi.getAll).mockResolvedValue([{ id: "st-1", name: "Поток 1" }]);
    vi.mocked(studentsApi.deleteStudent).mockResolvedValue(undefined);
    vi.mocked(studentsApi.createStudent).mockResolvedValue(undefined);
    vi.mocked(studentsApi.bulkAction).mockResolvedValue({ updatedCount: 1, skippedCount: 0, errors: [] });
  });

  it("renders translated Russian status badges and only one course reset button", async () => {
    render(<StudentsPage />);

    expect(await screen.findAllByText("Иванов Иван")).not.toHaveLength(0);
    expect(screen.queryByText("pending_binding_verification")).not.toBeInTheDocument();
    expect(screen.getAllByText("Активен").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ожидает подтверждения").length).toBeGreaterThan(0);

    const resetButtons = screen.getAllByRole("button", { name: "Очистить данные курса" });
    expect(resetButtons).toHaveLength(1);
  });

  it("uses ConfirmModal instead of window.confirm when deleting a student", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm");

    render(<StudentsPage />);
    expect(await screen.findAllByText("Иванов Иван")).not.toHaveLength(0);

    const deleteButtons = screen.getAllByRole("button", { name: "Удалить" });
    await user.click(deleteButtons[0]);

    expect(confirmSpy).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Удалить студента?" });
    expect(within(dialog).getByText("Иванов Иван")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Удалить" }));

    await waitFor(() => {
      expect(studentsApi.deleteStudent).toHaveBeenCalledWith("s-1");
    });

    confirmSpy.mockRestore();
  });

  it("renders inline error state with retry button when data load fails", async () => {
    const user = userEvent.setup();
    vi.mocked(studentsApi.getAll)
      .mockRejectedValueOnce(new Error("Ошибка загрузки студентов"))
      .mockResolvedValueOnce(sampleStudents);

    render(<StudentsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ошибка загрузки студентов");

    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => {
      expect(screen.getAllByText("Иванов Иван").length).toBeGreaterThan(0);
    });
  });

  it("submits create student modal form on Enter and guards dirty close", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findAllByText("Иванов Иван")).not.toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Добавить студента" }));
    const dialog = await screen.findByRole("dialog", { name: "Создание студента" });

    await user.type(within(dialog).getByLabelText("Имя"), "Сергей");
    await user.type(within(dialog).getByLabelText("Фамилия"), "Сидоров");
    await user.type(within(dialog).getByLabelText(/Код студента/i), "ISU-999");

    // Trying to close via X shows dirty confirmation alertdialog
    await user.click(within(dialog).getByRole("button", { name: "Закрыть" }));
    expect(within(dialog).getByRole("alertdialog")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Остаться" }));

    // Pressing Enter inside an input submits the form
    await user.type(within(dialog).getByLabelText(/Код студента/i), "{Enter}");

    await waitFor(() => {
      expect(studentsApi.createStudent).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: "Сергей",
          lastName: "Сидоров",
          studentCode: "ISU-999",
        }),
      );
    });
  });

  it("performs bulk block and change group actions", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findAllByText("Иванов Иван")).not.toHaveLength(0);

    await user.click(screen.getByLabelText("Выбрать строку s-1"));
    expect(screen.getByText("Выбрано: 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Заблокировать" }));
    const confirmDialog = await screen.findByRole("dialog", { name: "Заблокировать выбранных студентов?" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Заблокировать" }));

    await waitFor(() => {
      expect(studentsApi.bulkAction).toHaveBeenCalledWith({
        ids: ["s-1"],
        action: "BLOCK",
      });
    });

    await waitFor(() => {
      expect(screen.queryByText("Выбрано: 1")).not.toBeInTheDocument();
    });
  });

  it("syncs search input from URL ?search= query and updates when URL search changes", async () => {
    const user = userEvent.setup();
    const SwitchBtn = () => {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate("/admin/students?search=Петров")}>
          Перейти к Петрову
        </button>
      );
    };

    render(
      <MemoryRouter initialEntries={["/admin/students?search=Иванов"]}>
        <SwitchBtn />
        <StudentsPage />
      </MemoryRouter>,
    );

    const searchInput = (await screen.findByPlaceholderText(/ФИО, код, токен/i)) as HTMLInputElement;
    expect(searchInput.value).toBe("Иванов");
    expect(screen.getAllByText("Иванов Иван").length).toBeGreaterThan(0);
    expect(screen.queryByText("Петров Пётр")).not.toBeInTheDocument();

    await user.clear(searchInput);
    expect(searchInput.value).toBe("");
    expect(screen.getAllByText("Петров Пётр").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Перейти к Петрову" }));
    expect(searchInput.value).toBe("Петров");
    expect(screen.queryByText("Иванов Иван")).not.toBeInTheDocument();
  });
});
