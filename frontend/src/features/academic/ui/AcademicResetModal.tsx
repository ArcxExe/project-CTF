import { useEffect, useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { academicResetApi, ResetMode, ResetResultDto } from "@/shared/api/services/academicReset";
import type { Group, Stream } from "@/shared/types/education";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import "./AcademicResetModal.css";

interface AcademicResetModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  streams: Stream[];
  groups: Group[];
}

export const AcademicResetModal = ({
  open,
  onClose,
  onSuccess,
  streams = [],
  groups = [],
}: AcademicResetModalProps) => {
  const { push } = useToastStore();
  const [scopeType, setScopeType] = useState<"ALL" | "STREAM" | "GROUP">("ALL");
  const [selectedStreamId, setSelectedStreamId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [mode, setMode] = useState<ResetMode>("PROGRESS_ONLY");
  const [confirmationPhrase, setConfirmationPhrase] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);

  useEffect(() => {
    if (!open) {
      setScopeType("ALL");
      setSelectedStreamId("");
      setSelectedGroupId("");
      setMode("PROGRESS_ONLY");
      setConfirmationPhrase("");
      setIsSubmitting(false);
      setIsDownloading(false);
    }
  }, [open]);

  const isPhraseValid =
    confirmationPhrase.trim() === "ОЧИСТИТЬ КУРС" ||
    confirmationPhrase.trim().toUpperCase() === "RESET";

  const isScopeValid =
    scopeType === "ALL" ||
    (scopeType === "STREAM" && Boolean(selectedStreamId)) ||
    (scopeType === "GROUP" && Boolean(selectedGroupId));

  const handleDownloadCsv = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await academicResetApi.downloadMetricsCsv();
      push({ title: "Ведомость успеваемости скачана", variant: "success" });
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Ошибка при скачивании ведомости",
        variant: "error",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleReset = async () => {
    if (!isPhraseValid || !isScopeValid || isSubmitting) return;

    if (scopeType === "STREAM" && !selectedStreamId) {
      push({ title: "Выберите поток для очистки", variant: "error" });
      return;
    }

    if (scopeType === "GROUP" && !selectedGroupId) {
      push({ title: "Выберите группу для очистки", variant: "error" });
      return;
    }

    setIsSubmitting(true);
    try {
      const result: ResetResultDto = await academicResetApi.resetSemester({
        mode,
        streamId: scopeType === "STREAM" ? selectedStreamId : null,
        groupId: scopeType === "GROUP" ? selectedGroupId : null,
        confirmationPhrase: confirmationPhrase.trim(),
      });

      push({
        title: `Очистка выполнена! Удалено: ${result.deletedStudents} студ., ${result.deletedUsers} польз., ${result.deletedGroups} групп, ${result.deletedAttempts} попыток CTF, ${result.deletedQuizAttempts} тестов, ${result.deletedLabRecords} лаб., ${result.deletedAttendanceRecords ?? 0} посещений, сброшено КТ/токенов: ${result.resetControlPointRecords ?? 0}.`,
        variant: "success",
      });

      setConfirmationPhrase("");
      onSuccess();
      onClose();
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Ошибка при очистке данных",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Подготовка к новому семестру (Очистка данных)"
      onClose={onClose}
      size="lg"
      closeDisabled={isSubmitting}
    >
      <div className="flex flex-col gap-4 sm:gap-5">
        <div className="flex flex-col gap-3 rounded-sm border border-danger bg-red-500/[0.08] p-3.5 text-foreground sm:flex-row sm:items-start sm:gap-4 sm:p-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-danger sm:mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2 text-sm leading-relaxed">
            <strong className="block text-sm font-semibold text-danger sm:text-base">
              Внимание! Необратимая операция
            </strong>
            <p className="m-0 text-foreground">
              Каталог задач CTF, банк тестов и контрольных точек, шкалы оценивания и учётные
              записи преподавателей и администраторов <strong>сохранятся</strong>.
            </p>
            <p className="m-0 text-foreground">
              Все результаты студентов (попытки сдачи CTF, баллы за квизы, лабораторные работы
              ЛР 1–8, контрольные точки КТ 1–4, токены и журнал посещаемости) будут очищены{" "}
              <strong>безвозвратно</strong> (рекомендуется сначала скачать экспорт ведомости).
            </p>
            <div className="pt-1">
              <Button
                type="button"
                variant="secondary"
                className="h-auto w-full whitespace-normal text-center sm:w-auto"
                onClick={handleDownloadCsv}
                disabled={isDownloading}
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isDownloading
                    ? "Загрузка ведомости..."
                    : "Скачать CSV-экспорт ведомости успеваемости"}
                </span>
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="ui-field__label">Область очистки</span>
          <div className="flex flex-col gap-2.5 rounded-sm border border-border bg-muted p-3 sm:px-4 sm:py-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="radio"
                name="scopeType"
                value="ALL"
                className="mt-1 shrink-0 cursor-pointer"
                checked={scopeType === "ALL"}
                onChange={() => setScopeType("ALL")}
              />
              <span className="min-w-0 break-words">Вся платформа (все потоки и группы)</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="radio"
                name="scopeType"
                value="STREAM"
                className="mt-1 shrink-0 cursor-pointer"
                checked={scopeType === "STREAM"}
                onChange={() => setScopeType("STREAM")}
              />
              <span className="min-w-0 break-words">Конкретный поток</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="radio"
                name="scopeType"
                value="GROUP"
                className="mt-1 shrink-0 cursor-pointer"
                checked={scopeType === "GROUP"}
                onChange={() => setScopeType("GROUP")}
              />
              <span className="min-w-0 break-words">Конкретная группа</span>
            </label>
          </div>

          {scopeType === "STREAM" && (
            <label className="ui-field mt-1">
              <span className="ui-field__label">Выберите поток</span>
              <select
                className="ui-input"
                value={selectedStreamId}
                onChange={(e) => setSelectedStreamId(e.target.value)}
              >
                <option value="">-- Выберите поток --</option>
                {streams.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {scopeType === "GROUP" && (
            <label className="ui-field mt-1">
              <span className="ui-field__label">Выберите группу</span>
              <select
                className="ui-input"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
              >
                <option value="">-- Выберите группу --</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="ui-field__label">Режим очистки</span>
          <div className="flex flex-col gap-3 rounded-sm border border-border bg-muted p-3 sm:px-4 sm:py-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="radio"
                name="resetMode"
                value="PROGRESS_ONLY"
                className="mt-1 shrink-0 cursor-pointer"
                checked={mode === "PROGRESS_ONLY"}
                onChange={() => setMode("PROGRESS_ONLY")}
              />
              <div className="min-w-0">
                <strong className="block font-medium text-foreground">
                  Сбросить только баллы, попытки и посещаемость (оставить список студентов)
                </strong>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Списки студентов и академические группы сохраняются.
                </p>
              </div>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="radio"
                name="resetMode"
                value="FULL_SEMESTER_WIPE"
                className="mt-1 shrink-0 cursor-pointer"
                checked={mode === "FULL_SEMESTER_WIPE"}
                onChange={() => setMode("FULL_SEMESTER_WIPE")}
              />
              <div className="min-w-0">
                <strong className="block font-medium text-danger">
                  Полная очистка перед новым набором (удалить студентов, группы и все результаты)
                </strong>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Удаляет студентов, связанные учётные записи (кроме преподавателей и
                  администраторов), группы и все результаты.
                </p>
              </div>
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-sm border border-dashed border-border bg-muted p-3 sm:px-4 sm:py-3">
          <div className="ui-field">
            <span className="ui-field__label leading-relaxed">
              Защита от случайного удаления. Введите фразу{" "}
              <code className="inline-block rounded bg-red-500/[0.15] px-1.5 py-0.5 font-mono text-xs font-bold tracking-wide text-danger">
                ОЧИСТИТЬ КУРС
              </code>{" "}
              для подтверждения:
            </span>
            <Input
              value={confirmationPhrase}
              onChange={(e) => setConfirmationPhrase(e.target.value)}
              placeholder="ОЧИСТИТЬ КУРС"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end sm:gap-3">
          <Button
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Отмена
          </Button>
          <Button
            variant="danger"
            className="w-full sm:w-auto"
            onClick={handleReset}
            disabled={!isPhraseValid || !isScopeValid || isSubmitting}
          >
            {isSubmitting ? "Очистка..." : "Подтвердить очистку"}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
