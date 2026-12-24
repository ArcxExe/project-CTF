import { History, Info } from "lucide-react";
import type { LabHistoryEntryDto } from "@/shared/api/services/labs";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { getLabSourceMeta } from "./labSourceMeta";

export interface LabHistoryPanelProps {
  history: LabHistoryEntryDto[];
  hasScoreOrAccepted: boolean;
  emptyNote?: string;
}

const formatScore = (value: number): string => value.toFixed(2);

const formatDelta = (delta: number): string => {
  if (Math.abs(delta) < 0.005) return "0.00";
  return delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2);
};

const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const LabHistoryPanel = ({
  history,
  hasScoreOrAccepted,
  emptyNote = "Пока нет записей об изменениях по этой лабораторной работе.",
}: LabHistoryPanelProps) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span>История изменений</span>
        </h3>
        {history.length > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {history.length}
          </span>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex items-start gap-2.5 rounded-sm border border-border bg-muted px-3.5 py-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            {hasScoreOrAccepted
              ? "Оценка выставлена до включения детального журнала изменений"
              : emptyNote}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-sm border border-border bg-surface">
          {history.map((entry) => {
            const sourceMeta = getLabSourceMeta(entry.source);
            const hasScoreTransition = entry.oldScore !== null && entry.newScore !== null;
            const hasAcceptedChange =
              entry.oldAccepted !== null &&
              entry.newAccepted !== null &&
              entry.oldAccepted !== entry.newAccepted;
            const deltaClass =
              entry.delta > 0.005
                ? "text-success"
                : entry.delta < -0.005
                  ? "text-danger"
                  : "text-muted-foreground";

            return (
              <li key={entry.id} className="space-y-1.5 px-3.5 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={sourceMeta.tone}>{sourceMeta.label}</Badge>
                    {hasScoreTransition && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {`${formatScore(entry.oldScore!)} → ${formatScore(entry.newScore!)}`}
                      </span>
                    )}
                    {Math.abs(entry.delta) >= 0.005 && (
                      <span className={cn("text-xs font-semibold tabular-nums", deltaClass)}>
                        {formatDelta(entry.delta)}
                      </span>
                    )}
                    {hasAcceptedChange && (
                      <span
                        className={cn(
                          "text-xs font-medium",
                          entry.newAccepted ? "text-success" : "text-danger",
                        )}
                      >
                        {entry.newAccepted ? "Зачёт поставлен" : "Зачёт снят"}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </div>

                <p className="text-foreground">{entry.reason}</p>

                {entry.actorName && (
                  <p className="text-xs text-muted-foreground">Инициатор: {entry.actorName}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
