import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminAiSupportPage } from "./AdminAiSupportPage";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { supportApi } from "@/shared/api/services/support";
import type { AdminAiSupportSettings } from "@/shared/types/support";

vi.mock("@/shared/api/services/support", () => ({
  supportApi: {
    getAdminSettings: vi.fn(),
    updateAdminSettings: vi.fn(),
    testConnection: vi.fn(),
  },
}));

const mockSettings: AdminAiSupportSettings = {
  enabled: true,
  provider: "OPENROUTER",
  apiBaseUrl: null,
  hasApiKey: true,
  apiKeyMasked: "sk-o***1234",
  model: "openai/gpt-4o-mini",
  systemPrompt: "Текущая инструкция для ассистента",
  includeStudentProgress: true,
  includeGradingScale: true,
  includeCtfTasks: true,
  includeMaterials: false,
  dailyMessageLimit: 30,
  maxHistoryMessages: 10,
  maxMessageLength: 2000,
  maxContextChars: 6000,
  updatedAt: "2026-12-17T12:00:00Z",
  defaultSystemPrompt: "Базовая системная инструкция по умолчанию",
  providerDefaults: {
    OPENROUTER: "deepseek/deepseek-chat",
    GEMINI: "gemini-2.5-flash-lite",
    OPENAI_COMPATIBLE: "gpt-4o-mini",
  },
  stats: {
    messagesToday: 12,
    messagesTotal: 148,
    activeUsersToday: 7,
    lastError: null,
    lastErrorAt: null,
  },
};

