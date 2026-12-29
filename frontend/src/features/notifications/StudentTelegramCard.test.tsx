import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StudentTelegramCard } from "./StudentTelegramCard";

const mockRequest = vi.fn();
const mockGetPreferences = vi.fn();

vi.mock("@/features/messaging/model", async () => {
  const actual = await vi.importActual<typeof import("@/features/messaging/model")>(
    "@/features/messaging/model",
  );
  return {
    ...actual,
    request: (...args: unknown[]) => mockRequest(...args),
  };
});

vi.mock("@/shared/api/services/notifications", () => ({
  notificationsApi: {
    getPreferences: (...args: unknown[]) => mockGetPreferences(...args),
  },
}));

function renderCard() {
  return render(
    <MemoryRouter>
      <StudentTelegramCard />
    </MemoryRouter>,
  );
}

describe("StudentTelegramCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows unconfigured state when bot is not ready", async () => {
    mockRequest.mockResolvedValueOnce({
      configured: false,
      linked: false,
      enabled: true,
      includeProfile: true,
      includeText: true,
    });

    renderCard();

    expect(await screen.findByText("Не настроен")).toBeInTheDocument();
  });

  it("allows starting link flow and confirming chat ID", async () => {
    const user = userEvent.setup();
    const future = new Date(Date.now() + 4 * 60 * 1000).toISOString();

    mockRequest.mockResolvedValueOnce({
      configured: true,
      linked: false,
      enabled: true,
      includeProfile: true,
      includeText: true,
      botUsername: "ctf_helper_bot",
      pendingConfirmation: false,
      remainingConfirmAttempts: 5,
    });
    mockRequest.mockResolvedValueOnce({
      url: "https://t.me/ctf_helper_bot?start=abc",
      expiresAt: future,
    });
    mockRequest.mockRejectedValueOnce(
      new Error("Неверный номер из бота. Осталось попыток: 4 из 5"),
    );

    renderCard();

    const connectBtn = await screen.findByRole("button", { name: "Подключить Telegram" });
    await user.click(connectBtn);

    expect(await screen.findByText("Ожидает подтверждения")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /@ctf_helper_bot/i })).toHaveAttribute(
      "href",
      "https://t.me/ctf_helper_bot?start=abc",
    );

    await user.type(screen.getByLabelText("Код из бота (Chat ID)"), "99999");
    await user.click(screen.getByRole("button", { name: "Подтвердить" }));

    expect(
      await screen.findByText("Неверный номер из бота. Осталось попыток: 4 из 5"),
    ).toBeInTheDocument();
  });

  it("shows linked state with enabled categories count and unlink confirmation modal", async () => {
    const user = userEvent.setup();
    mockRequest.mockResolvedValueOnce({
      configured: true,
      linked: true,
      enabled: true,
      includeProfile: true,
      includeText: true,
      botUsername: "ctf_helper_bot",
    });
    mockGetPreferences.mockResolvedValueOnce({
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
        materials: true,
        chat: true,
      },
      telegram: {
        tests: true,
        ctf: true,
        labs: false,
        kt: true,
        ctfScore: false,
        exam: true,
        materials: false,
        chat: true,
      },
    });
    mockRequest.mockResolvedValueOnce(undefined); // DELETE /telegram
    mockRequest.mockResolvedValueOnce({
      configured: true,
      linked: false,
      enabled: true,
      includeProfile: true,
      includeText: true,
      botUsername: "ctf_helper_bot",
    });

    renderCard();

    expect(await screen.findByText("Подключён")).toBeInTheDocument();
    expect(await screen.findByText(/5 из 8/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Настроить категории/i })).toHaveAttribute(
      "href",
      "/participant/notifications?tab=settings",
    );

    await user.click(screen.getByRole("button", { name: "Отключить" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole("button", { name: "Отключить" });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(mockRequest).toHaveBeenCalledWith("/telegram", undefined, "DELETE");
    });
  });
});
