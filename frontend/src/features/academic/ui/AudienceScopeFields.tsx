import { useMemo } from "react";
import type { VisibilityScope } from "@/shared/types/competition";
import type { Group, Stream } from "@/shared/types/education";
import { Button } from "@/shared/ui/Button/Button";

export interface AudienceScopeTargetInfo {
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetFlowNames?: string[];
  targetGroupIds?: string[];
  targetGroupNames?: string[];
}

export const formatAudienceScopeLabel = (item: AudienceScopeTargetInfo): string => {
  if (!item.visibilityScope || item.visibilityScope === "ALL") {
    return "Для всех";
  }
  const parts: string[] = [];
  const flowNames = item.targetFlowNames?.filter(Boolean) ?? [];
  const groupNames = item.targetGroupNames?.filter(Boolean) ?? [];
  if (flowNames.length > 0) {
    parts.push(`Потоки: ${flowNames.join(", ")}`);
  } else if ((item.targetFlowIds?.length ?? 0) > 0) {
    parts.push(`Потоков: ${item.targetFlowIds?.length}`);
  }
  if (groupNames.length > 0) {
    parts.push(`Группы: ${groupNames.join(", ")}`);
  } else if ((item.targetGroupIds?.length ?? 0) > 0) {
    parts.push(`Групп: ${item.targetGroupIds?.length}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Выбранные потоки/группы";
};

export interface AudienceScopeFieldsProps {
  visibilityScope: VisibilityScope;
  targetFlowIds: string[];
  targetGroupIds: string[];
  streams: Stream[];
  groups: Group[];
  onChange: (next: {
    visibilityScope: VisibilityScope;
    targetFlowIds: string[];
    targetGroupIds: string[];
  }) => void;
}

export const AudienceScopeFields = ({
  visibilityScope,
  targetFlowIds,
  targetGroupIds,
  streams,
  groups,
  onChange,
}: AudienceScopeFieldsProps) => {
  const streamNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of streams) {
      map.set(s.id, s.name);
    }
    return map;
  }, [streams]);

  const groupStreamById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      if (g.streamId) {
        map.set(g.id, g.streamId);
      }
    }
    return map;
  }, [groups]);

  const toggleFlow = (flowId: string, checked: boolean) => {
    const nextFlows = checked
      ? Array.from(new Set([...targetFlowIds, flowId]))
      : targetFlowIds.filter((id) => id !== flowId);
    const nextGroups = checked
      ? targetGroupIds.filter((groupId) => groupStreamById.get(groupId) !== flowId)
      : targetGroupIds;
    onChange({ visibilityScope, targetFlowIds: nextFlows, targetGroupIds: nextGroups });
  };

  const toggleGroup = (groupId: string, checked: boolean) => {
    const nextGroups = checked
      ? Array.from(new Set([...targetGroupIds, groupId]))
      : targetGroupIds.filter((id) => id !== groupId);
    const parentFlowId = checked ? groupStreamById.get(groupId) : undefined;
    const nextFlows = parentFlowId
      ? targetFlowIds.filter((flowId) => flowId !== parentFlowId)
      : targetFlowIds;
    onChange({ visibilityScope, targetFlowIds: nextFlows, targetGroupIds: nextGroups });
  };

  return (
    <div className="space-y-3 rounded-sm border border-border bg-muted/40 p-3">
      <label className="ui-field min-w-0">
        <span className="ui-field__label">Кому доступно</span>
        <select
          className="ui-input"
          value={visibilityScope}
          onChange={(e) => {
            const nextScope = e.target.value as VisibilityScope;
            onChange({
              visibilityScope: nextScope,
              targetFlowIds: nextScope === "ALL" ? [] : targetFlowIds,
              targetGroupIds: nextScope === "ALL" ? [] : targetGroupIds,
            });
          }}
        >
          <option value="ALL">Для всех студентов</option>
          <option value="TARGETED">Выбранные потоки и группы</option>
        </select>
      </label>

      {visibilityScope === "TARGETED" && (
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground">
            Выбор потока открывает доступ всем его группам. Выбор конкретных групп ограничивает
            доступ только этими группами (родительский поток снимается автоматически).
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground tabular-nums">
                Потоки (выбрано: {targetFlowIds.length})
              </span>
              {targetFlowIds.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() =>
                    onChange({ visibilityScope, targetFlowIds: [], targetGroupIds })
                  }
                >
                  Сбросить
                </Button>
              )}
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
              {streams.map((stream) => (
                <label
                  key={stream.id}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm text-foreground transition-colors hover:bg-surface-hover"
                >
                  <input
                    type="checkbox"
                    className="shrink-0"
                    checked={targetFlowIds.includes(stream.id)}
                    onChange={(e) => toggleFlow(stream.id, e.target.checked)}
                  />
                  <span className="min-w-0 truncate">{stream.name}</span>
                </label>
              ))}
              {streams.length === 0 && (
                <span className="block px-2 py-1 text-xs text-muted-foreground">
                  Нет доступных потоков
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground tabular-nums">
                Группы (выбрано: {targetGroupIds.length})
              </span>
              {targetGroupIds.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() =>
                    onChange({ visibilityScope, targetFlowIds, targetGroupIds: [] })
                  }
                >
                  Сбросить
                </Button>
              )}
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-sm border border-border bg-surface p-2">
              {groups.map((group) => {
                const streamName =
                  group.streamName || (group.streamId ? streamNameById.get(group.streamId) : undefined);
                return (
                  <label
                    key={group.id}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm text-foreground transition-colors hover:bg-surface-hover"
                  >
                    <input
                      type="checkbox"
                      className="shrink-0"
                      checked={targetGroupIds.includes(group.id)}
                      onChange={(e) => toggleGroup(group.id, e.target.checked)}
                    />
                    <span className="min-w-0 truncate">
                      {group.name}
                      {streamName ? (
                        <span className="ml-1 text-xs text-muted-foreground">({streamName})</span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
              {groups.length === 0 && (
                <span className="block px-2 py-1 text-xs text-muted-foreground">
                  Нет доступных групп
                </span>
              )}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
