import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notificationsApi, type NotificationItem } from "@/shared/api/services/notifications";
import { ParticipantNotificationsPage } from "./ParticipantNotificationsPage";

vi.mock("@/features/notifications/NotificationPreferencesPanel", () => ({
  NotificationPreferencesPanel: () => <div>Панель настроек</div>,
}));

vi.mock("@/shared/api/services/notifications", () => ({
  notificationsApi: {
    list: vi.fn(),
    getUnreadCount: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    deleteNotification: vi.fn(),
    clearRead: vi.fn(),
  },
}));

const initialItem: NotificationItem = {
  id: "n-1",
  type: "TEST_OPENED",
  title: "Открыт тест: Тест 1",
  body: "Лимит: 30 мин",
  link: "/participant/test/1",
  read: false,
  createdAt: new Date().toISOString(),
};

const incomingItem: NotificationItem = {
  id: "n-2",
  type: "EXAM_GRADE_UPDATED",
  title: "Выставлена оценка за экзамен: 4",
  body: "Оценка обновлена",
  link: "/participant/profile",
  read: false,
  createdAt: new Date().toISOString(),
};

const olderItem: NotificationItem = {
  id: "n-0",
  type: "LAB_UPDATED",
  title: "Обновлена ЛР №1",
  body: "Зачтена",
  link: "/participant/rating?tab=labs",
  read: true,
  createdAt: new Date(Date.now() - 3600_000).toISOString(),
};

describe("ParticipantNotificationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });

  it("silently refreshes feed when notifications:refresh fires without showing spinner", async () => {
    vi.mocked(notificationsApi.list)
      .mockResolvedValueOnce({
        items: [initialItem],
        unreadCount: 1,
        totalElements: 1,
        totalPages: 1,
        page: 0,
      })
      .mockResolvedValueOnce({
        items: [incomingItem, initialItem],
        unreadCount: 2,
        totalElements: 2,
        totalPages: 1,
        page: 0,
      });

    render(
      <MemoryRouter>
        <ParticipantNotificationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Открыт тест: Тест 1")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Лента (1)" })).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("notifications:refresh"));
    });

    expect(await screen.findByText("Выставлена оценка за экзамен: 4")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Лента (2)" })).toBeInTheDocument();
    expect(screen.queryByText("Загружаем уведомления…")).not.toBeInTheDocument();
  });

  it("preserves already loaded older pages when a new notification arrives", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.list)
      .mockResolvedValueOnce({
        items: [initialItem],
        unreadCount: 1,
        totalElements: 2,
        totalPages: 2,
        page: 0,
      })
      .mockResolvedValueOnce({
        items: [olderItem],
        unreadCount: 1,
        totalElements: 2,
        totalPages: 2,
        page: 1,
      })
      .mockResolvedValueOnce({
        items: [incomingItem, initialItem],
        unreadCount: 2,
        totalElements: 3,
        totalPages: 2,
        page: 0,
      });

    render(
      <MemoryRouter>
        <ParticipantNotificationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Открыт тест: Тест 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Загрузить ещё" }));
    expect(await screen.findByText("Обновлена ЛР №1")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("notifications:refresh"));
    });

    expect(await screen.findByText("Выставлена оценка за экзамен: 4")).toBeInTheDocument();
    expect(screen.getByText("Открыт тест: Тест 1")).toBeInTheDocument();
    expect(screen.getByText("Обновлена ЛР №1")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Лента (2)" })).toBeInTheDocument();
  });

  it("updates unread count when notifications:refresh fires on settings tab", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.list).mockResolvedValueOnce({
      items: [initialItem],
      unreadCount: 1,
      totalElements: 1,
      totalPages: 1,
      page: 0,
    });
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValueOnce({ unreadCount: 3 });

    render(
      <MemoryRouter>
        <ParticipantNotificationsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("tab", { name: "Лента (1)" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Настройки" }));
    expect(await screen.findByText("Панель настроек")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("notifications:refresh"));
    });

    await waitFor(() => {
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("tab", { name: "Лента (3)" })).toBeInTheDocument();
    });
  });

  it("polls every 30s only while visible and keeps list intact on silent error", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(notificationsApi.list)
        .mockResolvedValueOnce({
          items: [initialItem],
          unreadCount: 1,
          totalElements: 1,
          totalPages: 1,
          page: 0,
        })
        .mockRejectedValueOnce(new Error("Сеть недоступна"));

      render(
        <MemoryRouter>
          <ParticipantNotificationsPage />
        </MemoryRouter>,
      );

      await act(async () => {
        await Promise.resolve();
      });
      expect(notificationsApi.list).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, "visibilityState", {
        value: "hidden",
        configurable: true,
      });
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(notificationsApi.list).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, "visibilityState", {
        value: "visible",
        configurable: true,
      });
      await act(async () => {
        vi.advanceTimersByTime(30_000);
      });
      expect(notificationsApi.list).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Открыт тест: Тест 1")).toBeInTheDocument();
      expect(screen.queryByText("Сеть недоступна")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
