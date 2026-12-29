import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, RotateCcw, Search, Trash2 } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  COMMON_AUDIT_ACTIONS,
  buildDateRangeBounds,
  formatAuditTimestamp,
  formatSummary,
  formatTargetDisplay,
  getActionMeta,
  getActorDisplay,
  getRoleMeta,
  toLocalDateInputValue,
} from "@/features/audit/lib/auditFormat";
import { AuditLogDetailModal } from "@/features/audit/ui/AuditLogDetailModal";
import {
  auditLogsApi,
  type AuditCleanupMode,
  type AuditLog,
  type AuditRetentionSettings,
} from "@/shared/api/services/auditLogs";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

const PAGE_SIZE_OPTIONS = [25, 50, 100];

const DATE_PRESETS: Array<{ id: Exclude<DatePreset, "custom">; label: string }> = [
  { id: "all", label: "Всё время" },
  { id: "today", label: "Сегодня" },
  { id: "7d", label: "7 дней" },
  { id: "30d", label: "30 дней" },
];

const RETENTION_PRESETS = [30, 90, 180, 365];
const MANUAL_CLEANUP_PRESETS = [7, 30, 90, 180];

export const AdminAuditPage = () => {
  const { push } = useToastStore();
  const isAdmin = useAuthStore((s) => s.currentUser?.backendRole === "ADMIN");

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [retention, setRetention] = useState<AuditRetentionSettings | null>(null);
  const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
  const [autoEnabledDraft, setAutoEnabledDraft] = useState(false);
  const [retentionDaysDraft, setRetentionDaysDraft] = useState("180");
  const [isSavingRetention, setIsSavingRetention] = useState(false);

  const [cleanupMode, setCleanupMode] = useState<AuditCleanupMode>("OLDER_THAN_DAYS");
  const [cleanupDaysDraft, setCleanupDaysDraft] = useState("180");
  const [isCleanupConfirmOpen, setIsCleanupConfirmOpen] = useState(false);
  const [isRunningCleanup, setIsRunningCleanup] = useState(false);

  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void auditLogsApi
      .getRetention()
      .then((settings) => {
        if (!active) return;
        setRetention(settings);
        setAutoEnabledDraft(settings.autoCleanupEnabled);
        setRetentionDaysDraft(String(settings.retentionDays));
        setCleanupDaysDraft(String(settings.retentionDays));
      })
      .catch(() => {
        // Silently ignore if retention settings could not be preloaded
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    void auditLogsApi
      .getActions()
      .then((actions) => {
        if (active) {
          setAvailableActions(actions);
        }
      })
      .catch(() => {
        // Fallback to COMMON_AUDIT_ACTIONS silently
      });
    return () => {
      active = false;
    };
  }, []);

  const isInvalidDateRange = Boolean(fromDate && toDate && fromDate > toDate);

  const fetchLogs = useCallback(
    async (opts?: { manual?: boolean }) => {
      const requestId = ++requestIdRef.current;
      if (opts?.manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        const bounds = buildDateRangeBounds(fromDate, toDate);
        const result = await auditLogsApi.search({
          page,
          size: pageSize,
          search: debouncedSearch || undefined,
          role: roleFilter || undefined,
          actionType: actionFilter || undefined,
          from: bounds.from,
          to: bounds.to,
        });
        if (requestId !== requestIdRef.current) {
          return;
        }
        setLogs(result.content);
        setTotalElements(result.totalElements);
        setTotalPages(result.totalPages);
      } catch (error) {
        if (requestId !== requestIdRef.current) {
          return;
        }
        const message =
          error instanceof Error ? error.message : "Не удалось загрузить журнал аудита";
        setLoadError(message);
        push({
          title: message,
          variant: "error",
        });
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [actionFilter, debouncedSearch, fromDate, page, pageSize, push, roleFilter, toDate],
  );

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const actionOptions = useMemo(() => {
    const merged = new Set<string>([...COMMON_AUDIT_ACTIONS, ...availableActions]);
    return Array.from(merged)
      .map((code) => ({
        code,
        label: getActionMeta(code).label,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "ru"));
  }, [availableActions]);

  const hasActiveFilters = Boolean(
    searchInput.trim() || roleFilter || actionFilter || fromDate || toDate,
  );

  const handleApplyPreset = (preset: Exclude<DatePreset, "custom">) => {
    setDatePreset(preset);
    setPage(0);
    if (preset === "all") {
      setFromDate("");
      setToDate("");
      return;
    }
    const now = new Date();
    const end = toLocalDateInputValue(now);
    const startObj = new Date(now);
    if (preset === "7d") {
      startObj.setDate(now.getDate() - 6);
    } else if (preset === "30d") {
      startObj.setDate(now.getDate() - 29);
    }
    setFromDate(toLocalDateInputValue(startObj));
    setToDate(end);
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setRoleFilter("");
    setActionFilter("");
    setDatePreset("all");
    setFromDate("");
    setToDate("");
    setPage(0);
  };

  const handleOpenCleanupModal = () => {
    const days = retention?.retentionDays ?? 180;
    setAutoEnabledDraft(retention?.autoCleanupEnabled ?? false);
    setRetentionDaysDraft(String(days));
    setCleanupDaysDraft(String(days));
    setCleanupMode("OLDER_THAN_DAYS");
    setIsCleanupModalOpen(true);
  };

  const parseValidDays = (raw: string): number | null => {
    const parsed = Number(raw.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
      return null;
    }
    return parsed;
  };

  const handleSaveRetention = async () => {
    const parsedDays = parseValidDays(retentionDaysDraft);
    if (parsedDays === null) {
      push({ title: "Срок хранения должен быть целым числом от 1 до 3650 дней", variant: "error" });
      return;
    }
    setIsSavingRetention(true);
    try {
      const updated = await auditLogsApi.updateRetention({
        autoCleanupEnabled: autoEnabledDraft,
        retentionDays: parsedDays,
      });
      setRetention(updated);
      setAutoEnabledDraft(updated.autoCleanupEnabled);
      setRetentionDaysDraft(String(updated.retentionDays));
      setCleanupDaysDraft(String(updated.retentionDays));
      push({
        title: updated.autoCleanupEnabled
          ? `Автоочистка включена (хранение ${updated.retentionDays} дн.)`
          : "Автоочистка отключена",
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить настройки автоочистки",
        variant: "error",
      });
    } finally {
      setIsSavingRetention(false);
    }
  };

  const handleRequestManualCleanup = () => {
    if (cleanupMode === "OLDER_THAN_DAYS" && parseValidDays(cleanupDaysDraft) === null) {
      push({ title: "Укажите целое число дней от 1 до 3650", variant: "error" });
      return;
    }
    setIsCleanupConfirmOpen(true);
  };

  const handleConfirmManualCleanup = async () => {
    const parsedDays = parseValidDays(cleanupDaysDraft);
    if (cleanupMode === "OLDER_THAN_DAYS" && parsedDays === null) {
      push({ title: "Укажите целое число дней от 1 до 3650", variant: "error" });
      setIsCleanupConfirmOpen(false);
      return;
    }
    setIsRunningCleanup(true);
    try {
      const result = await auditLogsApi.cleanup(
        cleanupMode === "ALL"
          ? { mode: "ALL" }
          : { mode: "OLDER_THAN_DAYS", olderThanDays: parsedDays! },
      );
      push({
        title: `Журнал очищен: удалено записей — ${result.deletedCount}`,
        variant: "success",
      });
      setIsCleanupConfirmOpen(false);
      setIsCleanupModalOpen(false);
      setPage(0);
      void auditLogsApi
        .getRetention()
        .then((settings) => setRetention(settings))
        .catch(() => {});
      if (page === 0) {
        void fetchLogs({ manual: true });
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось очистить журнал аудита",
        variant: "error",
      });
    } finally {
      setIsRunningCleanup(false);
    }
  };

  const rangeStart = totalElements === 0 ? 0 : page * pageSize + 1;
  const rangeEnd = Math.min(totalElements, page * pageSize + logs.length);
  const safeTotalPages = Math.max(1, totalPages);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Журнал аудита"
        subtitle="События безопасности, входов, оценивания, ведомости и системных настроек."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral" className="tabular-nums">
              Найдено: {totalElements}
            </Badge>
            {isAdmin && retention?.autoCleanupEnabled && (
              <Badge tone="info" className="tabular-nums">
                Автоочистка: {retention.retentionDays} дн.
              </Badge>
            )}
            <Button
              variant="secondary"
              disabled={isRefreshing}
              onClick={() => void fetchLogs({ manual: true })}
            >
              <RefreshCw
                className={cn("h-4 w-4 shrink-0", isRefreshing && "animate-spin")}
                aria-hidden="true"
              />
              <span>Обновить</span>
            </Button>
            {isAdmin && (
              <Button variant="secondary" onClick={handleOpenCleanupModal}>
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Очистка</span>
              </Button>
            )}
            {hasActiveFilters && (
              <Button variant="secondary" onClick={handleResetFilters}>
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Сбросить фильтры</span>
              </Button>
            )}
          </div>
        }
      />

      <Card>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="min-w-0 md:col-span-5">
              <label className="ui-field">
                <span className="ui-field__label">Поиск</span>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    className="ui-input pl-9"
                    placeholder="ФИО, логин, код студента, действие, детали..."
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setPage(0);
                    }}
                  />
                </div>
              </label>
            </div>

            <div className="min-w-0 md:col-span-3">
              <label className="ui-field">
                <span className="ui-field__label">Роль</span>
                <select
                  className="ui-input"
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">Все роли</option>
                  <option value="STUDENT">Студент</option>
                  <option value="ADMIN">Администратор</option>
                  <option value="INSTRUCTOR">Преподаватель</option>
                  <option value="SYSTEM">Система</option>
                  <option value="ANONYMOUS">Аноним</option>
                </select>
              </label>
            </div>

            <div className="min-w-0 md:col-span-4">
              <label className="ui-field">
                <span className="ui-field__label">Тип события</span>
                <select
                  className="ui-input"
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">Все действия</option>
                  {actionOptions.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-muted-foreground">Период:</span>
              {DATE_PRESETS.map((preset) => {
                const isActive = datePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      isActive
                        ? "border-primary bg-blue-500/[0.12] text-primary"
                        : "border-border bg-bg text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="shrink-0">От</span>
                <input
                  type="date"
                  aria-label="Дата от"
                  className="ui-input py-1.5 text-xs tabular-nums"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setDatePreset("custom");
                    setPage(0);
                  }}
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="shrink-0">До</span>
                <input
                  type="date"
                  aria-label="Дата до"
                  className="ui-input py-1.5 text-xs tabular-nums"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setDatePreset("custom");
                    setPage(0);
                  }}
                />
              </label>
            </div>
          </div>

          {isInvalidDateRange && (
            <p className="m-0 text-xs text-danger">
              Дата начала периода больше даты окончания — выберите корректный промежуток.
            </p>
          )}
        </div>
      </Card>

      {isLoading ? (
        <Loader label="Загружаем журнал аудита..." />
      ) : loadError ? (
        <ErrorState
          title="Не удалось загрузить журнал аудита"
          message={loadError}
          onRetry={() => void fetchLogs()}
          homeTo="/admin"
        />
      ) : (
        <div className="space-y-3">
          <DataTable
            columns={[
              {
                key: "timestamp",
                title: "Время",
                render: (row) => {
                  const ts = formatAuditTimestamp(row.timestamp);
                  return (
                    <div className="whitespace-nowrap tabular-nums">
                      <div className="font-medium text-foreground">{ts.date}</div>
                      {ts.time && <div className="text-xs text-muted-foreground">{ts.time}</div>}
                    </div>
                  );
                },
              },
              {
                key: "user",
                title: "Пользователь",
                render: (row) => {
                  const actor = getActorDisplay(row);
                  const roleMeta = getRoleMeta(row.role);
                  return (
                    <div className="min-w-[160px] max-w-[260px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground break-words">
                          {actor.primary}
                        </span>
                        {!actor.isStudent && (
                          <Badge tone={roleMeta.tone} className="min-h-[22px] px-2 py-0">
                            {roleMeta.label}
                          </Badge>
                        )}
                      </div>
                      {actor.secondary && (
                        <div className="mt-0.5 text-xs text-muted-foreground break-words">
                          {actor.secondary}
                        </div>
                      )}
                    </div>
                  );
                },
              },
              {
                key: "action",
                title: "Действие",
                render: (row) => {
                  const meta = getActionMeta(row.action);
                  return <Badge tone={meta.tone}>{meta.label}</Badge>;
                },
              },
              {
                key: "target",
                title: "Объект",
                render: (row) => {
                  const target = formatTargetDisplay(row);
                  return (
                    <div className="max-w-[200px] truncate text-foreground" title={target}>
                      {target}
                    </div>
                  );
                },
              },
              {
                key: "details",
                title: "Подробности",
                render: (row) => {
                  const summary = formatSummary(row);
                  return (
                    <div className="max-w-[280px] truncate text-muted-foreground" title={summary}>
                      {summary}
                    </div>
                  );
                },
              },
              {
                key: "actions",
                title: "Детали",
                render: (row) => (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSelectedLog(row)}
                  >
                    Подробнее
                  </Button>
                ),
              },
            ]}
            rows={logs}
            emptyLabel="По заданным фильтрам событий не найдено"
          />

          <Card>
            <div className="flex flex-col gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <span className="tabular-nums">
                  {totalElements > 0
                    ? `Показано ${rangeStart}–${rangeEnd} из ${totalElements}`
                    : "Записей не найдено"}
                </span>
                <label className="flex items-center gap-1.5">
                  <span>На странице:</span>
                  <select
                    aria-label="Записей на странице"
                    className="rounded-md border border-border bg-bg px-2 py-1 text-xs text-foreground"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(0);
                    }}
                  >
                    {PAGE_SIZE_OPTIONS.map((sizeOption) => (
                      <option key={sizeOption} value={sizeOption}>
                        {sizeOption}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 0}
                  onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Назад</span>
                </Button>
                <span className="px-2 font-medium text-foreground tabular-nums">
                  Стр. {page + 1} из {safeTotalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((prev) => prev + 1)}
                >
                  <span>Вперёд</span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      <AuditLogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />

      <Modal
        open={isCleanupModalOpen}
        size="md"
        title="Очистка журнала аудита"
        onClose={() => setIsCleanupModalOpen(false)}
        closeDisabled={isSavingRetention || isRunningCleanup}
      >
        <div className="space-y-5">
          {/* Auto-retention settings */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Автоматическая очистка</h3>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={autoEnabledDraft}
                onChange={(e) => setAutoEnabledDraft(e.target.checked)}
              />
              <span>Автоматически удалять устаревшие записи</span>
            </label>

            <div className="space-y-2">
              <label className="ui-field max-w-[220px]">
                <span className="ui-field__label">Срок хранения (дней)</span>
                <input
                  type="number"
                  aria-label="Срок хранения (дней)"
                  className="ui-input tabular-nums"
                  min={1}
                  max={3650}
                  value={retentionDaysDraft}
                  onChange={(e) => setRetentionDaysDraft(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {RETENTION_PRESETS.map((days) => (
                  <button
                    key={`ret-${days}`}
                    type="button"
                    onClick={() => setRetentionDaysDraft(String(days))}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
                      retentionDaysDraft === String(days)
                        ? "border-primary bg-blue-500/[0.12] text-primary"
                        : "border-border bg-bg text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {days} дн.
                  </button>
                ))}
              </div>
            </div>

            <p className="m-0 text-xs leading-relaxed text-muted-foreground">
              «Итоги семестра» используют журнал аудита за семестр — рекомендуется хранить записи
              не менее 90–180 дней.
            </p>

            {retention?.lastCleanupAt && (
              <p className="m-0 text-xs text-muted-foreground tabular-nums">
                Последняя очистка: {formatAuditTimestamp(retention.lastCleanupAt).full} (удалено:{" "}
                {retention.lastDeletedCount})
              </p>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={isSavingRetention || isRunningCleanup}
                onClick={() => void handleSaveRetention()}
              >
                {isSavingRetention ? "Сохранение..." : "Сохранить автоочистку"}
              </Button>
            </div>
          </div>

          {/* Manual cleanup */}
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">Очистить сейчас</h3>

            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input
                  type="radio"
                  name="audit-cleanup-mode"
                  className="h-4 w-4 accent-primary"
                  checked={cleanupMode === "OLDER_THAN_DAYS"}
                  onChange={() => setCleanupMode("OLDER_THAN_DAYS")}
                />
                <span>Удалить записи старше указанного срока</span>
              </label>

              {cleanupMode === "OLDER_THAN_DAYS" && (
                <div className="space-y-2 pl-6">
                  <label className="ui-field max-w-[220px]">
                    <span className="ui-field__label">Удалить старше (дней)</span>
                    <input
                      type="number"
                      aria-label="Удалить записи старше (дней)"
                      className="ui-input tabular-nums"
                      min={1}
                      max={3650}
                      value={cleanupDaysDraft}
                      onChange={(e) => setCleanupDaysDraft(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MANUAL_CLEANUP_PRESETS.map((days) => (
                      <button
                        key={`man-${days}`}
                        type="button"
                        onClick={() => setCleanupDaysDraft(String(days))}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
                          cleanupDaysDraft === String(days)
                            ? "border-primary bg-blue-500/[0.12] text-primary"
                            : "border-border bg-bg text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {days} дн.
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input
                  type="radio"
                  name="audit-cleanup-mode"
                  className="h-4 w-4 accent-primary"
                  checked={cleanupMode === "ALL"}
                  onChange={() => setCleanupMode("ALL")}
                />
                <span>Очистить весь журнал полностью</span>
              </label>

              {cleanupMode === "ALL" && (
                <p className="m-0 pl-6 text-xs text-danger">
                  Будут удалены все записи журнала аудита. Сохранится только одна служебная запись
                  о самом факте очистки.
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={isRunningCleanup}
                onClick={() => setIsCleanupModalOpen(false)}
              >
                Закрыть
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={isRunningCleanup || isSavingRetention}
                onClick={handleRequestManualCleanup}
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Очистить сейчас</span>
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={isCleanupConfirmOpen}
        title={
          cleanupMode === "ALL"
            ? "Очистить весь журнал аудита?"
            : `Удалить записи старше ${cleanupDaysDraft} дн.?`
        }
        description={
          cleanupMode === "ALL"
            ? "Все существующие записи журнала аудита будут удалены безвозвратно. После очистки останется одна служебная запись о действии."
            : `Все записи журнала аудита старше ${cleanupDaysDraft} дн. будут удалены безвозвратно. После очистки останется одна служебная запись о действии.`
        }
        confirmLabel="Подтвердить очистку"
        variant="danger"
        isLoading={isRunningCleanup}
        onConfirm={() => void handleConfirmManualCleanup()}
        onCancel={() => setIsCleanupConfirmOpen(false)}
      />
    </div>
  );
};
