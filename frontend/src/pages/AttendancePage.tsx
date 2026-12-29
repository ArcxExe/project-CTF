import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCheck, Download, FileSpreadsheet, LayoutGrid, MessageSquareText, Table as TableIcon } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { AttendanceMobileSessionView } from "@/features/attendance/ui/AttendanceMobileSessionView";
import { AdminSchedulePanel } from "@/features/schedule/ui/AdminSchedulePanel";
import { attendanceApi } from "@/shared/api/services/attendance";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { cn } from "@/shared/lib/cn";
import {
  buildCycleRange,
  DEFAULT_ATTENDANCE_COUNT,
  type AttendanceStatus,
  type SessionType,
  type StudentAttendanceRow,
} from "@/shared/types/attendance";
import type { Group, Stream } from "@/shared/types/education";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import "./attendance.css";

type SheetMode = "LECTURES" | "PRACTICES" | "ALL";
type ViewMode = "session" | "table";

interface CycleColumn {
  sessionType: SessionType;
  cycle: number;
  title: string;
}

interface MenuState {
  studentId: string;
  row: StudentAttendanceRow;
  sessionType: SessionType;
  cycleNumber: number;
  x: number;
  y: number;
}

const STATUS_META: Record<AttendanceStatus, { short: string; label: string; tone: string }> = {
  PRESENT: { short: "П", label: "Присутствовал", tone: "present" },
  ABSENT: { short: "Н", label: "Пропуск", tone: "absent" },
  EXCUSED: { short: "У", label: "Уважительная причина", tone: "excused" },
  SELF_MARKED: { short: "О", label: "Отметился сам (ждёт подтверждения)", tone: "self-marked" },
};

/** Click cycle: пусто → П → Н → У → пусто. SELF_MARKED → П. */
const STATUS_CYCLE: (AttendanceStatus | null)[] = [null, "PRESENT", "ABSENT", "EXCUSED"];

const nextStatus = (current: AttendanceStatus | null): AttendanceStatus | null => {
  if (current === "SELF_MARKED") {
    return "PRESENT";
  }
  const index = STATUS_CYCLE.indexOf(current);
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length];
};

/** Bulk column "+" cycle: пусто/смешанно → П → Н → пусто. */
const getNextBulkStatus = (
  rows: StudentAttendanceRow[],
  sessionType: SessionType,
  cycleNumber: number,
): AttendanceStatus | null => {
  if (rows.length === 0) return "PRESENT";
  const statuses = rows.map((row) => {
    const map = sessionType === "LECTURE" ? row.lectures : row.practices;
    return map[String(cycleNumber)] ?? null;
  });
  if (statuses.every((status) => status === "PRESENT")) {
    return "ABSENT";
  }
  if (statuses.every((status) => status === "ABSENT")) {
    return null;
  }
  return "PRESENT";
};

const getBulkActionLabel = (
  status: AttendanceStatus | null,
  sessionType: SessionType,
  cycleNumber: number,
): string => {
  const session = `${sessionTitle(sessionType)} ${cycleNumber}`;
  if (status === "PRESENT") {
    return `Отметить всех присутствующими (П): ${session}`;
  }
  if (status === "ABSENT") {
    return `Отметить всех отсутствующими (Н): ${session}`;
  }
  return `Сбросить отметки группы (—): ${session}`;
};

const sessionTitle = (sessionType: SessionType) => (sessionType === "LECTURE" ? "Лекция" : "Практика");

const getIsMobileViewport = (): boolean => {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(max-width: 767px)").matches;
  }
  return window.innerWidth < 768;
};

const MENU_ESTIMATED_WIDTH = 216;
const MENU_ESTIMATED_HEIGHT = 240;

