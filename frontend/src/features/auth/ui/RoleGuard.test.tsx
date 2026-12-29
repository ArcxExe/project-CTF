import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authTokenStorage } from "@/shared/api/client";
import type { Role } from "@/shared/types/common";
import { useAuthStore } from "@/features/auth/model/authStore";
import { RoleGuard } from "./RoleGuard";

const LocationDisplay = () => {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
};

const renderGuard = (initialEntry: string, allowedRoles: Role[] = ["participant"]) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/participant/tasks"
          element={
            <RoleGuard allowedRoles={allowedRoles}>
              <div>Protected content</div>
            </RoleGuard>
          }
        />
        <Route path="/login" element={<LocationDisplay />} />
        <Route path="/participant/dashboard" element={<div>Participant dashboard</div>} />
        <Route path="/admin/dashboard" element={<div>Admin dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("RoleGuard", () => {
  const initialState = useAuthStore.getState();

  beforeEach(() => {
    useAuthStore.setState({
      ...initialState,
      currentUser: null,
      isAuthenticated: false,
      isLoading: false,
      isSessionHydrated: true,
      sessionRestoreError: null,
      isManualLogout: false,
      restoreSession: vi.fn().mockResolvedValue(undefined),
      logout: vi.fn(),
    });
    vi.spyOn(authTokenStorage, "get").mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState(initialState, true);
  });

  it("renders loading state while session is hydrating or loading", () => {
    useAuthStore.setState({ isSessionHydrated: false, isLoading: false });
    renderGuard("/participant/tasks");

    expect(screen.getByText("Проверяем доступ...")).toBeInTheDocument();
  });

  it("renders session restore error state and triggers retry and logout actions", () => {
    const restoreSession = vi.fn().mockResolvedValue(undefined);
    const logout = vi.fn();
    vi.spyOn(authTokenStorage, "get").mockReturnValue("token-123");
    useAuthStore.setState({
      isSessionHydrated: true,
      isLoading: false,
      sessionRestoreError: "Сервер временно недоступен",
      restoreSession,
      logout,
    });

    renderGuard("/participant/tasks");

    expect(screen.getByText("Не удалось проверить сессию")).toBeInTheDocument();
    expect(screen.getByText("Сервер временно недоступен")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Повторить подключение" }));
    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(restoreSession).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Войти заново" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("redirects unauthenticated user to /login with returnTo query parameter", () => {
    renderGuard("/participant/tasks?tab=active");

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/login?returnTo=%2Fparticipant%2Ftasks%3Ftab%3Dactive",
    );
  });

  it("redirects participant to /participant/dashboard when role is not allowed", () => {
    useAuthStore.setState({
      currentUser: {
        id: "u1",
        email: "student@example.com",
        fullName: "Student",
        role: "participant",
        isBlocked: false,
      },
      isAuthenticated: true,
    });

    renderGuard("/participant/tasks", ["admin"]);

    expect(screen.getByText("Participant dashboard")).toBeInTheDocument();
  });

  it("redirects admin to /admin/dashboard when role is not allowed", () => {
    useAuthStore.setState({
      currentUser: {
        id: "u2",
        email: "admin@example.com",
        fullName: "Admin",
        role: "admin",
        isBlocked: false,
      },
      isAuthenticated: true,
    });

    renderGuard("/participant/tasks", ["participant"]);

    expect(screen.getByText("Admin dashboard")).toBeInTheDocument();
  });
});
