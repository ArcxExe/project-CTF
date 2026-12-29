import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { BarChart3, Calendar, CheckSquare, Clock, Copy, Eye, Flag, Plus, RotateCcw, Search, Users } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { AudienceScopeFields, formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
import { CompetitionStudentPreviewModal } from "@/features/preview/ui/CompetitionStudentPreviewModal";
import { challengesApi } from "@/shared/api/services/challenges";
import type { Challenge } from "@/shared/api/services/challenges";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import type { CompetitionPayload } from "@/shared/api/services/competitions";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import { cn } from "@/shared/lib/cn";
import {
  COMPETITION_SCOPE_OPTIONS,
  COMPETITION_SORT_OPTIONS,
  COMPETITION_STATUS_FILTER_LABELS,
  COMPETITION_STATUS_ORDER,
  COMPETITION_WINDOW_OPTIONS,
  DEFAULT_COMPETITION_FILTERS,
  filterAndSortCompetitions,
  getCompetitionStatusCounts,
  hasActiveCompetitionFilters,
  type CompetitionFilterState,
  type CompetitionScopeFilter,
  type CompetitionSortKey,
  type CompetitionWindowFilter,
} from "@/shared/lib/competitionFilters";
import { getCompetitionWindowState } from "@/shared/lib/competitionWindow";
import { useUrlSearchQuery } from "@/shared/lib/useUrlSearchQuery";
import type { Competition, VisibilityScope } from "@/shared/types/competition";
import type { Group, Stream, Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { MarkdownEditor } from "@/shared/ui/MarkdownEditor/MarkdownEditor";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const selectClasses =
  "ui-input rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

const statusLabels: Partial<Record<Competition["status"], string>> = {
  draft: "Черновик",
  active: "Активно",
  completed: "Завершено",
};
const formatCompetitionStatus = (status: Competition["status"]): string =>
  statusLabels[status] ?? status;

const formatToLocalTime = (isoString?: string | null) => {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const date = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${date}T${hours}:${minutes}`;
};

const normalizeDateTimeValue = (raw?: string): string => {
  if (!raw) return "";
  const trimmed = raw.trim();
  const ruMatch = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})[,\sT]+(\d{2}):(\d{2})/);
  if (ruMatch) {
    const [, dd, mm, yyyy, hh, min] = ruMatch;
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }
  const isoSpaceMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  if (isoSpaceMatch) {
    return `${isoSpaceMatch[1]}T${isoSpaceMatch[2]}`;
  }
  return trimmed;
};

const toIsoDateTime = (value: string): string | null => {
  const normalized = normalizeDateTimeValue(value);
  if (!normalized) return null;
  const parsed = new Date(normalized);
  if (isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};

const initialForm = {
  title: "",
  description: "",
  startsAt: "",
  endsAt: "",
  status: "draft" as Competition["status"],
  sumTestPoints: false,
  leaderboardHidden: false,
  testMode: false,
  hiddenStudentIds: [] as string[],
  visibilityScope: "ALL" as VisibilityScope,
  targetFlowIds: [] as string[],
  targetGroupIds: [] as string[],
};

export const CompetitionsPage = () => {
  const [items, setItems] = useState<Competition[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [allTasks, setAllTasks] = useState<Challenge[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [taskSearch, setTaskSearch] = useState("");
  const [taskPoolFilter, setTaskPoolFilter] = useState("");
  const [taskBankFilter, setTaskBankFilter] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(initialForm);
  const [initialSnapshot, setInitialSnapshot] = useState<{
    form: typeof initialForm;
    taskIds: string[];
  }>({ form: initialForm, taskIds: [] });
  const [deleteTarget, setDeleteTarget] = useState<Competition | null>(null);
  const [previewCompetition, setPreviewCompetition] = useState<Competition | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const urlSearch = useUrlSearchQuery();
  const prevUrlSearchRef = useRef(urlSearch);
  const [filters, setFilters] = useState<CompetitionFilterState>(() => ({
    ...DEFAULT_COMPETITION_FILTERS,
    search: urlSearch,
  }));
  const startsAtInputRef = useRef<HTMLInputElement | null>(null);
  const endsAtInputRef = useRef<HTMLInputElement | null>(null);
  const { push } = useToastStore();

  const loadData = async () => {
    const [comps, studs, tasks, streamRows, groupRows] = await Promise.all([
      adminCompetitionsApi.getAll(),
      studentsApi.getAll().catch(() => [] as Student[]),
      challengesApi.getAll().catch(() => [] as Challenge[]),
      streamsApi.getAll().catch(() => [] as Stream[]),
      groupsApi.getAll().catch(() => [] as Group[]),
    ]);
    setItems(comps);
    setStudents(studs);
    setAllTasks(tasks);
    setStreams(streamRows);
    setGroups(groupRows);
  };

  useEffect(() => {
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setFilters((current) => ({ ...current, search: urlSearch }));
    }
  }, [urlSearch]);

  useEffect(() => {
    void loadData()
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить данные",
          variant: "error",
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [push]);

  const handleCreateClick = () => {
    setEditingId(null);
    setSelectedTaskIds([]);
    setTaskSearch("");
    setTaskPoolFilter("");
    setTaskBankFilter("");
    setForm(initialForm);
    setInitialSnapshot({ form: initialForm, taskIds: [] });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleEditClick = (competition: Competition) => {
    const nextTaskIds = competition.taskIds ?? competition.tasks?.map((t) => t.id) ?? [];
    const nextForm = {
      title: competition.title,
      description: competition.description || "",
      startsAt: formatToLocalTime(competition.startsAt),
      endsAt: formatToLocalTime(competition.endsAt),
      status: competition.status,
      sumTestPoints: competition.sumTestPoints || false,
      leaderboardHidden: competition.leaderboardHidden || false,
      testMode: Boolean(competition.testMode),
      hiddenStudentIds: competition.hiddenStudentIds || [],
      visibilityScope: competition.visibilityScope ?? "ALL",
      targetFlowIds: competition.targetFlowIds ?? [],
      targetGroupIds: competition.targetGroupIds ?? [],
    };
    setEditingId(competition.id);
    setSelectedTaskIds(nextTaskIds);
    setTaskSearch("");
    setTaskPoolFilter("");
    setTaskBankFilter("");
    setForm(nextForm);
    setInitialSnapshot({ form: nextForm, taskIds: nextTaskIds });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) {
      return;
    }

    setIsDeleting(true);
    try {
      await adminCompetitionsApi.delete(deleteTarget.id);
      setItems((current) => current.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      push({ title: "Соревнование удалено", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить соревнование",
        variant: "error",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCloneCompetition = async (competition: Competition) => {
    try {
      const cloned = await adminCompetitionsApi.clone(competition.id);
      setItems((current) => [cloned, ...current]);
      push({ title: `Создана копия: «${cloned.title}»`, variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось дублировать соревнование",
        variant: "error",
      });
    }
  };

  const isFormDirty = useMemo(() => {
    const sortedCurrentTasks = [...selectedTaskIds].sort();
    const sortedInitialTasks = [...initialSnapshot.taskIds].sort();
    if (sortedCurrentTasks.length !== sortedInitialTasks.length) {
      return true;
    }
    if (sortedCurrentTasks.some((id, idx) => id !== sortedInitialTasks[idx])) {
      return true;
    }
    return JSON.stringify(form) !== JSON.stringify(initialSnapshot.form);
  }, [form, selectedTaskIds, initialSnapshot]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      const msg = "Укажите название соревнования";
      setFormError(msg);
      push({ title: "Не удалось сохранить соревнование", description: msg, variant: "error" });
      return;
    }
    if (trimmedTitle.length > 200) {
      const msg = "Название соревнования не должно превышать 200 символов";
      setFormError(msg);
      push({ title: "Не удалось сохранить соревнование", description: msg, variant: "error" });
      return;
    }

    if (startsAtInputRef.current?.validity?.badInput || endsAtInputRef.current?.validity?.badInput) {
      const msg =
        "Некорректно заполнены поля даты/времени. Проверьте все сегменты даты и времени.";
      setFormError(msg);
      push({ title: msg, variant: "error" });
      return;
    }

    const domStart = startsAtInputRef.current ? startsAtInputRef.current.value : form.startsAt;
    const domEnd = endsAtInputRef.current ? endsAtInputRef.current.value : form.endsAt;
    const rawStart = normalizeDateTimeValue(domStart);
    const rawEnd = normalizeDateTimeValue(domEnd);

    if (rawStart && !toIsoDateTime(rawStart)) {
      const msg = "Некорректная дата начала соревнования";
      setFormError(msg);
      push({ title: msg, variant: "error" });
      return;
    }
    if (rawEnd && !toIsoDateTime(rawEnd)) {
      const msg = "Некорректная дата окончания соревнования";
      setFormError(msg);
      push({ title: msg, variant: "error" });
      return;
    }

    const startIso = toIsoDateTime(rawStart);
    const endIso = toIsoDateTime(rawEnd);

    if (startIso && endIso && new Date(startIso).getTime() > new Date(endIso).getTime()) {
      const msg = "Дата начала соревнования не может быть позже даты окончания";
      setFormError(msg);
      push({ title: msg, variant: "error" });
      return;
    }

    if (
      form.visibilityScope === "TARGETED" &&
      form.targetFlowIds.length === 0 &&
      form.targetGroupIds.length === 0
    ) {
      const msg = "Выберите хотя бы один поток или группу";
      setFormError(msg);
      push({ title: msg, variant: "error" });
      return;
    }

    // Sync any direct DOM value into state so displayed values stay consistent if save fails
    if (rawStart !== form.startsAt || rawEnd !== form.endsAt) {
      setForm((current) => ({ ...current, startsAt: rawStart, endsAt: rawEnd }));
    }

    setIsSaving(true);

    const payload: CompetitionPayload = {
      title: form.title,
      description: form.description || undefined,
      startsAt: startIso,
      endsAt: endIso,
      status: form.status,
      sumTestPoints: form.sumTestPoints,
      leaderboardHidden: form.leaderboardHidden,
      testMode: form.testMode,
      hiddenStudentIds: form.hiddenStudentIds,
      visibilityScope: form.visibilityScope,
      targetFlowIds: form.visibilityScope === "TARGETED" ? form.targetFlowIds : [],
      targetGroupIds: form.visibilityScope === "TARGETED" ? form.targetGroupIds : [],
      taskIds: selectedTaskIds,
    };

    try {
      if (editingId) {
        await adminCompetitionsApi.update(editingId, payload);
        push({ title: "Соревнование обновлено", variant: "success" });
      } else {
        await adminCompetitionsApi.create(payload);
        push({ title: "Соревнование создано", variant: "success" });
      }
      await loadData();
      setForm(initialForm);
      setFormError(null);
      setIsModalOpen(false);
      setEditingId(null);
      setSelectedTaskIds([]);
    } catch (error) {
      const actionLabel = editingId
        ? "Не удалось обновить соревнование"
        : "Не удалось создать соревнование";
      const reason =
        error instanceof Error && error.message.trim()
          ? error.message.trim()
          : "Сервер отклонил запрос без описания причины";
      setFormError(`${actionLabel}: ${reason}`);
      push({
        title: actionLabel,
        description: reason,
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const statusCounts = useMemo(() => getCompetitionStatusCounts(items), [items]);

  const streamNameById = useMemo(
    () => new Map(streams.map((stream) => [stream.id, stream.name])),
    [streams],
  );

  const availableGroups = useMemo(
    () =>
      filters.streamId
        ? groups.filter((group) => group.streamId === filters.streamId)
        : groups,
    [groups, filters.streamId],
  );

  const visibleItems = useMemo(
    () => filterAndSortCompetitions(items, filters, groups),
    [items, filters, groups],
  );

  const isFiltered = hasActiveCompetitionFilters(filters);

  const handleStreamFilterChange = (nextStreamId: string) => {
    setFilters((current) => {
      const keepGroup =
        !nextStreamId ||
        !current.groupId ||
        groups.some((group) => group.id === current.groupId && group.streamId === nextStreamId);
      return {
        ...current,
        streamId: nextStreamId,
        groupId: keepGroup ? current.groupId : "",
      };
    });
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_COMPETITION_FILTERS);
  };

  if (isLoading) {
    return <Loader label="Загружаем соревнования..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Соревнования"
        subtitle="Список соревнований из backend API и создание новых записей."
        actions={
          <Button onClick={handleCreateClick}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Создать соревнование</span>
          </Button>
        }
      />

      {items.length > 0 && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {COMPETITION_STATUS_ORDER.map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                aria-pressed={filters.status === statusKey}
                onClick={() => setFilters((current) => ({ ...current, status: statusKey }))}
                className={cn(
                  "inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors",
                  filters.status === statusKey
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface text-foreground hover:bg-surface-hover",
                )}
              >
                <span>{COMPETITION_STATUS_FILTER_LABELS[statusKey]}</span>
                <span className="opacity-80 tabular-nums">({statusCounts[statusKey]})</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Поиск соревнований"
                placeholder="Поиск по названию, описанию или группе..."
                value={filters.search}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, search: event.target.value }))
                }
                className="pl-9"
              />
            </div>

            <select
              aria-label="Фильтр по уровню доступа"
              className={selectClasses}
              value={filters.scope}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  scope: event.target.value as CompetitionScopeFilter,
                }))
              }
            >
              {COMPETITION_SCOPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Фильтр по потоку"
              className={selectClasses}
              value={filters.streamId}
              onChange={(event) => handleStreamFilterChange(event.target.value)}
            >
              <option value="">Все потоки</option>
              {streams.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  {stream.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Фильтр по группе"
              className={selectClasses}
              value={filters.groupId}
              onChange={(event) =>
                setFilters((current) => ({ ...current, groupId: event.target.value }))
              }
            >
              <option value="">Все группы</option>
              {availableGroups.map((group) => {
                const streamName =
                  group.streamName ||
                  (group.streamId ? streamNameById.get(group.streamId) : undefined);
                return (
                  <option key={group.id} value={group.id}>
                    {group.name}
                    {!filters.streamId && streamName ? ` (${streamName})` : ""}
                  </option>
                );
              })}
            </select>

            <select
              aria-label="Фильтр по окну сдачи"
              className={selectClasses}
              value={filters.windowState}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  windowState: event.target.value as CompetitionWindowFilter,
                }))
              }
            >
              {COMPETITION_WINDOW_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Сортировка соревнований"
              className={selectClasses}
              value={filters.sortBy}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  sortBy: event.target.value as CompetitionSortKey,
                }))
              }
            >
              {COMPETITION_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Показано {visibleItems.length} из {items.length}
            </span>
            {isFiltered && (
              <Button type="button" size="sm" variant="ghost" onClick={handleResetFilters}>
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Сбросить фильтры</span>
              </Button>
            )}
          </div>
        </Card>
      )}

      {items.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            Пока нет соревнований. Создайте первое соревнование через форму.
          </p>
        </Card>
      ) : visibleItems.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            По выбранным фильтрам соревнования не найдены
          </p>
          <Button type="button" variant="secondary" onClick={handleResetFilters}>
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Сбросить фильтры</span>
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleItems.map((competition) => {
            const {
              isActiveStatus,
              startDate: startD,
              endDate: endD,
              isEnded,
              isNotStarted,
              isWindowOpen,
            } = getCompetitionWindowState(competition);

            let windowBadgeText = "Окно сдачи: открыто";
            if (!isActiveStatus) {
              windowBadgeText = "Окно сдачи: закрыто";
            } else if (isEnded) {
              windowBadgeText = "Окно сдачи: срок истёк";
            } else if (isNotStarted) {
              windowBadgeText = "Окно сдачи: ожидает старта";
            }

            return (
              <Card key={competition.id}>
                <div className="flex h-full flex-col justify-between gap-4">
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <h3 className="min-w-0 break-words text-lg font-semibold text-foreground">
                        {competition.title}
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {competition.testMode && (
                          <Badge tone="warning">Тестовое CTF</Badge>
                        )}
                        <Badge tone={isActiveStatus ? "success" : "info"}>
                          Статус: {formatCompetitionStatus(competition.status)}
                        </Badge>
                        <Badge
                          tone={isWindowOpen ? "success" : isEnded ? "danger" : "neutral"}
                          className="whitespace-normal text-left leading-snug"
                        >
                          {windowBadgeText}
                        </Badge>
                      </div>
                    </div>
                    <div className="min-w-0 text-sm text-muted-foreground">
                      <MarkdownContent
                        content={competition.description}
                        compact
                        emptyText="Описание не указано"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="grid gap-1.5 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Старт:{" "}
                          {startD ? startD.toLocaleString("ru-RU") : "Не указан (открыто сразу)"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Финиш:{" "}
                          {endD ? endD.toLocaleString("ru-RU") : "Без ограничения по времени"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Календарное состояние: {windowBadgeText}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Тесты: {competition.sumTestPoints ? "Суммировать баллы" : "Не суммировать"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Лидерборд: {competition.leaderboardHidden ? "Скрыт" : "Показан"}
                        </span>
                      </div>
                      {competition.testMode && (
                        <div className="flex items-center gap-2 text-warning">
                          <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Режим: Тестовое CTF (не идёт в рейтинг и игры)</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 tabular-nums">
                        <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Скрытых студентов: {competition.hiddenStudentIds?.length || 0}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 tabular-nums">
                        <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Заданий CTF:{" "}
                          {competition.tasksCount ??
                            competition.taskIds?.length ??
                            competition.tasks?.length ??
                            0}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Доступ: {formatAudienceScopeLabel(competition)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        variant="secondary"
                        onClick={() => setPreviewCompetition(competition)}
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Глазами студента</span>
                      </Button>
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        variant="secondary"
                        onClick={() => handleEditClick(competition)}
                      >
                        Редактировать
                      </Button>
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        variant="secondary"
                        onClick={() => void handleCloneCompetition(competition)}
                      >
                        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Дублировать</span>
                      </Button>
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        variant="danger"
                        onClick={() => setDeleteTarget(competition)}
                      >
                        Удалить
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={isModalOpen}
        size="lg"
        title={editingId ? "Редактировать соревнование" : "Новое соревнование"}
        onClose={() => setIsModalOpen(false)}
        isDirty={isFormDirty}
      >
        <form className="grid gap-4" noValidate onSubmit={handleSubmit}>
          <Input
            label="Название"
            value={form.title}
            onChange={(event) =>
              setForm((current) => ({ ...current, title: event.target.value }))
            }
            required
          />

          <MarkdownEditor
            label="Описание (Markdown)"
            rows={6}
            value={form.description}
            onChange={(value) => setForm((current) => ({ ...current, description: value }))}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Старт</span>
              <input
                ref={startsAtInputRef}
                className="ui-input"
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) => {
                  setFormError(null);
                  if (event.target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    startsAt: normalizeDateTimeValue(event.target.value),
                  }));
                }}
                onInput={(event) => {
                  const target = event.target as HTMLInputElement;
                  setFormError(null);
                  if (target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    startsAt: normalizeDateTimeValue(target.value),
                  }));
                }}
                onBlur={(event) => {
                  if (event.target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    startsAt: normalizeDateTimeValue(event.target.value),
                  }));
                }}
              />
            </label>
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Финиш</span>
              <input
                ref={endsAtInputRef}
                className="ui-input"
                type="datetime-local"
                value={form.endsAt}
                onChange={(event) => {
                  setFormError(null);
                  if (event.target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    endsAt: normalizeDateTimeValue(event.target.value),
                  }));
                }}
                onInput={(event) => {
                  const target = event.target as HTMLInputElement;
                  setFormError(null);
                  if (target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    endsAt: normalizeDateTimeValue(target.value),
                  }));
                }}
                onBlur={(event) => {
                  if (event.target.validity?.badInput) return;
                  setForm((current) => ({
                    ...current,
                    endsAt: normalizeDateTimeValue(event.target.value),
                  }));
                }}
              />
            </label>
            <label className="ui-field min-w-0 md:col-span-2">
              <span className="ui-field__label">Статус</span>
              <select
                className="ui-input"
                value={form.status}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    status: event.target.value as Competition["status"],
                  }))
                }
              >
                <option value="draft">Черновик</option>
                <option value="active">Активно</option>
                <option value="completed">Завершено</option>
              </select>
            </label>
          </div>

          <AudienceScopeFields
            visibilityScope={form.visibilityScope}
            targetFlowIds={form.targetFlowIds}
            targetGroupIds={form.targetGroupIds}
            streams={streams}
            groups={groups}
            onChange={(next) =>
              setForm((current) => ({
                ...current,
                visibilityScope: next.visibilityScope,
                targetFlowIds: next.targetFlowIds,
                targetGroupIds: next.targetGroupIds,
              }))
            }
          />

          <div className="flex flex-col gap-2.5 rounded-sm border border-border bg-muted p-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.sumTestPoints}
                onChange={(e) =>
                  setForm((current) => ({ ...current, sumTestPoints: e.target.checked }))
                }
              />
              <span>Суммировать баллы за тесты</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.leaderboardHidden}
                onChange={(e) =>
                  setForm((current) => ({ ...current, leaderboardHidden: e.target.checked }))
                }
              />
              <span>Скрыть лидерборд от участников</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.testMode}
                onChange={(e) =>
                  setForm((current) => ({ ...current, testMode: e.target.checked }))
                }
              />
              <span>Тестовое CTF (баллы не идут в рейтинг, ведомость и игры)</span>
            </label>
          </div>

          <div className="ui-field">
            <span className="ui-field__label tabular-nums">
              Задания CTF (выберите из пула — выбрано: {selectedTaskIds.length})
            </span>
            {form.status === "active" && selectedTaskIds.length === 0 && (
              <p className="rounded-sm border border-amber-500/35 bg-amber-500/[0.1] px-3 py-2 text-xs text-warning">
                Не выбрано ни одного задания CTF — в активном соревновании пока не будет вопросов.
              </p>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
              <input
                type="text"
                className="ui-input text-sm sm:col-span-2 lg:flex-1"
                placeholder="Поиск по коду, названию или категории..."
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
              />
              <select
                className="ui-input text-sm lg:w-36"
                value={taskPoolFilter}
                onChange={(e) => setTaskPoolFilter(e.target.value)}
              >
                <option value="">Все пулы</option>
                <option value="MAIN">MAIN</option>
                <option value="RESERVE">RESERVE</option>
              </select>
              <select
                className="ui-input text-sm lg:w-36"
                value={taskBankFilter}
                onChange={(e) => setTaskBankFilter(e.target.value)}
              >
                <option value="">Все банки</option>
                {Array.from(
                  new Set([
                    "GLOBAL",
                    "G1",
                    "G2",
                    "G3",
                    ...allTasks.map((t) => t.bankId || "GLOBAL"),
                  ]),
                ).map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              const matchingTasks = allTasks.filter((task) => {
                const matchesText = [task.taskCode, task.title, task.category]
                  .join(" ")
                  .toLowerCase()
                  .includes(taskSearch.toLowerCase());
                const matchesPool = taskPoolFilter
                  ? (task.pool || "MAIN").toUpperCase() === taskPoolFilter
                  : true;
                const matchesBank = taskBankFilter
                  ? (task.bankId || "GLOBAL").toUpperCase() === taskBankFilter
                  : true;
                return matchesText && matchesPool && matchesBank;
              });
              const matchingMainIds = matchingTasks
                .filter((t) => (t.pool || "MAIN").toUpperCase() !== "RESERVE")
                .map((t) => t.id);
              const idsToSelect =
                taskPoolFilter === "RESERVE"
                  ? matchingTasks.map((t) => t.id)
                  : matchingMainIds;
              const selectAllLabel =
                taskPoolFilter === "RESERVE"
                  ? `Выбрать все найденные (RESERVE: ${idsToSelect.length})`
                  : `Выбрать все найденные (MAIN: ${idsToSelect.length})`;

              return (
                <>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        setSelectedTaskIds((current) =>
                          Array.from(new Set([...current, ...idsToSelect])),
                        )
                      }
                    >
                      {selectAllLabel}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setSelectedTaskIds([])}
                    >
                      Снять выбор
                    </Button>
                  </div>
                  <div className="mt-1 max-h-48 space-y-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
                    {matchingTasks.map((task) => {
                      const isChecked = selectedTaskIds.includes(task.id);
                      return (
                        <label
                          key={task.id}
                          className="flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1 text-sm text-foreground transition-colors hover:bg-surface-hover"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 shrink-0"
                            checked={isChecked}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedTaskIds((current) =>
                                checked
                                  ? [...current, task.id]
                                  : current.filter((id) => id !== task.id),
                              );
                            }}
                          />
                          <span className="min-w-0 break-words">
                            {task.taskCode ? `[${task.taskCode}] ` : ""}
                            {task.title}{" "}
                            <span className="text-xs text-muted-foreground tabular-nums">
                              ({task.category || "без категории"} · {task.points} pts ·{" "}
                              {task.pool || "MAIN"}/{task.bankId || "GLOBAL"})
                            </span>
                          </span>
                        </label>
                      );
                    })}
                    {matchingTasks.length === 0 && (
                      <span className="block px-2 py-1 text-sm text-muted-foreground">
                        Нет доступных заданий по фильтру
                      </span>
                    )}
                  </div>
                </>
              );
            })()}
          </div>

          <div className="ui-field">
            <span className="ui-field__label">Скрыть студентов из рейтинга</span>
            <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
              {students.map((student) => {
                const isChecked = form.hiddenStudentIds.includes(student.id);
                return (
                  <label
                    key={student.id}
                    className="flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1 text-sm text-foreground transition-colors hover:bg-surface-hover"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 shrink-0"
                      checked={isChecked}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setForm((current) => {
                          const hiddenIds = checked
                            ? [...current.hiddenStudentIds, student.id]
                            : current.hiddenStudentIds.filter((id) => id !== student.id);
                          return { ...current, hiddenStudentIds: hiddenIds };
                        });
                      }}
                    />
                    <span className="min-w-0 break-words">
                      {student.fullName} ({student.nickname})
                    </span>
                  </label>
                );
              })}
              {students.length === 0 && (
                <span className="block px-2 py-1 text-sm text-muted-foreground">
                  Нет студентов
                </span>
              )}
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-sm border border-red-500/35 bg-red-500/[0.1] px-3.5 py-2.5 text-sm text-danger"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsModalOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
              {isSaving ? "Сохраняем..." : editingId ? "Сохранить" : "Создать"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Удалить соревнование?"
        description={
          deleteTarget && (
            <>
              Соревнование <strong className="text-foreground">«{deleteTarget.title}»</strong> будет
              удалено безвозвратно вместе с привязками к заданиям.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <CompetitionStudentPreviewModal
        open={Boolean(previewCompetition)}
        competition={previewCompetition}
        tasks={allTasks}
        groups={groups}
        onClose={() => setPreviewCompetition(null)}
      />
    </div>
  );
};
