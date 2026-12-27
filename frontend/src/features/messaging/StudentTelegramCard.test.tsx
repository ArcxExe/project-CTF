import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as api from "@/shared/api/client";
import { StudentTelegramCard } from "./StudentTelegramCard";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StudentTelegramCard", () => {
  it("shows unconfigured message when bot is disabled", async () => {
    vi.spyOn(api, "apiRequest").mockResolvedValue({
      configured: false,
      linked: false,
      enabled: true,
      includeProfile: true,
      includeText: true,
      notifyChat: true,
      notifyGrades: true,
      notifyEvents: true,
    });
    render(<StudentTelegramCard />);
    expect(await screen.findByText(/пока не подключены администратором/)).toBeInTheDocument();
  });

  it("lets student link Telegram, toggle unified category preferences and disconnect", async () => {
    let state = {
      configured: true,
      linked: false,
      enabled: true,
      includeProfile: true,
      includeText: true,
      notifyChat: true,
      notifyGrades: true,
      notifyEvents: true,
    };
    let prefs = {
      siteToastsEnabled: true,
      telegramConfigured: true,
      telegramLinked: true,
      telegramEnabled: true,
      siteToasts: {
        tests: true,
        ctf: true,
        labs: true,
        kt: true,
        ctfScore: true,
        exam: true,
        materials: false,
        chat: true,
      },
      telegram: {
        tests: true,
        ctf: true,
        labs: true,
        kt: true,
        ctfScore: true,
        exam: true,
        materials: true,
        chat: true,
      },
    };
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages/telegram/link") {
        return { url: "https://t.me/demo_bot?start=token-123" };
      }
      if (path === "/api/messages/telegram/confirm") {
        state = { ...state, linked: true };
        return undefined;
      }
      if (path === "/api/notifications/preferences" && (!options?.method || options.method === "GET")) {
        return prefs;
      }
      if (path === "/api/notifications/preferences" && options?.method === "PUT") {
        const patch = JSON.parse(String(options.body));
        prefs = {
          ...prefs,
          ...patch,
          siteToasts: { ...prefs.siteToasts, ...(patch.siteToasts ?? {}) },
          telegram: { ...prefs.telegram, ...(patch.telegram ?? {}) },
        };
        return prefs;
      }
      if (path === "/api/messages/telegram" && options?.method === "DELETE") {
        state = { ...state, linked: false };
        return undefined;
      }
      return state;
    });

    render(<StudentTelegramCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Подключить Telegram" }));
    expect(await screen.findByRole("link", { name: /@demo_bot/ })).toHaveAttribute(
      "href",
      "https://t.me/demo_bot?start=token-123",
    );
    fireEvent.change(screen.getByLabelText("Номер чата из сообщения бота"), {
      target: { value: "987654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Подключить мой чат" }));

    const testsTgBox = await screen.findByLabelText("Тесты: Telegram");
    expect(testsTgBox).toBeChecked();
    fireEvent.click(testsTgBox);
    await screen.findByRole("button", { name: "Отвязать Telegram" });
    expect(call).toHaveBeenCalledWith("/api/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify({ telegram: { tests: false } }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Отвязать Telegram" }));
    expect(await screen.findByRole("button", { name: "Подключить Telegram" })).toBeInTheDocument();
  });
});
