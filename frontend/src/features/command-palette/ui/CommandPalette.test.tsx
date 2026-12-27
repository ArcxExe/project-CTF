import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandItem } from "../model/commandPaletteTypes";
import * as searchIndexModule from "../model/searchIndex";
import { CommandPalette, CommandPaletteTrigger } from "./CommandPalette";

const pages: CommandItem[] = [
  { id: "page:/admin/dashboard", category: "page", title: "Панель управления", sectionLabel: "Обзор", to: "/admin/dashboard" },
  { id: "page:/admin/students", category: "page", title: "Студенты", sectionLabel: "Учебный процесс", to: "/admin/students" },
  { id: "page:/participant/lottery", category: "page", title: "Додеп", sectionLabel: "Участник", to: "/participant/lottery", newWindow: true },
];

const Harness = ({
  scope = { userId: "a1", role: "admin" as const },
}: {
  scope?: searchIndexModule.SearchIndexScope | null;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <MemoryRouter initialEntries={["/admin/dashboard"]}>
      <CommandPaletteTrigger onClick={() => setOpen(true)} />
      <CommandPalette open={open} onOpenChange={setOpen} pages={pages} scope={scope} />
      <Routes>
        <Route path="/admin/dashboard" element={<div>Экран: Дашборд</div>} />
        <Route path="/admin/students" element={<div>Экран: Студенты</div>} />
        <Route path="/admin/groups" element={<div>Экран: Группы</div>} />
      </Routes>
    </MemoryRouter>
  );
};

describe("CommandPalette", () => {
  beforeEach(() => {
    vi.spyOn(searchIndexModule, "loadCommandSearchIndex").mockResolvedValue({
      items: [
        {
          id: "student:1",
          category: "student",
          title: "Иванов Иван",
          subtitle: "ИБ-21 • STD-1",
          to: "/admin/students?search=Иванов%20Иван",
        },
        {
          id: "group:1",
          category: "group",
          title: "ИБ-21",
          to: "/admin/groups?search=ИБ-21",
        },
      ],
      errors: [],
      loadedAt: Date.now(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens on Ctrl+K, Meta+K, and Russian layout Ctrl+Л (code KeyK)", async () => {
    render(<Harness />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "л" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.keyDown(window, { metaKey: true, code: "KeyK", key: "k" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("navigates with ArrowDown/ArrowUp and Enter to the selected item", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    const input = await screen.findByRole("combobox", { name: "Поиск по платформе" });

    // Default active is first page ("Панель управления"); ArrowDown -> "Студенты"
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Экран: Студенты")).toBeInTheDocument();
  });

  it("filters loaded entities and opens selected student destination", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    const input = await screen.findByRole("combobox", { name: "Поиск по платформе" });

    await user.type(input, "иванов");
    expect(await screen.findByRole("option", { name: /Иванов Иван/i })).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Экран: Студенты")).toBeInTheDocument();
  });

  it("opens newWindow items in a new tab instead of SPA navigation", async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    const option = await screen.findByRole("option", { name: /Додеп/i });
    await user.click(option);

    expect(openSpy).toHaveBeenCalledWith("/participant/lottery", "_blank", "noopener");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows empty state when query matches nothing and shows partial error notice when a category fails", async () => {
    vi.mocked(searchIndexModule.loadCommandSearchIndex).mockResolvedValueOnce({
      items: [],
      errors: ["Студенты"],
      loadedAt: Date.now(),
    });
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    expect(await screen.findByText(/Не удалось загрузить: Студенты/i)).toBeInTheDocument();

    const input = screen.getByRole("combobox", { name: "Поиск по платформе" });
    await user.type(input, "несуществующая_команда_xyz");
    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument();
  });
});
