import { Eye, LogOut } from "lucide-react";
import type { Group } from "@/shared/types/education";
import { Button } from "@/shared/ui/Button/Button";

export interface StudentPreviewBannerProps {
  notice?: string;
  groups?: Pick<Group, "id" | "name">[];
  selectedGroupId?: string;
  onGroupChange?: (groupId: string) => void;
  onExit?: () => void;
  exitLabel?: string;
}

export const StudentPreviewBanner = ({
  notice = "Отправка флагов и попыток отключена",
  groups = [],
  selectedGroupId = "",
  onGroupChange,
  onExit,
  exitLabel = "Выйти",
}: StudentPreviewBannerProps) => {
  const selectedGroup = groups.find((g) => g.id === selectedGroupId);

  return (
    <div
      role="note"
      className="flex flex-col gap-3 rounded-sm border border-amber-500/35 bg-amber-500/[0.12] px-4 py-3 text-sm text-warning sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <div className="font-semibold">
            Режим предпросмотра — глазами студента
            {selectedGroup ? ` (группа ${selectedGroup.name})` : ""}
          </div>
          <p className="text-xs opacity-90">{notice}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {groups.length > 0 && onGroupChange && (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
            <span className="whitespace-nowrap text-warning">Группа:</span>
            <select
              aria-label="Группа для предпросмотра"
              value={selectedGroupId}
              onChange={(e) => onGroupChange(e.target.value)}
              className="ui-input min-h-[34px] rounded-sm border border-border bg-surface px-2.5 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Любая группа (все)</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {onExit && (
          <Button type="button" size="sm" variant="secondary" onClick={onExit}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{exitLabel}</span>
          </Button>
        )}
      </div>
    </div>
  );
};
