import * as Dialog from "@radix-ui/react-dialog";
import { Calendar, Eye, Flag, Pencil, Users, X } from "lucide-react";
import {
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
import { Button } from "@/shared/ui/Button/Button";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";

export interface CompetitionDescriptionDrawerProps {
  competition: Competition | null;
  onClose: () => void;
  onEdit: (competition: Competition) => void;
  onPreview: (competition: Competition) => void;
}

export const CompetitionDescriptionDrawer = ({
  competition,
  onClose,
  onEdit,
  onPreview,
}: CompetitionDescriptionDrawerProps) => {
  const statusMeta = competition ? getCompetitionStatusMeta(competition.status) : null;
  const windowMeta = competition ? getCompetitionWindowMeta(competition) : null;
  const period = competition ? formatCompactPeriod(competition.startsAt, competition.endsAt) : null;
  const tasksCount = competition ? getCompetitionTasksCount(competition) : 0;
  const compactScope = competition ? formatCompactAudienceScope(competition) : "";
  const fullScope = competition ? formatAudienceScopeLabel(competition) : "";

  return (
    <Dialog.Root
      open={Boolean(competition)}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[600px] flex-col border-l border-border bg-surface text-foreground shadow-2xl focus:outline-none"
        >
          {competition && statusMeta && windowMeta && period && (
            <>
              <div className={cn("h-[3px] w-full shrink-0", statusMeta.topBarClass)} aria-hidden="true" />

              <div className="shrink-0 border-b border-border px-5 py-4 sm:px-6">
                <div className="flex items-start justify-between gap-3">
                  <Dialog.Title className="min-w-0 break-words text-lg font-semibold leading-snug text-foreground">
                    {competition.title}
                  </Dialog.Title>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    onClick={onClose}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {competition.testMode && <Badge tone="warning">Тестовое CTF</Badge>}
                  <Badge tone={statusMeta.badgeTone}>{statusMeta.label}</Badge>
                  <Badge tone={windowMeta.tone} title={windowMeta.fullLabel}>
                    {windowMeta.label}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 tabular-nums" title={period.title}>
                    <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{period.label}</span>
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5" title={fullScope}>
                    <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{compactScope}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{tasksCount} CTF</span>
                  </span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
                <MarkdownContent
                  content={competition.description}
                  emptyText="Описание не указано"
                />
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-5 py-3.5 sm:px-6">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-h-[36px]"
                  onClick={() => {
                    const target = competition;
                    onClose();
                    onPreview(target);
                  }}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Глазами студента</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-[36px] border-primary/25 bg-primary/10 text-primary hover:bg-primary/15"
                  onClick={() => {
                    const target = competition;
                    onClose();
                    onEdit(target);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Редактировать</span>
                </Button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
