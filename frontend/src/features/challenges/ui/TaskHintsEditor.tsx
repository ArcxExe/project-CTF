import { useCallback, useEffect, useState } from "react";
import { Lightbulb, Pencil, Plus, Trash2 } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  taskHintsApi,
  type AdminTaskHint,
} from "@/shared/api/services/taskHints";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";

export interface TaskHintsEditorProps {
  taskId: string;
}

export const TaskHintsEditor = ({ taskId }: TaskHintsEditorProps) => {
  const { push } = useToastStore();
  const [hints, setHints] = useState<AdminTaskHint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [penaltyPoints, setPenaltyPoints] = useState(0);
  const [sortOrder, setSortOrder] = useState(0);

  const loadHints = useCallback(async () => {
    setIsLoading(true);
    try {
      const rows = await taskHintsApi.listAdmin(taskId);
      setHints(rows);
      setSortOrder(rows.length);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить подсказки",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [taskId, push]);

  useEffect(() => {
    void loadHints();
  }, [loadHints]);

  const resetForm = (nextOrder: number) => {
    setEditingId(null);
    setTitle("");
    setBody("");
    setPenaltyPoints(0);
    setSortOrder(nextOrder);
  };

  const handleSave = async () => {
    if (!title.trim() || !body.trim()) {
      push({ title: "Заполните заголовок и текст подсказки", variant: "error" });
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        penaltyPoints: Math.max(0, Number(penaltyPoints) || 0),
        sortOrder: Number(sortOrder) || 0,
      };
      if (editingId) {
        const updated = await taskHintsApi.update(taskId, editingId, payload);
        setHints((prev) =>
          prev
            .map((h) => (h.id === editingId ? updated : h))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        );
        push({ title: "Подсказка обновлена", variant: "success" });
        resetForm(hints.length);
      } else {
        const created = await taskHintsApi.create(taskId, payload);
        const next = [...hints, created].sort((a, b) => a.sortOrder - b.sortOrder);
        setHints(next);
        push({ title: "Подсказка добавлена", variant: "success" });
        resetForm(next.length);
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить подсказку",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (hint: AdminTaskHint) => {
    setEditingId(hint.id);
    setTitle(hint.title);
    setBody(hint.body);
    setPenaltyPoints(hint.penaltyPoints);
    setSortOrder(hint.sortOrder);
  };

  const handleDelete = async (hintId: string) => {
    try {
      await taskHintsApi.remove(taskId, hintId);
      setHints((prev) => prev.filter((h) => h.id !== hintId));
      if (editingId === hintId) {
        resetForm(Math.max(0, hints.length - 1));
      }
      push({ title: "Подсказка удалена", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить подсказку",
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-3 rounded-sm border border-border bg-muted/30 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Подсказки ({hints.length})</span>
        </div>
        {editingId && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => resetForm(hints.length)}
          >
            Отменить правку
          </Button>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Загрузка подсказок…</p>
      ) : hints.length > 0 ? (
        <ul className="space-y-2">
          {hints.map((hint) => (
            <li
              key={hint.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-sm border border-border bg-surface p-2.5 text-sm"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{hint.title}</span>
                  <Badge tone={hint.penaltyPoints > 0 ? "warning" : "success"}>
                    {hint.penaltyPoints > 0 ? `−${hint.penaltyPoints} б.` : "Бесплатно"}
                  </Badge>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{hint.body}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Редактировать подсказку «${hint.title}»`}
                  onClick={() => handleEdit(hint)}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Удалить подсказку «${hint.title}»`}
                  onClick={() => void handleDelete(hint.id)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Подсказки пока не добавлены. Студенты смогут открывать их на странице задания.
        </p>
      )}

      <div className="space-y-2 border-t border-border pt-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Заголовок подсказки"
              placeholder="Например: Проверьте заголовки ответа"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <Input
            label="Штраф (баллы)"
            type="number"
            min={0}
            value={String(penaltyPoints)}
            onChange={(e) => setPenaltyPoints(Math.max(0, Number(e.target.value) || 0))}
          />
        </div>

        <label className="ui-field w-full">
          <span className="ui-field__label">Текст подсказки</span>
          <textarea
            className="ui-input min-h-[72px] resize-y"
            rows={2}
            placeholder="Подробный текст подсказки..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={isSaving}
            onClick={() => void handleSave()}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{editingId ? "Сохранить подсказку" : "Добавить подсказку"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
