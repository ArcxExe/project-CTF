import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarPlus,
  Clock,
  FolderOpen,
  MapPin,
  Pencil,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  formatSessionDate,
  formatTimeRange,
} from "@/features/schedule/lib/calendarExport";
import { groupsApi } from "@/shared/api/services/groups";
import { materialsApi } from "@/shared/api/services/materials";
import { scheduleApi } from "@/shared/api/services/schedule";
import { cn } from "@/shared/lib/cn";
import type { SessionType } from "@/shared/types/attendance";
import type { Group, Stream } from "@/shared/types/education";
import type { CourseMaterial } from "@/shared/types/material";
import type { ScheduleScope, ScheduleSession } from "@/shared/types/schedule";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";

interface AdminSchedulePanelProps {
  groups: Group[];
  streams: Stream[];
  selectedGroupId: string;
  selectedStreamId: string;
  onGroupsUpdated?: (updated: Group) => void;
}

interface SessionFormState {
  scope: ScheduleScope;
  groupId: string;
  flowId: string;
  sessionType: SessionType;
  cycleNumber: number;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  materialIds: string[];
  notifyStudents: boolean;
}

function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toLocalTimeInput(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${min}`;
}

function addMinutesToTime(time: string, minutesToAdd: number): string {
  const [hStr, mStr] = time.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time;
  const total = (h * 60 + m + minutesToAdd) % (24 * 60);
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}`;
}

function buildIso(dateStr: string, timeStr: string): string {
  const local = new Date(`${dateStr}T${timeStr}:00`);
  return local.toISOString();
}

