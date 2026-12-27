import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as api from "@/shared/api/client";
import { NotificationPreferencesPanel } from "./NotificationPreferencesPanel";

afterEach(() => {
  vi.restoreAllMocks();
});

const basePrefs = {
  siteToastsEnabled: true,
  telegramConfigured: false,
  telegramLinked: false,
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

describe("NotificationPreferencesPanel", () => {
  it("shows unconfigured message when Telegram bot is disabled", async () => {
    vi.spyOn(api, "apiRequest").mockResolvedValue(basePrefs);
    render(<NotificationPreferencesPanel />);
    expect(await screen.findByText(/пока не подключены администратором/)).toBeInTheDocument();
    expect(screen.getByLabelText("Тесты: Telegram")).toBeDisabled();
  });

  it("links Telegram, toggles category preferences and disconnects inside settings", async () => {
    let prefs = { ...basePrefs, telegramConfigured: true };
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages/telegram/link") {
        return { url: "https://t.me/demo_bot?start=token-123" };
      }
      if (path === "/api/messages/telegram/confirm") {
        prefs = { ...prefs, telegramLinked: true };
        return undefined;
      }
      if (path === "/api/messages/telegram" && options?.method === "DELETE") {
        prefs = { ...prefs, telegramLinked: false };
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
      return undefined;
    });

    render(<NotificationPreferencesPanel />);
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
    expect(testsTgBox).toBeEnabled();
    expect(testsTgBox).toBeChecked();
    fireEvent.click(testsTgBox);

    expect(await screen.findByRole("button", { name: "Отвязать Telegram" })).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith("/api/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify({ telegram: { tests: false } }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Отвязать Telegram" }));
    expect(await screen.findByRole("button", { name: "Подключить Telegram" })).toBeInTheDocument();
  });
});
