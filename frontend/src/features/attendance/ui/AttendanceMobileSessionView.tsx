import { CheckCheck, MessageSquareText } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import {
  ATTENDANCE_CYCLES,
  type AttendanceStatus,
  type SessionType,
  type StudentAttendanceRow,
} from "@/shared/types/attendance";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

export interface AttendanceMobileSessionViewProps {
  rows: StudentAttendanceRow[];
  selectedGroupId: string;
  selectedSessionType: SessionType;
  selectedCycle: number;
  pendingCell: string | null;
  onSessionTypeChange: (sessionType: SessionType) => void;
  onCycleChange: (cycle: number) => void;
  onSelectStatus: (
    row: StudentAttendanceRow,
    sessionType: SessionType,
    cycleNumber: number,
    status: AttendanceStatus | null,
  ) => void;
  onBulkMarkPresent: (sessionType: SessionType, cycleNumber: number) => void;
  onOpenComment: (row: StudentAttendanceRow, sessionType: SessionType, cycleNumber: number) => void;
}

const SESSION_OPTIONS: { value: SessionType; label: string }[] = [
  { value: "LECTURE", label: "Лекция" },
  { value: "PRACTICE", label: "Практика" },
];

export const AttendanceMobileSessionView = ({
  rows,
  selectedGroupId,
  selectedSessionType,
  selectedCycle,
  pendingCell,
  onSessionTypeChange,
  onCycleChange,
  onSelectStatus,
  onBulkMarkPresent,
  onOpenComment,
}: AttendanceMobileSessionViewProps) => {
  const bulkKey = `bulk:${selectedSessionType}:${selectedCycle}`;
  const isBulkPending = pendingCell === bulkKey;

  const sessionStats = rows.reduce(
    (acc, row) => {
      const map = selectedSessionType === "LECTURE" ? row.lectures : row.practices;
      const status = map[String(selectedCycle)] ?? null;
      if (status) acc.marked += 1;
      if (status === "PRESENT") acc.present += 1;
      return acc;
    },
    { marked: 0, present: 0 },
  );

  return (
    <div data-testid="attendance-mobile-session" className="min-w-0 space-y-4">
      <Card className="space-y-4">
        <div className="space-y-2">
          <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Тип занятия
          </span>
          <div
            className="grid grid-cols-2 gap-1.5 rounded-sm border border-border bg-muted p-1"
            role="group"
            aria-label="Выбор типа занятия"
          >
            {SESSION_OPTIONS.map((option) => {
              const active = selectedSessionType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSessionTypeChange(option.value)}
                  className={cn(
                    "min-h-[40px] rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Номер занятия (1–8)
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              Отмечено: {sessionStats.marked} / {rows.length} · П: {sessionStats.present}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8" role="group" aria-label="Номер занятия">
            {ATTENDANCE_CYCLES.map((cycle) => {
              const active = selectedCycle === cycle;
              return (
                <button
                  key={cycle}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Занятие ${cycle}`}
                  onClick={() => onCycleChange(cycle)}
                  className={cn(
                    "min-h-[40px] rounded-sm border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-foreground hover:bg-surface-hover",
                  )}
                >
                  {cycle}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            disabled={!selectedGroupId || isBulkPending}
            onClick={() => onBulkMarkPresent(selectedSessionType, selectedCycle)}
          >
            <CheckCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isBulkPending ? "Отмечаем..." : "Отметить всех П"}</span>
          </Button>
          {!selectedGroupId && (
            <span className="text-xs text-muted-foreground">
              Выберите академическую группу выше для массовой отметки
            </span>
          )}
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <p className="py-4 text-center text-sm text-muted-foreground">
            {selectedGroupId ? "В выбранной группе нет студентов" : "Нет студентов для отображения"}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const statusMap = selectedSessionType === "LECTURE" ? row.lectures : row.practices;
            const currentStatus = statusMap[String(selectedCycle)] ?? null;
            const commentMap =
              selectedSessionType === "LECTURE" ? row.lectureComments : row.practiceComments;
            const comment = commentMap?.[String(selectedCycle)] ?? "";
            const hasComment = Boolean(comment);
            const cellKey = `${row.studentId}:${selectedSessionType}:${selectedCycle}`;
            const isPending = pendingCell === cellKey;

            return (
              <Card key={row.studentId} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        #{row.rowNumber}
                      </span>
                      <h3 className="break-words text-sm font-semibold text-foreground sm:text-base">
                        {row.fullName}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                      {row.pairNumber != null ? `Пара ${row.pairNumber} · ` : ""}
                      Лек: {row.lecturesPresentCount}/8 · Пр: {row.practicesPresentCount}/8 · Уваж:{" "}
                      {row.excusedCount}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone="info" className="tabular-nums">
                      {(row.attendancePercent ?? 0).toFixed(1)}%
                    </Badge>
                    <button
                      type="button"
                      aria-label={`Примечание — ${row.fullName}`}
                      title={hasComment ? `Примечание: ${comment}` : "Добавить примечание"}
                      disabled={isPending}
                      onClick={() => onOpenComment(row, selectedSessionType, selectedCycle)}
                      className={cn(
                        "relative inline-flex h-10 w-10 items-center justify-center rounded-sm border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                        hasComment
                          ? "border-primary bg-blue-500/[0.12] text-primary"
                          : "border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                      )}
                    >
                      <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {hasComment && (
                  <div className="rounded-sm border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Примечание:</span> {comment}
                  </div>
                )}

                <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(88px,auto)] gap-2">
                  <button
                    type="button"
                    aria-label={`Присутствовал — ${row.fullName}`}
                    aria-pressed={currentStatus === "PRESENT"}
                    disabled={isPending}
                    onClick={() =>
                      onSelectStatus(row, selectedSessionType, selectedCycle, "PRESENT")
                    }
                    className={cn(
                      "min-h-[44px] rounded-sm border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      currentStatus === "PRESENT"
                        ? "border-emerald-500/50 bg-emerald-500/[0.16] text-success"
                        : "border-border bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    П
                  </button>
                  <button
                    type="button"
                    aria-label={`Пропуск — ${row.fullName}`}
                    aria-pressed={currentStatus === "ABSENT"}
                    disabled={isPending}
                    onClick={() =>
                      onSelectStatus(row, selectedSessionType, selectedCycle, "ABSENT")
                    }
                    className={cn(
                      "min-h-[44px] rounded-sm border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      currentStatus === "ABSENT"
                        ? "border-red-500/50 bg-red-500/[0.15] text-danger"
                        : "border-border bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    Н
                  </button>
                  <button
                    type="button"
                    aria-label={`Уважительная причина — ${row.fullName}`}
                    aria-pressed={currentStatus === "EXCUSED"}
                    disabled={isPending}
                    onClick={() =>
                      onSelectStatus(row, selectedSessionType, selectedCycle, "EXCUSED")
                    }
                    className={cn(
                      "min-h-[44px] rounded-sm border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      currentStatus === "EXCUSED"
                        ? "border-amber-500/50 bg-amber-500/[0.18] text-warning"
                        : "border-border bg-surface text-foreground hover:bg-surface-hover",
                    )}
                  >
                    У
                  </button>
                  <button
                    type="button"
                    aria-label={`Очистить — ${row.fullName}`}
                    aria-pressed={currentStatus === null}
                    disabled={isPending}
                    onClick={() => onSelectStatus(row, selectedSessionType, selectedCycle, null)}
                    className={cn(
                      "min-h-[44px] rounded-sm border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                      currentStatus === null
                        ? "border-primary bg-muted text-foreground"
                        : "border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    Очистить
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
