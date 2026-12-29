import { Eye, Pencil } from "lucide-react";
import type { GradebookRowDto } from "@/shared/api/services/gradebook";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import "./gradebook.css";

export const LAB_MAX_SCORES: Record<number, { total: number; raw: number; defense: number }> = {
  1: { total: 10, raw: 8, defense: 2 },
  2: { total: 12, raw: 10, defense: 2 },
  3: { total: 12, raw: 10, defense: 2 },
  4: { total: 15, raw: 12, defense: 3 },
  5: { total: 24, raw: 20, defense: 4 },
  6: { total: 28, raw: 24, defense: 4 },
  7: { total: 20, raw: 16, defense: 4 },
  8: { total: 22, raw: 18, defense: 4 },
};

export const getDefaultLabSpec = (
  labNumber: number,
): { total: number; raw: number; defense: number } =>
  LAB_MAX_SCORES[labNumber] ?? { total: 12, raw: 10, defense: 2 };

export const resolveRowLabsCount = (row: GradebookRowDto): number => {
  if (row.labsCount && row.labsCount > 0) return row.labsCount;
  const keyCount = Object.keys(row.labs ?? {}).length;
  return keyCount > 8 ? keyCount : 8;
};

export const resolveRowKtCount = (row: GradebookRowDto): number => {
  if (row.ktCount && row.ktCount > 0) return row.ktCount;
  return 4;
};

export const resolveRowMaxLabScore = (row: GradebookRowDto): number => {
  if (row.maxLabScore && row.maxLabScore > 0) return row.maxLabScore;
  return 143;
};

export const resolveRowLabSpec = (
  row: GradebookRowDto,
  labNumber: number,
): { total: number; raw: number; defense: number } => {
  const cell = row.labs?.[labNumber];
  const fallback = getDefaultLabSpec(labNumber);
  if (!cell) return fallback;
  const raw = cell.maxRawScore > 0 ? cell.maxRawScore : fallback.raw;
  const defense = cell.maxDefenseScore > 0 ? cell.maxDefenseScore : fallback.defense;
  const total = cell.maxScore > 0 ? cell.maxScore : raw + defense;
  return { total, raw, defense };
};

export const resolveRowKtScore = (row: GradebookRowDto, slot: number): number => {
  if (row.ktScores && row.ktScores[slot] != null) return row.ktScores[slot];
  if (slot === 1) return row.kt1 ?? 0;
  if (slot === 2) return row.kt2 ?? 0;
  if (slot === 3) return row.kt3 ?? 0;
  if (slot === 4) return row.kt4 ?? 0;
  return 0;
};

export const resolveRowMaxKtScore = (row: GradebookRowDto, slot: number): number => {
  if (row.maxKtScores && row.maxKtScores[slot] != null && row.maxKtScores[slot] > 0) {
    return row.maxKtScores[slot];
  }
  if (slot === 1 && row.maxKt1 != null && row.maxKt1 > 0) return row.maxKt1;
  if (slot === 2 && row.maxKt2 != null && row.maxKt2 > 0) return row.maxKt2;
  if (slot === 3 && row.maxKt3 != null && row.maxKt3 > 0) return row.maxKt3;
  if (slot === 4 && row.maxKt4 != null && row.maxKt4 > 0) return row.maxKt4;
  return 25;
};

export const formatCommaDecimal = (val: number | undefined | null, digits = 2): string => {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return "0,00";
  return num.toFixed(digits).replace(".", ",");
};

export const formatCompactDecimal = (val: number | undefined | null): string => {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return "0";
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(2).replace(/0$/, "").replace(".", ",");
};

export const formatRangeDecimal = (values: number[]): string => {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return "0,00";
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  if (Math.abs(max - min) < 0.005) {
    return formatCommaDecimal(min);
  }
  return `${formatCommaDecimal(min)}–${formatCommaDecimal(max)}`;
};

