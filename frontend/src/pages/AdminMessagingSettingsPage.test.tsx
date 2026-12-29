import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import * as api from "@/shared/api/client";
import {
  AdminChatPolicySettingsPage,
  AdminTelegramSettingsPage,
} from "./AdminMessagingSettingsPage";

afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.setState({
    currentUser: null,
    isAuthenticated: false,
    isSessionHydrated: false,
  });
});

describe("AdminMessagingSettingsPage", () => {
  it("renders Telegram bot settings for ADMIN with bot tab active", async () => {
    useAuthStore.setState({
      currentUser: {
        id: "admin-1",
        role: "admin",
        backendRole: "ADMIN",
        fullName: "Admin",
        email: "admin@example.com",
        isBlocked: false,
      },
    });
    vi.spyOn(api, "apiRequest").mockResolvedValue({
      enabled: false,
      configured: false,
      proxyType: "DIRECT",
    });

    render(<AdminTelegramSettingsPage />);

    expect(
      screen.getByRole("heading", { name: "Настройки Telegram-бота" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Бот и прокси" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Мой Telegram" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Кто может писать" })).not.toBeInTheDocument();
  });

  it("renders personal Telegram tab for INSTRUCTOR without bot tab", async () => {
    useAuthStore.setState({
      currentUser: {
        id: "instr-1",
        role: "admin",
        backendRole: "INSTRUCTOR",
        fullName: "Instructor",
        email: "instr@example.com",
        isBlocked: false,
      },
    });
    vi.spyOn(api, "apiRequest").mockResolvedValue({ configured: false });

    render(<AdminTelegramSettingsPage />);

    expect(
      screen.getByRole("heading", { name: "Настройки Telegram-бота" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Бот и прокси" })).not.toBeInTheDocument();
    expect(await screen.findByText(/Бот выключен или недоступен/i)).toBeInTheDocument();
  });

  it("renders chat policy settings with history clear tab only for ADMIN", async () => {
    useAuthStore.setState({
      currentUser: {
        id: "admin-1",
        role: "admin",
        backendRole: "ADMIN",
        fullName: "Admin",
        email: "admin@example.com",
        isBlocked: false,
      },
    });
    vi.spyOn(api, "apiRequest").mockResolvedValue([]);

    render(<AdminChatPolicySettingsPage />);

    expect(
      screen.getByRole("heading", { name: "Права на переписку" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Кто может писать" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Моё имя" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Очистка истории" })).toBeInTheDocument();
  });
});
