import {
  BarChart3,
  Calendar,
  CheckSquare,
  Copy,
  Eye,
  FileText,
  Flag,
  Pencil,
  Trash2,
  Users,
} from "lucide-react";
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

export interface CompetitionCardProps {
  competition: Competition;
  onOpenDescription: (competition: Competition) => void;
  onPreview: (competition: Competition) => void;
  onEdit: (competition: Competition) => void;
  onClone: (competition: Competition) => void;
  onDelete: (competition: Competition) => void;
}

export const CompetitionCard = ({
  competition,
  onOpenDescription,
  onPreview,
  onEdit,
  onClone,
  onDelete,
}: CompetitionCardProps) => {
  const statusMeta = getCompetitionStatusMeta(competition.status);
  const windowMeta = getCompetitionWindowMeta(competition);
  const period = formatCompactPeriod(competition.startsAt, competition.endsAt);
  const compactScope = formatCompactAudienceScope(competition);
  const fullScope = formatAudienceScopeLabel(competition);
  const tasksCount = getCompetitionTasksCount(competition);
  const previewText = extractPlainTextPreview(competition.description);
  const hiddenCount = competition.hiddenStudentIds?.length || 0;

  return (
    <section className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-md border border-border bg-surface shadow-soft transition-colors hover:border-border/80">
      <div className={cn("h-[3px] w-full shrink-0", statusMeta.topBarClass)} aria-hidden="true" />

      <div className="flex flex-1 flex-col justify-between gap-3.5 p-4">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <h3 className="min-w-0 break-words text-base font-semibold leading-snug text-foreground">
              {competition.title}
            </h3>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {competition.testMode && <Badge tone="warning">Тестовое CTF</Badge>}
              <Badge tone={statusMeta.badgeTone}>{statusMeta.label}</Badge>
              <Badge tone={windowMeta.tone} title={windowMeta.fullLabel}>
                {windowMeta.label}
              </Badge>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenDescription(competition)}
            title="Открыть полное описание"
            className="block w-full rounded-sm text-left text-sm leading-relaxed text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className={cn("line-clamp-2 break-words", !previewText && "italic opacity-75")}>
              {previewText || "Описание не указано"}
            </span>
          </button>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="min-w-0 rounded-sm border border-border/70 bg-muted/45 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Период</span>
              </div>
              <div
                className="mt-0.5 truncate text-xs font-medium text-foreground tabular-nums"
                title={period.title}
              >
                {period.label}
              </div>
            </div>

            <div className="min-w-0 rounded-sm border border-border/70 bg-muted/45 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Доступ</span>
              </div>
              <div className="mt-0.5 truncate text-xs font-medium text-foreground" title={fullScope}>
                {compactScope}
              </div>
            </div>

            <div className="min-w-0 rounded-sm border border-border/70 bg-muted/45 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Flag className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Заданий</span>
              </div>
              <div className="mt-0.5 truncate text-xs font-medium text-foreground tabular-nums">
                {tasksCount} CTF
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground">
              <BarChart3 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{competition.leaderboardHidden ? "Лидерборд: скрыт" : "Лидерборд"}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground">
              <CheckSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{competition.sumTestPoints ? "Тесты: +баллы" : "Тесты: выкл"}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/35 px-2 py-0.5 text-[11px] text-muted-foreground tabular-nums">
              <span>Скрытых: {hiddenCount}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEdit(competition)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-primary/25 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Редактировать</span>
              </button>
              <button
                type="button"
                onClick={() => onPreview(competition)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Eye className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Глазами студента</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenDescription(competition)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Описание</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Дублировать"
                title="Дублировать"
                onClick={() => onClone(competition)}
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-sm border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Удалить"
                title="Удалить"
                onClick={() => onDelete(competition)}
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-sm border border-transparent text-muted-foreground transition-colors hover:border-danger/30 hover:bg-danger/10 hover:text-danger focus-visible:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
