import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notificationsApi, type NotificationItem } from "@/shared/api/services/notifications";
import { NotificationBell } from "./NotificationBell";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/shared/api/services/notifications", () => ({
  notificationsApi: {
    list: vi.fn(),
    getUnreadCount: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    deleteNotification: vi.fn(),
    clearRead: vi.fn(),
    getPreferences: vi.fn().mockResolvedValue({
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
    }),
    updatePreferences: vi.fn(),
  },
}));

const sampleUnread: NotificationItem = {
  id: "n-1",
  type: "SCORE_ADJUSTMENT",
  title: "Изменение баллов: +10",
  body: "Бонус за активность",
  link: "/participant/profile",
  read: false,
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
};

const sampleRead: NotificationItem = {
  id: "n-2",
  type: "MATERIAL_PUBLISHED",
  title: "Новый материал: Лекция 1",
  body: "PDF добавлен",
  link: "/participant/materials",
  read: true,
  createdAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
};

describe("NotificationBell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigate.mockReset();
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });

  it("caps unread badge at 99+ and hides badge when 0", async () => {
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValueOnce({ unreadCount: 120 });
    const { rerender } = render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Уведомления (120 непрочитанных)" })).toBeInTheDocument();
      expect(screen.getByText("99+")).toBeInTheDocument();
    });

    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValueOnce({ unreadCount: 0 });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Уведомления" })).toBeInTheDocument();
      expect(screen.queryByText("99+")).not.toBeInTheDocument();
    });

    rerender(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );
  });

  it("opens dropdown, filters unread, marks item read and navigates", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue({ unreadCount: 1 });
    vi.mocked(notificationsApi.list)
      .mockResolvedValueOnce({
        items: [sampleUnread, sampleRead],
        unreadCount: 1,
        totalElements: 2,
        totalPages: 1,
        page: 0,
      })
      .mockResolvedValueOnce({
        items: [sampleUnread],
        unreadCount: 1,
        totalElements: 1,
        totalPages: 1,
        page: 0,
      });
    vi.mocked(notificationsApi.markAsRead).mockResolvedValue({ ...sampleUnread, read: true });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Уведомления (1 непрочитанных)" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Уведомления (1 непрочитанных)" }));

    expect(await screen.findByText("Изменение баллов: +10")).toBeInTheDocument();
    expect(screen.getByText("Новый материал: Лекция 1")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Непрочитанные/ }));
    await waitFor(() => {
      expect(notificationsApi.list).toHaveBeenLastCalledWith({
        unreadOnly: true,
        page: 0,
        size: 20,
      });
    });

    await user.click(screen.getByText("Изменение баллов: +10"));
    await waitFor(() => {
      expect(notificationsApi.markAsRead).toHaveBeenCalledWith("n-1");
      expect(mockNavigate).toHaveBeenCalledWith("/participant/profile");
    });
  });

  it("marks all as read and disables button when unread is 0", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue({ unreadCount: 1 });
    vi.mocked(notificationsApi.list).mockResolvedValue({
      items: [sampleUnread],
      unreadCount: 1,
      totalElements: 1,
      totalPages: 1,
      page: 0,
    });
    vi.mocked(notificationsApi.markAllAsRead).mockResolvedValue({ updated: 1, unreadCount: 0 });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Уведомления/ })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Уведомления/ }));
    const markAllBtn = await screen.findByRole("button", { name: "Прочитать всё" });
    await waitFor(() => expect(markAllBtn).toBeEnabled());

    await user.click(markAllBtn);
    await waitFor(() => {
      expect(notificationsApi.markAllAsRead).toHaveBeenCalledTimes(1);
      expect(markAllBtn).toBeDisabled();
    });
  });

  it("shows error with retry and supports load more pagination", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue({ unreadCount: 1 });
    vi.mocked(notificationsApi.list)
      .mockRejectedValueOnce(new Error("Ошибка сети"))
      .mockResolvedValueOnce({
        items: [sampleUnread],
        unreadCount: 1,
        totalElements: 2,
        totalPages: 2,
        page: 0,
      })
      .mockResolvedValueOnce({
        items: [sampleRead],
        unreadCount: 1,
        totalElements: 2,
        totalPages: 2,
        page: 1,
      });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: /Уведомления/ }));
    expect(await screen.findByText("Ошибка сети")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("Изменение баллов: +10")).toBeInTheDocument();

    const loadMoreBtn = screen.getByRole("button", { name: "Загрузить ещё" });
    await user.click(loadMoreBtn);

    expect(await screen.findByText("Новый материал: Лекция 1")).toBeInTheDocument();
    expect(notificationsApi.list).toHaveBeenLastCalledWith({
      unreadOnly: false,
      page: 1,
      size: 20,
    });
    expect(screen.queryByRole("button", { name: "Загрузить ещё" })).not.toBeInTheDocument();
  });

  it("polls unread count every 30s only when document is visible", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue({ unreadCount: 2 });

      render(
        <MemoryRouter>
          <NotificationBell />
        </MemoryRouter>,
      );

      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(30_000);
      });
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);

      Object.defineProperty(document, "visibilityState", {
        value: "hidden",
        configurable: true,
      });
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refreshes immediately on notifications:refresh event and renders EXAM_GRADE_UPDATED badge", async () => {
    const user = userEvent.setup();
    const examNotification: NotificationItem = {
      id: "n-exam",
      type: "EXAM_GRADE_UPDATED",
      title: "Оценка за экзамен изменена: 4 → 5",
      body: "Оценка обновлена в ведомости",
      link: "/participant/profile",
      read: false,
      createdAt: new Date().toISOString(),
    };

    vi.mocked(notificationsApi.getUnreadCount)
      .mockResolvedValueOnce({ unreadCount: 0 })
      .mockResolvedValueOnce({ unreadCount: 1 });
    vi.mocked(notificationsApi.list)
      .mockResolvedValueOnce({
        items: [],
        unreadCount: 0,
        totalElements: 0,
        totalPages: 0,
        page: 0,
      })
      .mockResolvedValue({
        items: [examNotification],
        unreadCount: 1,
        totalElements: 1,
        totalPages: 1,
        page: 0,
      });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "Уведомления" }));
    expect(await screen.findByText("Уведомлений пока нет")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("notifications:refresh"));
    });

    expect(await screen.findByText("Оценка за экзамен изменена: 4 → 5")).toBeInTheDocument();
    expect(screen.getByText("Экзамен")).toBeInTheDocument();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(vi.mocked(notificationsApi.list).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("supports category filter chips and opens full history route", async () => {
    const user = userEvent.setup();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue({ unreadCount: 0 });
    vi.mocked(notificationsApi.list).mockResolvedValue({
      items: [],
      unreadCount: 0,
      totalElements: 0,
      totalPages: 0,
      page: 0,
    });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "Уведомления" }));
    expect(screen.getByRole("tablist", { name: "Фильтр уведомлений" })).toHaveClass("shrink-0");
    await user.click(screen.getByRole("tab", { name: "CTF" }));
    await waitFor(() => {
      expect(notificationsApi.list).toHaveBeenLastCalledWith({
        unreadOnly: false,
        category: "ctf",
        page: 0,
        size: 20,
      });
    });

    await user.click(screen.getByRole("button", { name: "Вся история →" }));
    expect(mockNavigate).toHaveBeenCalledWith("/participant/notifications");
  });
});
