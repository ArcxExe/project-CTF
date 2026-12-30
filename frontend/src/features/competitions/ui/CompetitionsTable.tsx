import { Copy, Eye, FileText, Pencil, Trash2 } from "lucide-react";
import {
  extractPlainTextPreview,
  formatAudienceScopeLabel,
  formatCompactAudienceScope,
  formatCompactPeriod,
  getCompetitionStatusMeta,
  getCompetitionWindowMeta,
} from "@/features/competitions/lib/competitionDisplay";
import { cn } from "@/shared/lib/cn";
import { getCompetitionTasksCount } from "@/shared/lib/competitionFilters";
import type { Competition } from "@/shared/types/competition";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Card } from "@/shared/ui/Card/Card";

export interface CompetitionsTableProps {
  items: Competition[];
  onOpenDescription: (competition: Competition) => void;
  onPreview: (competition: Competition) => void;
  onEdit: (competition: Competition) => void;
  onClone: (competition: Competition) => void;
  onDelete: (competition: Competition) => void;
}

export const CompetitionsTable = ({
  items,
  onOpenDescription,
  onPreview,
  onEdit,
  onClone,
  onDelete,
}: CompetitionsTableProps) => (
  <Card className="overflow-hidden p-0 sm:p-0">
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left text-sm">
        <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Соревнование</th>
            <th className="px-3 py-2.5 font-medium">Статус</th>
            <th className="px-3 py-2.5 font-medium">Период</th>
            <th className="px-3 py-2.5 font-medium">Доступ</th>
            <th className="px-3 py-2.5 font-medium">Заданий</th>
            <th className="px-3 py-2.5 font-medium">Параметры</th>
            <th className="px-4 py-2.5 text-right font-medium">Действия</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((competition) => {
            const statusMeta = getCompetitionStatusMeta(competition.status);
            const windowMeta = getCompetitionWindowMeta(competition);
            const period = formatCompactPeriod(competition.startsAt, competition.endsAt);
            const compactScope = formatCompactAudienceScope(competition);
            const fullScope = formatAudienceScopeLabel(competition);
            const tasksCount = getCompetitionTasksCount(competition);
            const previewText = extractPlainTextPreview(competition.description);
            const hiddenCount = competition.hiddenStudentIds?.length || 0;

            return (
              <tr
                key={competition.id}
                className="transition-colors hover:bg-surface-hover/60"
              >
                <td className="max-w-[300px] px-4 py-3 align-top">
                  <div className="flex items-start gap-2">
                    <span
                      className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", statusMeta.dotClass)}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground break-words">
                          {competition.title}
                        </span>
                        {competition.testMode && (
                          <Badge tone="warning" className="min-h-[20px] px-1.5 py-0 text-[10px]">
                            Тестовое CTF
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDescription(competition)}
                        title="Открыть полное описание"
                        className="mt-0.5 block w-full text-left text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                      >
                        <span className={cn("line-clamp-1", !previewText && "italic opacity-75")}>
                          {previewText || "Описание не указано"}
                        </span>
                      </button>
                    </div>
                  </div>
                </td>

                <td className="whitespace-nowrap px-3 py-3 align-top">
                  <div className="flex flex-col items-start gap-1">
                    <Badge tone={statusMeta.badgeTone} className="min-h-[22px] px-2 py-0 text-[11px]">
                      {statusMeta.label}
                    </Badge>
                    <Badge
                      tone={windowMeta.tone}
                      title={windowMeta.fullLabel}
                      className="min-h-[22px] px-2 py-0 text-[11px]"
                    >
                      {windowMeta.label}
                    </Badge>
                  </div>
                </td>

                <td className="whitespace-nowrap px-3 py-3 align-top">
                  <span className="text-xs text-foreground tabular-nums" title={period.title}>
                    {period.label}
                  </span>
                </td>

                <td className="px-3 py-3 align-top">
                  <span
                    className="block max-w-[160px] truncate text-xs text-foreground"
                    title={fullScope}
                  >
                    {compactScope}
                  </span>
                </td>

                <td className="whitespace-nowrap px-3 py-3 align-top">
                  <span className="text-xs font-medium text-foreground tabular-nums">
                    {tasksCount} CTF
                  </span>
                </td>

                <td className="px-3 py-3 align-top">
                  <div className="flex flex-wrap gap-1">
                    <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground">
                      {competition.leaderboardHidden ? "Лидерборд: скрыт" : "Лидерборд"}
                    </span>
                    {competition.sumTestPoints && (
                      <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground">
                        Тесты: +баллы
                      </span>
                    )}
                    {hiddenCount > 0 && (
                      <span className="inline-flex items-center rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
                        Скрытых: {hiddenCount}
                      </span>
                    )}
                  </div>
                </td>

                <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                  <div className="inline-flex items-center justify-end gap-0.5">
                    <button
                      type="button"
                      aria-label="Описание"
                      title="Описание"
                      onClick={() => onOpenDescription(competition)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Глазами студента"
                      title="Глазами студента"
                      onClick={() => onPreview(competition)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Редактировать"
                      title="Редактировать"
                      onClick={() => onEdit(competition)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-primary/90 transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Дублировать"
                      title="Дублировать"
                      onClick={() => onClone(competition)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Удалить"
                      title="Удалить"
                      onClick={() => onDelete(competition)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger focus-visible:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </Card>
);
