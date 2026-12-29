import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantMaterialsPage } from "./ParticipantMaterialsPage";
import { materialsApi } from "@/shared/api/services/materials";
import type { CourseMaterial } from "@/shared/types/material";

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    list: vi.fn(),
    download: vi.fn(),
    fetchViewBlob: vi.fn(),
  },
}));

const sampleMaterials: CourseMaterial[] = [
  {
    id: "m1",
    title: "Лекция 1. Основы",
    description: "Вводная презентация",
    category: "LECTURE",
    visibilityScope: "ALL",
    published: true,
    originalFilename: "lecture-1.pdf",
    contentType: "application/pdf",
    fileSize: 1_500_000,
    viewable: true,
    previewType: "PDF",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
  },
  {
    id: "m2",
    title: "Инструкция к лабе",
    description: "Пошаговое руководство",
    category: "LAB",
    visibilityScope: "GROUP",
    groupId: "g1",
    groupName: "БИСТ-26-1",
    published: true,
    originalFilename: "lab-guide.md",
    contentType: "text/markdown; charset=utf-8",
    fileSize: 2048,
    viewable: true,
    previewType: "MARKDOWN",
    createdAt: "2026-12-02T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
  },
  {
    id: "m3",
    title: "Архив для лабораторной",
    description: null,
    category: "LAB",
    visibilityScope: "ALL",
    published: true,
    originalFilename: "starter.zip",
    contentType: "application/zip",
    fileSize: 512_000,
    viewable: false,
    previewType: "NONE",
    createdAt: "2026-12-03T10:00:00Z",
    updatedAt: "2026-12-03T10:00:00Z",
  },
];

describe("ParticipantMaterialsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(materialsApi.list).mockResolvedValue(sampleMaterials);
    vi.mocked(materialsApi.download).mockResolvedValue(undefined);
  });

  it("renders materials, shows Смотреть only for viewable files, and filters by category and search", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ParticipantMaterialsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Лекция 1. Основы")).toBeInTheDocument();
    expect(screen.getByText("Инструкция к лабе")).toBeInTheDocument();
    expect(screen.getByText("Архив для лабораторной")).toBeInTheDocument();

    // Only 2 viewable materials (PDF + Markdown), ZIP has no Смотреть button
    expect(screen.getAllByRole("button", { name: /Смотреть/i })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /Скачать/i })).toHaveLength(3);

    // Filter by Лабораторные
    await user.click(screen.getByRole("button", { name: /Лабораторные/i }));
    expect(screen.queryByText("Лекция 1. Основы")).not.toBeInTheDocument();
    expect(screen.getByText("Инструкция к лабе")).toBeInTheDocument();
    expect(screen.getByText("Архив для лабораторной")).toBeInTheDocument();

    // Search
    await user.type(screen.getByLabelText("Поиск по материалам"), "starter");
    expect(screen.queryByText("Инструкция к лабе")).not.toBeInTheDocument();
    expect(screen.getByText("Архив для лабораторной")).toBeInTheDocument();
  });

  it("opens Markdown preview modal when clicking Смотреть and calls download on Скачать", async () => {
    const user = userEvent.setup();
    const mdBlob = new Blob(["# Заголовок лабы\n\nТекст инструкции"], {
      type: "text/markdown",
    });
    if (typeof mdBlob.text !== "function") {
      Object.defineProperty(mdBlob, "text", {
        value: async () => "# Заголовок лабы\n\nТекст инструкции",
      });
    }
    vi.mocked(materialsApi.fetchViewBlob).mockResolvedValue(mdBlob);

    render(
      <MemoryRouter>
        <ParticipantMaterialsPage />
      </MemoryRouter>,
    );

    await screen.findByText("Инструкция к лабе");
    const viewButtons = screen.getAllByRole("button", { name: /Смотреть/i });
    // Second Смотреть button belongs to lab-guide.md
    await user.click(viewButtons[1]);

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText("Заголовок лабы")).toBeInTheDocument();
    });
    expect(materialsApi.fetchViewBlob).toHaveBeenCalledWith(sampleMaterials[1]);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const downloadButtons = screen.getAllByRole("button", { name: /Скачать/i });
    await user.click(downloadButtons[2]);
    expect(materialsApi.download).toHaveBeenCalledWith(sampleMaterials[2]);
  });

  it("highlights targeted material and auto-opens Markdown preview from ?material= query", async () => {
    const mdBlob = new Blob(["# Конспект лекции\n\nТекст"], {
      type: "text/markdown",
    });
    if (typeof mdBlob.text !== "function") {
      Object.defineProperty(mdBlob, "text", {
        value: async () => "# Конспект лекции\n\nТекст",
      });
    }
    vi.mocked(materialsApi.fetchViewBlob).mockResolvedValue(mdBlob);

    const { container } = render(
      <MemoryRouter initialEntries={["/participant/materials?material=m2"]}>
        <ParticipantMaterialsPage />
      </MemoryRouter>,
    );

    await screen.findByText("Инструкция к лабе");
    const highlighted = container.querySelector('[data-material-id="m2"]');
    expect(highlighted).toHaveAttribute("data-highlighted", "true");

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText("Конспект лекции")).toBeInTheDocument();
    });
  });
});
