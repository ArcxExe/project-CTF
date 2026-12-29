import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Clock,
  FolderOpen,
  MapPin,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { formatTimeRange } from "@/features/schedule/lib/calendarExport";
import {
  DOW_SHORT,
  MONTHS_GEN,
  MONTHS_SHORT,
  ScheduleMiniCalendar,
  parseDateKey,
  toLocalDateKey,
} from "@/features/schedule/ui/ScheduleMiniCalendar";
import { groupsApi } from "@/shared/api/services/groups";
import { materialsApi } from "@/shared/api/services/materials";
import { scheduleApi } from "@/shared/api/services/schedule";
import { cn } from "@/shared/lib/cn";
import { DEFAULT_ATTENDANCE_COUNT, type SessionType } from "@/shared/types/attendance";
import type { Group, Stream } from "@/shared/types/education";
import type { CourseMaterial } from "@/shared/types/material";
import type { ScheduleScope, ScheduleSession } from "@/shared/types/schedule";
import { Button } from "@/shared/ui/Button/Button";
import {
  DatePicker,
  TimePicker,
  addMinutesClamped,
  formatDurationRu,
  parseTimeToMinutes,
  shiftEndTimePreservingDuration,
} from "@/shared/ui/DateTimePicker";
import { usePopoverDismiss } from "@/shared/ui/DateTimePicker/usePopoverDismiss";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import "./adminSchedule.css";

