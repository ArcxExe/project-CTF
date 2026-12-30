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
    tokenInfo: "TOK-ABC",
    nickname: "ivan",
    email: "ivan@example.com",
    group: "ИБ-101",
    stream: "Поток 1",
    pairNumber: 2,
    status: "active",
  },
  {
    id: "s-2",
    fullName: "Петров Пётр",
    firstName: "Пётр",
    lastName: "Петров",
    studentCode: "ISU-002",
    nickname: "",
    email: "petr@example.com",
    group: "ИБ-101",
    stream: "Поток 1",
    pairNumber: null,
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
    vi.mocked(studentsApi.updateStatus).mockResolvedValue(undefined);
    vi.mocked(studentsApi.bulkAction).mockResolvedValue({ updatedCount: 1, skippedCount: 0, errors: [] });
  });

  it("renders translated Russian status pills and moves course reset into header menu", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);

    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();
    expect(screen.queryByText("pending_binding_verification")).not.toBeInTheDocument();
    expect(screen.getAllByText("Активен").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ожидает подтверждения").length).toBeGreaterThan(0);

    // Course reset is NOT in the main header row
    expect(screen.queryByRole("button", { name: "Очистить данные курса" })).not.toBeInTheDocument();

    // Open header kebab menu
    await user.click(screen.getByRole("button", { name: "Дополнительные действия" }));
    const menu = await screen.findByRole("menu", { name: "Дополнительные действия" });
    expect(within(menu).getAllByRole("menuitem", { name: "Очистить данные курса" })).toHaveLength(1);
  });

  it("hides delete inside row menu and uses ConfirmModal instead of window.confirm", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm");

    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    // No red Delete button visible directly in table rows
    expect(screen.queryByRole("button", { name: "Удалить" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Действия для Иванов Иван" }));
    const menu = await screen.findByRole("menu", { name: "Действия для Иванов Иван" });
    await user.click(within(menu).getByRole("menuitem", { name: "Удалить" }));

    expect(confirmSpy).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Удалить студента?" });
    expect(within(dialog).getByText("Иванов Иван")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Удалить" }));

    await waitFor(() => {
      expect(studentsApi.deleteStudent).toHaveBeenCalledWith("s-1");
    });

    confirmSpy.mockRestore();
  });

  it("renders KPI cards and filters students when clicking them", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    const allCard = screen.getByRole("button", { name: /Профилей в курсе/i });
    const activeCard = screen.getByRole("button", { name: /Активные профили/i });
    const attentionCard = screen.getByRole("button", { name: /Требуют внимания/i });

    expect(allCard).toHaveTextContent("2");
    expect(activeCard).toHaveTextContent("1");
    expect(attentionCard).toHaveTextContent("1");

    // Click attention card -> only Петров Пётр (no nickname & no pair)
    await user.click(attentionCard);
    expect(screen.queryByText("Иванов Иван")).not.toBeInTheDocument();
    expect(screen.getByText("Петров Пётр")).toBeInTheDocument();

    // Click active card -> only Иванов Иван
    await user.click(activeCard);
    expect(screen.getByText("Иванов Иван")).toBeInTheDocument();
    expect(screen.queryByText("Петров Пётр")).not.toBeInTheDocument();

    // Click all card -> both visible again
    await user.click(allCard);
    expect(screen.getByText("Иванов Иван")).toBeInTheDocument();
    expect(screen.getByText("Петров Пётр")).toBeInTheDocument();
  });

  it("opens status dropdown pill, updates status, and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    const statusTrigger = screen.getByRole("button", {
      name: "Статус студента Иванов Иван: Активен",
    });

    // Open and close with Escape
    await user.click(statusTrigger);
    expect(await screen.findByRole("menu", { name: "Выбор статуса для Иванов Иван" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: "Выбор статуса для Иванов Иван" })).not.toBeInTheDocument();

    // Reopen and change status to Вне рейтинга
    await user.click(statusTrigger);
    const menu = await screen.findByRole("menu", { name: "Выбор статуса для Иванов Иван" });
    await user.click(within(menu).getByRole("menuitem", { name: "Вне рейтинга" }));

    await waitFor(() => {
      expect(studentsApi.updateStatus).toHaveBeenCalledWith("s-1", "out_of_rating");
    });

    // Re-query status trigger after loadData() refreshes the table
    const refreshedStatusTrigger = await screen.findByRole("button", {
      name: "Статус студента Иванов Иван: Активен",
    });
    // Selecting Заблокирован triggers ConfirmModal
    await user.click(refreshedStatusTrigger);
    const menu2 = await screen.findByRole("menu", { name: "Выбор статуса для Иванов Иван" });
    await user.click(within(menu2).getByRole("menuitem", { name: "Заблокирован" }));
    expect(await screen.findByRole("dialog", { name: "Заблокировать студента?" })).toBeInTheDocument();
  });

  it("copies token chip to clipboard and shows toast", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);

    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Скопировать токен Иванов Иван" }));

    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenCalledWith("TOK-ABC");
      expect(mockPush).toHaveBeenCalledWith({
        title: "Токен скопирован",
        variant: "success",
      });
    });

    writeTextSpy.mockRestore();
  });

  it("removes Attempts button from rows and sets Analytics link tooltip", async () => {
    render(
      <MemoryRouter>
        <StudentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /Попытки/i })).not.toBeInTheDocument();

    const analyticsLinks = screen.getAllByRole("link", { name: "Аналитика и попытки" });
    expect(analyticsLinks[0]).toHaveAttribute("title", "Аналитика и попытки");
    expect(analyticsLinks[0]).toHaveAttribute(
      "href",
      "/admin/analytics?search=%D0%98%D0%B2%D0%B0%D0%BD%D0%BE%D0%B2%20%D0%98%D0%B2%D0%B0%D0%BD",
    );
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
      expect(screen.getByText("Иванов Иван")).toBeInTheDocument();
    });
  });

  it("submits create student modal form on Enter and guards dirty close", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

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

  it("shows floating bulk actions bar, clears selection, and performs bulk block", async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    expect(await screen.findByText("Иванов Иван")).toBeInTheDocument();

    await user.click(screen.getByLabelText("Выбрать строку s-1"));
    expect(screen.getByText("Выбрано: 1")).toBeInTheDocument();

    // Clear selection button works
    await user.click(screen.getByRole("button", { name: "Снять выделение" }));
    expect(screen.queryByText("Выбрано: 1")).not.toBeInTheDocument();

    // Re-select and execute bulk block
    await user.click(screen.getByLabelText("Выбрать строку s-1"));
    await user.click(screen.getByRole("button", { name: "Заблокировать" }));
    const confirmDialog = await screen.findByRole("dialog", {
      name: "Заблокировать выбранных студентов?",
    });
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
    expect(screen.getByText("Иванов Иван")).toBeInTheDocument();
    expect(screen.queryByText("Петров Пётр")).not.toBeInTheDocument();

    await user.clear(searchInput);
    expect(searchInput.value).toBe("");
    expect(screen.getByText("Петров Пётр")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Перейти к Петрову" }));
    expect(searchInput.value).toBe("Петров");
    expect(screen.queryByText("Иванов Иван")).not.toBeInTheDocument();
  });

  it("no longer renders the relocated Attempts button on StudentsPage", async () => {
    render(<StudentsPage />);
    expect(await screen.findAllByText("Иванов Иван")).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Попытки" })).not.toBeInTheDocument();
  });
});