export const AdminAttendancePage = () => {
  const { push } = useToastStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: "sheet" | "schedule" =
    searchParams.get("tab") === "schedule" ? "schedule" : "sheet";

  const switchTab = (tab: "sheet" | "schedule") => {
    const next = new URLSearchParams(searchParams);
    if (tab === "schedule") {
      next.set("tab", "schedule");
    } else {
      next.delete("tab");
    }
    setSearchParams(next, { replace: true });
  };

  const [streams, setStreams] = useState<Stream[]>([]);
  const [streamId, setStreamId] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [mode, setMode] = useState<SheetMode>("LECTURES");
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    getIsMobileViewport() ? "session" : "table",
  );
  const userToggledViewRef = useRef(false);

  // Mobile session-by-session selector state
  const [mobileSessionType, setMobileSessionType] = useState<SessionType>("LECTURE");
  const [mobileCycle, setMobileCycle] = useState<number>(1);

  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingCell, setPendingCell] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<MenuState | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [commentModal, setCommentModal] = useState<{
    row: StudentAttendanceRow;
    sessionType: SessionType;
    cycleNumber: number;
    status: AttendanceStatus;
    comment: string;
  } | null>(null);

  useEffect(() => {
    const handleGlobalClick = () => setContextMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setContextMenu(null);
      }
    };
    window.addEventListener("click", handleGlobalClick);
    window.addEventListener("keydown", handleKeyDown);

    let mql: MediaQueryList | null = null;
    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (!userToggledViewRef.current) {
        setViewMode(event.matches ? "session" : "table");
      }
    };

    if (typeof window.matchMedia === "function") {
      mql = window.matchMedia("(max-width: 767px)");
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", handleMediaChange);
      }
    }

    return () => {
      window.removeEventListener("click", handleGlobalClick);
      window.removeEventListener("keydown", handleKeyDown);
      if (mql && typeof mql.removeEventListener === "function") {
        mql.removeEventListener("change", handleMediaChange);
      }
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    Promise.all([groupsApi.getAll(), streamsApi.getAll()])
      .then(([fetchedGroups, fetchedStreams]) => {
        setGroups(fetchedGroups);
        setStreams(fetchedStreams);
        setGroupId((current) => current || fetchedGroups[0]?.id || "");
      })
      .catch((error: unknown) => {
        push({
          title:
            error instanceof Error ? error.message : "Не удалось загрузить списки групп и потоков",
          variant: "error",
        });
      })
      .finally(() => setMetaLoaded(true));
  }, [push]);

  const filteredGroups = useMemo(() => {
    if (!streamId) return groups;
    return groups.filter((g) => g.streamId === streamId);
  }, [groups, streamId]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupId) ?? null,
    [groups, groupId],
  );

  const lecturesCount = useMemo(() => {
    if (selectedGroup?.lecturesCount && selectedGroup.lecturesCount > 0) {
      return selectedGroup.lecturesCount;
    }
    const maxInRows = rows.reduce((max, r) => Math.max(max, r.lecturesCount ?? 0), 0);
    return maxInRows > 0 ? maxInRows : DEFAULT_ATTENDANCE_COUNT;
  }, [selectedGroup, rows]);

  const practicesCount = useMemo(() => {
    if (selectedGroup?.practicesCount && selectedGroup.practicesCount > 0) {
      return selectedGroup.practicesCount;
    }
    const maxInRows = rows.reduce((max, r) => Math.max(max, r.practicesCount ?? 0), 0);
    return maxInRows > 0 ? maxInRows : DEFAULT_ATTENDANCE_COUNT;
  }, [selectedGroup, rows]);

  const totalCourseSessions = lecturesCount + practicesCount;

  const dynamicModes = useMemo<{ value: SheetMode; label: string }[]>(
    () => [
      { value: "LECTURES", label: `Лекции (1–${lecturesCount})` },
      { value: "PRACTICES", label: `Практики (1–${practicesCount})` },
      { value: "ALL", label: `Все (Лек 1..${lecturesCount} + Пр 1..${practicesCount})` },
    ],
    [lecturesCount, practicesCount],
  );

  const [lecturesInput, setLecturesInput] = useState(String(DEFAULT_ATTENDANCE_COUNT));
  const [practicesInput, setPracticesInput] = useState(String(DEFAULT_ATTENDANCE_COUNT));
  const [isSavingCounts, setIsSavingCounts] = useState(false);

  useEffect(() => {
    if (selectedGroup) {
      setLecturesInput(String(selectedGroup.lecturesCount ?? DEFAULT_ATTENDANCE_COUNT));
      setPracticesInput(String(selectedGroup.practicesCount ?? DEFAULT_ATTENDANCE_COUNT));
    }
  }, [selectedGroup]);

  const handleGroupUpdated = (updated: Group) => {
    setGroups((curr) => curr.map((g) => (g.id === updated.id ? updated : g)));
    void loadSheet();
  };

  const handleSaveGroupCounts = async () => {
    if (!selectedGroup) return;
    const nextLec = Number(lecturesInput);
    const nextPrac = Number(practicesInput);
    if (
      !Number.isInteger(nextLec) ||
      nextLec < 1 ||
      nextLec > 30 ||
      !Number.isInteger(nextPrac) ||
      nextPrac < 1 ||
      nextPrac > 30
    ) {
      push({ title: "Введите целые числа от 1 до 30", variant: "error" });
      return;
    }
    setIsSavingCounts(true);
    try {
      const updated = await groupsApi.updateAttendanceCounts(selectedGroup.id, {
        lecturesCount: nextLec,
        practicesCount: nextPrac,
      });
      handleGroupUpdated(updated);
      push({
        title: `Лимиты группы «${updated.name}» обновлены: ${updated.lecturesCount} лекций, ${updated.practicesCount} практик`,
        variant: "success",
      });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить количество пар",
        variant: "error",
      });
    } finally {
      setIsSavingCounts(false);
    }
  };

  const loadSheet = useCallback(async () => {
    setIsLoading(true);
    try {
      const sheet = await attendanceApi.getSheet(
        groupId || undefined,
        !groupId && streamId ? streamId : undefined,
      );
      setRows(sheet);
    } catch (error: unknown) {
      push({
        title:
          error instanceof Error ? error.message : "Не удалось загрузить ведомость посещаемости",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [groupId, streamId, push]);

  useEffect(() => {
    if (metaLoaded) {
      void loadSheet();
    }
  }, [metaLoaded, loadSheet]);

  const columns = useMemo<CycleColumn[]>(() => {
    const result: CycleColumn[] = [];
    if (mode !== "PRACTICES") {
      buildCycleRange(lecturesCount).forEach((cycle) =>
        result.push({ sessionType: "LECTURE", cycle, title: `Лек ${cycle}` }),
      );
    }
    if (mode !== "LECTURES") {
      buildCycleRange(practicesCount).forEach((cycle) =>
        result.push({ sessionType: "PRACTICE", cycle, title: `Пр ${cycle}` }),
      );
    }
    return result;
  }, [mode, lecturesCount, practicesCount]);

  const applyRowUpdate = (updated: StudentAttendanceRow) => {
    setRows((current) =>
      current.map((item) =>
        item.studentId === updated.studentId ? { ...updated, rowNumber: item.rowNumber } : item,
      ),
    );
  };

  const handleCellClick = async (
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
  ) => {
    const map = sessionType === "LECTURE" ? row.lectures : row.practices;
    const next = nextStatus(map[String(cycleNumber)] ?? null);
    const cellKey = `${row.studentId}:${sessionType}:${cycleNumber}`;

    setPendingCell(cellKey);
    try {
      const updated = await attendanceApi.updateCell({
        studentId: row.studentId,
        sessionType,
        cycleNumber,
        status: next,
      });
      applyRowUpdate(updated);
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить отметку",
        variant: "error",
      });
    } finally {
      setPendingCell(null);
    }
  };

  const handleDirectStatusSelect = async (
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
    status: AttendanceStatus | null,
  ) => {
    const cellKey = `${row.studentId}:${sessionType}:${cycleNumber}`;
    setPendingCell(cellKey);
    setContextMenu(null);
    try {
      const updated = await attendanceApi.updateCell({
        studentId: row.studentId,
        sessionType,
        cycleNumber,
        status,
      });
      applyRowUpdate(updated);
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить статус",
        variant: "error",
      });
    } finally {
      setPendingCell(null);
    }
  };

  const handleCellContextMenu = (
    event: React.MouseEvent,
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
  ) => {
    event.preventDefault();
    const clampedX =
      typeof window !== "undefined"
        ? Math.max(8, Math.min(event.clientX, window.innerWidth - MENU_ESTIMATED_WIDTH - 8))
        : event.clientX;
    const clampedY =
      typeof window !== "undefined"
        ? Math.max(8, Math.min(event.clientY, window.innerHeight - MENU_ESTIMATED_HEIGHT - 8))
        : event.clientY;
    setContextMenu({
      studentId: row.studentId,
      row,
      sessionType,
      cycleNumber,
      x: clampedX,
      y: clampedY,
    });
  };

  const handleCellSingleClick = (
    event: React.MouseEvent,
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
  ) => {
    if (event.detail > 1) {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      return;
    }
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }
    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null;
      void handleCellClick(row, sessionType, cycleNumber);
    }, 220);
  };

  const handleCommentEdit = (
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
  ) => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    const commentMap = sessionType === "LECTURE" ? row.lectureComments : row.practiceComments;
    const currentComment = commentMap?.[String(cycleNumber)] ?? "";

    const statusMap = sessionType === "LECTURE" ? row.lectures : row.practices;
    const currentStatus = statusMap[String(cycleNumber)] ?? null;

    setContextMenu(null);
    setCommentModal({
      row,
      sessionType,
      cycleNumber,
      status: currentStatus ?? "EXCUSED",
      comment: currentComment,
    });
  };

  const handleSaveCommentModal = async () => {
    if (!commentModal) return;
    const { row, sessionType, cycleNumber, status, comment } = commentModal;
    const cellKey = `${row.studentId}:${sessionType}:${cycleNumber}`;
    setPendingCell(cellKey);
    try {
      const updated = await attendanceApi.updateCell({
        studentId: row.studentId,
        sessionType,
        cycleNumber,
        status,
        comment,
      });
      applyRowUpdate(updated);
      setCommentModal(null);
      push({ title: "Примечание сохранено", variant: "success" });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить примечание",
        variant: "error",
      });
    } finally {
      setPendingCell(null);
    }
  };

  const handleBulkMark = async (
    sessionType: SessionType,
    cycleNumber: number,
    explicitStatus?: AttendanceStatus | null,
  ) => {
    if (!groupId) {
      push({ title: "Сначала выберите академическую группу", variant: "error" });
      return;
    }

    const targetStatus =
      explicitStatus === undefined
        ? getNextBulkStatus(rows, sessionType, cycleNumber)
        : explicitStatus;
    const cellKey = `bulk:${sessionType}:${cycleNumber}`;
    setPendingCell(cellKey);
    try {
      const sheet = await attendanceApi.bulkMark({
        groupId,
        sessionType,
        cycleNumber,
        defaultStatus: targetStatus,
      });
      setRows(sheet);
      const session = `${sessionTitle(sessionType)} ${cycleNumber}`;
      const toastTitle =
        targetStatus === "PRESENT"
          ? `${session}: группа отмечена присутствующими (П)`
          : targetStatus === "ABSENT"
            ? `${session}: группа отмечена отсутствующими (Н)`
            : `${session}: отметки группы сброшены (—)`;
      push({
        title: toastTitle,
        variant: "success",
      });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось выполнить массовую отметку",
        variant: "error",
      });
    } finally {
      setPendingCell(null);
    }
  };

  const handleConfirmSelfMarked = async (sessionType: SessionType, cycleNumber: number) => {
    if (!groupId) {
      push({ title: "Сначала выберите академическую группу", variant: "error" });
      return;
    }
    const cellKey = `confirm:${sessionType}:${cycleNumber}`;
    setPendingCell(cellKey);
    try {
      const sheet = await attendanceApi.confirmSelfMarked({
        groupId,
        sessionType,
        cycleNumber,
      });
      setRows(sheet);
      push({
        title: `${sessionTitle(sessionType)} ${cycleNumber}: отметки «О» подтверждены как «П»`,
        variant: "success",
      });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось подтвердить самоотметки",
        variant: "error",
      });
    } finally {
      setPendingCell(null);
    }
  };

  const handleExportCsv = async () => {
    try {
      await attendanceApi.exportCsv(
        groupId || undefined,
        !groupId && streamId ? streamId : undefined,
      );
      push({ title: "Журнал посещаемости выгружен в CSV", variant: "success" });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Ошибка экспорта CSV",
        variant: "error",
      });
    }
  };

  const handleExportXlsx = async () => {
    try {
      await attendanceApi.exportXlsx(
        groupId || undefined,
        !groupId && streamId ? streamId : undefined,
      );
      push({ title: "Журнал посещаемости выгружен в Excel (.xlsx)", variant: "success" });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Ошибка экспорта XLSX",
        variant: "error",
      });
    }
  };

  const switchViewMode = (nextView: ViewMode) => {
    userToggledViewRef.current = true;
    setContextMenu(null);
    setViewMode(nextView);
  };

  if (!metaLoaded || isLoading) {
    return <Loader label="Загружаем ведомость посещаемости..." />;
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Посещаемость и расписание"
        subtitle={`Ведомость посещений: ${lecturesCount} лекций и ${practicesCount} практических занятий. Посещаемость учитывается в аналитике и не изменяет рейтинговый балл (п. 3.4 регламента).`}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            {activeTab === "sheet" && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  onClick={() => void handleExportCsv()}
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Экспорт CSV</span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  className="w-full sm:w-auto"
                  onClick={() => void handleExportXlsx()}
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Экспорт Excel (.xlsx)</span>
                </Button>
              </>
            )}
          </div>
        }
      />

      <div
        className="inline-flex w-full gap-1 rounded-sm border border-border bg-muted p-1 sm:w-auto"
        role="tablist"
        aria-label="Разделы посещаемости"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sheet"}
          onClick={() => switchTab("sheet")}
          className={cn(
            "inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-sm px-4 text-sm font-semibold transition-colors sm:flex-none",
            activeTab === "sheet"
              ? "bg-surface text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <TableIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Журнал посещаемости</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "schedule"}
          onClick={() => switchTab("schedule")}
          className={cn(
            "inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-sm px-4 text-sm font-semibold transition-colors sm:flex-none",
            activeTab === "schedule"
              ? "bg-surface text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Расписание</span>
        </button>
      </div>

      {activeTab === "sheet" && (
        <Card className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end lg:justify-between">
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
              {streams.length > 0 && (
                <label className="ui-field min-w-0 lg:min-w-[210px]">
                  <span className="ui-field__label">Учебный поток</span>
                  <select
                    className="ui-input"
                    value={streamId}
                    onChange={(event) => {
                      setStreamId(event.target.value);
                      setGroupId("");
                    }}
                  >
                    <option value="">Все потоки</option>
                    {streams.map((stream) => (
                      <option key={stream.id} value={stream.id}>
                        {stream.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="ui-field min-w-0 lg:min-w-[230px]">
                <span className="ui-field__label">Академическая группа</span>
                <select
                  className="ui-input"
                  value={groupId}
                  onChange={(event) => setGroupId(event.target.value)}
                >
                  <option value="">Все студенты {streamId ? "потока" : ""}</option>
                  {filteredGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div
              className="inline-grid w-full grid-cols-2 gap-1 rounded-sm border border-border bg-muted p-1 sm:col-span-2 lg:w-auto"
              role="group"
              aria-label="Режим просмотра посещаемости"
            >
              <button
                type="button"
                aria-pressed={viewMode === "session"}
                onClick={() => switchViewMode("session")}
                className={cn(
                  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]",
                  viewMode === "session"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>По занятию</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => switchViewMode("table")}
                className={cn(
                  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]",
                  viewMode === "table"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TableIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Таблица</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-3 lg:flex-row lg:items-center lg:justify-between">
            {viewMode === "table" && (
              <div
                className="flex flex-wrap gap-1.5 rounded-sm border border-border bg-muted p-1"
                role="group"
                aria-label="Режим отображения колонок"
              >
                {dynamicModes.map((item) => {
                  const active = mode === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={active}
                      className={cn(
                        "min-h-[40px] flex-1 rounded-sm px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:text-sm md:min-h-[34px]",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                      )}
                      onClick={() => setMode(item.value)}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedGroup && (
              <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-muted/50 px-3 py-1.5">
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
                  onClick={() => void handleSaveGroupCounts()}
                >
                  {isSavingCounts ? "Сохраняем..." : "Сохранить"}
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground sm:text-sm">
              {(Object.keys(STATUS_META) as AttendanceStatus[]).map((status) => (
                <span key={status} className="inline-flex items-center gap-1.5">
                  <span
                    className={cn("attendance-chip", `attendance-chip--${STATUS_META[status].tone}`)}
                  >
                    {STATUS_META[status].short}
                  </span>
                  <span>{STATUS_META[status].label}</span>
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <span className="attendance-chip">—</span>
                <span>не отмечено</span>
              </span>
            </div>
          </div>
        </Card>
      )}

      {activeTab === "schedule" ? (
        <AdminSchedulePanel
          groups={groups}
          streams={streams}
          selectedGroupId={groupId}
          selectedStreamId={streamId}
          onStreamChange={(nextStreamId) => {
            setStreamId(nextStreamId);
            setGroupId("");
          }}
          onGroupChange={setGroupId}
          onGroupsUpdated={handleGroupUpdated}
        />
      ) : viewMode === "session" ? (
        <AttendanceMobileSessionView
          rows={rows}
          selectedGroupId={groupId}
          lecturesCount={lecturesCount}
          practicesCount={practicesCount}
          selectedSessionType={mobileSessionType}
          selectedCycle={mobileCycle}
          pendingCell={pendingCell}
          onSessionTypeChange={setMobileSessionType}
          onCycleChange={setMobileCycle}
          onSelectStatus={(row, sessionType, cycleNumber, status) =>
            void handleDirectStatusSelect(row, sessionType, cycleNumber, status)
          }
          onBulkMarkPresent={(sessionType, cycleNumber) =>
            void handleBulkMark(sessionType, cycleNumber, "PRESENT")
          }
          onConfirmSelfMarked={(sessionType, cycleNumber) =>
            void handleConfirmSelfMarked(sessionType, cycleNumber)
          }
          onOpenComment={handleCommentEdit}
        />
      ) : (
        <div className="attendance-table-wrap">
          <table className="attendance-table">
            <thead>
              <tr>
                <th>№ п/п</th>
                <th>Пара</th>
                <th className="attendance-name">ФИО студента</th>
                {columns.map((column) => {
                  const nextBulk = getNextBulkStatus(rows, column.sessionType, column.cycle);
                  const bulkLabel = getBulkActionLabel(nextBulk, column.sessionType, column.cycle);
                  const selfMarkedInColumn = rows.reduce((count, r) => {
                    const map = column.sessionType === "LECTURE" ? r.lectures : r.practices;
                    return count + (map[String(column.cycle)] === "SELF_MARKED" ? 1 : 0);
                  }, 0);
                  return (
                    <th
                      key={`${column.sessionType}-${column.cycle}`}
                      className={cn(
                        "attendance-cyc-col",
                        column.sessionType === "PRACTICE" && "attendance-cyc-col--practice",
                      )}
                    >
                      <span>{column.title}</span>
                      <button
                        type="button"
                        className="attendance-bulk-btn"
                        disabled={!groupId || pendingCell === `bulk:${column.sessionType}:${column.cycle}`}
                        onClick={() => void handleBulkMark(column.sessionType, column.cycle)}
                        title={bulkLabel}
                        aria-label={bulkLabel}
                      >
                        +
                      </button>
                      {selfMarkedInColumn > 0 && groupId && (
                        <button
                          type="button"
                          className="ml-1 inline-flex items-center gap-0.5 rounded border border-blue-500/40 bg-blue-500/15 px-1 py-0.5 text-[10px] font-bold text-blue-700 hover:bg-blue-500/25 dark:text-blue-400"
                          disabled={pendingCell === `confirm:${column.sessionType}:${column.cycle}`}
                          onClick={() => void handleConfirmSelfMarked(column.sessionType, column.cycle)}
                          title={`Подтвердить ${selfMarkedInColumn} самоотметок «О» как «П»`}
                          aria-label={`Подтвердить О в П: ${sessionTitle(column.sessionType)} ${column.cycle}`}
                        >
                          <CheckCheck className="h-3 w-3" aria-hidden="true" />
                          О→П ({selfMarkedInColumn})
                        </button>
                      )}
                    </th>
                  );
                })}
                <th className="attendance-summary-col">Лекции (из {lecturesCount})</th>
                <th className="attendance-summary-col">Практики (из {practicesCount})</th>
                <th className="attendance-summary-col">Уваж.</th>
                <th
                  className="attendance-summary-col"
                  title="Доля присутствий (П) от числа проведённых (отмеченных в журнале) занятий"
                >
                  Итого % (от отм.)
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length > 0 ? (
                rows.map((row) => {
                  const markedLectures = Object.values(row.lectures ?? {}).filter(
                    (s) => Boolean(s) && s !== "SELF_MARKED",
                  ).length;
                  const markedPractices = Object.values(row.practices ?? {}).filter(
                    (s) => Boolean(s) && s !== "SELF_MARKED",
                  ).length;
                  const conductedCount = markedLectures + markedPractices;
                  const attendedCount = row.lecturesPresentCount + row.practicesPresentCount;
                  const rowLecTotal = row.lecturesCount ?? lecturesCount;
                  const rowPracTotal = row.practicesCount ?? practicesCount;
                  const rowCourseTotal = rowLecTotal + rowPracTotal;
                  return (
                    <tr key={row.studentId}>
                      <td className="tabular-nums">{row.rowNumber}</td>
                      <td className="tabular-nums">{row.pairNumber ?? "—"}</td>
                      <td className="attendance-name font-medium text-foreground">{row.fullName}</td>
                      {columns.map((column) => {
                        const statusMap =
                          column.sessionType === "LECTURE" ? row.lectures : row.practices;
                        const status = statusMap[String(column.cycle)] ?? null;
                        const meta = status ? STATUS_META[status] : null;

                        const commentMap =
                          column.sessionType === "LECTURE"
                            ? row.lectureComments
                            : row.practiceComments;
                        const comment = commentMap?.[String(column.cycle)];
                        const hasComment = Boolean(comment);

                        const cellKey = `${row.studentId}:${column.sessionType}:${column.cycle}`;
                        return (
                          <td key={`${column.sessionType}-${column.cycle}`}>
                            <button
                              type="button"
                              className={cn(
                                "attendance-cell",
                                meta && `attendance-cell--${meta.tone}`,
                                hasComment && "attendance-cell--has-comment",
                              )}
                              disabled={pendingCell === cellKey}
                              onClick={(event) =>
                                handleCellSingleClick(event, row, column.sessionType, column.cycle)
                              }
                              onContextMenu={(event) =>
                                handleCellContextMenu(event, row, column.sessionType, column.cycle)
                              }
                              onDoubleClick={() =>
                                handleCommentEdit(row, column.sessionType, column.cycle)
                              }
                              aria-label={`${sessionTitle(column.sessionType)} ${column.cycle} — ${row.fullName}: ${meta ? meta.label : "не отмечено"}`}
                              title={`${sessionTitle(column.sessionType)} ${column.cycle}: ${
                                meta ? meta.label : "не отмечено"
                              }${comment ? ` [Примечание: ${comment}]` : ""}. Клик — сменить статус, ПКМ — быстрое меню, двойной клик — примечание.`}
                            >
                              {meta ? meta.short : "—"}
                            </button>
                          </td>
                        );
                      })}
                      <td className="attendance-summary">{row.lecturesPresentCount} / {rowLecTotal}</td>
                      <td className="attendance-summary">{row.practicesPresentCount} / {rowPracTotal}</td>
                      <td className="attendance-summary">{row.excusedCount}</td>
                      <td
                        className="attendance-summary attendance-summary--percent"
                        title={`Присутствовал на ${attendedCount} из ${conductedCount} отмеченных занятий (всего по плану курса: ${rowCourseTotal || totalCourseSessions})`}
                      >
                        <div>{(row.attendancePercent ?? 0).toFixed(1)}%</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {attendedCount}/{conductedCount} отм.
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    className="px-3 py-8 text-center text-sm text-muted-foreground"
                    colSpan={columns.length + 7}
                  >
                    {groupId ? "В выбранной группе нет студентов" : "Нет студентов для отображения"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {contextMenu && (
        <div
          className="attendance-mini-menu"
          role="menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="attendance-mini-menu__item"
            onClick={() =>
              void handleDirectStatusSelect(
                contextMenu.row,
                contextMenu.sessionType,
                contextMenu.cycleNumber,
                null,
              )
            }
          >
            <span className="attendance-chip">—</span>
            <span>Очистить</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="attendance-mini-menu__item"
            onClick={() =>
              void handleDirectStatusSelect(
                contextMenu.row,
                contextMenu.sessionType,
                contextMenu.cycleNumber,
                "PRESENT",
              )
            }
          >
            <span className="attendance-chip attendance-chip--present">П</span>
            <span>Присутствовал</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="attendance-mini-menu__item"
            onClick={() =>
              void handleDirectStatusSelect(
                contextMenu.row,
                contextMenu.sessionType,
                contextMenu.cycleNumber,
                "ABSENT",
              )
            }
          >
            <span className="attendance-chip attendance-chip--absent">Н</span>
            <span>Пропуск</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="attendance-mini-menu__item"
            onClick={() =>
              void handleDirectStatusSelect(
                contextMenu.row,
                contextMenu.sessionType,
                contextMenu.cycleNumber,
                "EXCUSED",
              )
            }
          >
            <span className="attendance-chip attendance-chip--excused">У</span>
            <span>Уважительная причина</span>
          </button>
          <hr className="attendance-mini-menu__divider" />
          <button
            type="button"
            role="menuitem"
            className="attendance-mini-menu__item"
            onClick={() =>
              handleCommentEdit(
                contextMenu.row,
                contextMenu.sessionType,
                contextMenu.cycleNumber,
              )
            }
          >
            <MessageSquareText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Примечание / справка...</span>
          </button>
        </div>
      )}

      <Modal
        open={Boolean(commentModal)}
        title={
          commentModal
            ? `Примечание: ${sessionTitle(commentModal.sessionType)} ${commentModal.cycleNumber} — ${commentModal.row.fullName}`
            : "Примечание к посещению"
        }
        onClose={() => setCommentModal(null)}
      >
        {commentModal && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveCommentModal();
            }}
          >
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Статус отметки</span>
              <select
                className="ui-input"
                value={commentModal.status}
                onChange={(e) =>
                  setCommentModal((curr) =>
                    curr ? { ...curr, status: e.target.value as AttendanceStatus } : null,
                  )
                }
              >
                <option value="PRESENT">П — Присутствовал</option>
                <option value="ABSENT">Н — Пропуск</option>
                <option value="EXCUSED">У — Уважительная причина</option>
              </select>
            </label>

            <Input
              label="Примечание / номер справки (пустое поле очистит комментарий)"
              placeholder="Например: Справка №124 от 15.11.2026"
              value={commentModal.comment}
              onChange={(e) =>
                setCommentModal((curr) => (curr ? { ...curr, comment: e.target.value } : null))
              }
            />

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => setCommentModal(null)}
              >
                Отмена
              </Button>
              <Button type="submit" className="w-full sm:w-auto">
                Сохранить примечание
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {activeTab === "sheet" && (
        <Card>
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {viewMode === "table" ? (
              <>
                Одиночный клик по ячейке циклически меняет статус: пусто →{" "}
                <strong className="text-foreground">П</strong> (присутствовал) →{" "}
                <strong className="text-foreground">Н</strong> (пропуск) →{" "}
                <strong className="text-foreground">У</strong> (уважительная причина) → пусто.
                Правый клик (ПКМ) открывает быстрое меню выбора статуса и вызова редактора
                примечания. Двойной клик открывает окно редактирования примечания (например, номера
                справки) без сброса статуса.{" "}
              </>
            ) : (
              <>
                В режиме «По занятию» выберите тип и номер занятия, затем отмечайте присутствие
                кнопками <strong className="text-foreground">П</strong> /{" "}
                <strong className="text-foreground">Н</strong> /{" "}
                <strong className="text-foreground">У</strong> или добавляйте примечание.{" "}
              </>
            )}
            Процент посещаемости рассчитывается как доля присутствий от числа проведённых (отмеченных)
            занятий.
          </p>
        </Card>
      )}
    </div>
  );
};
