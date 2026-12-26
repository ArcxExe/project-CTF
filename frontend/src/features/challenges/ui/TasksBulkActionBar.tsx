import { useState, type FormEvent } from "react";
import { Eye, EyeOff, SlidersHorizontal, Trash2 } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  adminChallengesApi,
  type BulkActionResponse,
  type TaskBulkAction,
} from "@/shared/api/services/challenges";
import { BulkActionBar } from "@/shared/ui/BulkActionBar/BulkActionBar";
import { Button } from "@/shared/ui/Button/Button";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface TasksBulkActionBarProps {
  selectedIds: string[];
  banks: string[];
  categories: string[];
  onClearSelection: () => void;
  onCompleted: () => void | Promise<void>;
}

const formatBulkSummary = (label: string, res: BulkActionResponse): string => {
  const base = `${label}: обновлено ${res.updatedCount}`;
  return res.skippedCount > 0 ? `${base}, пропущено ${res.skippedCount}` : base;
};

export const TasksBulkActionBar = ({
  selectedIds,
  banks,
  categories,
  onClearSelection,
  onCompleted,
}: TasksBulkActionBarProps) => {
  const { push } = useToastStore();
  const [isMutating, setIsMutating] = useState(false);
  const [confirmAction, setConfirmAction] = useState<Exclude<TaskBulkAction, "UPDATE_META"> | null>(null);
  const [isMetaModalOpen, setIsMetaModalOpen] = useState(false);
  const [metaPool, setMetaPool] = useState("");
  const [metaBank, setMetaBank] = useState("");
  const [metaWave, setMetaWave] = useState("");
  const [metaCategory, setMetaCategory] = useState("");

  const runBulk = async (
    action: TaskBulkAction,
    label: string,
    extra?: { pool?: string; bank?: string; wave?: number; category?: string },
  ) => {
    if (selectedIds.length === 0 || isMutating) return;
    setIsMutating(true);
    try {
      const res = await adminChallengesApi.bulkAction({
        ids: selectedIds,
        action,
        ...extra,
      });
      push({
        title: formatBulkSummary(label, res),
        variant: res.errors.length > 0 && res.updatedCount === 0 ? "error" : "success",
      });
      setConfirmAction(null);
      setIsMetaModalOpen(false);
      setMetaPool("");
      setMetaBank("");
      setMetaWave("");
      setMetaCategory("");
      onClearSelection();
      await onCompleted();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось выполнить массовую операцию",
        variant: "error",
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleMetaSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsedWave = metaWave.trim() ? Number(metaWave.trim()) : undefined;
    if (parsedWave !== undefined && (!Number.isInteger(parsedWave) || parsedWave < 1)) {
      push({ title: "Волна должна быть целым числом ≥ 1", variant: "error" });
      return;
    }
    const extra: { pool?: string; bank?: string; wave?: number; category?: string } = {};
    if (metaPool.trim()) extra.pool = metaPool.trim();
    if (metaBank.trim()) extra.bank = metaBank.trim();
    if (parsedWave !== undefined) extra.wave = parsedWave;
    if (metaCategory.trim()) extra.category = metaCategory.trim();

    if (Object.keys(extra).length === 0) {
      push({ title: "Заполните хотя бы одно поле для обновления", variant: "error" });
      return;
    }
    void runBulk("UPDATE_META", "Метаданные обновлены", extra);
  };

  const confirmCopy: Record<
    Exclude<TaskBulkAction, "UPDATE_META">,
    { title: string; description: string; confirmLabel: string; variant: "primary" | "warning" | "danger"; summaryLabel: string }
  > = {
    PUBLISH: {
      title: "Опубликовать выбранные задания?",
      description: `Выбрано заданий: ${selectedIds.length}. Они будут переведены в основной пул (MAIN).`,
      confirmLabel: "Опубликовать",
      variant: "primary",
      summaryLabel: "Публикация выполнена",
    },
    UNPUBLISH: {
      title: "Скрыть выбранные задания?",
      description: `Выбрано заданий: ${selectedIds.length}. Они будут переведены в резерв (RESERVE) и скрыты от студентов.`,
      confirmLabel: "Скрыть",
      variant: "warning",
      summaryLabel: "Задания скрыты",
    },
    DELETE: {
      title: "Удалить выбранные задания?",
      description: `Выбрано заданий: ${selectedIds.length}. Действие необратимо.`,
      confirmLabel: "Удалить",
      variant: "danger",
      summaryLabel: "Задания удалены",
    },
  };

  return (
    <>
      <BulkActionBar
        selectedCount={selectedIds.length}
        onClearSelection={onClearSelection}
      >
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isMutating}
          onClick={() => setConfirmAction("PUBLISH")}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Опубликовать</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isMutating}
          onClick={() => setConfirmAction("UNPUBLISH")}
        >
          <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Скрыть</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isMutating}
          onClick={() => setIsMetaModalOpen(true)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Изменить пул/банк</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="danger"
          disabled={isMutating}
          onClick={() => setConfirmAction("DELETE")}
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Удалить</span>
        </Button>
      </BulkActionBar>

      <ConfirmModal
        isOpen={confirmAction !== null}
        title={confirmAction ? confirmCopy[confirmAction].title : ""}
        description={confirmAction ? confirmCopy[confirmAction].description : undefined}
        confirmLabel={confirmAction ? confirmCopy[confirmAction].confirmLabel : "Подтвердить"}
        variant={confirmAction ? confirmCopy[confirmAction].variant : "primary"}
        isLoading={isMutating}
        onConfirm={() => {
          if (confirmAction) {
            void runBulk(confirmAction, confirmCopy[confirmAction].summaryLabel);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <Modal
        open={isMetaModalOpen}
        title={`Изменить метаданные (${selectedIds.length})`}
        onClose={() => setIsMetaModalOpen(false)}
        closeDisabled={isMutating}
      >
        <form className="space-y-4" onSubmit={handleMetaSubmit}>
          <p className="m-0 text-sm text-muted-foreground">
            Оставьте поле пустым, чтобы не изменять его значение у выбранных заданий.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="ui-field">
              <span className="ui-field__label">Пул</span>
              <select
                className="ui-input"
                value={metaPool}
                onChange={(e) => setMetaPool(e.target.value)}
              >
                <option value="">Без изменений</option>
                <option value="MAIN">MAIN</option>
                <option value="RESERVE">RESERVE</option>
              </select>
            </label>

            <label className="ui-field">
              <span className="ui-field__label">Банк</span>
              <input
                className="ui-input"
                list="bulk-task-banks"
                placeholder="Без изменений"
                value={metaBank}
                onChange={(e) => setMetaBank(e.target.value)}
              />
              <datalist id="bulk-task-banks">
                {banks.map((bank) => (
                  <option key={bank} value={bank} />
                ))}
              </datalist>
            </label>

            <Input
              label="Волна"
              type="number"
              min={1}
              placeholder="Без изменений"
              value={metaWave}
              onChange={(e) => setMetaWave(e.target.value)}
            />

            <label className="ui-field">
              <span className="ui-field__label">Категория</span>
              <input
                className="ui-input"
                list="bulk-task-categories"
                placeholder="Без изменений"
                value={metaCategory}
                onChange={(e) => setMetaCategory(e.target.value)}
              />
              <datalist id="bulk-task-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </label>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isMutating}
              onClick={() => setIsMetaModalOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={isMutating}>
              {isMutating ? "Сохраняем..." : "Применить"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