interface AdminSchedulePanelProps {
  groups: Group[];
  streams: Stream[];
  selectedGroupId: string;
  selectedStreamId: string;
  onStreamChange?: (streamId: string) => void;
  onGroupChange?: (groupId: string) => void;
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

function toLocalTimeInput(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${min}`;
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
  onStreamChange,
  onGroupChange,
  onGroupsUpdated,
}: AdminSchedulePanelProps) => {
  const { push } = useToastStore();
  const [sessions, setSessions] = useState<ScheduleSession[]>([]);
  const [materials, setMaterials] = useState<CourseMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"" | SessionType>("");
  const [isSaving, setIsSaving] = useState(false);

  // Calendar view state (initialized from current date so mocked timers work)
  const now = new Date();
  const nowMs = now.getTime();
  const todayIso = toLocalDateKey(now);
  const [viewYear, setViewYear] = useState(() => now.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => now.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Group plan popover state
  const filteredGroups = useMemo(() => {
    if (!selectedStreamId) return groups;
    return groups.filter((g) => g.streamId === selectedStreamId);
  }, [groups, selectedStreamId]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  const [localPlanOverrides, setLocalPlanOverrides] = useState<
    Record<string, { lecturesCount: number; practicesCount: number }>
  >({});
  const planLectures = selectedGroup
    ? (localPlanOverrides[selectedGroup.id]?.lecturesCount ??
      selectedGroup.lecturesCount ??
      DEFAULT_ATTENDANCE_COUNT)
    : DEFAULT_ATTENDANCE_COUNT;
  const planPractices = selectedGroup
    ? (localPlanOverrides[selectedGroup.id]?.practicesCount ??
      selectedGroup.practicesCount ??
      DEFAULT_ATTENDANCE_COUNT)
    : DEFAULT_ATTENDANCE_COUNT;

  const [lecturesInput, setLecturesInput] = useState(String(DEFAULT_ATTENDANCE_COUNT));
  const [practicesInput, setPracticesInput] = useState(String(DEFAULT_ATTENDANCE_COUNT));
  const [isSavingCounts, setIsSavingCounts] = useState(false);
  const [planPopoverOpen, setPlanPopoverOpen] = useState(false);
  const planContainerRef = useRef<HTMLDivElement>(null);
  const planTriggerRef = useRef<HTMLButtonElement>(null);

  const closePlanPopover = useCallback(() => setPlanPopoverOpen(false), []);
  usePopoverDismiss({
    open: planPopoverOpen,
    containerRef: planContainerRef,
    triggerRef: planTriggerRef,
    onClose: closePlanPopover,
  });

  useEffect(() => {
    setPlanPopoverOpen(false);
    if (selectedGroup) {
      setLecturesInput(String(planLectures));
      setPracticesInput(String(planPractices));
    }
  }, [selectedGroupId, selectedGroup, planLectures, planPractices]);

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
    date: todayIso,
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
  }, [selectedGroupId, selectedStreamId, push]);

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
    const override = targetGroup ? localPlanOverrides[targetGroup.id] : undefined;
    const maxCount =
      sessionType === "LECTURE"
        ? (override?.lecturesCount ?? targetGroup?.lecturesCount ?? DEFAULT_ATTENDANCE_COUNT)
        : (override?.practicesCount ?? targetGroup?.practicesCount ?? DEFAULT_ATTENDANCE_COUNT);
    for (let i = 1; i <= maxCount; i++) {
      if (!used.has(i)) return i;
    }
    return 1;
  };

  const openCreateModal = () => {
    const scope: ScheduleScope = selectedGroupId ? "GROUP" : selectedStreamId ? "STREAM" : "GROUP";
    const groupId = selectedGroupId || filteredGroups[0]?.id || groups[0]?.id || "";
    const flowId = selectedStreamId || streams[0]?.id || "";
    const defaultType: SessionType = typeFilter || "PRACTICE";
    const suggested = suggestNextCycle(
      scope,
      scope === "GROUP" ? groupId : flowId,
      defaultType,
    );
    const current = new Date();
    const startDate = new Date(current.getTime() + 60 * 60 * 1000);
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
      date: selectedDate ?? toLocalDateKey(startDate),
      startTime,
      endTime: addMinutesClamped(startTime, 90),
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
      date: toLocalDateKey(start),
      startTime: toLocalTimeInput(start),
      endTime: toLocalTimeInput(end),
      location: session.location ?? "",
      description: session.description ?? "",
      materialIds: session.materials.map((m) => m.id),
      notifyStudents: false,
    });
    setModalOpen(true);
  };

  const handleTogglePlanPopover = () => {
    setPlanPopoverOpen((open) => {
      if (!open && selectedGroup) {
        setLecturesInput(String(planLectures));
        setPracticesInput(String(planPractices));
      }
      return !open;
    });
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
      setLocalPlanOverrides((curr) => ({
        ...curr,
        [selectedGroup.id]: {
          lecturesCount: updated?.lecturesCount ?? lecturesCount,
          practicesCount: updated?.practicesCount ?? practicesCount,
        },
      }));
      if (updated) {
        onGroupsUpdated?.(updated);
      }
      setPlanPopoverOpen(false);
      push({
        title: `Лимиты группы «${updated?.name ?? selectedGroup.name}» обновлены: ${updated?.lecturesCount ?? lecturesCount} лекций, ${updated?.practicesCount ?? practicesCount} практик`,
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

  // Client-side type filter so the progress card always reflects the full group plan
  // and calendar dots dynamically match stream + group + type filters.
  const filteredSessions = useMemo(() => {
    const base = typeFilter
      ? sessions.filter((s) => s.sessionType === typeFilter)
      : sessions;
    return [...base].sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    );
  }, [sessions, typeFilter]);

  const planStats = useMemo(() => {
    let lecCount = 0;
    let lecDone = 0;
    let pracCount = 0;
    let pracDone = 0;
    for (const s of sessions) {
      const isPast = new Date(s.endsAt).getTime() < nowMs;
      if (s.sessionType === "LECTURE") {
        lecCount += 1;
        if (isPast) lecDone += 1;
      } else {
        pracCount += 1;
        if (isPast) pracDone += 1;
      }
    }
    return { lecCount, lecDone, pracCount, pracDone };
  }, [sessions, nowMs]);

  const upcomingSessions = useMemo(
    () => filteredSessions.filter((s) => new Date(s.endsAt).getTime() >= nowMs),
    [filteredSessions, nowMs],
  );
  const pastSessions = useMemo(
    () => filteredSessions.filter((s) => new Date(s.endsAt).getTime() < nowMs).reverse(),
    [filteredSessions, nowMs],
  );

  const daySessions = useMemo(() => {
    if (!selectedDate) return [];
    return filteredSessions.filter((s) => {
      const d = new Date(s.startsAt);
      return !Number.isNaN(d.getTime()) && toLocalDateKey(d) === selectedDate;
    });
  }, [filteredSessions, selectedDate]);

  const formMaxCycle = useMemo(() => {
    if (form.scope === "GROUP") {
      const grp = groups.find((g) => g.id === form.groupId);
      if (grp) {
        const override = localPlanOverrides[grp.id];
        return form.sessionType === "LECTURE"
          ? (override?.lecturesCount ?? grp.lecturesCount ?? DEFAULT_ATTENDANCE_COUNT)
          : (override?.practicesCount ?? grp.practicesCount ?? DEFAULT_ATTENDANCE_COUNT);
      }
    }
    return 30;
  }, [form.scope, form.groupId, form.sessionType, groups, localPlanOverrides]);

  const durationHint = useMemo(() => {
    const startMin = parseTimeToMinutes(form.startTime);
    const endMin = parseTimeToMinutes(form.endTime);
    if (startMin === null || endMin === null || endMin <= startMin) return "";
    return formatDurationRu(endMin - startMin);
  }, [form.startTime, form.endTime]);

  const toggleMaterial = (id: string) => {
    setForm((curr) => ({
      ...curr,
      materialIds: curr.materialIds.includes(id)
        ? curr.materialIds.filter((item) => item !== id)
        : [...curr.materialIds, id],
    }));
  };

  const renderSessionCard = (session: ScheduleSession, isPast: boolean) => {
    const isLecture = session.sessionType === "LECTURE";
    const typeLabel = isLecture ? "Лекция" : "Практика";
    const startDate = new Date(session.startsAt);
    const hasValidDate = !Number.isNaN(startDate.getTime());
    const isToday = hasValidDate && toLocalDateKey(startDate) === todayIso;
    const targetLabel =
      session.scope === "STREAM"
        ? `Поток ${session.flowName ?? "—"}`
        : `Группа ${session.groupName ?? "—"}`;

    return (
      <article
        key={session.id}
        className={cn(
          "sched-lesson-card",
          !isLecture && "sched-lesson-card--practice",
          isPast && "sched-lesson-card--past",
        )}
      >
        <div className="sched-date-badge" aria-hidden="true">
          <span className="sched-db-dow">
            {hasValidDate ? DOW_SHORT[startDate.getDay()] : "—"}
          </span>
          <span className="sched-db-num">{hasValidDate ? startDate.getDate() : "—"}</span>
          <span className="sched-db-mon">
            {hasValidDate ? MONTHS_SHORT[startDate.getMonth()] : ""}
          </span>
        </div>

        <div className="sched-lesson-body">
          <div className="sched-lesson-tags">
            <span className={cn("sched-tag", isLecture ? "sched-tag--lecture" : "sched-tag--practice")}>
              {typeLabel} №{session.cycleNumber}
            </span>
            <span className="sched-tag sched-tag--group">{targetLabel}</span>
            {isToday && <span className="sched-tag sched-tag--today">Сегодня</span>}
            {session.isOngoing && <span className="sched-tag sched-tag--ongoing">Идёт сейчас</span>}
            {(session.selfMarkedCount ?? 0) > 0 && (
              <span className="sched-tag sched-tag--lecture tabular-nums">
                О: {session.selfMarkedCount}
              </span>
            )}
            {(session.presentCount ?? 0) > 0 && (
              <span className="sched-tag sched-tag--practice tabular-nums">
                П: {session.presentCount}
              </span>
            )}
          </div>

          <h4 className="sched-lesson-title">{session.title}</h4>

          <div className="sched-lesson-meta">
            <span className="sched-meta-item">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{formatTimeRange(session.startsAt, session.endsAt)}</span>
            </span>
            {session.location && (
              <span className="sched-meta-item">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{session.location}</span>
              </span>
            )}
          </div>

          {session.description && <p className="sched-lesson-desc">{session.description}</p>}

          {session.materials.length > 0 && (
            <div className="sched-materials">
              {session.materials.map((m) => (
                <span key={m.id} className="sched-material-chip">
                  <FolderOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{m.title}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="sched-card-actions">
          <button
            type="button"
            className="sched-act-btn"
            onClick={() => openEditModal(session)}
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Изменить</span>
          </button>
          <button
            type="button"
            className="sched-act-btn sched-act-btn--del"
            title="Удалить"
            aria-label={`Удалить занятие ${session.title}`}
            onClick={() => void handleDelete(session)}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  };

  const lecPct = Math.min(100, Math.round((planStats.lecCount / Math.max(1, planLectures)) * 100));
  const pracPct = Math.min(100, Math.round((planStats.pracCount / Math.max(1, planPractices)) * 100));

  const selectedDateObj = selectedDate ? parseDateKey(selectedDate) : null;

  return (
    <div className="sched-root">
      {/* Unified compact control bar */}
      <section className="sched-control-bar" aria-label="Фильтры и действия расписания">
        <div className="sched-controls-left">
          {streams.length > 0 && (
            <select
              className="sched-select"
              aria-label="Учебный поток"
              value={selectedStreamId}
              onChange={(e) => onStreamChange?.(e.target.value)}
            >
              <option value="">Все потоки</option>
              {streams.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  {stream.name}
                </option>
              ))}
            </select>
          )}

          <select
            className="sched-select"
            aria-label="Академическая группа"
            value={selectedGroupId}
            onChange={(e) => onGroupChange?.(e.target.value)}
          >
            <option value="">
              {selectedStreamId ? "Все группы потока" : "Все группы"}
            </option>
            {filteredGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>

          <div
            className="sched-seg-group"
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
                  "sched-seg-btn",
                  typeFilter === opt.value && "sched-seg-btn--active",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sched-controls-right">
          {selectedGroup && (
            <div className="sched-plan-wrap" ref={planContainerRef}>
              <button
                ref={planTriggerRef}
                type="button"
                className="sched-btn-ghost"
                aria-expanded={planPopoverOpen}
                aria-haspopup="dialog"
                onClick={handleTogglePlanPopover}
              >
                <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  План: {planLectures}Л / {planPractices}П
                </span>
              </button>

              {planPopoverOpen && (
                <div
                  className="sched-plan-popover"
                  role="dialog"
                  aria-label="Учебный план группы"
                >
                  <div className="sched-plan-pop-title">Учебный план группы</div>
                  <label className="sched-plan-row">
                    <span>Лекций:</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      aria-label="Количество лекций группы"
                      value={lecturesInput}
                      onChange={(e) => setLecturesInput(e.target.value)}
                    />
                  </label>
                  <label className="sched-plan-row">
                    <span>Практик:</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      aria-label="Количество практик группы"
                      value={practicesInput}
                      onChange={(e) => setPracticesInput(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="sched-btn-primary mt-1.5 w-full"
                    disabled={isSavingCounts}
                    onClick={() => void handleSaveCounts()}
                  >
                    {isSavingCounts ? "Сохраняем..." : "Сохранить план"}
                  </button>
                </div>
              )}
            </div>
          )}

          <button type="button" className="sched-btn-primary" onClick={openCreateModal}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Назначить занятие</span>
          </button>
        </div>
      </section>

      {/* Split View */}
      <div className="sched-split-layout">
        <aside className="sched-split-sidebar">
          <ScheduleMiniCalendar
            sessions={filteredSessions}
            viewYear={viewYear}
            viewMonth={viewMonth}
            todayIso={todayIso}
            selectedDate={selectedDate}
            onChangeMonth={(year, month) => {
              setViewYear(year);
              setViewMonth(month);
            }}
            onSelectDate={setSelectedDate}
          />

          <div className="sched-side-card" data-testid="schedule-plan-progress">
            <div className="sched-side-card-title">Выполнение плана</div>
            {selectedGroup ? (
              <>
                <div className="sched-prog-item">
                  <div className="sched-prog-top">
                    <span>Лекции</span>
                    <strong>
                      {planStats.lecCount} из {planLectures}
                    </strong>
                  </div>
                  <div className="sched-prog-track">
                    <div
                      className="sched-prog-fill sched-prog-fill--lecture"
                      style={{ width: `${lecPct}%` }}
                    />
                  </div>
                  {planStats.lecDone > 0 && (
                    <div className="sched-prog-sub">Проведено: {planStats.lecDone}</div>
                  )}
                </div>

                <div className="sched-prog-item">
                  <div className="sched-prog-top">
                    <span>Практики</span>
                    <strong>
                      {planStats.pracCount} из {planPractices}
                    </strong>
                  </div>
                  <div className="sched-prog-track">
                    <div
                      className="sched-prog-fill sched-prog-fill--practice"
                      style={{ width: `${pracPct}%` }}
                    />
                  </div>
                  {planStats.pracDone > 0 && (
                    <div className="sched-prog-sub">Проведено: {planStats.pracDone}</div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="sched-prog-item">
                  <div className="sched-prog-top">
                    <span>Лекции</span>
                    <strong>{planStats.lecCount}</strong>
                  </div>
                </div>
                <div className="sched-prog-item">
                  <div className="sched-prog-top">
                    <span>Практики</span>
                    <strong>{planStats.pracCount}</strong>
                  </div>
                </div>
                <p className="sched-prog-hint">
                  Выберите группу, чтобы отслеживать выполнение её учебного плана.
                </p>
              </>
            )}
          </div>
        </aside>

        <section className="sched-lessons-col">
          {isLoading ? (
            <Loader label="Загружаем расписание..." />
          ) : selectedDateObj ? (
            <>
              <div className="sched-list-head">
                <h2>
                  Занятия на {selectedDateObj.getDate()} {MONTHS_GEN[selectedDateObj.getMonth()]}
                </h2>
                <button
                  type="button"
                  className="sched-btn-ghost sched-btn-ghost--sm"
                  onClick={() => setSelectedDate(null)}
                >
                  Показать все дни
                </button>
              </div>
              {daySessions.length > 0 ? (
                <div className="sched-timeline-list">
                  {daySessions.map((s) =>
                    renderSessionCard(s, new Date(s.endsAt).getTime() < nowMs),
                  )}
                </div>
              ) : (
                <div className="sched-empty-state">
                  На выбранный день занятий нет — можно назначить новое.
                </div>
              )}
            </>
          ) : (
            <>
              <div className="sched-list-head">
                <h2>Расписание ({filteredSessions.length})</h2>
              </div>
              {filteredSessions.length === 0 ? (
                <div className="sched-empty-state">
                  По выбранным фильтрам занятий пока нет. Нажмите «Назначить занятие», чтобы добавить лекцию или практику.
                </div>
              ) : (
                <>
                  {upcomingSessions.length > 0 && (
                    <div>
                      <div className="sched-section-label">
                        Текущие и предстоящие ({upcomingSessions.length})
                      </div>
                      <div className="sched-timeline-list">
                        {upcomingSessions.map((s) => renderSessionCard(s, false))}
                      </div>
                    </div>
                  )}
                  {pastSessions.length > 0 && (
                    <div>
                      <div className="sched-section-label">
                        Прошедшие ({pastSessions.length})
                      </div>
                      <div className="sched-timeline-list">
                        {pastSessions.map((s) => renderSessionCard(s, true))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </div>

      {/* Create / Edit Session Modal (unchanged business logic) */}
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.35fr_1fr_1fr]">
            <DatePicker
              label="Дата"
              value={form.date}
              onChange={(date) => setForm((curr) => ({ ...curr, date }))}
              align="left"
            />
            <TimePicker
              mode="start"
              label="Начало"
              value={form.startTime}
              onChange={(nextStart) =>
                setForm((curr) => ({
                  ...curr,
                  startTime: nextStart,
                  endTime: shiftEndTimePreservingDuration(
                    curr.startTime,
                    curr.endTime,
                    nextStart,
                  ),
                }))
              }
              align="left"
            />
            <TimePicker
              mode="end"
              label="Конец"
              labelHint={durationHint}
              value={form.endTime}
              startTime={form.startTime}
              onChange={(endTime) => setForm((curr) => ({ ...curr, endTime }))}
              align="right"
            />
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
