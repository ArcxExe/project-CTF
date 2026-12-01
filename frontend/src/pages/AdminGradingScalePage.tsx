import { useState, useEffect, FormEvent } from "react";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Button } from "@/shared/ui/Button/Button";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Loader } from "@/shared/ui/Loader/Loader";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { gradingScalesApi, GradingScale, GradingScalePayload } from "@/shared/api/services/gradingScales";
import { streamsApi } from "@/shared/api/services/streams";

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
    } catch (e) {
      push({ title: "Ошибка загрузки потоков", variant: "error" });
    }
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await gradingScalesApi.getAll();
      const normalized: GradingScale[] = data.map((s: any) => ({
        id: s.id,
        flowId: s.flowId ?? "",
        minScore: Number(s.minScore ?? s.minCoefficient ?? 0),
        maxScore: Number(s.maxScore ?? s.maxCoefficient ?? 0),
        gradeName: String(s.gradeName ?? (s.grade != null ? s.grade : s.description ?? "")),
      }));
      setAllScales(normalized.sort((a, b) => a.minScore - b.minScore));
    } catch (error) {
      push({ title: "Ошибка загрузки шкал оценок", variant: "error" });
    } finally {
      setIsLoading(false);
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
      const message = error instanceof Error && error.message ? error.message : "Ошибка сохранения шкалы";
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
      gradeName: String(scale.gradeName ?? (raw.grade != null ? raw.grade : raw.description ?? "")),
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Вы уверены, что хотите удалить эту шкалу?")) return;
    try {
      await gradingScalesApi.delete(id);
      push({ title: "Шкала удалена", variant: "success" });
      void loadData();
    } catch (error) {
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
    flowName: scale.flowId ? flows.find(f => f.id === scale.flowId)?.name || "Неизвестно" : "Глобальная",
  }));

  return (
    <div className="page-stack">
      <PageHeader
        title="Шкала оценок (Регламент курса)"
        subtitle="Нормативная шкала перевода итогового показателя S% в оценку (2..5) и пользовательские интервалы"
        actions={<Button onClick={openCreateModal}>Создать интервал</Button>}
      />

      <Card>
        <div style={{ display: "grid", gap: "0.75rem", fontSize: "0.92rem" }}>
          <h3 style={{ margin: 0 }}>Нормативная шкала по регламенту курса (Раздел 2.2 и 3.1–3.2)</h3>
          <div>
            <strong>Формула итогового показателя:</strong>{" "}
            <code>S = round(0.50 × L + 0.25 × K + 0.25 × C, 2)</code>, где{" "}
            <code>L = min(Общее_ЛР / 143 × 100, 100)</code>,{" "}
            <code>K = min(Общее_КТ / 100 × 100, 100)</code>,{" "}
            <code>C = min(B_CTF / 800 × 100, 100)</code>.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem" }}>
            <div style={{ padding: "0.75rem", borderRadius: 8, background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.3)" }}>
              <strong>Оценка «5» (Отлично):</strong> <code>S ≥ 85.00%</code> при условии сдачи 8/8 ЛР, <code>L ≥ 60.00%</code> и <code>K ≥ 60.00%</code> (иначе оценка ограничивается «4»).
            </div>
            <div style={{ padding: "0.75rem", borderRadius: 8, background: "rgba(59,130,246,0.12)", border: "1px solid rgba(59,130,246,0.3)" }}>
              <strong>Оценка «4» (Хорошо):</strong> <code>70.00% ≤ S &lt; 85.00%</code> (при сдаче всех 8/8 ЛР).
            </div>
            <div style={{ padding: "0.75rem", borderRadius: 8, background: "rgba(234,179,8,0.12)", border: "1px solid rgba(234,179,8,0.3)" }}>
              <strong>Оценка «3» (Удовл.):</strong> <code>50.00% ≤ S &lt; 70.00%</code> (при сдаче всех 8/8 ЛР).
            </div>
            <div style={{ padding: "0.75rem", borderRadius: 8, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)" }}>
              <strong>Оценка «2» (Неудовл.):</strong> <code>S &lt; 50.00%</code> или не приняты все 8 обязательных ЛР (нет допуска).
            </div>
          </div>
          <div className="muted">
            При добровольной сдаче экзамена (для допущенных студентов, сдавших 8/8 ЛР): <code>G_итог = max(G_курс, G_экзамен)</code>.
          </div>
        </div>
      </Card>

      <Card>
        <div className="page-stack" style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Фильтр по потоку</label>
            <select
              value={selectedFlowId}
              onChange={(e) => setSelectedFlowId(e.target.value)}
              style={{ padding: '0.5rem', borderRadius: '4px', border: '1px solid #ccc' }}
            >
              <option value="">Все шкалы</option>
              <option value={GLOBAL_ONLY_FILTER}>Только глобальные шкалы</option>
              {flows.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          { key: "flowName", title: "Поток" },
          { key: "minScore", title: "Мин. Балл" },
          { key: "maxScore", title: "Макс. Балл" },
          { key: "gradeName", title: "Оценка" },
          {
            key: "actions",
            title: "Действия",
            render: (row) => (
              <div className="table-actions">
                <Button onClick={() => handleEdit(row)} variant="ghost">Редактировать</Button>
                <Button onClick={() => handleDelete(row.id)} variant="danger">Удалить</Button>
              </div>
            ),
          },
        ]}
        rows={tableRows}
      />

      <Modal open={isModalOpen} title={editingId ? "Редактирование интервала" : "Создание интервала"} onClose={() => setIsModalOpen(false)}>
        <form className="admin-form" onSubmit={handleSubmit}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 500 }}>Поток</label>
            <select
              value={form.flowId}
              onChange={(e: any) => setForm((curr) => ({ ...curr, flowId: e.target.value }))}
              style={{ padding: '0.5rem', borderRadius: '4px', border: '1px solid #ccc', width: '100%', marginBottom: '1rem' }}
            >
              <option value="">Глобальная (По умолчанию)</option>
              {flows.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </div>
          <Input
            label="Мин. Балл (0-100)"
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={form.minScore}
            onChange={(e: any) =>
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
            onChange={(e: any) =>
              setForm((curr) => ({
                ...curr,
                maxScore: e.target.value === "" ? 0 : Number(e.target.value),
              }))
            }
            required
          />
          <Input
            label="Оценка (например, A, B, 5, 4)"
            type="text"
            value={form.gradeName}
            onChange={(e: any) => setForm((curr) => ({ ...curr, gradeName: e.target.value }))}
            required
          />

          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Сохранение..." : "Сохранить"}
          </Button>
        </form>
      </Modal>
    </div>
  );
};
