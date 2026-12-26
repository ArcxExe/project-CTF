import { Eye, Flag, Paperclip } from "lucide-react";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface TaskPreviewData {
  title?: string;
  description?: string;
  category?: string;
  difficulty?: string;
  points?: number;
  baseScore?: number;
  taskCode?: string;
  attachments?: string[];
  isFirstBloodOnly?: boolean;
  pool?: string;
}

export interface TaskStudentPreviewModalProps {
  open: boolean;
  task: TaskPreviewData | null;
  onClose: () => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Лёгкая",
  medium: "Средняя",
  hard: "Сложная",
  insane: "Экспертная",
  expert: "Экспертная",
  легкая: "Лёгкая",
  лёгкая: "Лёгкая",
  средняя: "Средняя",
  сложная: "Сложная",
};

const formatPreviewDifficulty = (difficulty?: string | null): string => {
  const trimmed = difficulty?.trim();
  if (!trimmed) return "—";
  return DIFFICULTY_LABELS[trimmed.toLowerCase()] ?? trimmed;
};

export const TaskStudentPreviewModal = ({
  open,
  task,
  onClose,
}: TaskStudentPreviewModalProps) => {
  if (!task) {
    return null;
  }

  const displayPoints = Number.isFinite(task.points)
    ? task.points
    : Number.isFinite(task.baseScore)
      ? task.baseScore
      : 0;
  const attachments = (task.attachments ?? []).map((item) => item.trim()).filter(Boolean);
  const difficultyLabel = formatPreviewDifficulty(task.difficulty);
  const isReserve = (task.pool ?? "").toUpperCase() === "RESERVE";

  return (
    <Modal open={open} size="xl" title="Предпросмотр задания" onClose={onClose}>
      <div className="space-y-5">
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-4 py-3 text-sm font-medium text-warning"
        >
          <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <div>Режим предпросмотра — глазами студента (флаги не отправляются)</div>
            {isReserve && (
              <div className="text-xs font-normal text-foreground">
                Примечание: сейчас задание находится в пуле RESERVE и скрыто от студентов до перевода в MAIN.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {task.isFirstBloodOnly && <Badge tone="warning">First Blood Only</Badge>}
          <Badge tone="info">{difficultyLabel}</Badge>
          {isReserve && <Badge tone="neutral">RESERVE (скрыто)</Badge>}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)] lg:items-start">
          <Card>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="neutral">{task.category?.trim() || "Без категории"}</Badge>
                <strong className="text-base font-bold text-foreground tabular-nums">
                  {displayPoints} б.
                </strong>
              </div>

              <div className="min-w-0 space-y-3">
                {task.taskCode?.trim() && (
                  <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {task.taskCode.trim()}
                  </div>
                )}
                <h2 className="break-words text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {task.title?.trim() || "Без названия"}
                </h2>
                <div className="min-w-0">
                  <MarkdownContent
                    content={task.description ?? ""}
                    emptyText="Описание задания отсутствует."
                  />
                </div>
              </div>

              <div className="grid gap-2.5 rounded-sm border border-dashed border-border bg-muted p-3.5 sm:p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Paperclip className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Материалы</span>
                </div>
                {attachments.length > 0 ? (
                  <ul className="grid gap-2 pl-4 text-sm">
                    {attachments.map((att, idx) => (
                      <li key={idx} className="min-w-0 break-all">
                        {/^https?:\/\//i.test(att) || att.startsWith("/") ? (
                          <a
                            href={att}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                          >
                            {att}
                          </a>
                        ) : (
                          <span className="text-foreground">{att}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    Дополнительные файлы не прикреплены.
                  </span>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <div className="space-y-3 rounded-sm border border-border bg-muted p-3.5 sm:p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Flag className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Отправка флага</span>
              </div>
              <Input
                label="Флаг"
                placeholder="CTF{...}"
                className="font-mono"
                value=""
                disabled
                readOnly
                aria-label="Флаг (недоступно в предпросмотре)"
              />
              <Button type="button" className="w-full sm:w-auto" disabled>
                Отправить флаг
              </Button>
              <p className="text-xs text-muted-foreground">
                Отправка отключена в режиме предпросмотра.
              </p>
            </div>
          </Card>
        </div>

        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Закрыть предпросмотр
          </Button>
        </div>
      </div>
    </Modal>
  );
};
