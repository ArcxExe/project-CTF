import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCheck,
  ClipboardCheck,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  Info,
  Loader2,
  TrendingUp,
  Trophy,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  notificationsApi,
  type NotificationItem,
  type NotificationType,
} from "@/shared/api/services/notifications";
import { cn } from "@/shared/lib/cn";

const POLL_INTERVAL_MS = 30_000;
const PAGE_SIZE = 20;

interface TypeMeta {
  label: string;
  Icon: LucideIcon;
  badgeClass: string;
}

const TYPE_META: Record<NotificationType, TypeMeta> = {
  SCORE_ADJUSTMENT: {
    label: "Баллы",
    Icon: TrendingUp,
    badgeClass: "bg-primary/10 text-primary",
  },
  QUIZ_REVIEWED: {
    label: "Тест",
    Icon: ClipboardCheck,
    badgeClass: "bg-success/10 text-success",
  },
  LAB_UPDATED: {
    label: "ЛР",
    Icon: FlaskConical,
    badgeClass: "bg-warning/15 text-warning",
  },
  EXAM_GRADE_UPDATED: {
    label: "Экзамен",
    Icon: GraduationCap,
    badgeClass: "bg-primary/10 text-primary",
  },
  MATERIAL_PUBLISHED: {
    label: "Материал",
    Icon: FolderOpen,
    badgeClass: "bg-primary/10 text-primary",
  },
  COMPETITION_OPENED: {
    label: "CTF",
    Icon: Trophy,
    badgeClass: "bg-danger/10 text-danger",
  },
  BINDING_STATUS: {
    label: "Привязка",
    Icon: UserCheck,
    badgeClass: "bg-success/10 text-success",
  },
  SYSTEM: {
    label: "Система",
    Icon: Info,
    badgeClass: "bg-muted text-muted-foreground",
  },
};

function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMs >= 0 && diffMin < 1) {
    return "только что";
  }
  if (diffMs >= 0 && diffMin < 60) {
    return `${diffMin} мин. назад`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffMs >= 0 && diffHours < 24) {
    return `${diffHours} ч. назад`;
  }
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

type FilterTab = "all" | "unread";

