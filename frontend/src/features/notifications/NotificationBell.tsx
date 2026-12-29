import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Loader2, Settings, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  notificationsApi,
  type NotificationCategoryFilter,
  type NotificationItem,
  type NotificationPreferences,
} from "@/shared/api/services/notifications";
import { cn } from "@/shared/lib/cn";
import {
  formatNotificationTime,
  getPreferenceCategoryKey,
  TYPE_META,
} from "./notificationMeta";
import { PREFERENCES_CHANGED_EVENT } from "./NotificationPreferencesPanel";
import { NotificationSettingsModal } from "./NotificationSettingsModal";

const POLL_INTERVAL_MS = 30_000;
const PAGE_SIZE = 20;

type FilterTab = "all" | "unread" | "tests" | "ctf" | "grades";

const FILTER_TABS: Array<{ id: FilterTab; label: string; category?: NotificationCategoryFilter; unreadOnly?: boolean }> = [
  { id: "all", label: "Все" },
  { id: "unread", label: "Непрочитанные", unreadOnly: true },
  { id: "tests", label: "Тесты", category: "tests" },
  { id: "ctf", label: "CTF", category: "ctf" },
  { id: "grades", label: "Оценки", category: "grades" },
];

export const NotificationBell = () => {
  const navigate = useNavigate();
  const pushToast = useToastStore((state) => state.push);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const mountedAtRef = useRef(Date.now());
  const seenIdsRef = useRef<Set<string>>(new Set());
  const prefsRef = useRef<NotificationPreferences | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [isClearingRead, setIsClearingRead] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    mountedAtRef.current = Date.now();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load preferences once for live SSE toast filtering
  useEffect(() => {
    let active = true;
    notificationsApi
      .getPreferences?.()
      ?.then((data) => {
        if (active && data) {
          prefsRef.current = data;
        }
      })
      .catch(() => {
        // Fallback to silent defaults when preferences endpoint is unavailable
      });

    const handlePrefsChanged = (event: Event) => {
      const detail = (event as CustomEvent<NotificationPreferences>).detail;
      if (detail) {
        prefsRef.current = detail;
      }
    };
    window.addEventListener(PREFERENCES_CHANGED_EVENT, handlePrefsChanged);
    return () => {
      active = false;
      window.removeEventListener(PREFERENCES_CHANGED_EVENT, handlePrefsChanged);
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

  const resolveFilterParams = (targetFilter: FilterTab) => {
    const def = FILTER_TABS.find((t) => t.id === targetFilter);
    return {
      unreadOnly: Boolean(def?.unreadOnly),
      category: def?.category,
    };
  };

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
        const params = resolveFilterParams(targetFilter);
        const query: {
          unreadOnly: boolean;
          category?: NotificationCategoryFilter;
          page: number;
          size: number;
        } = {
          unreadOnly: params.unreadOnly,
          page: targetPage,
          size: PAGE_SIZE,
        };
        if (params.category) {
          query.category = params.category;
        }
        const response = await notificationsApi.list(query);
        if (!mountedRef.current || seq !== requestSeqRef.current) {
          return;
        }
        setUnreadCount(Math.max(0, Number(response.unreadCount ?? 0)));
        setPage(response.page ?? targetPage);
        setTotalPages(response.totalPages ?? 0);
        const nextItems = response.items ?? [];
        for (const item of nextItems) {
          seenIdsRef.current.add(item.id);
        }
        setItems((prev) => {
          if (!append) {
            return nextItems;
          }
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const next of nextItems) {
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

  // Instant refresh pushed over the shared SSE stream + live clickable toasts
  useEffect(() => {
    const handleRefresh = () => {
      void fetchUnreadCount();
      if (isOpen) {
        void fetchList(filter, 0, false);
      }
      const prefs = prefsRef.current;
      if (prefs && !prefs.siteToastsEnabled) {
        return;
      }
      void notificationsApi
        .list({ unreadOnly: true, page: 0, size: 5 })
        .then((res) => {
          if (!mountedRef.current) return;
          const fresh = (res.items ?? []).filter((item) => {
            if (seenIdsRef.current.has(item.id)) return false;
            const createdMs = Date.parse(item.createdAt);
            return !Number.isNaN(createdMs) && createdMs >= mountedAtRef.current - 5_000;
          });
          for (const item of fresh) {
            seenIdsRef.current.add(item.id);
            const activePrefs = prefsRef.current;
            const prefKey = getPreferenceCategoryKey(item.type);
            if (activePrefs) {
              if (!activePrefs.siteToastsEnabled) continue;
              if (prefKey && !activePrefs.siteToasts[prefKey]) continue;
            }
            pushToast({
              title: item.title,
              description: item.body ?? undefined,
              actionLabel: item.link ? "Открыть →" : undefined,
              variant: "info",
              onClick: item.link
                ? () => {
                    void notificationsApi.markAsRead(item.id).catch(() => {});
                    if (item.link?.startsWith("/")) {
                      navigate(item.link);
                    }
                  }
                : undefined,
            });
          }
        })
        .catch(() => {});
    };
    window.addEventListener("notifications:refresh", handleRefresh);
    return () => {
      window.removeEventListener("notifications:refresh", handleRefresh);
    };
  }, [fetchUnreadCount, fetchList, isOpen, filter, pushToast, navigate]);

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

  const handleClearRead = async () => {
    if (isClearingRead) return;
    setIsClearingRead(true);
    try {
      await notificationsApi.clearRead();
      if (mountedRef.current) {
        setItems((prev) => prev.filter((entry) => !entry.read));
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Не удалось очистить прочитанные");
      }
    } finally {
      if (mountedRef.current) {
        setIsClearingRead(false);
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
  const hasReadItems = items.some((item) => item.read);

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
          className="fixed inset-x-3 top-16 z-50 flex max-h-[min(75vh,560px)] flex-col overflow-hidden rounded-md border border-border bg-surface text-foreground shadow-soft sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
            <h2 className="text-sm font-semibold text-foreground">Уведомления</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={unreadCount === 0 || isMarkingAll}
                onClick={() => void handleMarkAllAsRead()}
                className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Прочитать всё</span>
              </button>
              <button
                type="button"
                aria-label="Настройки уведомлений"
                onClick={() => {
                  setIsOpen(false);
                  setSettingsOpen(true);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-border text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Фильтр уведомлений"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-muted/40 p-1.5"
          >
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "whitespace-nowrap rounded-sm px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === tab.id
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.id === "unread" && unreadCount > 0 ? ` (${badgeLabel})` : ""}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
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

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/30 px-3.5 py-2 text-xs">
            <button
              type="button"
              disabled={!hasReadItems || isClearingRead}
              onClick={() => void handleClearRead()}
              className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Очистить прочитанные</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate("/participant/notifications");
              }}
              className="font-medium text-primary hover:underline"
            >
              Вся история →
            </button>
          </div>
        </div>
      )}

      <NotificationSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
};
