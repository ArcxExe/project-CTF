import { Eye, Pencil } from "lucide-react";
import type { GradebookRowDto } from "@/shared/api/services/gradebook";
import { Badge, type BadgeProps } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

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

export const formatCommaDecimal = (val: number | undefined | null, digits = 2): string => {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return "0,00";
  return num.toFixed(digits).replace(".", ",");
};

const GRADE_TONE: Record<number, NonNullable<BadgeProps["tone"]>> = {
  5: "success",
  4: "info",
  3: "warning",
  2: "danger",
};

export const GradeBadge = ({
  grade,
  isEligible,
  label = "Итоговая оценка",
}: {
  grade: number;
  isEligible: boolean;
  label?: string;
}) => {
  const tone = GRADE_TONE[grade] ?? "danger";
  return (
    <span
      title={
        isEligible
          ? `Допущен (8/8 ЛР). ${label}: ${grade}`
          : grade > 2
            ? `${label}: ${grade} (по экзамену)`
            : "Не зачтены все 8 обязательных ЛР — оценка 2 (недопуск)"
      }
    >
      <Badge tone={tone} className="min-w-[32px] justify-center font-bold tabular-nums">
        {grade}
      </Badge>
    </span>
  );
};

export interface GradebookMobileCardsProps {
  rows: GradebookRowDto[];
  editable: boolean;
  showToken?: boolean;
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
                  {row.status === "disqualified" && <Badge tone="danger">Дисквалифицирован</Badge>}
                  {isDirty && <Badge tone="warning">Не сохранено</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.groupName || "Без группы"}
                  {row.pairNumber != null ? ` · Пара ${row.pairNumber}` : ""} · Допуск ЛР:{" "}
                  <span className="tabular-nums">{row.acceptedLabsCount ?? 0}/8</span>{" "}
                  {row.isEligible
                    ? row.acceptedLabsCount >= 8
                      ? "✓"
                      : "✓ (вручную)"
                    : row.totalLab > 0 && row.acceptedLabsCount === 0
                      ? "✗ (зачёт не подтверждён)"
                      : "✗"}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <GradeBadge grade={row.grade} isEligible={row.isEligible} label="Итоговая оценка" />
                <span className="text-[11px] text-muted-foreground">Итоговая</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-sm border border-border bg-muted p-3">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  ЛР (сумма)
                </div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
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
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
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
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  {formatCommaDecimal(row.totalPoints)}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Успеваемость S
                </div>
                <div className="mt-0.5 text-sm font-semibold text-primary tabular-nums">
                  {formatCommaDecimal(row.sScore)}%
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
        );
      })
    )}
  </div>
);
