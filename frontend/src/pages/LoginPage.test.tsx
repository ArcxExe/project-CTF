import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { LoginPage, resolvePostLoginRedirect } from "./LoginPage";

describe("LoginPage", () => {
  beforeEach(() => {
    document.cookie = "ctf_session=; Max-Age=0; path=/";
    useAuthStore.setState({
      currentUser: null,
      isAuthenticated: false,
      isLoading: false,
      isSessionHydrated: true,
      sessionRestoreError: null,
      pendingReturnTo: null,
      isManualLogout: false,
    });
  });

  afterEach(() => {
    document.cookie = "ctf_session=; Max-Age=0; path=/";
  });

  it("renders sessionRestoreError alert banner and supports accessible password toggle", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      sessionRestoreError: "Сервер временно недоступен.",
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("CTF Платформа")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Сервер временно недоступен.");

    const usernameInput = screen.getByLabelText("Email или имя пользователя");
    expect(usernameInput).toHaveAttribute("autocomplete", "username");
    expect(usernameInput).toBeRequired();

    const passwordInput = screen.getByLabelText("Пароль");
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(passwordInput).toHaveAttribute("autocomplete", "current-password");
    expect(passwordInput).toBeRequired();

    const toggleBtn = screen.getByRole("button", { name: "Показать пароль" });
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Скрыть пароль" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("redirects authenticated user to safe role-matching returnTo path", () => {
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      isAuthenticated: true,
      isSessionHydrated: true,
    });

    render(
      <MemoryRouter initialEntries={["/login?returnTo=%2Fadmin%2Fstudents%3Fpage%3D2"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin/students" element={<div>Страница студентов</div>} />
          <Route path="/admin/dashboard" element={<div>Дашборд</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Страница студентов")).toBeInTheDocument();
  });

  it("validates returnTo safely against open redirects and role mismatches", () => {
    expect(resolvePostLoginRedirect("/admin/students?q=1", "admin")).toBe("/admin/students?q=1");
    expect(resolvePostLoginRedirect("/participant/ctf?ctf=5", "participant")).toBe(
      "/participant/ctf?ctf=5",
    );
    expect(resolvePostLoginRedirect("//evil.com/admin", "admin")).toBe("/admin/dashboard");
    expect(resolvePostLoginRedirect("https://evil.com", "participant")).toBe(
      "/participant/dashboard",
    );
    expect(resolvePostLoginRedirect("/admin/students", "participant")).toBe(
      "/participant/dashboard",
    );
    expect(resolvePostLoginRedirect("/participant/ctf", "admin")).toBe("/admin/dashboard");
    expect(resolvePostLoginRedirect("/admin-fake", "admin")).toBe("/admin/dashboard");
  });
});
