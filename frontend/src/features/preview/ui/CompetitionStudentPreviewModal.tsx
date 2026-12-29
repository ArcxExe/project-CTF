import { useEffect, useMemo, useState } from "react";
import { Calendar, EyeOff, Lock, Unlock } from "lucide-react";
import type { Challenge } from "@/shared/api/services/challenges";
import { getCompetitionWindowState } from "@/shared/lib/competitionWindow";
import type { Competition } from "@/shared/types/competition";
import type { Group } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Card } from "@/shared/ui/Card/Card";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { StudentPreviewBanner } from "./StudentPreviewBanner";

export interface CompetitionStudentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  competition: Competition | null;
  tasks: Challenge[];
  groups: Group[];
}

const isVisibleForGroup = (
  competition: Competition,
  selectedGroup: Group | undefined,
): { visible: boolean; reason: string } => {
  if (competition.status === "draft") {
    return {
      visible: false,
      reason: "Соревнование в статусе «Черновик» — студенты его ещё не видят.",
    };
  }
  if (competition.status === "archived") {
    return {
      visible: false,
      reason: "Соревнование в архиве — скрыто из активного списка студентов.",
    };
  }

  const scope = competition.visibilityScope ?? "ALL";
  if (!selectedGroup) {
    return {
      visible: true,
      reason:
        scope === "ALL"
          ? "Доступно всем студентам курса."
          : "Ограничено выбранными потоками или группами. Выберите группу выше, чтобы проверить доступ.",
    };
  }

  const targetGroupIds = competition.targetGroupIds ?? [];
  const targetFlowIds = competition.targetFlowIds ?? [];
  const streamId = selectedGroup.streamId;

  if (scope === "ALL") {
    return {
      visible: true,
      reason: `Группа «${selectedGroup.name}» видит соревнование (доступ: все).`,
    };
  }

  const matchesGroup = targetGroupIds.includes(selectedGroup.id);
  const matchesFlow = Boolean(streamId && targetFlowIds.includes(streamId));

  if (matchesGroup) {
    return { visible: true, reason: `Группа «${selectedGroup.name}» входит в список допущенных.` };
  }

  if (matchesFlow) {
    return { visible: true, reason: `Поток группы «${selectedGroup.name}» входит в список допущенных.` };
  }

  return {
    visible: false,
    reason: `Группа «${selectedGroup.name}» НЕ входит в список допущенных.`,
  };
};

export const CompetitionStudentPreviewModal = ({
  open,
  onClose,
  competition,
  tasks,
  groups,
}: CompetitionStudentPreviewModalProps) => {
  const [selectedGroupId, setSelectedGroupId] = useState("");

  useEffect(() => {
    if (open) {
      setSelectedGroupId("");
    }
  }, [open, competition?.id]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId),
    [groups, selectedGroupId],
  );

  const competitionTasks = useMemo(() => {
    if (!competition) return [];
    const ids = new Set(competition.taskIds ?? []);
    if (ids.size === 0 && competition.tasks && competition.tasks.length > 0) {
      return competition.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        category: task.category,
        points: task.points,
        difficulty: task.difficulty,
        description: task.description,
      }));
    }
    return tasks.filter((task) => ids.has(task.id));
  }, [competition, tasks]);

  if (!competition) {
    return null;
  }

  const visibility = isVisibleForGroup(competition, selectedGroup);
  const windowState = getCompetitionWindowState(competition);

  return (
    <Modal
      open={open}
      size="xl"
      title={`Глазами студента: ${competition.title}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <StudentPreviewBanner
          notice="Отправка флагов и попыток отключена"
          groups={groups}
          selectedGroupId={selectedGroupId}
          onGroupChange={setSelectedGroupId}
          onExit={onClose}
        />

        <div
          className={`flex items-start gap-2.5 rounded-sm border px-3.5 py-2.5 text-sm ${
            visibility.visible
              ? "border-success/35 bg-success/10 text-success"
              : "border-danger/35 bg-danger/10 text-danger"
          }`}
        >
          {visibility.visible ? (
            <Unlock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{visibility.reason}</span>
        </div>

        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-foreground">{competition.title}</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={windowState.isWindowOpen ? "success" : "neutral"}>
                {windowState.isWindowOpen
                  ? "Идёт сейчас"
                  : windowState.isNotStarted
                    ? "Скоро старт"
                    : "Завершено"}
              </Badge>
              {competition.leaderboardHidden && <Badge tone="warning">Рейтинг скрыт</Badge>}
              {competition.testMode && <Badge tone="info">Тестовый режим</Badge>}
            </div>
          </div>

          {competition.description && competition.description.trim().length > 0 && (
            <div className="text-sm">
              <MarkdownContent content={competition.description} compact />
            </div>
          )}

          {(competition.startsAt || competition.endsAt) && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              {competition.startsAt && (
                <span>Старт: {new Date(competition.startsAt).toLocaleString("ru-RU")}</span>
              )}
              {competition.endsAt && (
                <span>Финиш: {new Date(competition.endsAt).toLocaleString("ru-RU")}</span>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-foreground">
              Задания ({competitionTasks.length})
            </h4>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Только просмотр
            </span>
          </div>

          {competitionTasks.length === 0 ? (
            <Card>
              <p className="text-sm text-muted-foreground">
                К этому соревнованию пока не привязаны задания.
              </p>
            </Card>
          ) : (
            <div className="grid max-h-[45dvh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
              {competitionTasks.map((task) => (
                <Card key={task.id} className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {task.title}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {task.category || "Без категории"}
                      </div>
                    </div>
                    <Badge tone="info" className="shrink-0 tabular-nums">
                      {task.points} б.
                    </Badge>
                  </div>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[34px] w-full cursor-not-allowed items-center justify-center rounded-sm border border-border bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground opacity-75"
                  >
                    Отправка флагов отключена (предпросмотр)
                  </button>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
