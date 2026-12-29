import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminMaterialsPage } from "./AdminMaterialsPage";
import { materialsApi } from "@/shared/api/services/materials";
import { streamsApi } from "@/shared/api/services/streams";
import { groupsApi } from "@/shared/api/services/groups";
import type { CourseMaterial } from "@/shared/types/material";

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    bulkAction: vi.fn(),
    download: vi.fn(),
    fetchViewBlob: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/streams", () => ({
  streamsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    getAll: vi.fn(),
  },
}));

const initialMaterials: CourseMaterial[] = [
  {
    id: "m1",
    title: "Описание курса",
    description: "Правила и критерии",
    category: "COURSE_OVERVIEW",
    visibilityScope: "ALL",
    published: true,
    originalFilename: "syllabus.pdf",
    contentType: "application/pdf",
    fileSize: 1024,
    viewable: true,
    previewType: "PDF",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
  },
  {
    id: "m2",
    title: "Черновик лекции",
    description: null,
    category: "LECTURE",
    visibilityScope: "STREAM",
    streamId: "s1",
    streamName: "Поток 2026",
    published: false,
    originalFilename: "draft.pptx",
    contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    fileSize: 4096,
    viewable: false,
    previewType: "NONE",
    createdAt: "2026-12-02T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
  },
];

