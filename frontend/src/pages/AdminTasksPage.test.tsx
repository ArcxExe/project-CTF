import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminChallengesApi, type Challenge } from "@/shared/api/services/challenges";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import { materialsApi } from "@/shared/api/services/materials";
import { AdminTasksPage } from "./AdminPages";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/challenges", () => ({
  adminChallengesApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    getFlag: vi.fn(),
    clone: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/competitions", () => ({
  adminCompetitionsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    list: vi.fn(),
  },
}));

const makeTask = (overrides: Partial<Challenge> = {}): Challenge => ({
  id: "task-1",
  title: "Существующее задание",
  description: "Описание",
  category: "OSINT",
  difficulty: "easy",
  baseScore: 100,
  points: 100,
  createdAt: "2026-01-01T00:00:00Z",
  bankId: "G4",
  pool: "MAIN",
  wave: 7,
  ...overrides,
});

describe("AdminTasksPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([]);
    vi.mocked(materialsApi.list).mockResolvedValue([]);
    vi.mocked(adminChallengesApi.getAll).mockResolvedValue([makeTask()]);
    vi.mocked(adminChallengesApi.getFlag).mockResolvedValue({
      flag: "CTF{existing}",
      solutionInternal: "",
    });
  });

  it("renders select dropdowns for category, bank, and wave with preset and dynamic options", async () => {
    const user = userEvent.setup();
    render(<AdminTasksPage />);

    const createButton = await screen.findByRole("button", { name: "Создать задание" });
    await user.click(createButton);

    const dialog = await screen.findByRole("dialog", { name: "Новое задание" });

    const categorySelect = within(dialog).getByLabelText("Категория");
    const bankSelect = within(dialog).getByLabelText("Банк");
    const waveSelect = within(dialog).getByLabelText("Волна");

    expect(categorySelect.tagName).toBe("SELECT");
    expect(bankSelect.tagName).toBe("SELECT");
    expect(waveSelect.tagName).toBe("SELECT");
    expect(within(dialog).getByLabelText("Баллы")).toHaveValue(10);

    for (const preset of ["Linux", "Recon", "Auth", "Network", "Web", "Crypto", "Containers", "Forensics", "OSINT"]) {
      expect(within(categorySelect).getByRole("option", { name: preset })).toBeInTheDocument();
    }
    for (const bank of ["GLOBAL", "G1", "G2", "G3", "G4"]) {
      expect(within(bankSelect).getByRole("option", { name: bank })).toBeInTheDocument();
    }
    for (const wave of ["Волна 1", "Волна 2", "Волна 3", "Волна 4", "Волна 5", "Волна 7"]) {
      expect(within(waveSelect).getByRole("option", { name: wave })).toBeInTheDocument();
    }
  });

  it("submits selected category, bank, and wave values when creating a task", async () => {
    const user = userEvent.setup();
    vi.mocked(adminChallengesApi.create).mockResolvedValue(
      makeTask({ id: "task-2", title: "Web задача", category: "Web", bankId: "G2", wave: 2 }),
    );

    render(<AdminTasksPage />);
    await user.click(await screen.findByRole("button", { name: "Создать задание" }));

    const dialog = await screen.findByRole("dialog", { name: "Новое задание" });
    await user.type(within(dialog).getByLabelText("Название задания"), "Web задача");
    await user.selectOptions(within(dialog).getByLabelText("Категория"), "Web");
    await user.selectOptions(within(dialog).getByLabelText("Банк"), "G2");
    await user.selectOptions(within(dialog).getByLabelText("Волна"), "2");
    await user.type(within(dialog).getByLabelText("Флаг ответа"), "CTF{{web_ok}");

    await user.click(within(dialog).getByRole("button", { name: "Создать задание" }));

    await waitFor(() => {
      expect(adminChallengesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Web задача",
          category: "Web",
          bankId: "G2",
          wave: 2,
          baseScore: 10,
          flag: "CTF{web_ok}",
        }),
      );
    });
  });

  it("allows entering custom category, bank, and wave values and normalizes them on submit", async () => {
    const user = userEvent.setup();
    vi.mocked(adminChallengesApi.create).mockResolvedValue(
      makeTask({ id: "task-3", title: "Custom задача", category: "Reverse", bankId: "G5", wave: 9 }),
    );

    render(<AdminTasksPage />);
    await user.click(await screen.findByRole("button", { name: "Создать задание" }));

    const dialog = await screen.findByRole("dialog", { name: "Новое задание" });
    await user.type(within(dialog).getByLabelText("Название задания"), "Custom задача");

    await user.click(within(dialog).getByRole("button", { name: "Создать свою категорию" }));
    await user.type(within(dialog).getByLabelText("Новая категория"), "  Reverse  ");
    await user.click(within(dialog).getByRole("button", { name: "ОК" }));
    expect(within(dialog).getByLabelText("Категория")).toHaveValue("Reverse");

    await user.selectOptions(within(dialog).getByLabelText("Банк"), "__custom__");
    await user.type(within(dialog).getByLabelText("Свой банк (bank_id)"), " g5 ");

    await user.selectOptions(within(dialog).getByLabelText("Волна"), "__custom__");
    await user.type(within(dialog).getByLabelText("Свой номер волны"), "9");

    await user.type(within(dialog).getByLabelText("Флаг ответа"), "CTF{{custom_ok}");

    await user.click(within(dialog).getByRole("button", { name: "Создать задание" }));

    await waitFor(() => {
      expect(adminChallengesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Custom задача",
          category: "Reverse",
          bankId: "G5",
          wave: 9,
          flag: "CTF{custom_ok}",
        }),
      );
    });
  });

  it("pre-selects existing values on edit and resets dropdowns when reopening create modal", async () => {
    const user = userEvent.setup();
    render(<AdminTasksPage />);

    const editButtons = await screen.findAllByRole("button", { name: "Редактировать" });
    await user.click(editButtons[0]);
    const editDialog = await screen.findByRole("dialog", { name: "Редактировать задание" });

    expect(within(editDialog).getByLabelText("Категория")).toHaveValue("OSINT");
    expect(within(editDialog).getByLabelText("Банк")).toHaveValue("G4");
    expect(within(editDialog).getByLabelText("Волна")).toHaveValue("7");

    await user.click(within(editDialog).getByRole("button", { name: "Отмена" }));

    await user.click(screen.getByRole("button", { name: "Создать задание" }));
    const createDialog = await screen.findByRole("dialog", { name: "Новое задание" });

    expect(within(createDialog).getByLabelText("Категория")).toHaveValue("");
    expect(within(createDialog).getByLabelText("Банк")).toHaveValue("GLOBAL");
    expect(within(createDialog).getByLabelText("Волна")).toHaveValue("");
    expect(within(createDialog).queryByLabelText("Новая категория")).not.toBeInTheDocument();
    expect(within(createDialog).queryByLabelText("Свой банк (bank_id)")).not.toBeInTheDocument();
    expect(within(createDialog).queryByLabelText("Свой номер волны")).not.toBeInTheDocument();
  });

  it("allows saving edited task without re-entering hashed flag", async () => {
    const user = userEvent.setup();
    vi.mocked(adminChallengesApi.getFlag).mockResolvedValue({
      flag: "",
      flagHashed: true,
      solutionInternal: "internal hint",
    });
    vi.mocked(adminChallengesApi.update).mockResolvedValue(
      makeTask({ title: "Обновлённое задание" }),
    );

    render(<AdminTasksPage />);

    const editButtons = await screen.findAllByRole("button", { name: "Редактировать" });
    await user.click(editButtons[0]);
    const editDialog = await screen.findByRole("dialog", { name: "Редактировать задание" });

    await waitFor(() => {
      expect(
        within(editDialog).getByText(
          "Флаг сохранён в защищённом виде (хеш). Оставьте поле пустым, чтобы сохранить текущий флаг, или введите новый для замены.",
        ),
      ).toBeInTheDocument();
    });

    const titleInput = within(editDialog).getByLabelText("Название задания");
    await user.clear(titleInput);
    await user.type(titleInput, "Обновлённое задание");
    await user.click(within(editDialog).getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(adminChallengesApi.update).toHaveBeenCalledWith(
        "task-1",
        expect.objectContaining({
          title: "Обновлённое задание",
          flag: "",
        }),
      );
    });
  });

  it("opens student preview modal and clones a task from row actions", async () => {
    const user = userEvent.setup();
    vi.mocked(adminChallengesApi.clone).mockResolvedValueOnce(
      makeTask({ id: "task-copy", title: "Разведка (копия)", pool: "RESERVE" }),
    );

    render(<AdminTasksPage />);

    const previewButtons = await screen.findAllByRole("button", { name: "Предпросмотр" });
    await user.click(previewButtons[0]);
    expect(
      await screen.findByText("Режим предпросмотра — глазами студента (флаги не отправляются)"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Закрыть предпросмотр" }));

    const cloneButtons = screen.getAllByRole("button", { name: "Дублировать" });
    await user.click(cloneButtons[0]);
    await waitFor(() => {
      expect(adminChallengesApi.clone).toHaveBeenCalledWith("task-1");
    });
    expect((await screen.findAllByText("Разведка (копия)")).length).toBeGreaterThan(0);
  });

  it("initializes task search filter from URL ?search= query", async () => {
    vi.mocked(adminChallengesApi.getAll).mockResolvedValue([
      makeTask({ id: "task-1", title: "SQL Injection" }),
      makeTask({ id: "task-2", title: "RSA Crypto" }),
    ]);

    render(
      <MemoryRouter initialEntries={["/admin/tasks?search=RSA%20Crypto"]}>
        <AdminTasksPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText("RSA Crypto")).length).toBeGreaterThan(0);
    expect(screen.queryByText("SQL Injection")).not.toBeInTheDocument();
  });

  it("adds website link and attaches hidden markdown material from Materials tab while excluding non-md", async () => {
    const user = userEvent.setup();
    vi.mocked(materialsApi.list).mockResolvedValue([
      {
        id: "mat-md",
        title: "Скрытая памятка Web",
        category: "CTF Web",
        visibilityScope: "ALL",
        published: false,
        originalFilename: "web-hint.md",
        contentType: "text/markdown; charset=utf-8",
        fileSize: 512,
        viewable: true,
        previewType: "MARKDOWN",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "mat-pdf",
        title: "PDF Лекция",
        category: "LECTURE",
        visibilityScope: "ALL",
        published: true,
        originalFilename: "lecture.pdf",
        contentType: "application/pdf",
        fileSize: 2048,
        viewable: true,
        previewType: "PDF",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ]);
    vi.mocked(adminChallengesApi.create).mockResolvedValue(
      makeTask({
        id: "task-mat",
        title: "Web Auth",
        attachments: ["https://tacto.space/login"],
        attachedMaterials: [
          {
            id: "mat-md",
            title: "Скрытая памятка Web",
            category: "CTF Web",
            originalFilename: "web-hint.md",
            fileSize: 512,
          },
        ],
      }),
    );

    render(<AdminTasksPage />);
    await user.click(await screen.findByRole("button", { name: "Создать задание" }));
    const dialog = await screen.findByRole("dialog", { name: "Новое задание" });

    await user.type(within(dialog).getByLabelText("Название задания"), "Web Auth");
    await user.type(within(dialog).getByLabelText("Флаг ответа"), "CTF{{ok}");

    await user.click(within(dialog).getByRole("tab", { name: /Материалы/ }));

    expect(await within(dialog).findByText("Скрытая памятка Web")).toBeInTheDocument();
    expect(within(dialog).queryByText("PDF Лекция")).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Ссылка на материал"), "https://tacto.space/login");
    await user.click(within(dialog).getByRole("button", { name: "+ Добавить" }));
    await user.click(within(dialog).getByRole("button", { name: "Прикрепить" }));
    expect(within(dialog).getByRole("button", { name: "✓ Прикреплено" })).toBeInTheDocument();
    expect(within(dialog).getByTestId("te-materials-count")).toHaveTextContent("2");

    await user.click(within(dialog).getByRole("button", { name: "Создать задание" }));

    await waitFor(() => {
      expect(adminChallengesApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Web Auth",
          attachments: ["https://tacto.space/login"],
          materialIds: ["mat-md"],
        }),
      );
    });
  });
});
