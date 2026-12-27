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

  it("lets student link Telegram, toggle notification categories and disconnect", async () => {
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
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages/telegram/link") {
        return { url: "https://t.me/demo_bot?start=token-123" };
      }
      if (path === "/api/messages/telegram/confirm") {
        state = { ...state, linked: true };
        return undefined;
      }
      if (path === "/api/messages/telegram" && options?.method === "PUT") {
        state = { ...state, ...JSON.parse(String(options.body)) };
        return undefined;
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

    const gradesBox = await screen.findByLabelText(/Баллы, лабораторные, тесты и оценки за экзамен/);
    expect(gradesBox).toBeChecked();
    fireEvent.click(gradesBox);
    await screen.findByRole("button", { name: "Отвязать Telegram" });
    expect(call).toHaveBeenCalledWith("/api/messages/telegram", {
      method: "PUT",
      body: JSON.stringify({
        enabled: true,
        includeProfile: true,
        includeText: true,
        notifyChat: true,
        notifyGrades: false,
        notifyEvents: true,
      }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Отвязать Telegram" }));
    expect(await screen.findByRole("button", { name: "Подключить Telegram" })).toBeInTheDocument();
  });
});
