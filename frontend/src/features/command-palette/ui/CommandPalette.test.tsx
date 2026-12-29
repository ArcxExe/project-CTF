import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARCH_EASTER_COMMAND_ITEM, type CommandItem } from "../model/commandPaletteTypes";
import * as searchIndexModule from "../model/searchIndex";
import { CommandPalette, CommandPaletteTrigger } from "./CommandPalette";

const pages: CommandItem[] = [
  { id: "page:/admin/dashboard", category: "page", title: "Панель управления", sectionLabel: "Обзор", to: "/admin/dashboard" },
  { id: "page:/admin/students", category: "page", title: "Студенты", sectionLabel: "Учебный процесс", to: "/admin/students" },
  { id: "page:/participant/lottery", category: "page", title: "Додеп", sectionLabel: "Участник", to: "/participant/lottery", newWindow: true },
  ARCH_EASTER_COMMAND_ITEM,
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
        <Route path="/arch" element={<div>Экран: Arch Linux</div>} />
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

  it("navigates with ArrowDown/ArrowUp wrap-around and Enter to the selected item", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    const input = await screen.findByRole("combobox", { name: "Поиск по платформе" });

    // Default active is "Панель управления" (0); ArrowUp wraps to "Додеп" (2)
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getByRole("option", { name: /Додеп/i })).toHaveAttribute("aria-selected", "true");

    // ArrowDown wraps back to "Панель управления" (0), then moves to "Студенты" (1)
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: /Студенты/i })).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Экран: Студенты")).toBeInTheDocument();
  });

  it("closes on Escape and ignores Ctrl+K while IME is composing or key is undefined", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k", isComposing: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Synthetic autofill event without key should not throw or accidentally open
    const missingKeyEvent = new KeyboardEvent("keydown", { ctrlKey: true, code: "KeyA" });
    Object.defineProperty(missingKeyEvent, "key", { value: undefined });
    expect(() => window.dispatchEvent(missingKeyEvent)).not.toThrow();

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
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

  it("shows partial error notice while keeping healthy categories visible, and empty state when nothing matches", async () => {
    vi.mocked(searchIndexModule.loadCommandSearchIndex).mockResolvedValueOnce({
      items: [
        {
          id: "group:1",
          category: "group",
          title: "ИБ-21",
          to: "/admin/groups?search=ИБ-21",
        },
      ],
      errors: ["Студенты"],
      loadedAt: Date.now(),
    });
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    expect(await screen.findByText(/Не удалось загрузить: Студенты/i)).toBeInTheDocument();

    const input = screen.getByRole("combobox", { name: "Поиск по платформе" });
    await user.type(input, "иб-21");
    expect(await screen.findByRole("option", { name: /ИБ-21/i })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "несуществующая_команда_xyz");
    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument();
  });

  it("clears stale entity items and errors immediately when user scope changes", async () => {
    let resolveParticipant!: (value: { items: CommandItem[]; errors: string[]; loadedAt: number }) => void;
    vi.mocked(searchIndexModule.loadCommandSearchIndex)
      .mockResolvedValueOnce({
        items: [
          {
            id: "student:1",
            category: "student",
            title: "Секретный Студент",
            to: "/admin/students?search=Секретный",
          },
        ],
        errors: ["Группы"],
        loadedAt: Date.now(),
      })
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveParticipant = resolve; }),
      );

    const user = userEvent.setup();
    const { rerender } = render(
      <MemoryRouter initialEntries={["/admin/dashboard"]}>
        <CommandPalette open onOpenChange={() => {}} pages={pages} scope={{ userId: "a1", role: "admin" }} />
      </MemoryRouter>,
    );

    const input = await screen.findByRole("combobox", { name: "Поиск по платформе" });
    expect(await screen.findByText(/Не удалось загрузить: Группы/i)).toBeInTheDocument();
    await user.type(input, "секретный");
    expect(await screen.findByRole("option", { name: /Секретный Студент/i })).toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={["/admin/dashboard"]}>
        <CommandPalette open onOpenChange={() => {}} pages={pages} scope={{ userId: "u2", role: "participant" }} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("option", { name: /Секретный Студент/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Не удалось загрузить: Группы/i)).not.toBeInTheDocument();

    resolveParticipant({ items: [], errors: [], loadedAt: Date.now() });
    await waitFor(() => expect(screen.queryByLabelText("Загружаем данные")).not.toBeInTheDocument());
    await user.type(input, "секретный");
    expect(await screen.findByText("Ничего не найдено")).toBeInTheDocument();
  });

  it("hides Arch Linux on empty query and reveals it on 'arch linux' to navigate to /arch", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Открыть быстрый поиск" }));
    const input = await screen.findByRole("combobox", { name: "Поиск по платформе" });

    expect(screen.queryByRole("option", { name: /Запустить Arch Linux/i })).not.toBeInTheDocument();

    await user.type(input, "arch linux");
    const option = await screen.findByRole("option", { name: /Запустить Arch Linux/i });
    expect(option).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Экран: Arch Linux")).toBeInTheDocument();
  });
});