export const NotificationBell = () => {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await notificationsApi.getUnreadCount();
      if (mountedRef.current) {
        setUnreadCount(Math.max(0, Number(response.unreadCount ?? 0)));
      }
    } catch {
      // Keep previous badge count on transient polling errors
    }
  }, []);

  const fetchList = useCallback(
    async (targetFilter: FilterTab, targetPage: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
        setError(null);
      }

      try {
        const response = await notificationsApi.list({
          unreadOnly: targetFilter === "unread",
          page: targetPage,
          size: PAGE_SIZE,
        });
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setUnreadCount(Math.max(0, Number(response.unreadCount ?? 0)));
        setPage(response.page ?? targetPage);
        setTotalPages(response.totalPages ?? 0);
        setItems((prev) => {
          if (!append) {
            return response.items ?? [];
          }
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const next of response.items ?? []) {
            if (!seen.has(next.id)) {
              merged.push(next);
            }
          }
          return merged;
        });
      } catch (err) {
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setError(err instanceof Error ? err.message : "Не удалось загрузить уведомления");
      } finally {
        if (mountedRef.current && seq === requestSeqRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [],
  );

  // Initial fetch + visibility-aware 30s polling + window focus refresh
  useEffect(() => {
    void fetchUnreadCount();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      void fetchUnreadCount();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchUnreadCount();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchUnreadCount]);

  // Instant refresh pushed over the shared SSE stream
  useEffect(() => {
    const handleRefresh = () => {
      void fetchUnreadCount();
      if (isOpen) {
        void fetchList(filter, 0, false);
      }
    };
    window.addEventListener("notifications:refresh", handleRefresh);
    return () => {
      window.removeEventListener("notifications:refresh", handleRefresh);
    };
  }, [fetchUnreadCount, fetchList, isOpen, filter]);

  // Fetch list when popover opens or filter changes
  useEffect(() => {
    if (isOpen) {
      void fetchList(filter, 0, false);
    }
  }, [isOpen, filter, fetchList]);

  // Close on outside click or Escape key
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await notificationsApi.markAsRead(item.id);
        if (mountedRef.current) {
          setUnreadCount((prev) => Math.max(0, prev - 1));
          setItems((prev) =>
            filter === "unread"
              ? prev.filter((entry) => entry.id !== item.id)
              : prev.map((entry) => (entry.id === item.id ? { ...entry, read: true } : entry)),
          );
        }
      } catch {
        // Still allow navigation if mark-as-read fails transiently
      }
    }

    if (item.link && item.link.startsWith("/")) {
      setIsOpen(false);
      navigate(item.link);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || isMarkingAll) {
      return;
    }
    setIsMarkingAll(true);
    try {
      await notificationsApi.markAllAsRead();
      if (mountedRef.current) {
        setUnreadCount(0);
        setItems((prev) =>
          filter === "unread"
            ? []
            : prev.map((entry) => ({ ...entry, read: true })),
        );
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Не удалось отметить уведомления прочитанными");
      }
    } finally {
      if (mountedRef.current) {
        setIsMarkingAll(false);
      }
    }
  };

  const handleLoadMore = () => {
    if (!isLoadingMore && page + 1 < totalPages) {
      void fetchList(filter, page + 1, true);
    }
  };

  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);
  const triggerAriaLabel =
    unreadCount > 0 ? `Уведомления (${unreadCount} непрочитанных)` : "Уведомления";
  const hasMore = page + 1 < totalPages;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={triggerAriaLabel}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-[18px] text-white"
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Уведомления"
          className="fixed inset-x-3 top-16 z-50 flex max-h-[min(75vh,520px)] flex-col overflow-hidden rounded-md border border-border bg-surface text-foreground shadow-soft sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
            <h2 className="text-sm font-semibold text-foreground">Уведомления</h2>
            <button
              type="button"
              disabled={unreadCount === 0 || isMarkingAll}
              onClick={() => void handleMarkAllAsRead()}
              className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Прочитать всё</span>
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Фильтр уведомлений"
            className="grid grid-cols-2 gap-1 border-b border-border bg-muted/40 p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              onClick={() => setFilter("all")}
              className={cn(
                "rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors",
                filter === "all"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Все
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "unread"}
              onClick={() => setFilter("unread")}
              className={cn(
                "rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors",
                filter === "unread"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Непрочитанные{unreadCount > 0 ? ` (${badgeLabel})` : ""}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Загружаем уведомления...</span>
              </div>
            )}

            {!isLoading && error && (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                <p className="text-sm text-danger">{error}</p>
                <button
                  type="button"
                  onClick={() => void fetchList(filter, 0, false)}
                  className="rounded-sm border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  Повторить
                </button>
              </div>
            )}

            {!isLoading && !error && items.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center text-sm text-muted-foreground">
                <Bell className="h-6 w-6 opacity-40" aria-hidden="true" />
                <span>
                  {filter === "unread" ? "Нет непрочитанных уведомлений" : "Уведомлений пока нет"}
                </span>
              </div>
            )}

            {!isLoading && !error && items.length > 0 && (
              <ul className="divide-y divide-border">
                {items.map((item) => {
                  const meta = TYPE_META[item.type] ?? TYPE_META.SYSTEM;
                  const TypeIcon = meta.Icon;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => void handleItemClick(item)}
                        className={cn(
                          "flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          !item.read && "bg-primary/[0.04]",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm",
                            meta.badgeClass,
                          )}
                          title={meta.label}
                        >
                          <TypeIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={cn(
                                "text-sm leading-snug text-foreground",
                                !item.read ? "font-semibold" : "font-medium",
                              )}
                            >
                              {item.title}
                            </span>
                            {!item.read && (
                              <span
                                aria-label="Непрочитанное"
                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                              />
                            )}
                          </div>
                          {item.body && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                              {item.body}
                            </p>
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
                    </li>
                  );
                })}
              </ul>
            )}

            {!isLoading && !error && hasMore && (
              <div className="border-t border-border p-2">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={handleLoadMore}
                  className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-50"
                >
                  {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>Загрузить ещё</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
