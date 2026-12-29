import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import * as searchIndex from "@/features/command-palette/model/searchIndex";
import { dodepApi } from "@/shared/api/services/dodep";
import { wrappedApi } from "@/shared/api/services/wrapped";
import { AdminLayout, ParticipantLayout } from "./AppLayout";

describe("AppLayout", () => {
  const logout = vi.fn();

  beforeEach(() => {
    logout.mockReset();
    vi.spyOn(dodepApi, "status").mockResolvedValue({ enabled: true });
    vi.spyOn(wrappedApi, "getStatus").mockResolvedValue({
      available: false,
      showBanner: false,
      periodTitle: "",
      telegramLinked: false,
    });
    useAuthStore.setState({
      currentUser: {
        id: "u1",
        fullName: "Тест Студент",
        email: "s@example.com",
        role: "participant",
      } as never,
      logout,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("shows the student link only after confirmation and tracks access changes without reloading", async () => {
    vi.useFakeTimers();
    const status = vi.mocked(dodepApi.status);
    status.mockResolvedValueOnce({ enabled: false });
    render(<MemoryRouter><ParticipantLayout /></MemoryRouter>);
    const link = () => screen.queryByRole("link", { name: "Додеп" });
    expect(link()).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(link()).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(link()).toBeInTheDocument();
    status.mockResolvedValue({ enabled: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(link()).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ИИ-помощник" })).toBeInTheDocument();
  });

  it("updates an open mobile drawer on focus and retries after a failed access check", async () => {
    const status = vi.mocked(dodepApi.status);
    status.mockRejectedValueOnce(new Error("offline"));
    render(<MemoryRouter><ParticipantLayout /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Открыть меню навигации" }));
    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.queryByText("Додеп")).not.toBeInTheDocument();
    fireEvent.focus(window);
    expect(await drawer.findByText("Додеп")).toBeInTheDocument();
    status.mockResolvedValue({ enabled: false });
    fireEvent.focus(window);
    await waitFor(() => expect(drawer.queryByText("Додеп")).not.toBeInTheDocument());
  });

  it("opens mobile navigation drawer and closes it after navigating to another route", async () => {
    render(
      <MemoryRouter initialEntries={["/participant/profile"]}>
        <Routes>
          <Route path="/participant" element={<ParticipantLayout />}>
            <Route path="profile" element={<div>Профиль экран</div>} />
            <Route path="ctf" element={<div>CTF экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const openBtn = screen.getByRole("button", { name: "Открыть меню навигации" });
    await userEvent.click(openBtn);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    const ctfLink = screen.getAllByRole("link", { name: /CTF/i }).find((el) => dialog.contains(el));
    expect(ctfLink).toBeDefined();
    await userEvent.click(ctfLink!);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByText("CTF экран")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ведомость и ЛР" })).toHaveAttribute("href", "/participant/rating");
    expect(screen.queryByRole("link", { name: "Лабораторные" })).not.toBeInTheDocument();
    const lobby = screen.getByRole("link", { name: "Додеп" });
    expect(lobby).toHaveAttribute("href", "/participant/lottery");
    expect(lobby).toHaveAttribute("target", "_blank");
    expect(lobby).toHaveAttribute("rel", "noopener");
    expect(screen.getAllByRole("link", { name: /ИИ-помощник/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Чат с преподавателем/i })[0]).toHaveAttribute("href", "/participant/messages");
  });

  it("shows the student Wrapped link only when wrapped status reports available", async () => {
    const wrappedStatus = vi.mocked(wrappedApi.getStatus);
    const { unmount } = render(<MemoryRouter><ParticipantLayout /></MemoryRouter>);

    await waitFor(() => expect(wrappedStatus).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("link", { name: "Итоги семестра" })).not.toBeInTheDocument();
    unmount();

    wrappedStatus.mockResolvedValue({
      available: true,
      showBanner: true,
      periodTitle: "Осень 2026",
      telegramLinked: false,
    });
    render(<MemoryRouter><ParticipantLayout /></MemoryRouter>);

    const wrappedLink = await screen.findByRole("link", { name: "Итоги семестра" });
    expect(wrappedLink).toHaveAttribute("href", "/participant/wrapped");
  });

  it("renders grouped admin navigation with all 5 sections and 21 links", () => {
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      logout,
    });

    render(
      <MemoryRouter initialEntries={["/admin/dashboard"]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="dashboard" element={<div>Dashboard экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Обзор")).toBeInTheDocument();
    expect(screen.getByText("Учебный процесс")).toBeInTheDocument();
    expect(screen.getByText("Соревнования и контент")).toBeInTheDocument();
    expect(screen.getByText("Оценки и аналитика")).toBeInTheDocument();
    expect(screen.getByText("Настройки")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Администрирование" });
    expect(nav.querySelectorAll("a")).toHaveLength(21);
    expect(within(nav).getByRole("link", { name: "Сообщения" })).toHaveAttribute("href", "/admin/messages");
    expect(within(nav).getByRole("link", { name: "Telegram-бот" })).toHaveAttribute("href", "/admin/settings/telegram");
    expect(within(nav).getByRole("link", { name: "Права на переписку" })).toHaveAttribute("href", "/admin/settings/chat-policy");
    expect(screen.getByRole("link", { name: /Журнал аудита/i })).toHaveAttribute("href", "/admin/audit");
    expect(nav.querySelector('a[href="/admin/labs"]')).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Материалы/i })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Итоги семестра" })).toHaveAttribute("href", "/admin/wrapped");
    expect(screen.getByRole("link", { name: /Додеп \/ Лотерея/i })).not.toHaveAttribute("target");
    expect(dodepApi.status).not.toHaveBeenCalled();
    expect(wrappedApi.getStatus).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /ИИ-поддержка/i })).toBeInTheDocument();
  });

  it("opens password modal and calls logout from user dropdown menu", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/participant/profile"]}>
        <Routes>
          <Route path="/participant" element={<ParticipantLayout />}>
            <Route path="profile" element={<div>Профиль экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Меню пользователя" }));
    await user.click(screen.getByRole("menuitem", { name: /Сменить пароль/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Смена пароля")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Меню пользователя" }));
    await user.click(screen.getByRole("menuitem", { name: /Выйти/i }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("localizes workspace labels and syncs document.title with active route", () => {
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      logout,
    });

    render(
      <MemoryRouter initialEntries={["/admin/students"]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="students" element={<div>Студенты экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Панель администратора")).toBeInTheDocument();
    expect(screen.getAllByText("CTF Платформа").length).toBeGreaterThan(0);
    const nav = screen.getByRole("navigation", { name: "Администрирование" });
    expect(within(nav).getByRole("link", { name: /Панель управления/i })).toHaveAttribute(
      "href",
      "/admin/dashboard",
    );
    expect(document.title).toBe("Студенты — CTF Платформа");
  });

  it("opens command palette on Ctrl+K with all 21 admin sections and keeps nav link count intact", async () => {
    const loadSpy = vi.spyOn(searchIndex, "loadCommandSearchIndex").mockResolvedValue({
      items: [],
      errors: [],
      loadedAt: Date.now(),
    });
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      logout,
    });

    render(
      <MemoryRouter initialEntries={["/admin/dashboard"]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="dashboard" element={<div>Dashboard экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getAllByRole("button", { name: "Открыть быстрый поиск" }).length).toBeGreaterThan(0);
    const nav = screen.getByRole("navigation", { name: "Администрирование" });
    expect(nav.querySelectorAll("a")).toHaveLength(21);

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("option")).toHaveLength(21);
    expect(loadSpy).toHaveBeenCalledWith({ userId: "a1", role: "admin" });
  });

  it("loads participant scope in command palette and includes notifications page", async () => {
    const loadSpy = vi.spyOn(searchIndex, "loadCommandSearchIndex").mockResolvedValue({
      items: [],
      errors: [],
      loadedAt: Date.now(),
    });

    render(
      <MemoryRouter initialEntries={["/participant/dashboard"]}>
        <Routes>
          <Route path="/participant" element={<ParticipantLayout />}>
            <Route path="dashboard" element={<div>Главная экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "л" });
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("option", { name: /Уведомления/i })).toBeInTheDocument();
    expect(loadSpy).toHaveBeenCalledWith({ userId: "u1", role: "participant" });
  });

  it("hides Arch Linux from sidebar for both roles but reveals it via Ctrl+K query 'арч'", async () => {
    vi.spyOn(searchIndex, "loadCommandSearchIndex").mockResolvedValue({
      items: [],
      errors: [],
      loadedAt: Date.now(),
    });
    const user = userEvent.setup();

    // Participant role
    const { unmount } = render(
      <MemoryRouter initialEntries={["/participant/dashboard"]}>
        <Routes>
          <Route path="/participant" element={<ParticipantLayout />}>
            <Route path="dashboard" element={<div>Главная экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const participantNav = screen.getByRole("navigation", { name: "Участник" });
    expect(within(participantNav).queryByText(/Arch/i)).not.toBeInTheDocument();
    expect(participantNav.querySelector('a[href="/arch"]')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k" });
    const participantDialog = await screen.findByRole("dialog");
    expect(within(participantDialog).queryByRole("option", { name: /Запустить Arch Linux/i })).not.toBeInTheDocument();
    const participantInput = within(participantDialog).getByRole("combobox", { name: "Поиск по платформе" });
    await user.type(participantInput, "арч");
    expect(await within(participantDialog).findByRole("option", { name: /Запустить Arch Linux/i })).toBeInTheDocument();
    unmount();

    // Admin role
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      logout,
    });

    render(
      <MemoryRouter initialEntries={["/admin/dashboard"]}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="dashboard" element={<div>Dashboard экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const adminNav = screen.getByRole("navigation", { name: "Администрирование" });
    expect(within(adminNav).queryByText(/Arch/i)).not.toBeInTheDocument();
    expect(adminNav.querySelector('a[href="/arch"]')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "k" });
    const adminDialog = await screen.findByRole("dialog");
    expect(within(adminDialog).queryByRole("option", { name: /Запустить Arch Linux/i })).not.toBeInTheDocument();
    const adminInput = within(adminDialog).getByRole("combobox", { name: "Поиск по платформе" });
    await user.type(adminInput, "арч");
    expect(await within(adminDialog).findByRole("option", { name: /Запустить Arch Linux/i })).toBeInTheDocument();
  });
});