export const AdmissionBadge = ({
  row,
  labsCount,
}: {
  row: GradebookRowDto;
  labsCount: number;
}) => {
  const accepted = row.acceptedLabsCount ?? 0;
  if (row.isEligible) {
    return (
      <span className="gb-admit-pill gb-admit-pill--ok tabular-nums">
        Допуск {accepted}/{labsCount} ✓{accepted < labsCount ? " (вручную)" : ""}
      </span>
    );
  }
  if (accepted > 0) {
    return (
      <span className="gb-admit-pill gb-admit-pill--part tabular-nums">
        ЛР {accepted}/{labsCount}
      </span>
    );
  }
  return (
    <span
      className="gb-admit-pill gb-admit-pill--no tabular-nums"
      title={row.totalLab > 0 ? "Зачёт по ЛР не подтверждён" : undefined}
    >
      ЛР 0/{labsCount}
    </span>
  );
};

export const PerfProgressBar = ({ value }: { value: number }) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const color =
    clamped >= 68
      ? "var(--gb-green)"
      : clamped >= 50
        ? "var(--gb-amber)"
        : "var(--gb-red)";
  return (
    <div className="gb-perf-bar" aria-hidden="true">
      <div
        className="gb-perf-fill"
        style={{ width: `${clamped}%`, backgroundColor: color }}
      />
    </div>
  );
};

export const GradeBadge = ({
  grade,
  isEligible,
  label = "Итоговая оценка",
  labsCount = 8,
}: {
  grade: number;
  isEligible: boolean;
  label?: string;
  labsCount?: number;
}) => {
  const gradeClass = grade >= 5 ? "g-5" : grade === 4 ? "g-4" : grade === 3 ? "g-3" : "g-2";
  return (
    <span
      className={cn("gb-grade-badge", gradeClass)}
      title={
        isEligible
          ? `Допущен (${labsCount}/${labsCount} ЛР). ${label}: ${grade}`
          : grade > 2
            ? `${label}: ${grade} (по экзамену)`
            : `Не зачтены все ${labsCount} обязательных ЛР — оценка 2 (недопуск)`
      }
    >
      {grade}
    </span>
  );
};

export interface GradebookMobileCardsProps {
  rows: GradebookRowDto[];
  editable: boolean;
  showToken?: boolean;
  showCurriculumMeta?: boolean;
  isCurrentStudent?: (row: GradebookRowDto) => boolean;
  dirtyRows: Record<string, boolean>;
  hasActiveFilters: boolean;
  hasGroupOrStreamFilter: boolean;
  onResetFilters: () => void;
  onOpenDetail: (row: GradebookRowDto) => void;
}