describe("AdminAiSupportPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ items: [] });
    vi.mocked(supportApi.getAdminSettings).mockResolvedValue(mockSettings);
    vi.mocked(supportApi.updateAdminSettings).mockResolvedValue(mockSettings);
    vi.mocked(supportApi.testConnection).mockResolvedValue({
      ok: true,
      latencyMs: 185,
      replyPreview: "Связь с моделью установлена.",
      error: null,
    });
  });

  it("loads and displays masked key badge, stats, provider select, system prompt, context checkboxes, and limits", async () => {
    render(<AdminAiSupportPage />);

    expect(await screen.findByText("ИИ-поддержка")).toBeInTheDocument();
    expect(screen.getByText(/sk-o\*\*\*1234/)).toBeInTheDocument();

    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("148")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();

    expect(screen.getByLabelText(/Провайдер ИИ/i)).toHaveValue("OPENROUTER");
    expect(screen.getByLabelText(/^Модель/i)).toHaveValue("openai/gpt-4o-mini");
    expect(screen.getByLabelText(/Системная инструкция/i)).toHaveValue(
      "Текущая инструкция для ассистента",
    );

    expect(screen.getByLabelText(/Учитывать прогресс студента/i)).toBeChecked();
    expect(screen.getByLabelText(/Учитывать шкалу оценивания/i)).toBeChecked();
    expect(screen.getByLabelText(/Учитывать CTF-задания/i)).toBeChecked();
    expect(screen.getByLabelText(/Учитывать учебные материалы/i)).not.toBeChecked();

    expect(screen.getByLabelText(/Дневной лимит сообщений/i)).toHaveValue(30);
    expect(screen.getByLabelText(/Сообщений истории/i)).toHaveValue(10);
    expect(screen.getByLabelText(/Максимальная длина сообщения/i)).toHaveValue(2000);
    expect(screen.getByLabelText(/Бюджет контекста/i)).toHaveValue(6000);
  });

  it("hides Base URL input for OPENROUTER/GEMINI and shows it when switching to OPENAI_COMPATIBLE", async () => {
    const user = userEvent.setup();
    render(<AdminAiSupportPage />);

    const providerSelect = await screen.findByLabelText(/Провайдер ИИ/i);
    expect(screen.queryByLabelText(/Base URL/i)).not.toBeInTheDocument();

    await user.selectOptions(providerSelect, "GEMINI");
    expect(screen.queryByLabelText(/Base URL/i)).not.toBeInTheDocument();

    await user.selectOptions(providerSelect, "OPENAI_COMPATIBLE");
    expect(screen.getByLabelText(/Base URL/i)).toBeInTheDocument();

    await user.selectOptions(providerSelect, "OPENROUTER");
    expect(screen.queryByLabelText(/Base URL/i)).not.toBeInTheDocument();
  });

  it("resets system prompt on 'Сбросить по умолчанию' click", async () => {
    const user = userEvent.setup();
    render(<AdminAiSupportPage />);

    const promptInput = await screen.findByLabelText(/Системная инструкция/i);
    expect(promptInput).toHaveValue("Текущая инструкция для ассистента");

    await user.click(screen.getByRole("button", { name: /Сбросить по умолчанию/i }));

    expect(promptInput).toHaveValue("Базовая системная инструкция по умолчанию");
  });

  it("sends draft payload on 'Проверить подключение' and displays latency and preview", async () => {
    const user = userEvent.setup();
    render(<AdminAiSupportPage />);

    const providerSelect = await screen.findByLabelText(/Провайдер ИИ/i);
    await user.selectOptions(providerSelect, "OPENAI_COMPATIBLE");

    const baseUrlInput = screen.getByLabelText(/Base URL/i);
    await user.type(baseUrlInput, "https://llm.example.edu/v1");

    const modelInput = screen.getByLabelText(/^Модель/i);
    await user.clear(modelInput);
    await user.type(modelInput, "qwen2.5-instruct");

    const apiKeyInput = screen.getByLabelText(/^API-ключ/i);
    await user.type(apiKeyInput, "sk-draft-secret");

    await user.click(screen.getByRole("button", { name: /Проверить подключение/i }));

    await waitFor(() => {
      expect(supportApi.testConnection).toHaveBeenCalledWith({
        provider: "OPENAI_COMPATIBLE",
        apiBaseUrl: "https://llm.example.edu/v1",
        model: "qwen2.5-instruct",
        apiKey: "sk-draft-secret",
      });
    });

    expect(await screen.findByText(/185 мс/)).toBeInTheDocument();
    expect(screen.getByText(/Связь с моделью установлена\./)).toBeInTheDocument();
  });

  it("saves updated settings on 'Сохранить'", async () => {
    const user = userEvent.setup();
    vi.mocked(supportApi.updateAdminSettings).mockResolvedValue({
      ...mockSettings,
      includeMaterials: true,
      dailyMessageLimit: 50,
    });

    render(<AdminAiSupportPage />);

    const materialsCheckbox = await screen.findByLabelText(/Учитывать учебные материалы/i);
    await user.click(materialsCheckbox);

    const dailyLimitInput = screen.getByLabelText(/Дневной лимит сообщений/i);
    await user.clear(dailyLimitInput);
    await user.type(dailyLimitInput, "50");

    await user.click(screen.getByRole("button", { name: /^Сохранить$/i }));

    await waitFor(() => {
      expect(supportApi.updateAdminSettings).toHaveBeenCalledTimes(1);
    });

    expect(vi.mocked(supportApi.updateAdminSettings).mock.calls[0][0]).toMatchObject({
      enabled: true,
      provider: "OPENROUTER",
      apiBaseUrl: null,
      apiKey: null,
      clearApiKey: false,
      model: "openai/gpt-4o-mini",
      systemPrompt: "Текущая инструкция для ассистента",
      includeStudentProgress: true,
      includeGradingScale: true,
      includeCtfTasks: true,
      includeMaterials: true,
      dailyMessageLimit: 50,
      maxHistoryMessages: 10,
      maxMessageLength: 2000,
      maxContextChars: 6000,
    });
  });

  it("pre-validates non-empty Base URL before testing OPENAI_COMPATIBLE connection", async () => {
    const user = userEvent.setup();
    render(<AdminAiSupportPage />);

    const providerSelect = await screen.findByLabelText(/Провайдер ИИ/i);
    await user.selectOptions(providerSelect, "OPENAI_COMPATIBLE");

    await user.click(screen.getByRole("button", { name: /Проверить подключение/i }));

    expect(supportApi.testConnection).not.toHaveBeenCalled();
    expect(useToastStore.getState().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          variant: "error",
          title: "Для OpenAI-совместимого API укажите Base URL",
        }),
      ]),
    );
  });

  it("clears testResult on save and clears stats.lastError on successful testConnection", async () => {
    const user = userEvent.setup();
    const settingsWithError: AdminAiSupportSettings = {
      ...mockSettings,
      stats: {
        ...mockSettings.stats,
        lastError: "Upstream 503 error",
        lastErrorAt: "2026-12-17T11:30:00Z",
      },
    };
    vi.mocked(supportApi.getAdminSettings).mockResolvedValue(settingsWithError);
    vi.mocked(supportApi.updateAdminSettings).mockResolvedValue(mockSettings);

    render(<AdminAiSupportPage />);

    expect(await screen.findByText("Upstream 503 error")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Проверить подключение/i }));

    expect(await screen.findByText(/Связь с моделью установлена\./)).toBeInTheDocument();
    expect(screen.queryByText("Upstream 503 error")).not.toBeInTheDocument();
    expect(screen.getByText("Ошибок нет")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Сохранить$/i }));

    await waitFor(() => {
      expect(supportApi.updateAdminSettings).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(/Связь с моделью установлена\./)).not.toBeInTheDocument();
  });

  it("renders full long lastError without line-clamp truncation", async () => {
    const longError =
      "Provider returned HTTP 402: This request's maximum cost exceeds your remaining account credits. Please lower max_tokens or top up your balance.";
    vi.mocked(supportApi.getAdminSettings).mockResolvedValue({
      ...mockSettings,
      stats: {
        ...mockSettings.stats,
        lastError: longError,
        lastErrorAt: "2026-12-17T15:58:00Z",
      },
    });

    render(<AdminAiSupportPage />);

    const errorNode = await screen.findByText(longError);
    expect(errorNode).toBeInTheDocument();
    expect(errorNode.className).not.toContain("line-clamp-2");
  });
});
