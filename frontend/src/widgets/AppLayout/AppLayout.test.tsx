import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { AdminLayout, ParticipantLayout } from "./AppLayout";

describe("AppLayout", () => {
  const logout = vi.fn();

  beforeEach(() => {
    logout.mockReset();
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
    expect(screen.getAllByRole("link", { name: /Додеп/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Поддержка/i }).length).toBeGreaterThan(0);
  });

  it("renders grouped admin navigation with all 5 sections and 16 links", () => {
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
    expect(nav.querySelectorAll("a")).toHaveLength(16);
    expect(nav.querySelector('a[href="/admin/labs"]')).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Материалы/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Додеп \/ Лотерея/i })).toBeInTheDocument();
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
});
