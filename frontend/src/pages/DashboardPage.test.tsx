import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dashboardApi } from "@/shared/api/services/dashboard";
import { DashboardPage } from "./DashboardPage";

const mockPush = vi.fn();
let mockUnread = 0;

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/features/messaging/updates", () => ({
  useChatUpdates: () => ({ unread: mockUnread, revision: 0 }),
}));

vi.mock("@/shared/api/services/dashboard", () => ({
  dashboardApi: {
    getStats: vi.fn(),
  },
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUnread = 0;
  });

  it("shows localized Russian heading, honest updated status badge, and manual refresh button", async () => {
    const user = userEvent.setup();
    vi.mocked(dashboardApi.getStats).mockResolvedValue({
      registeredStudents: 42,
      publishedChallenges: 15,
      solvedChallenges: 30,
      attemptsCount: 90,
      recentAuditLogs: [],
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Обзор" })).toBeInTheDocument();
    expect(screen.getByText(/Обновлено\s+\d{2}:\d{2}/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Обновить обзор" })).toBeInTheDocument();
    expect(screen.queryByText("backend live")).not.toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Обновить обзор" }));
    await waitFor(() => {
      expect(dashboardApi.getStats).toHaveBeenCalledTimes(2);
    });
  });

  it("shows offline badge when navigator is offline", async () => {
    const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.mocked(dashboardApi.getStats).mockResolvedValue({
      registeredStudents: 10,
      publishedChallenges: 4,
      solvedChallenges: 2,
      attemptsCount: 5,
      recentAuditLogs: [],
    });

    try {
      render(
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>,
      );

      expect(await screen.findByText("Нет связи")).toBeInTheDocument();
    } finally {
      onlineSpy.mockRestore();
    }
  });

  it("renders quick access cards with unread messages badge", async () => {
    mockUnread = 5;
    vi.mocked(dashboardApi.getStats).mockResolvedValue({
      registeredStudents: 10,
      publishedChallenges: 4,
      solvedChallenges: 2,
      attemptsCount: 5,
      recentAuditLogs: [],
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const section = await screen.findByRole("region", { name: "Быстрый доступ" });
    expect(section).toHaveTextContent("Сообщения");
    expect(section).toHaveTextContent("5");
    expect(section).toHaveTextContent("Материалы");
    expect(section).toHaveTextContent("ИИ-поддержка");

    expect(screen.getByRole("link", { name: /Сообщения/i })).toHaveAttribute(
      "href",
      "/admin/messages",
    );
    expect(screen.getByRole("link", { name: /Материалы/i })).toHaveAttribute(
      "href",
      "/admin/materials",
    );
    expect(screen.getByRole("link", { name: /ИИ-поддержка/i })).toHaveAttribute(
      "href",
      "/admin/ai-support",
    );
  });

  it("renders inline error state with retry button when loading fails", async () => {
    const user = userEvent.setup();
    vi.mocked(dashboardApi.getStats)
      .mockRejectedValueOnce(new Error("Сервер недоступен"))
      .mockResolvedValueOnce({
        registeredStudents: 12,
        publishedChallenges: 5,
        solvedChallenges: 7,
        attemptsCount: 20,
        recentAuditLogs: [],
      });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Сервер недоступен");

    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => {
      expect(screen.getByText("12")).toBeInTheDocument();
    });
    expect(dashboardApi.getStats).toHaveBeenCalledTimes(2);
  });

  it("renders attention queue counters and links", async () => {
    vi.mocked(dashboardApi.getStats).mockResolvedValue({
      registeredStudents: 10,
      publishedChallenges: 4,
      solvedChallenges: 2,
      attemptsCount: 5,
      pendingBindingsCount: 3,
      pendingQuizReviewsCount: 0,
      pendingLabsCount: 8,
      recentAuditLogs: [],
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    const section = await screen.findByRole("region", { name: "Требует внимания" });
    expect(section).toHaveTextContent("Заявки на привязку");
    expect(section).toHaveTextContent("3");
    expect(section).toHaveTextContent("Очередь пуста");
    expect(section).toHaveTextContent("8");

    expect(screen.getByRole("link", { name: /Заявки на привязку/i })).toHaveAttribute(
      "href",
      "/admin/students",
    );
    expect(screen.getByRole("link", { name: /Тесты на проверке/i })).toHaveAttribute(
      "href",
      "/admin/tests",
    );
    expect(screen.getByRole("link", { name: /Лабораторные ждут зачёта/i })).toHaveAttribute(
      "href",
      "/admin/rating?tab=labs",
    );
  });
});
