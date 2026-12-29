import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Lightbulb, Lock, Unlock } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  taskHintsApi,
  type StudentTaskHint,
} from "@/shared/api/services/taskHints";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";

export interface TaskHintsSectionProps {
  taskId: string;
}

export const TaskHintsSection = ({ taskId }: TaskHintsSectionProps) => {
  const { push } = useToastStore();
  const [hints, setHints] = useState<StudentTaskHint[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [confirmHint, setConfirmHint] = useState<StudentTaskHint | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const loadHints = useCallback(async () => {
    try {
      const rows = await taskHintsApi.listStudent(taskId);
      setHints(rows);
    } catch {
      // Hints are optional supplementary content; avoid blocking task solving.
      setHints([]);
    }
  }, [taskId]);

  useEffect(() => {
    void loadHints();
  }, [loadHints]);

  if (hints.length === 0) {
    return null;
  }

  const toggleExpand = (hintId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(hintId)) {
        next.delete(hintId);
      } else {
        next.add(hintId);
      }
      return next;
    });
  };

  const performUnlock = async (hint: StudentTaskHint) => {
    setUnlockingId(hint.id);
    try {
      const revealed = await taskHintsApi.unlock(taskId, hint.id);
      setHints((prev) => prev.map((h) => (h.id === hint.id ? revealed : h)));
      setExpandedIds((prev) => new Set(prev).add(hint.id));
      setConfirmHint(null);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось открыть подсказку",
        variant: "error",
      });
    } finally {
      setUnlockingId(null);
    }
  };

  const handleRequestUnlock = (hint: StudentTaskHint) => {
    if (hint.penaltyPoints > 0) {
      setConfirmHint(hint);
      return;
    }
    void performUnlock(hint);
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-foreground">
          Подсказки ({hints.length})
        </h3>
      </div>

      <div className="space-y-2">
        {hints.map((hint, index) => {
          const isExpanded = expandedIds.has(hint.id);
          return (
            <div
              key={hint.id}
              className="rounded-sm border border-border bg-bg"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  {hint.unlocked ? (
                    <Unlock className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className="truncate text-sm font-medium text-foreground">
                    {index + 1}. {hint.title}
                  </span>
                  <Badge tone={hint.penaltyPoints > 0 ? "warning" : "success"}>
                    {hint.penaltyPoints > 0 ? `−${hint.penaltyPoints} б.` : "Бесплатно"}
                  </Badge>
                </div>

                {hint.unlocked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleExpand(hint.id)}
                  >
                    <span>{isExpanded ? "Скрыть" : "Показать"}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={unlockingId === hint.id}
                    onClick={() => handleRequestUnlock(hint)}
                  >
                    {unlockingId === hint.id ? "Открываем..." : "Открыть"}
                  </Button>
                )}
              </div>

              {hint.unlocked && isExpanded && hint.body && (
                <div className="border-t border-border bg-surface px-3.5 py-3 text-sm">
                  <MarkdownContent content={hint.body} compact />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmModal
        isOpen={Boolean(confirmHint)}
        title={
          confirmHint
            ? `Открыть подсказку за −${confirmHint.penaltyPoints} баллов?`
            : "Открыть подсказку?"
        }
        description={
          confirmHint && (
            <>
              Подсказка <strong className="text-foreground">«{confirmHint.title}»</strong>{" "}
              будет открыта навсегда. При успешном решении задания из награды спишется{" "}
              <strong className="text-foreground">{confirmHint.penaltyPoints} б.</strong>{" "}
              (итог не ниже 0).
            </>
          )
        }
        confirmLabel="Открыть подсказку"
        variant="primary"
        isLoading={Boolean(confirmHint && unlockingId === confirmHint.id)}
        onConfirm={() => {
          if (confirmHint) {
            void performUnlock(confirmHint);
          }
        }}
        onCancel={() => setConfirmHint(null)}
      />
    </Card>
  );
};
