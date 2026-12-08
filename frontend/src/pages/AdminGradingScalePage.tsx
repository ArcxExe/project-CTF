import { useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  gradingScalesApi,
  type GradingScale,
  type GradingScalePayload,
} from "@/shared/api/services/gradingScales";
import {
  DEFAULT_CTF_NORM,
  gradingSettingsApi,
  MAX_CTF_NORM,
  MIN_CTF_NORM,
} from "@/shared/api/services/gradingSettings";
import { streamsApi } from "@/shared/api/services/streams";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const GLOBAL_ONLY_FILTER = "__GLOBAL__";

export const AdminGradingScalePage = () => {
  const { push } = useToastStore();
  const [allScales, setAllScales] = useState<GradingScale[]>([]);
  const [flows, setFlows] = useState<any[]>([]);

  const [selectedFlowId, setSelectedFlowId] = useState<string>("");

  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ctfNorm, setCtfNorm] = useState<number>(DEFAULT_CTF_NORM);
  const [ctfNormInput, setCtfNormInput] = useState<string>(String(DEFAULT_CTF_NORM));
  const [isSavingNorm, setIsSavingNorm] = useState(false);

  const [form, setForm] = useState<GradingScalePayload>({
    flowId: "",
    gradeName: "A",
    minScore: 0,
    maxScore: 100,
  });

  useEffect(() => {
    void loadFlows();
    void loadData();
  }, []);

  const loadFlows = async () => {
    try {
      const f = await streamsApi.getAll();
      setFlows(f);
    } catch {
      push({ title: "Ошибка загрузки потоков", variant: "error" });
    }
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [data, settings] = await Promise.all([
        gradingScalesApi.getAll(),
        gradingSettingsApi.get().catch(() => null),
      ]);
      const normalized: GradingScale[] = data.map((s: any) => ({
        id: s.id,
        flowId: s.flowId ?? "",
        minScore: Number(s.minScore ?? s.minCoefficient ?? 0),
        maxScore: Number(s.maxScore ?? s.maxCoefficient ?? 0),
        gradeName: String(s.gradeName ?? (s.grade != null ? s.grade : s.description ?? "")),
      }));
      setAllScales(normalized.sort((a, b) => a.minScore - b.minScore));
      if (settings) {
        setCtfNorm(settings.ctfNorm);
        setCtfNormInput(String(settings.ctfNorm));
      }
    } catch {
      push({ title: "Ошибка загрузки шкал оценок", variant: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveCtfNorm = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = ctfNormInput.trim();
    if (!/^\d+$/.test(trimmed)) {
      push({
        title: `Норматив CTF должен быть целым числом от ${MIN_CTF_NORM} до ${MAX_CTF_NORM}`,
        variant: "error",
      });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < MIN_CTF_NORM || parsed > MAX_CTF_NORM) {
      push({
        title: `Норматив CTF должен быть целым числом от ${MIN_CTF_NORM} до ${MAX_CTF_NORM}`,
        variant: "error",
      });
      return;
    }

    setIsSavingNorm(true);
    try {
      const updated = await gradingSettingsApi.update(parsed);
      setCtfNorm(updated.ctfNorm);
      setCtfNormInput(String(updated.ctfNorm));
      push({ title: "Норматив CTF обновлён", variant: "success" });
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : "Ошибка сохранения норматива CTF";
      push({ title: message, variant: "error" });
    } finally {
      setIsSavingNorm(false);
    }
  };

  const validateScale = (currentForm: GradingScalePayload, skipId: string | null): boolean => {
    if (!Number.isFinite(currentForm.minScore) || !Number.isFinite(currentForm.maxScore)) {
      push({ title: "Укажите корректные числовые значения баллов", variant: "error" });
      return false;
    }

    if (currentForm.minScore < 0 || currentForm.maxScore > 100) {
      push({ title: "Баллы должны быть в диапазоне от 0 до 100", variant: "error" });
      return false;
    }

    if (currentForm.minScore >= currentForm.maxScore) {
      push({ title: "Минимальный балл должен быть меньше максимального", variant: "error" });
      return false;
    }

    const targetFlowId = currentForm.flowId || "";
    const overlap = allScales.find((scale) => {
      if (skipId && scale.id === skipId) return false;
      if ((scale.flowId || "") !== targetFlowId) return false;
      return currentForm.minScore < scale.maxScore && currentForm.maxScore > scale.minScore;
    });

    if (overlap) {
      push({ title: "Интервалы баллов не должны пересекаться", variant: "error" });
      return false;
    }

    return true;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const minScore = Number(form.minScore);
    const maxScore = Number(form.maxScore);
    const gradeName = String(form.gradeName ?? "").trim();

    if (!gradeName) {
      push({ title: "Укажите оценку", variant: "error" });
      return;
    }

    const payload: GradingScalePayload = {
      flowId: form.flowId || undefined,
      gradeName,
      minScore,
      maxScore,
    };

    if (!validateScale(payload, editingId)) return;

    setIsSaving(true);
    try {
      if (editingId) {
        await gradingScalesApi.update(editingId, payload);
        push({ title: "Шкала успешно обновлена", variant: "success" });
      } else {
        await gradingScalesApi.create(payload);
        push({ title: "Шкала успешно создана", variant: "success" });
      }
      setIsModalOpen(false);
      void loadData();
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : "Ошибка сохранения шкалы";
      push({ title: message, variant: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (scale: GradingScale) => {
    const raw = scale as any;
    setEditingId(scale.id);
    setForm({
      flowId: scale.flowId || "",
      minScore: Number(scale.minScore ?? raw.minCoefficient ?? 0),
      maxScore: Number(scale.maxScore ?? raw.maxCoefficient ?? 100),
      gradeName: String(
        scale.gradeName ?? (raw.grade != null ? raw.grade : raw.description ?? ""),
      ),
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Вы уверены, что хотите удалить эту шкалу?")) return;
    try {
      await gradingScalesApi.delete(id);
      push({ title: "Шкала удалена", variant: "success" });
      void loadData();
    } catch {
      push({ title: "Ошибка удаления шкалы", variant: "error" });
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    const defaultFlowId =
      selectedFlowId && selectedFlowId !== GLOBAL_ONLY_FILTER ? selectedFlowId : "";
    setForm({ flowId: defaultFlowId, minScore: 85, maxScore: 100, gradeName: "5" });
    setIsModalOpen(true);
  };

  if (isLoading) return <Loader label="Загружаем шкалы оценок..." />;

  const visibleScales = allScales.filter((scale) => {
    if (!selectedFlowId) return true;
    if (selectedFlowId === GLOBAL_ONLY_FILTER) return !scale.flowId;
    return scale.flowId === selectedFlowId;
  });

  const tableRows = visibleScales.map((scale) => ({
    ...scale,
    flowName: scale.flowId
      ? flows.find((f) => f.id === scale.flowId)?.name || "Неизвестно"
      : "Глобальная",
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Шкала оценок (Регламент курса)"
        subtitle="Нормативная шкала перевода итогового показателя S% в оценку (2..5) и пользовательские интервалы"
        actions={
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Создать интервал</span>
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 text-sm">
          <h3 className="m-0 text-base font-semibold text-foreground">
            Нормативная шкала по регламенту курса (Раздел 2.2 и 3.1–3.2)
          </h3>
          <div className="leading-relaxed text-foreground">
            <strong>Формула итогового показателя:</strong>{" "}
            <code className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              S = round(0.50 × L + 0.25 × K + 0.25 × C, 2)
            </code>
            , где{" "}
            <code className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              L = min(Общее_ЛР / 143 × 100, 100)
            </code>
            ,{" "}
            <code className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              K = min(Общее_КТ / 100 × 100, 100)
            </code>
            ,{" "}
            <code className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              C = min(B_CTF / {ctfNorm} × 100, 100)
            </code>
            .
          </div>
          <form
            className="flex flex-col gap-3 rounded-sm border border-border bg-muted/40 p-3 sm:flex-row sm:items-end sm:justify-between"
            onSubmit={handleSaveCtfNorm}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <Input
                label="Норматив CTF (баллов для 100%)"
                type="number"
                min={MIN_CTF_NORM}
                max={MAX_CTF_NORM}
                step={1}
                inputMode="numeric"
                value={ctfNormInput}
                onChange={(e) => setCtfNormInput(e.target.value)}
                className="sm:max-w-[180px]"
              />
              <p className="text-xs text-muted-foreground">
                Целое число от {MIN_CTF_NORM} до 100 000. Изменение сразу пересчитает C%, S% и
                рекомендуемые оценки у всех студентов.
              </p>
            </div>
            <Button
              type="submit"
              className="w-full shrink-0 sm:w-auto"
              disabled={isSavingNorm || ctfNormInput.trim() === String(ctfNorm)}
            >
              {isSavingNorm ? "Сохранение..." : "Сохранить норматив"}
            </Button>
          </form>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-sm border border-emerald-500/30 bg-emerald-500/[0.12] p-3 leading-relaxed text-foreground">
              <strong>Оценка «5» (Отлично):</strong>{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                S ≥ 85.00%
              </code>{" "}
              при условии сдачи 8/8 ЛР,{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                L ≥ 60.00%
              </code>{" "}
              и{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                K ≥ 60.00%
              </code>{" "}
              (иначе оценка ограничивается «4»).
            </div>
            <div className="rounded-sm border border-blue-500/30 bg-blue-500/[0.12] p-3 leading-relaxed text-foreground">
              <strong>Оценка «4» (Хорошо):</strong>{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                70.00% ≤ S &lt; 85.00%
              </code>{" "}
              (при сдаче всех 8/8 ЛР).
            </div>
            <div className="rounded-sm border border-amber-500/30 bg-amber-500/[0.12] p-3 leading-relaxed text-foreground">
              <strong>Оценка «3» (Удовл.):</strong>{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                50.00% ≤ S &lt; 70.00%
              </code>{" "}
              (при сдаче всех 8/8 ЛР).
            </div>
            <div className="rounded-sm border border-red-500/30 bg-red-500/[0.12] p-3 leading-relaxed text-foreground">
              <strong>Оценка «2» (Неудовл.):</strong>{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono text-xs tabular-nums">
                S &lt; 50.00%
              </code>{" "}
              или не приняты все 8 обязательных ЛР (нет допуска).
            </div>
          </div>
          <div className="text-sm text-muted-foreground">
            При добровольной сдаче экзамена (для допущенных студентов, сдавших 8/8 ЛР):{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              G_итог = max(G_курс, G_экзамен)
            </code>
            .
          </div>
        </div>
      </Card>

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 lg:w-72">
            <label className="ui-field">
              <span className="ui-field__label">Фильтр по потоку</span>
              <select
                className="ui-input"
                value={selectedFlowId}
                onChange={(e) => setSelectedFlowId(e.target.value)}
              >
                <option value="">Все шкалы</option>
                <option value={GLOBAL_ONLY_FILTER}>Только глобальные шкалы</option>
                {flows.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          { key: "flowName", title: "Поток" },
          {
            key: "minScore",
            title: "Мин. Балл",
            render: (row) => <span className="tabular-nums">{row.minScore}</span>,
          },
          {
            key: "maxScore",
            title: "Макс. Балл",
            render: (row) => <span className="tabular-nums">{row.maxScore}</span>,
          },
          {
            key: "gradeName",
            title: "Оценка",
            render: (row) => <span className="font-semibold tabular-nums">{row.gradeName}</span>,
          },
          {
            key: "actions",
            title: "Действия",
            render: (row) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  onClick={() => handleEdit(row)}
                  variant="ghost"
                >
                  Редактировать
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  onClick={() => handleDelete(row.id)}
                  variant="danger"
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={tableRows}
      />

      <Modal
        open={isModalOpen}
        title={editingId ? "Редактирование интервала" : "Создание интервала"}
        onClose={() => setIsModalOpen(false)}
      >
        <form className="grid gap-4" onSubmit={handleSubmit}>
          <label className="ui-field">
            <span className="ui-field__label">Поток</span>
            <select
              className="ui-input"
              value={form.flowId}
              onChange={(e) => setForm((curr) => ({ ...curr, flowId: e.target.value }))}
            >
              <option value="">Глобальная (По умолчанию)</option>
              {flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Мин. Балл (0-100)"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={form.minScore}
              onChange={(e) =>
                setForm((curr) => ({
                  ...curr,
                  minScore: e.target.value === "" ? 0 : Number(e.target.value),
                }))
              }
              required
            />
            <Input
              label="Макс. Балл (0-100)"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={form.maxScore}
              onChange={(e) =>
                setForm((curr) => ({
                  ...curr,
                  maxScore: e.target.value === "" ? 0 : Number(e.target.value),
                }))
              }
              required
            />
          </div>
          <Input
            label="Оценка (например, A, B, 5, 4)"
            type="text"
            value={form.gradeName}
            onChange={(e) => setForm((curr) => ({ ...curr, gradeName: e.target.value }))}
            required
          />

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsModalOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
              {isSaving ? "Сохранение..." : "Сохранить"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
