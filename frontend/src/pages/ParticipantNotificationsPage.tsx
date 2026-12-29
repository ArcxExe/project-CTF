import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Loader2, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  formatNotificationTime,
  TYPE_META,
} from "@/features/notifications/notificationMeta";
import { NotificationPreferencesPanel } from "@/features/notifications/NotificationPreferencesPanel";
import {
  notificationsApi,
  type NotificationCategoryFilter,
  type NotificationItem,
} from "@/shared/api/services/notifications";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const PAGE_SIZE = 20;
const POLL_INTERVAL_MS = 30_000;

const CATEGORY_OPTIONS: Array<{ id: NotificationCategoryFilter; label: string }> = [
  { id: "all", label: "Все" },
  { id: "tests", label: "Тесты" },
  { id: "ctf", label: "CTF" },
  { id: "grades", label: "Оценки" },
  { id: "other", label: "Прочее" },
];

type PageTab = "feed" | "settings";

export const ParticipantNotificationsPage = () => {
  const navigate = useNavigate();
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const pageRef = useRef(0);

  const [activeTab, setActiveTab] = useState<PageTab>("feed");
  const [category, setCategory] = useState<NotificationCategoryFilter>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  const load = useCallback(
    async (targetPage: number, append: boolean, silent = false) => {
      const seq = ++requestSeqRef.current;
      if (!silent) {
        setError(null);
        if (!append) setIsLoading(true);
      }
      try {
        const res = await notificationsApi.list({
          unreadOnly,
          category,
          page: targetPage,
          size: PAGE_SIZE,
        });
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setUnreadCount(Math.max(0, Number(res.unreadCount ?? 0)));
        const nextItems = res.items ?? [];
        const nextTotalPages = res.totalPages ?? 0;

        if (silent && !append && pageRef.current > 0) {
          setTotalPages((prev) => Math.max(prev, nextTotalPages));
          setItems((prev) => {
            const freshIds = new Set(nextItems.map((i) => i.id));
            return [...nextItems, ...prev.filter((i) => !freshIds.has(i.id))];
          });
          return;
        }

        setPage(res.page ?? targetPage);
        setTotalPages(nextTotalPages);
        setItems((prev) => {
          if (!append) return nextItems;
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...nextItems.filter((i) => !seen.has(i.id))];
        });
      } catch (err) {
        if (!mountedRef.current || seq !== requestSeqRef.current || silent) {
          return;
        }
        setError(err instanceof Error ? err.message : "Не удалось загрузить уведомления");
      } finally {
        if (mountedRef.current && seq === requestSeqRef.current && !silent) {
          setIsLoading(false);
        }
      }
    },
    [category, unreadOnly],
  );

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await notificationsApi.getUnreadCount();
      if (mountedRef.current) {
        setUnreadCount(Math.max(0, Number(res.unreadCount ?? 0)));
      }
    } catch {
      // Keep previous badge count on transient errors
    }
  }, []);

  useEffect(() => {
    if (activeTab === "feed") {
      void load(0, false);
    }
  }, [activeTab, load]);

  useEffect(() => {
    const refresh = () => {
      if (activeTab === "feed") {
        void load(0, false, true);
      } else {
        void refreshUnreadCount();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    }, POLL_INTERVAL_MS);

    window.addEventListener("notifications:refresh", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("notifications:refresh", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeTab, load, refreshUnreadCount]);

  const handleOpen = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await notificationsApi.markAsRead(item.id);
        setUnreadCount((c) => Math.max(0, c - 1));
        setItems((prev) =>
          unreadOnly
            ? prev.filter((x) => x.id !== item.id)
            : prev.map((x) => (x.id === item.id ? { ...x, read: true } : x)),
        );
      } catch {
        // Proceed with navigation
      }
    }
    if (item.link && item.link.startsWith("/")) {
      navigate(item.link);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      const target = items.find((i) => i.id === id);
      await notificationsApi.deleteNotification(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      if (target && !target.read) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить уведомление");
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await notificationsApi.markAllAsRead();
      setUnreadCount(0);
      setItems((prev) => (unreadOnly ? [] : prev.map((i) => ({ ...i, read: true }))));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обновить уведомления");
    } finally {
      setBusy(false);
    }
  };

  const handleClearRead = async () => {
    setBusy(true);
    try {
      await notificationsApi.clearRead();
      setItems((prev) => prev.filter((i) => !i.read));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось очистить прочитанные");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Уведомления"
        subtitle="Полная история событий курса и настройки всплывающих подсказок и Telegram"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Разделы уведомлений"
          className="inline-flex gap-1 rounded-sm border border-border bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "feed"}
            onClick={() => setActiveTab("feed")}
            className={cn(
              "rounded-sm px-3 py-1.5 text-sm font-medium transition-colors",
              activeTab === "feed"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Лента{unreadCount > 0 ? ` (${unreadCount})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
            className={cn(
              "rounded-sm px-3 py-1.5 text-sm font-medium transition-colors",
              activeTab === "settings"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Настройки
          </button>
        </div>

        {activeTab === "feed" && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || unreadCount === 0}
              onClick={() => void handleMarkAll()}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>Прочитать всё</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || !items.some((i) => i.read)}
              onClick={() => void handleClearRead()}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Очистить прочитанные</span>
            </Button>
          </div>
        )}
      </div>

      {activeTab === "settings" ? (
        <Card>
          <NotificationPreferencesPanel />
        </Card>
      ) : (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={cn(
                    "rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors",
                    category === opt.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              <span>Только непрочитанные</span>
            </label>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Загружаем уведомления…</span>
            </div>
          ) : error ? (
            <ErrorState
              title="Не удалось загрузить уведомления"
              message={error}
              onRetry={() => void load(0, false)}
            />
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <Bell className="h-6 w-6 opacity-40" aria-hidden="true" />
              <span>Уведомлений пока нет</span>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const meta = TYPE_META[item.type] ?? TYPE_META.SYSTEM;
                const TypeIcon = meta.Icon;
                return (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <button
                      type="button"
                      onClick={() => void handleOpen(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left transition-colors hover:opacity-90"
                    >
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm",
                          meta.badgeClass,
                        )}
                      >
                        <TypeIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "text-sm text-foreground",
                              !item.read ? "font-semibold" : "font-medium",
                            )}
                          >
                            {item.title}
                          </span>
                          {!item.read && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                          )}
                        </div>
                        {item.body && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.body}</p>
                        )}
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{meta.label}</span>
                          <span aria-hidden="true">•</span>
                          <time dateTime={item.createdAt}>
                            {formatNotificationTime(item.createdAt)}
                          </time>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Удалить уведомление"
                      disabled={busy}
                      onClick={() => void handleDelete(item.id)}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-danger disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {!isLoading && page + 1 < totalPages && (
            <div className="pt-2 text-center">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void load(page + 1, true)}
              >
                Загрузить ещё
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