describe("AdminMaterialsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(materialsApi.list).mockResolvedValue(initialMaterials);
    vi.mocked(streamsApi.getAll).mockResolvedValue([
      { id: "s1", name: "Поток 2026", groupsCount: 1, studentsCount: 20 },
    ]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "g1", name: "БИСТ-26-1", streamId: "s1", createdAt: "2026-12-01T00:00:00Z" },
    ]);
  });

  it("renders scope and draft badges and creates a stream-scoped material", async () => {
    const user = userEvent.setup();
    const createdItem: CourseMaterial = {
      id: "m3",
      title: "Лекция 2",
      description: "Слайды",
      category: "LECTURE",
      visibilityScope: "STREAM",
      streamId: "s1",
      streamName: "Поток 2026",
      published: true,
      originalFilename: "lec2.pdf",
      contentType: "application/pdf",
      fileSize: 2048,
      viewable: true,
      previewType: "PDF",
      createdAt: "2026-12-03T10:00:00Z",
      updatedAt: "2026-12-03T10:00:00Z",
    };
    vi.mocked(materialsApi.create).mockResolvedValue(createdItem);

    render(<AdminMaterialsPage />);

    expect(await screen.findByText("Описание курса")).toBeInTheDocument();
    expect(screen.getByText("Поток: Поток 2026")).toBeInTheDocument();
    expect(screen.getByText("Скрыт")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Добавить материал/i }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Название \/ подпись/i), "Лекция 2");
    await user.selectOptions(within(dialog).getByLabelText(/Кому доступно/i), "STREAM");
    await user.selectOptions(within(dialog).getByLabelText(/^Поток$/i), "s1");

    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    const validFile = new File(["%PDF-1.4"], "lec2.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await user.click(within(dialog).getByRole("button", { name: /Загрузить материал/i }));

    await waitFor(() => {
      expect(materialsApi.create).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(materialsApi.create).mock.calls[0][0]).toMatchObject({
      title: "Лекция 2",
      category: "LECTURE",
      visibilityScope: "STREAM",
      streamId: "s1",
      published: true,
    });
    expect(await screen.findByText("Лекция 2")).toBeInTheDocument();
  });

  it("rejects files larger than 50 MB on the client and handles delete confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(materialsApi.remove).mockResolvedValue(undefined);

    render(<AdminMaterialsPage />);
    await screen.findByText("Описание курса");

    await user.click(screen.getByRole("button", { name: /Добавить материал/i }));
    const formDialog = await screen.findByRole("dialog");
    const fileInput = formDialog.querySelector('input[type="file"]') as HTMLInputElement;

    const oversizedFile = new File(["x"], "huge.zip", { type: "application/zip" });
    Object.defineProperty(oversizedFile, "size", { value: 51 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    expect(
      within(formDialog).getByText("Размер файла превышает допустимый лимит (50 МБ)"),
    ).toBeInTheDocument();
    expect(within(formDialog).getByRole("button", { name: /Загрузить материал/i })).toBeDisabled();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByRole("button", { name: /Удалить/i });
    await user.click(deleteButtons[0]);

    const confirmDialog = await screen.findByRole("dialog");
    expect(within(confirmDialog).getByText(/Удалить материал\?/i)).toBeInTheDocument();
    await user.click(within(confirmDialog).getByRole("button", { name: /^Удалить$/i }));

    await waitFor(() => {
      expect(materialsApi.remove).toHaveBeenCalledWith("m1");
    });
    expect(screen.queryByRole("heading", { name: "Описание курса" })).not.toBeInTheDocument();
    expect(screen.queryByText("syllabus.pdf")).not.toBeInTheDocument();
  });

  it("supports bulk publish/unpublish/delete with ConfirmModal", async () => {
    const user = userEvent.setup();
    vi.mocked(materialsApi.bulkAction).mockResolvedValue({
      updatedCount: 1,
      skippedCount: 0,
      errors: [],
    });

    render(<AdminMaterialsPage />);
    await screen.findByText("Описание курса");

    await user.click(screen.getByLabelText("Выбрать материал Черновик лекции"));
    expect(screen.getByText("Выбрано: 1")).toBeInTheDocument();

    const bulkBar = screen.getByRole("region", { name: "Массовые действия" });
    await user.click(within(bulkBar).getByRole("button", { name: "Опубликовать" }));

    const confirmDialog = await screen.findByRole("dialog", { name: "Опубликовать выбранные материалы?" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Опубликовать" }));

    await waitFor(() => {
      expect(materialsApi.bulkAction).toHaveBeenCalledWith({
        ids: ["m2"],
        action: "PUBLISH",
      });
    });
  });

  it("closes delete ConfirmModal on cancel without calling materialsApi.remove", async () => {
    const user = userEvent.setup();

    render(<AdminMaterialsPage />);
    await screen.findByText("Описание курса");

    const deleteButtons = screen.getAllByRole("button", { name: /Удалить/i });
    await user.click(deleteButtons[0]);

    const confirmDialog = await screen.findByRole("dialog", { name: "Удалить материал?" });
    await user.click(within(confirmDialog).getByRole("button", { name: "Отмена" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Удалить материал?" })).not.toBeInTheDocument();
    });
    expect(materialsApi.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Описание курса" })).toBeInTheDocument();
  });

  it("supports custom category creation and displays custom category filter pill", async () => {
    const user = userEvent.setup();
    vi.mocked(materialsApi.list).mockResolvedValue([
      ...initialMaterials,
      {
        id: "m-web",
        title: "SQLi Notes",
        description: null,
        category: "CTF Web",
        visibilityScope: "ALL",
        published: false,
        originalFilename: "sqli.md",
        contentType: "text/markdown; charset=utf-8",
        fileSize: 512,
        viewable: true,
        previewType: "MARKDOWN",
        createdAt: "2026-12-03T10:00:00Z",
        updatedAt: "2026-12-03T10:00:00Z",
      },
    ]);
    vi.mocked(materialsApi.create).mockResolvedValue({
      id: "m-custom",
      title: "Custom Guide",
      description: "",
      category: "My Custom Track",
      visibilityScope: "ALL",
      published: false,
      originalFilename: "custom.md",
      contentType: "text/markdown; charset=utf-8",
      fileSize: 128,
      viewable: true,
      previewType: "MARKDOWN",
      createdAt: "2026-12-04T10:00:00Z",
      updatedAt: "2026-12-04T10:00:00Z",
    });

    render(<AdminMaterialsPage />);
    expect(await screen.findByRole("button", { name: /CTF Web/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Добавить материал/i }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Название \/ подпись/i), "Custom Guide");
    await user.selectOptions(within(dialog).getByLabelText(/Категория/i), "__custom__");
    await user.type(within(dialog).getByLabelText("Своя категория"), "My Custom Track");

    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["# Hi"], "custom.md", { type: "text/markdown" })] },
    });
    await user.click(within(dialog).getByLabelText(/Опубликован/i));
    await user.click(within(dialog).getByRole("button", { name: /Загрузить материал/i }));

    await waitFor(() => {
      expect(materialsApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Custom Guide",
          category: "My Custom Track",
          published: false,
        }),
      );
    });
  });
});