export const GradebookMobileCards = ({
  rows,
  editable,
  showToken = true,
  showCurriculumMeta = false,
  isCurrentStudent,
  dirtyRows,
  hasActiveFilters,
  hasGroupOrStreamFilter,
  onResetFilters,
  onOpenDetail,
}: GradebookMobileCardsProps) => (
  <div data-testid="gradebook-mobile-cards" className="min-w-0 space-y-3">
    {rows.length === 0 ? (
      <Card>
        <div className="flex flex-col items-center gap-3 py-4 text-center text-sm text-muted-foreground">
          {hasActiveFilters ? (
            <>
              <span>
                {editable
                  ? "По вашему запросу совпадений не найдено. Измените строку поиска или очистите фильтры."
                  : "По вашему запросу совпадений не найдено. Измените строку поиска."}
              </span>
              <Button variant="secondary" onClick={onResetFilters}>
                {editable || hasGroupOrStreamFilter ? "Очистить поиск и фильтры" : "Очистить поиск"}
              </Button>
            </>
          ) : editable ? (
            <span>
              Нет студентов для отображения. Импортируйте список студентов или выберите другую
              группу.
            </span>
          ) : (
            <span>
              В ведомости пока нет записей для отображения. Нажмите «Обновить», чтобы перезагрузить
              данные.
            </span>
          )}
        </div>
      </Card>
    ) : (
      rows.map((row) => {
        const isDirty = Boolean(dirtyRows[row.studentId]);
        const isCurrent = Boolean(isCurrentStudent?.(row));
        const rowLabsCount = resolveRowLabsCount(row);
        const rowKtCount = resolveRowKtCount(row);
        return (
          <div key={row.studentId} data-current-student={isCurrent ? "true" : undefined}>
          <Card
            className={cn(
              "space-y-3",
              isCurrent && "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/30",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    #{row.rowNumber}
                  </span>
                  <h3
                    className={cn(
                      "break-words text-sm font-semibold sm:text-base",
                      isCurrent ? "text-primary" : "text-foreground",
                    )}
                  >
                    {row.fullName}
                  </h3>
                  {isCurrent && <Badge tone="info">Вы</Badge>}
                  {row.status === "disqualified" && <Badge tone="danger">Дисквалифицирован</Badge>}
                  {isDirty && <Badge tone="warning">Не сохранено</Badge>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{row.groupName || "Без группы"}</span>
                  {showCurriculumMeta && (
                    <span>· {rowLabsCount} ЛР · {rowKtCount} КТ</span>
                  )}
                  {row.pairNumber != null && <span>· Пара {row.pairNumber}</span>}
                  <span>·</span>
                  <AdmissionBadge row={row} labsCount={rowLabsCount} />
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <GradeBadge
                  grade={row.grade}
                  isEligible={row.isEligible}
                  labsCount={rowLabsCount}
                  label="Итоговая оценка"
                />
                <span className="text-[11px] text-muted-foreground">Итоговая</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-sm border border-border bg-muted p-3">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  ЛР (сумма)
                </div>
                <div
                  className={cn(
                    "mt-0.5 text-sm font-semibold text-foreground tabular-nums",
                    row.totalLab === 0 && "gb-is-zero",
                  )}
                >
                  {formatCommaDecimal(row.totalLab)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    ({formatCommaDecimal(row.lPercent)}%)
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  КТ (сумма)
                </div>
                <div
                  className={cn(
                    "mt-0.5 text-sm font-semibold text-foreground tabular-nums",
                    row.totalKt === 0 && "gb-is-zero",
                  )}
                >
                  {formatCommaDecimal(row.totalKt)}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    ({formatCommaDecimal(row.kPercent)}%)
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Итог баллов
                </div>
                <div
                  className={cn(
                    "mt-0.5 text-sm font-semibold text-foreground tabular-nums",
                    row.totalPoints === 0 && "gb-is-zero",
                  )}
                >
                  {formatCommaDecimal(row.totalPoints)}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Успеваемость S
                </div>
                <div className="mt-0.5 flex flex-col gap-1">
                  <span
                    className={cn(
                      "text-sm font-semibold text-primary tabular-nums",
                      row.sScore === 0 && "gb-is-zero",
                    )}
                  >
                    {formatCommaDecimal(row.sScore)}%
                  </span>
                  <PerfProgressBar value={row.sScore} />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>
                CTF: {formatCommaDecimal(row.ctfCoeff)} ({row.ctfScore ?? 0} б.)
              </span>
              <span>Накопительная: {row.cumulativeGrade ?? row.grade}</span>
              <span>Экзамен: {row.examScore != null ? row.examScore : "—"}</span>
              {showToken && (
                <span className="break-all">
                  Токен: {row.token ? <code className="font-mono text-foreground">{row.token}</code> : "—"}
                </span>
              )}
            </div>

            <Button
              type="button"
              variant={isDirty ? "primary" : "secondary"}
              className="w-full"
              aria-label={editable ? `Редактировать — ${row.fullName}` : `Подробнее — ${row.fullName}`}
              onClick={() => onOpenDetail(row)}
            >
              {editable ? (
                <>
                  <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isDirty ? "Редактировать баллы*" : "Подробнее / редактировать"}</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Подробнее</span>
                </>
              )}
            </Button>
          </Card>
          </div>
        );
      })
    )}
  </div>
);