export const AdminSchedulePanel = ({
  groups,
  streams,
  selectedGroupId,
  selectedStreamId,
  onGroupsUpdated,
}: AdminSchedulePanelProps) => {
  const { push } = useToastStore();
  const [sessions, setSessions] = useState<ScheduleSession[]>([]);
  const [materials, setMaterials] = useState<CourseMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"" | SessionType>("");
  const [isSaving, setIsSaving] = useState(false);

  // Inline attendance counts editor for selected group
  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );
  const [lecturesInput, setLecturesInput] = useState("8");
  const [practicesInput, setPracticesInput] = useState("8");
  const [isSavingCounts, setIsSavingCounts] = useState(false);

  useEffect(() => {
    if (selectedGroup) {
      setLecturesInput(String(selectedGroup.lecturesCount ?? 8));
      setPracticesInput(String(selectedGroup.practicesCount ?? 8));
    }
  }, [selectedGroup]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ScheduleSession | null>(null);
  const [materialSearch, setMaterialSearch] = useState("");
  const [form, setForm] = useState<SessionFormState>({
    scope: "GROUP",
    groupId: selectedGroupId || groups[0]?.id || "",
    flowId: selectedStreamId || streams[0]?.id || "",
    sessionType: "PRACTICE",
    cycleNumber: 1,
    title: "",
    date: toLocalDateInput(new Date()),
    startTime: "10:00",
    endTime: "11:30",
    location: "",
    description: "",
    materialIds: [],
    notifyStudents: true,
  });

  const loadSchedule = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await scheduleApi.listAdmin({
        groupId: selectedGroupId || undefined,
        flowId: !selectedGroupId && selectedStreamId ? selectedStreamId : undefined,
        sessionType: typeFilter || undefined,
      });
      setSessions(data);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить расписание",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [selectedGroupId, selectedStreamId, typeFilter, push]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  useEffect(() => {
    materialsApi
      .list({ published: true })
      .then((list) => setMaterials(list))
      .catch(() => setMaterials([]));
  }, []);

  const suggestNextCycle = (
    scope: ScheduleScope,
    targetId: string,
    sessionType: SessionType,
  ): number => {
    const used = new Set<number>();
    for (const s of sessions) {
      if (s.sessionType !== sessionType) continue;
      if (scope === "GROUP" && s.scope === "GROUP" && s.groupId === targetId) {
        used.add(s.cycleNumber);
      } else if (scope === "STREAM" && s.scope === "STREAM" && s.flowId === targetId) {
        used.add(s.cycleNumber);
      }
    }
    const targetGroup = scope === "GROUP" ? groups.find((g) => g.id === targetId) : undefined;
    const maxCount =
      sessionType === "LECTURE"
        ? (targetGroup?.lecturesCount ?? 8)
        : (targetGroup?.practicesCount ?? 8);
    for (let i = 1; i <= maxCount; i++) {
      if (!used.has(i)) return i;
    }
    return 1;
  };

  const openCreateModal = () => {
    const scope: ScheduleScope = selectedGroupId ? "GROUP" : selectedStreamId ? "STREAM" : "GROUP";
    const groupId = selectedGroupId || groups[0]?.id || "";
    const flowId = selectedStreamId || streams[0]?.id || "";
    const defaultType: SessionType = "PRACTICE";
    const suggested = suggestNextCycle(
      scope,
      scope === "GROUP" ? groupId : flowId,
      defaultType,
    );
    const now = new Date();
    const startDate = new Date(now.getTime() + 60 * 60 * 1000);
    startDate.setMinutes(0, 0, 0);
    const startTime = toLocalTimeInput(startDate);
    setEditingSession(null);
    setMaterialSearch("");
    setForm({
      scope,
      groupId,
      flowId,
      sessionType: defaultType,
      cycleNumber: suggested,
      title: "",
      date: toLocalDateInput(startDate),
      startTime,
      endTime: addMinutesToTime(startTime, 90),
      location: "",
      description: "",
      materialIds: [],
      notifyStudents: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (session: ScheduleSession) => {
    const start = new Date(session.startsAt);
    const end = new Date(session.endsAt);
    setEditingSession(session);
    setMaterialSearch("");
    setForm({
      scope: session.scope,
      groupId: session.groupId ?? groups[0]?.id ?? "",
      flowId: session.flowId ?? streams[0]?.id ?? "",
      sessionType: session.sessionType,
      cycleNumber: session.cycleNumber,
      title: session.title,
      date: toLocalDateInput(start),
      startTime: toLocalTimeInput(start),
      endTime: toLocalTimeInput(end),
      location: session.location ?? "",
      description: session.description ?? "",
      materialIds: session.materials.map((m) => m.id),
      notifyStudents: false,
    });
    setModalOpen(true);
  };

  const handleSaveCounts = async () => {
    if (!selectedGroup) return;
    const lecturesCount = Number(lecturesInput);
    const practicesCount = Number(practicesInput);
    if (
      !Number.isInteger(lecturesCount) ||
      lecturesCount < 1 ||
      lecturesCount > 30 ||
      !Number.isInteger(practicesCount) ||
      practicesCount < 1 ||
      practicesCount > 30
    ) {
      push({ title: "Введите целые числа от 1 до 30", variant: "error" });
      return;
    }
    setIsSavingCounts(true);
    try {
      const updated = await groupsApi.updateAttendanceCounts(selectedGroup.id, {
        lecturesCount,
        practicesCount,
      });
      onGroupsUpdated?.(updated);
      push({
        title: `Лимиты группы «${updated.name}» обновлены: ${updated.lecturesCount} лекций, ${updated.practicesCount} практик`,
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить количество пар",
        variant: "error",
      });
    } finally {
      setIsSavingCounts(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) {
      push({ title: "Укажите название занятия", variant: "error" });
      return;
    }
    if (form.scope === "GROUP" && !form.groupId) {
      push({ title: "Выберите академическую группу", variant: "error" });
      return;
    }
    if (form.scope === "STREAM" && !form.flowId) {
      push({ title: "Выберите учебный поток", variant: "error" });
      return;
    }
    const startsAt = buildIso(form.date, form.startTime);
    const endsAt = buildIso(form.date, form.endTime);
    if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      push({ title: "Время окончания должно быть позже начала", variant: "error" });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        scope: form.scope,
        groupId: form.scope === "GROUP" ? form.groupId : null,
        flowId: form.scope === "STREAM" ? form.flowId : null,
        sessionType: form.sessionType,
        cycleNumber: Number(form.cycleNumber),
        title: form.title.trim(),
        location: form.location.trim() || null,
        description: form.description.trim() || null,
        startsAt,
        endsAt,
        materialIds: form.materialIds,
        notifyStudents: form.notifyStudents,
      };
      if (editingSession) {
        await scheduleApi.update(editingSession.id, payload);
        push({ title: "Занятие обновлено", variant: "success" });
      } else {
        await scheduleApi.create(payload);
        push({
          title: form.notifyStudents
            ? "Занятие назначено, уведомления отправлены студентам"
            : "Занятие назначено",
          variant: "success",
        });
      }
      setModalOpen(false);
      void loadSchedule();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить занятие",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (session: ScheduleSession) => {
    try {
      await scheduleApi.remove(session.id);
      push({ title: "Занятие удалено из расписания", variant: "success" });
      setSessions((curr) => curr.filter((s) => s.id !== session.id));
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить занятие",
        variant: "error",
      });
    }
  };

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.originalFilename.toLowerCase().includes(q),
    );
  }, [materials, materialSearch]);

  const nowMs = Date.now();
  const upcomingSessions = useMemo(
    () => sessions.filter((s) => new Date(s.endsAt).getTime() >= nowMs),
    [sessions, nowMs],
  );
  const pastSessions = useMemo(
    () => sessions.filter((s) => new Date(s.endsAt).getTime() < nowMs).reverse(),
    [sessions, nowMs],
  );

  const formMaxCycle = useMemo(() => {
    if (form.scope === "GROUP") {
      const grp = groups.find((g) => g.id === form.groupId);
      if (grp) {
        return form.sessionType === "LECTURE"
          ? (grp.lecturesCount ?? 8)
          : (grp.practicesCount ?? 8);
      }
    }
    return 30;
  }, [form.scope, form.groupId, form.sessionType, groups]);

  const toggleMaterial = (id: string) => {
    setForm((curr) => ({
      ...curr,
      materialIds: curr.materialIds.includes(id)
        ? curr.materialIds.filter((item) => item !== id)
        : [...curr.materialIds, id],
    }));
  };

  const renderSessionCard = (session: ScheduleSession) => {
    const isLecture = session.sessionType === "LECTURE";
    const typeLabel = isLecture ? "Лекция" : "Практика";
    const targetLabel =
      session.scope === "STREAM"
        ? `Поток: ${session.flowName ?? "—"}`
        : `Группа: ${session.groupName ?? "—"}`;
    return (
      <Card key={session.id} className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isLecture ? "info" : "neutral"}>
                {typeLabel} №{session.cycleNumber}
              </Badge>
              {session.isOngoing && <Badge tone="success">Идёт сейчас</Badge>}
              <Badge tone="neutral">
                <Users className="mr-1 h-3 w-3" aria-hidden="true" />
                {targetLabel}
              </Badge>
              {(session.selfMarkedCount ?? 0) > 0 && (
                <Badge tone="info" className="tabular-nums">
                  О (ждут подтверждения): {session.selfMarkedCount}
                </Badge>
              )}
              {(session.presentCount ?? 0) > 0 && (
                <Badge tone="success" className="tabular-nums">
                  П: {session.presentCount}
                </Badge>
              )}
            </div>
            <h4 className="text-base font-semibold text-foreground">{session.title}</h4>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="capitalize">{formatSessionDate(session.startsAt)}</span>
                <span>·</span>
                <span className="tabular-nums">{formatTimeRange(session.startsAt, session.endsAt)}</span>
              </span>
              {session.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{session.location}</span>
                </span>
              )}
            </div>
            {session.description && (
              <p className="whitespace-pre-line text-sm text-muted-foreground">
                {session.description}
              </p>
            )}
            {session.materials.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {session.materials.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted px-2 py-0.5 text-xs text-foreground"
                  >
                    <FolderOpen className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    <span className="max-w-[200px] truncate">{m.title}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openEditModal(session)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Изменить</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-danger"
              aria-label={`Удалить занятие ${session.title}`}
              onClick={() => void handleDelete(session)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div
              className="inline-flex gap-1 rounded-sm border border-border bg-muted p-1"
              role="group"
              aria-label="Фильтр по типу занятия"
            >
              {(
                [
                  { value: "", label: "Все" },
                  { value: "LECTURE", label: "Лекции" },
                  { value: "PRACTICE", label: "Практики" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value || "all"}
                  type="button"
                  aria-pressed={typeFilter === opt.value}
                  onClick={() => setTypeFilter(opt.value)}
                  className={cn(
                    "min-h-[34px] rounded-sm px-3 text-xs font-semibold transition-colors sm:text-sm",
                    typeFilter === opt.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {selectedGroup && (
              <div className="flex flex-wrap items-end gap-2 rounded-sm border border-border bg-muted/50 px-3 py-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span>Лекций:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    aria-label="Количество лекций группы"
                    className="ui-input h-8 w-16 px-2 text-center tabular-nums"
                    value={lecturesInput}
                    onChange={(e) => setLecturesInput(e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span>Практик:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    aria-label="Количество практик группы"
                    className="ui-input h-8 w-16 px-2 text-center tabular-nums"
                    value={practicesInput}
                    onChange={(e) => setPracticesInput(e.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isSavingCounts}
                  onClick={() => void handleSaveCounts()}
                >
                  {isSavingCounts ? "Сохраняем..." : "Сохранить"}
                </Button>
              </div>
            )}
          </div>

          <Button type="button" onClick={openCreateModal}>
            <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Назначить занятие</span>
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <Loader label="Загружаем расписание..." />
      ) : sessions.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-muted-foreground">
            Занятия ещё не назначены. Нажмите «Назначить занятие», чтобы добавить лекцию или практику и уведомить студентов.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {upcomingSessions.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Текущие и предстоящие ({upcomingSessions.length})
              </h3>
              <div className="space-y-3">{upcomingSessions.map(renderSessionCard)}</div>
            </section>
          )}
          {pastSessions.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Прошедшие ({pastSessions.length})
              </h3>
              <div className="space-y-3">{pastSessions.map(renderSessionCard)}</div>
            </section>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editingSession ? "Редактировать занятие" : "Назначить занятие"}
        onClose={() => setModalOpen(false)}
      >
        <form className="grid gap-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="ui-field">
              <span className="ui-field__label">Назначить для</span>
              <select
                className="ui-input"
                value={form.scope}
                onChange={(e) => {
                  const nextScope = e.target.value as ScheduleScope;
                  setForm((curr) => ({ ...curr, scope: nextScope }));
                }}
              >
                <option value="GROUP">Академическая группа</option>
                <option value="STREAM">Весь учебный поток</option>
              </select>
            </label>

            {form.scope === "GROUP" ? (
              <label className="ui-field">
                <span className="ui-field__label">Группа</span>
                <select
                  className="ui-input"
                  value={form.groupId}
                  onChange={(e) => setForm((curr) => ({ ...curr, groupId: e.target.value }))}
                  required
                >
                  <option value="">Выберите группу</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="ui-field">
                <span className="ui-field__label">Поток</span>
                <select
                  className="ui-input"
                  value={form.flowId}
                  onChange={(e) => setForm((curr) => ({ ...curr, flowId: e.target.value }))}
                  required
                >
                  <option value="">Выберите поток</option>
                  {streams.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="ui-field">
              <span className="ui-field__label">Тип занятия</span>
              <select
                className="ui-input"
                value={form.sessionType}
                onChange={(e) => {
                  const nextType = e.target.value as SessionType;
                  setForm((curr) => ({
                    ...curr,
                    sessionType: nextType,
                    cycleNumber: editingSession
                      ? curr.cycleNumber
                      : suggestNextCycle(
                          curr.scope,
                          curr.scope === "GROUP" ? curr.groupId : curr.flowId,
                          nextType,
                        ),
                  }));
                }}
              >
                <option value="LECTURE">Лекция</option>
                <option value="PRACTICE">Практика / Лаба</option>
              </select>
            </label>

            <label className="ui-field">
              <span className="ui-field__label">Номер занятия (1–{formMaxCycle})</span>
              <input
                type="number"
                className="ui-input tabular-nums"
                min={1}
                max={formMaxCycle}
                value={form.cycleNumber}
                onChange={(e) =>
                  setForm((curr) => ({ ...curr, cycleNumber: Number(e.target.value) || 1 }))
                }
                required
              />
            </label>
          </div>

          <Input
            label="Название / тема занятия"
            placeholder="Например: SQL-инъекции и обход WAF"
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm((curr) => ({ ...curr, title: e.target.value }))}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="ui-field">
              <span className="ui-field__label">Дата</span>
              <input
                type="date"
                className="ui-input"
                value={form.date}
                onChange={(e) => setForm((curr) => ({ ...curr, date: e.target.value }))}
                required
              />
            </label>
            <label className="ui-field">
              <span className="ui-field__label">Начало</span>
              <input
                type="time"
                className="ui-input"
                value={form.startTime}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setForm((curr) => ({
                    ...curr,
                    startTime: nextStart,
                    endTime: editingSession ? curr.endTime : addMinutesToTime(nextStart, 90),
                  }));
                }}
                required
              />
            </label>
            <label className="ui-field">
              <span className="ui-field__label">Окончание</span>
              <input
                type="time"
                className="ui-input"
                value={form.endTime}
                onChange={(e) => setForm((curr) => ({ ...curr, endTime: e.target.value }))}
                required
              />
            </label>
          </div>

          <Input
            label="Где (аудитория / ссылка)"
            placeholder="Например: Ауд. 402 или https://..."
            maxLength={255}
            value={form.location}
            onChange={(e) => setForm((curr) => ({ ...curr, location: e.target.value }))}
          />

          <label className="ui-field">
            <span className="ui-field__label">Сообщение / описание занятия</span>
            <textarea
              className="ui-input min-h-[84px] py-2"
              maxLength={5000}
              placeholder="Что будет на паре, что взять с собой или подготовить..."
              value={form.description}
              onChange={(e) => setForm((curr) => ({ ...curr, description: e.target.value }))}
            />
          </label>

          <div className="space-y-2 rounded-sm border border-border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Материалы к занятию ({form.materialIds.length})
              </span>
              {materials.length > 4 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    className="ui-input h-8 w-48 pl-7 text-xs"
                    placeholder="Поиск материалов..."
                    value={materialSearch}
                    onChange={(e) => setMaterialSearch(e.target.value)}
                  />
                </div>
              )}
            </div>
            {filteredMaterials.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Нет доступных опубликованных материалов.
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {filteredMaterials.map((m) => (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-xs hover:bg-surface-hover"
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-primary"
                      checked={form.materialIds.includes(m.id)}
                      onChange={() => toggleMaterial(m.id)}
                    />
                    <span className="truncate font-medium text-foreground">{m.title}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                      {m.originalFilename}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={form.notifyStudents}
              onChange={(e) => setForm((curr) => ({ ...curr, notifyStudents: e.target.checked }))}
            />
            <span>Уведомить студентов (тост на сайте и Telegram-бот)</span>
          </label>

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Сохраняем..." : editingSession ? "Сохранить" : "Назначить"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
