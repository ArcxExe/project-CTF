import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantSupportPage } from "./ParticipantSupportPage";
import { supportApi } from "@/shared/api/services/support";
import type { SupportChatState, SupportSendMessageResponse } from "@/shared/types/support";

vi.mock("@/shared/api/services/support", () => ({
  supportApi: {
    getChatState: vi.fn(),
    sendMessage: vi.fn(),
    clearChat: vi.fn(),
  },
}));

const baseState: SupportChatState = {
  enabled: true,
  configured: true,
  messages: [],
  remainingToday: 15,
  dailyLimit: 30,
  maxMessageLength: 2000,
};

describe("ParticipantSupportPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(supportApi.getChatState).mockResolvedValue(baseState);
    vi.mocked(supportApi.clearChat).mockResolvedValue(undefined);
  });

  it("renders unavailable notice when enabled is false or configured is false", async () => {
    vi.mocked(supportApi.getChatState).mockResolvedValueOnce({
      ...baseState,
      enabled: false,
      configured: true,
    });

    const { unmount } = render(
      <MemoryRouter>
        <ParticipantSupportPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/отключена/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Написать преподавателю/i }),
    ).toHaveAttribute("href", "/participant/messages");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    unmount();

    vi.mocked(supportApi.getChatState).mockResolvedValueOnce({
      ...baseState,
      enabled: true,
      configured: false,
    });

    render(
      <MemoryRouter>
        <ParticipantSupportPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/не настроена/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Обратитесь к преподавателю или администратору курса/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Написать преподавателю/i }),
    ).toHaveAttribute("href", "/participant/messages");
    expect(screen.queryByText(/в разделе администрирования/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("renders starter prompt buttons in empty state and sends prompt on click", async () => {
    const user = userEvent.setup();
    const response: SupportSendMessageResponse = {
      userMessage: {
        id: "m1",
        role: "USER",
        content: "Какие у меня сейчас баллы и оценка?",
        createdAt: "2026-12-17T10:00:00Z",
      },
      assistantMessage: {
        id: "m2",
        role: "ASSISTANT",
        content: "У вас сейчас **84 балла**.",
        provider: "OPENROUTER",
        model: "deepseek/deepseek-chat",
        createdAt: "2026-12-17T10:00:02Z",
      },
      remainingToday: 14,
      dailyLimit: 30,
    };
    vi.mocked(supportApi.sendMessage).mockResolvedValueOnce(response);

    render(<ParticipantSupportPage />);

    const starterButton = await screen.findByRole("button", {
      name: /Какие у меня сейчас баллы и оценка\?/i,
    });
    await user.click(starterButton);

    await waitFor(() => {
      expect(supportApi.sendMessage).toHaveBeenCalledWith("Какие у меня сейчас баллы и оценка?");
    });
    expect(await screen.findByText("84 балла")).toBeInTheDocument();
    expect(screen.getByText(/14 из 30/)).toBeInTheDocument();
  });

  it("renders assistant messages via Markdown and user messages as plain text", async () => {
    vi.mocked(supportApi.getChatState).mockResolvedValueOnce({
      ...baseState,
      messages: [
        {
          id: "u1",
          role: "USER",
          content: "# Not a heading\n**not bold**",
          createdAt: "2026-12-17T10:00:00Z",
        },
        {
          id: "a1",
          role: "ASSISTANT",
          content: "## Подсказка по заданию\n\n- Шаг первый\n- Шаг второй\n\n```python\nprint('ctf')\n```",
          provider: "GEMINI",
          model: "gemini-2.5-flash-lite",
          createdAt: "2026-12-17T10:00:03Z",
        },
      ],
    });

    render(<ParticipantSupportPage />);

    const heading = await screen.findByRole("heading", { name: "Подсказка по заданию" });
    expect(heading.tagName).toBe("H2");
    expect(screen.getByText("Шаг первый").closest("li")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Копировать" })).toBeInTheDocument();

    const userText = screen.getByText(/# Not a heading/);
    expect(userText.closest(".md-content")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Not a heading" })).not.toBeInTheDocument();
  });

  it("sends message on Enter, allows newline on Shift+Enter, updates remainingToday, and disables input at 0", async () => {
    const user = userEvent.setup();
    vi.mocked(supportApi.getChatState).mockResolvedValueOnce({
      ...baseState,
      remainingToday: 1,
      dailyLimit: 30,
    });
    vi.mocked(supportApi.sendMessage).mockResolvedValueOnce({
      userMessage: {
        id: "m10",
        role: "USER",
        content: "Первая строка\nВторая строка",
        createdAt: "2026-12-17T10:05:00Z",
      },
      assistantMessage: {
        id: "m11",
        role: "ASSISTANT",
        content: "Ответ получен.",
        createdAt: "2026-12-17T10:05:02Z",
      },
      remainingToday: 0,
      dailyLimit: 30,
    });

    render(<ParticipantSupportPage />);

    const input = await screen.findByRole("textbox");
    await user.type(input, "Первая строка{Shift>}{Enter}{/Shift}Вторая строка");

    expect(supportApi.sendMessage).not.toHaveBeenCalled();
    expect(input).toHaveValue("Первая строка\nВторая строка");

    await user.type(input, "{Enter}");

    await waitFor(() => {
      expect(supportApi.sendMessage).toHaveBeenCalledWith("Первая строка\nВторая строка");
    });

    expect(await screen.findByText("Ответ получен.")).toBeInTheDocument();
    expect(screen.getByText(/0 из 30/)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Отправить/i })).toBeDisabled();
  });

  it("opens confirmation Modal on 'Очистить чат' and calls clearChat on confirm", async () => {
    const user = userEvent.setup();
    vi.mocked(supportApi.getChatState).mockResolvedValueOnce({
      ...baseState,
      messages: [
        {
          id: "u1",
          role: "USER",
          content: "Привет",
          createdAt: "2026-12-17T10:00:00Z",
        },
        {
          id: "a1",
          role: "ASSISTANT",
          content: "Привет! Чем помочь?",
          createdAt: "2026-12-17T10:00:01Z",
        },
      ],
    });

    render(<ParticipantSupportPage />);

    expect(await screen.findByText("Привет! Чем помочь?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Очистить чат/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Очистить$/i }));

    await waitFor(() => {
      expect(supportApi.clearChat).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Привет! Чем помочь?")).not.toBeInTheDocument();
  });
});
