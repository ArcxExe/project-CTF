import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { Download, Pencil, Plus, Search, Trash2, Upload, User } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { cn } from "@/shared/lib/cn";
import { getCompetitionWindowState } from "@/shared/lib/competitionWindow";
import { compareStudentNames } from "@/shared/lib/sort";
import { connectSseStream } from "@/shared/api/client";
import { adminChallengesApi } from "@/shared/api/services/challenges";
import type { Challenge, TaskImportResultDto } from "@/shared/api/services/challenges";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import { adminPromoCodesApi } from "@/shared/api/services/promoCodes";
import type { PromoCode } from "@/shared/api/services/promoCodes";
import { adminTestsApi } from "@/shared/api/services/tests";
import type { CtfTest, QuizQuestion, QuizOption } from "@/shared/api/services/tests";
import type { Competition, VisibilityScope } from "@/shared/types/competition";
import { studentsApi } from "@/shared/api/services/students";
import type { Group, Stream, Student } from "@/shared/types/education";
import { scoreAdjustmentsApi } from "@/shared/api/services/scoreAdjustments";
import type { ScoreAdjustmentResponse } from "@/shared/api/services/scoreAdjustments";
import { labScoresApi } from "@/shared/api/services/labScores";
import type { LabScore } from "@/shared/api/services/labScores";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import type { LeaderboardRow } from "@/shared/api/services/leaderboard";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownEditor } from "@/shared/ui/MarkdownEditor/MarkdownEditor";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import "./pages.css";

import { groupsApi } from "@/shared/api/services/groups";
import {
  DEFAULT_CTF_NORM,
  MAX_CTF_NORM,
  MIN_CTF_NORM,
} from "@/shared/api/services/gradingSettings";
import { streamsApi } from "@/shared/api/services/streams";
import { AcademicResetModal } from "@/features/academic/ui/AcademicResetModal";
import { AudienceScopeFields, formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
import { GradebookView } from "@/features/gradebook/GradebookView";
import { TestConstructorModal } from "@/features/tests/ui/TestConstructorModal";
import { QuizReviewModal } from "@/features/tests/ui/QuizReviewModal";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";

const STUDENT_STATUS_LABELS: Record<string, string> = {
  active: "Активен",
  pending_binding_verification: "Ожидает подтверждения",
  blocked: "Заблокирован",
  disqualified: "Дисквалифицирован",
};

const formatStudentStatus = (status?: string) =>
  (status ? STUDENT_STATUS_LABELS[status.toLowerCase()] : undefined) || status || "—";

const formatLabAdmission = (gbRow?: GradebookRowDto, score?: number) => {
  if (!gbRow) return "Не подтверждён";
  if (gbRow.isEligible) {
    return gbRow.acceptedLabsCount >= 8
      ? "Допущен (8/8 ЛР)"
      : `Допущен вручную (${gbRow.acceptedLabsCount}/8 ЛР)`;
  }
  if (gbRow.acceptedLabsCount === 0 && (score ?? gbRow.totalLab) > 0) {
    return "Нет допуска (0/8 — зачёт не подтверждён)";
  }
  return `Нет допуска (${gbRow.acceptedLabsCount}/8 ЛР)`;
};


export const testStatusLabels: Record<CtfTest["status"], string> = {
  draft: "Черновик",
  published: "Опубликовано",
  archived: "Архив",
};

const formatDateTime = (value?: string) => (value ? new Date(value).toLocaleString("ru-RU") : "—");

const CUSTOM_TASK_OPTION = "__custom__";
const DEFAULT_TASK_CATEGORIES = [
  "Linux",
  "Recon",
  "Auth",
  "Network",
  "Web",
  "Crypto",
  "Containers",
  "Forensics",
] as const;
const DEFAULT_TASK_BANKS = ["GLOBAL", "G1", "G2", "G3"] as const;
const DEFAULT_TASK_WAVES = [1, 2, 3, 4, 5] as const;

const emptyTaskForm = {
  taskCode: "",
  title: "",
  description: "",
  baseScore: "100",
  flag: "",
  category: "",
  difficulty: "easy",
  isFirstBloodOnly: false,
  bankId: "GLOBAL",
  pool: "MAIN",
  wave: "",
  artifactUrl: "",
  solutionInternal: "",
};

const AdminTasksManagerPage = () => {
  const { push } = useToastStore();
  const [tasks, setTasks] = useState<Challenge[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [poolFilter, setPoolFilter] = useState("");
  const [bankFilter, setBankFilter] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Challenge | null>(null);
  const [previousFlag, setPreviousFlag] = useState<string>("");
  const [isFlagHashed, setIsFlagHashed] = useState(false);
  const [isLoadingSecrets, setIsLoadingSecrets] = useState(false);
  // Monotonic id of the latest getFlag() request; stale responses are ignored (issue #128).
  const secretsRequestRef = useRef(0);
  const [form, setForm] = useState(emptyTaskForm);
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [isCustomBank, setIsCustomBank] = useState(false);
  const [isCustomWave, setIsCustomWave] = useState(false);

  // Bulk Import Modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importCompetitionId, setImportCompetitionId] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<TaskImportResultDto | null>(null);

  const loadTasksData = async () => {
    const [challengeRows, competitionRows] = await Promise.all([
      adminChallengesApi.getAll(),
      adminCompetitionsApi.getAll(),
    ]);
    setTasks(challengeRows);
    setCompetitions(competitionRows);
  };

  useEffect(() => {
    void loadTasksData()
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить задания",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  const categories = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.category?.trim()).filter((c): c is string => Boolean(c)))).sort(),
    [tasks],
  );

  const taskCategoryOptions = useMemo(() => {
    const existing = tasks
      .map((t) => t.category?.trim())
      .filter((c): c is string => Boolean(c));
    return Array.from(new Set([...DEFAULT_TASK_CATEGORIES, ...existing]));
  }, [tasks]);

  const banks = useMemo(
    () =>
      Array.from(
        new Set([
          ...DEFAULT_TASK_BANKS,
          ...tasks
            .map((t) => t.bankId?.trim().toUpperCase())
            .filter((b): b is string => Boolean(b)),
        ]),
      ),
    [tasks],
  );

  const waveOptions = useMemo(() => {
    const existing = tasks
      .map((t) => t.wave)
      .filter((w): w is number => typeof w === "number" && Number.isInteger(w) && w > 0);
    return Array.from(new Set([...DEFAULT_TASK_WAVES, ...existing])).sort((a, b) => a - b);
  }, [tasks]);

  const resetCustomFieldModes = () => {
    setIsCustomCategory(false);
    setIsCustomBank(false);
    setIsCustomWave(false);
  };

  const competitionTitlesByTaskId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const comp of competitions) {
      const taskIds = comp.taskIds ?? comp.tasks?.map((t) => t.id) ?? [];
      for (const taskId of taskIds) {
        const list = map.get(taskId);
        if (list) {
          list.push(comp.title);
        } else {
          map.set(taskId, [comp.title]);
        }
      }
    }
    return map;
  }, [competitions]);

  const filteredTasks = useMemo(
    () =>
      tasks.filter((task) => {
        const matchesSearch = [
          task.taskCode,
          task.title,
          task.description,
          task.category,
          task.difficulty,
          task.bankId,
          task.pool,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase());
        const matchesCategory = categoryFilter ? task.category === categoryFilter : true;
        const matchesPool = poolFilter ? (task.pool || "MAIN").toUpperCase() === poolFilter : true;
        const matchesBank = bankFilter ? (task.bankId || "GLOBAL").toUpperCase() === bankFilter : true;
        return matchesSearch && matchesCategory && matchesPool && matchesBank;
      }),
    [search, categoryFilter, poolFilter, bankFilter, tasks],
  );

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);

    try {
      const parsedWave = form.wave.trim() ? Number(form.wave.trim()) : undefined;
      const attachments = form.artifactUrl
        .split(/[;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        taskCode: form.taskCode.trim() || undefined,
        title: form.title,
        description: form.description || undefined,
        category: form.category.trim() || undefined,
        difficulty: form.difficulty,
        baseScore: Number(form.baseScore),
        flag: form.flag,
        isFirstBloodOnly: form.isFirstBloodOnly,
        bankId: form.bankId.trim().toUpperCase() || "GLOBAL",
        pool: form.pool || "MAIN",
        wave: parsedWave != null && Number.isInteger(parsedWave) && parsedWave >= 1 ? parsedWave : undefined,
        attachments,
        solutionInternal: form.solutionInternal || undefined,
      };

      if (editingTask) {
        const updated = await adminChallengesApi.update(editingTask.id, payload);
        setTasks((current) => current.map((item) => (item.id === editingTask.id ? updated : item)));
        push({ title: "Задание обновлено", variant: "success" });
      } else {
        const created = await adminChallengesApi.create(payload);
        setTasks((current) => [created, ...current]);
        push({ title: "Задание создано", variant: "success" });
      }

      setForm(emptyTaskForm);
      resetCustomFieldModes();
      setEditingTask(null);
      setPreviousFlag("");
      setIsFlagHashed(false);
      setIsModalOpen(false);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить задание",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditClick = async (task: Challenge) => {
    const categoryVal = task.category?.trim() || "";
    const bankVal = (task.bankId || "GLOBAL").trim().toUpperCase();
    const waveVal = task.wave != null ? String(task.wave) : "";

    setEditingTask(task);
    setForm({
      taskCode: task.taskCode || "",
      title: task.title,
      description: task.description || "",
      baseScore: String(task.baseScore),
      flag: "",
      category: categoryVal,
      difficulty: task.difficulty || "easy",
      isFirstBloodOnly: Boolean(task.isFirstBloodOnly),
      bankId: bankVal,
      pool: task.pool || "MAIN",
      wave: waveVal,
      artifactUrl: (task.attachments || []).join("; "),
      solutionInternal: "",
    });
    setIsCustomCategory(Boolean(categoryVal) && !taskCategoryOptions.includes(categoryVal));
    setIsCustomBank(Boolean(bankVal) && !banks.includes(bankVal));
    setIsCustomWave(Boolean(waveVal) && !waveOptions.includes(Number(waveVal)));
    setPreviousFlag("");
    setIsFlagHashed(false);
    setIsModalOpen(true);

    const requestId = ++secretsRequestRef.current;
    setIsLoadingSecrets(true);

    try {
      const response = await adminChallengesApi.getFlag(task.id);
      if (requestId !== secretsRequestRef.current) return;
      setIsFlagHashed(Boolean(response.flagHashed));
      setPreviousFlag(response.flag);
      setForm((current) => ({
        ...current,
        flag: response.flag,
        solutionInternal: response.solutionInternal ?? "",
      }));
    } catch (err) {
      if (requestId !== secretsRequestRef.current) return;
      console.error("Failed to load task flag", err);
      push({
        title: err instanceof Error ? err.message : "Не удалось загрузить флаг задания",
        variant: "error",
      });
    } finally {
      if (requestId === secretsRequestRef.current) {
        setIsLoadingSecrets(false);
      }
    }
  };

  const handleDelete = async (task: Challenge) => {
    if (!window.confirm(`Удалить задание "${task.title}"?`)) {
      return;
    }

    try {
      await adminChallengesApi.delete(task.id);
      setTasks((current) => current.filter((item) => item.id !== task.id));
      push({ title: "Задание удалено", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить задание",
        variant: "error",
      });
    }
  };

  const handleRunImport = async (dryRun: boolean) => {
    if (!importFile) {
      push({ title: "Выберите файл .xlsx или .csv", variant: "error" });
      return;
    }
    setIsImporting(true);
    try {
      const res = await adminChallengesApi.importTasks(importFile, {
        dryRun,
        competitionId: importCompetitionId || undefined,
      });
      setImportResult(res);

      if (res.errors.length > 0) {
        push({
          title: `Найдено ошибок: ${res.errors.length}. Импорт не выполнен.`,
          variant: "error",
        });
      } else if (dryRun) {
        push({
          title: `Проверка завершена: новых ${res.createdCount}, обновлений ${res.updatedCount}`,
          variant: "success",
        });
      } else {
        push({
          title: `Импорт завершён: добавлено ${res.createdCount}, обновлено ${res.updatedCount}`,
          variant: "success",
        });
        await loadTasksData();
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось выполнить импорт",
        variant: "error",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await adminChallengesApi.downloadTemplate();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скачать шаблон",
        variant: "error",
      });
    }
  };

  const handleExportTasks = async () => {
    try {
      await adminChallengesApi.exportTasks();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось экспортировать задания",
        variant: "error",
      });
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем задания..." />;
  }

  const mainPoolTasksCount = tasks.filter((t) => (t.pool || "MAIN").toUpperCase() !== "RESERVE").length;
  const reservePoolTasksCount = tasks.filter((t) => (t.pool || "MAIN").toUpperCase() === "RESERVE").length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Задания"
        subtitle="Банк CTF-заданий из backend API: создание, массовый импорт (.xlsx / .csv), экспорт и публикация."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void handleDownloadTemplate()}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Шаблон (.xlsx)</span>
            </Button>
            <Button variant="secondary" onClick={() => void handleExportTasks()}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Экспорт (.xlsx)</span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setImportFile(null);
                setImportResult(null);
                setIsImportModalOpen(true);
              }}
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Импорт (.xlsx / .csv)</span>
            </Button>
            <Button
              onClick={() => {
                secretsRequestRef.current += 1;
                setIsLoadingSecrets(false);
                setEditingTask(null);
                setPreviousFlag("");
                setIsFlagHashed(false);
                setForm(emptyTaskForm);
                resetCustomFieldModes();
                setIsModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Создать задание</span>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">Всего в банке</span>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {tasks.length}
            </strong>
          </div>
        </Card>
        <Card>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              Основной пул (MAIN / RESERVE)
            </span>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {mainPoolTasksCount} / {reservePoolTasksCount}
            </strong>
          </div>
        </Card>
        <Card className="sm:col-span-2 lg:col-span-1">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">Баллов всего</span>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {tasks.reduce((sum, task) => sum + task.baseScore, 0)}
            </strong>
          </div>
        </Card>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 sm:col-span-2 lg:flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="Код (IR-013), название, категория, описание"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
          </div>
          <div className="min-w-0 lg:w-52">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Категория</span>
              <select
                className="ui-input"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">Все категории</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="min-w-0 lg:w-40">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Пул</span>
              <select
                className="ui-input"
                value={poolFilter}
                onChange={(e) => setPoolFilter(e.target.value)}
              >
                <option value="">Все пулы</option>
                <option value="MAIN">MAIN</option>
                <option value="RESERVE">RESERVE</option>
              </select>
            </label>
          </div>
          <div className="min-w-0 lg:w-40">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Банк</span>
              <select
                className="ui-input"
                value={bankFilter}
                onChange={(e) => setBankFilter(e.target.value)}
              >
                <option value="">Все банки</option>
                {banks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          {
            key: "taskCode",
            title: "Код",
            render: (task) => (
              <span className="font-mono text-xs tabular-nums">{task.taskCode || "—"}</span>
            ),
          },
          { key: "title", title: "Задание" },
          { key: "category", title: "Категория", render: (task) => task.category || "—" },
          {
            key: "difficulty",
            title: "Сложность",
            render: (task) => {
              const diffLabels: Record<string, string> = {
                easy: "Легко",
                medium: "Средне",
                hard: "Сложно",
              };
              return diffLabels[task.difficulty || ""] || task.difficulty || "—";
            },
          },
          {
            key: "baseScore",
            title: "Баллы",
            render: (task) => <span className="tabular-nums">{task.baseScore}</span>,
          },
          {
            key: "pool",
            title: "Пул / Банк",
            render: (task) => `${task.pool || "MAIN"} · ${task.bankId || "GLOBAL"}`,
          },
          {
            key: "isFirstBloodOnly",
            title: "Режим",
            render: (task) => (
              <Badge tone={task.isFirstBloodOnly ? "warning" : "neutral"}>
                {task.isFirstBloodOnly ? "Только First Blood" : "Обычный"}
              </Badge>
            ),
          },
          {
            key: "competitionId",
            title: "Соревнования",
            render: (task) => {
              const linkedTitles = competitionTitlesByTaskId.get(task.id);
              return linkedTitles && linkedTitles.length > 0 ? linkedTitles.join(", ") : "—";
            },
          },
          {
            key: "actions",
            title: "Действия",
            render: (task) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="secondary"
                  onClick={() => handleEditClick(task)}
                >
                  Редактировать
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={() => void handleDelete(task)}
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={filteredTasks}
      />

      <Modal
        open={isImportModalOpen}
        title="Массовый импорт заданий (.xlsx, .csv)"
        onClose={() => setIsImportModalOpen(false)}
      >
        <div className="space-y-4">
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Поддерживаются таблицы Excel (<code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">.xlsx</code>) и{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">.csv</code> (UTF-8) с заголовками:{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">task_id</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">title</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">description</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">category</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">difficulty</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">points</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">first_blood_only</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">flag</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">bank_id</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">pool</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">wave</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">artifact_url</code>,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">solution_internal</code>. Повторный импорт с тем же{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">task_id</code> обновляет задание без дублей.
            Нижние сводные таблицы плана автоматически игнорируются. Рекомендуемый шаблон флага:{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">CTF{"{...}"}</code> (произвольный формат также допускается, а в диагностике Dry-Run полные значения
            флагов не раскрываются).
          </p>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Автоматически привязать пул MAIN к соревнованию (опционально)</span>
            <select
              className="ui-input"
              value={importCompetitionId}
              onChange={(e) => setImportCompetitionId(e.target.value)}
            >
              <option value="">Не привязывать (только загрузить в банк)</option>
              {competitions.map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.title}
                </option>
              ))}
            </select>
          </label>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Файл таблицы (.xlsx или .csv)</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              className="ui-input"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] ?? null);
                setImportResult(null);
              }}
            />
          </label>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:flex-wrap sm:justify-end sm:gap-3">
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsImportModalOpen(false)}
            >
              Закрыть
            </Button>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              disabled={!importFile || isImporting}
              onClick={() => void handleRunImport(true)}
            >
              {isImporting ? "Проверяем..." : "Проверить (Dry-Run)"}
            </Button>
            <Button
              className="w-full sm:w-auto"
              disabled={!importFile || isImporting}
              onClick={() => void handleRunImport(false)}
            >
              {isImporting ? "Импортируем..." : "Импортировать"}
            </Button>
          </div>

          {importResult && (
            <Card>
              <div className="space-y-3 text-sm">
                <strong className="block text-foreground">
                  {importResult.dryRun ? "Результат проверки (Dry-Run)" : "Результат импорта"}
                </strong>
                <div className="leading-relaxed text-foreground tabular-nums">
                  Новых: <strong>{importResult.createdCount}</strong> · Обновлено:{" "}
                  <strong>{importResult.updatedCount}</strong> · MAIN: <strong>{importResult.mainPoolCount}</strong> ·
                  RESERVE: <strong>{importResult.reservePoolCount}</strong> · Сумма баллов:{" "}
                  <strong>{importResult.totalPoints}</strong> · Пропущено строк:{" "}
                  <strong>{importResult.skippedRows}</strong>
                  {importCompetitionId && (
                    <>
                      {" "}
                      · Привязано к соревнованию: <strong>{importResult.linkedToCompetitionCount}</strong>
                    </>
                  )}
                </div>

                {importResult.errors.length > 0 && (
                  <div className="text-danger">
                    <strong>Ошибки ({importResult.errors.length}):</strong>
                    <ul className="mt-1 max-h-36 list-disc space-y-1 overflow-y-auto pl-5">
                      {importResult.errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {importResult.warnings.length > 0 && (
                  <div className="text-warning">
                    <strong>Предупреждения ({importResult.warnings.length}):</strong>
                    <ul className="mt-1 max-h-36 list-disc space-y-1 overflow-y-auto pl-5">
                      {importResult.warnings.map((warn, idx) => (
                        <li key={idx}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </Modal>

      <Modal
        open={isModalOpen}
        size="lg"
        title={editingTask ? "Редактировать задание" : "Новое задание"}
        onClose={() => {
          secretsRequestRef.current += 1;
          setIsLoadingSecrets(false);
          setIsModalOpen(false);
          setEditingTask(null);
          setPreviousFlag("");
          setForm(emptyTaskForm);
          resetCustomFieldModes();
        }}
      >
        <form className="space-y-4" onSubmit={handleCreate}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Код задания (task_id)"
              placeholder="IR-013"
              value={form.taskCode}
              onChange={(event) => setForm((current) => ({ ...current, taskCode: event.target.value }))}
            />
            <Input
              label="Название"
              value={form.title}
              onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
              required
            />
          </div>

          <MarkdownEditor
            label="Описание (Markdown)"
            rows={10}
            value={form.description}
            onChange={(value) => setForm((current) => ({ ...current, description: value }))}
            placeholder="Опишите условие задания. Для логов, конфигов и кода используйте блоки ```...```"
          />

          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <div className="ui-field min-w-0">
              <label htmlFor="task-form-category" className="ui-field__label">
                Категория
              </label>
              <select
                id="task-form-category"
                className="ui-input"
                value={isCustomCategory ? CUSTOM_TASK_OPTION : form.category}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  if (nextValue === CUSTOM_TASK_OPTION) {
                    setIsCustomCategory(true);
                    setForm((current) => ({ ...current, category: "" }));
                  } else {
                    setIsCustomCategory(false);
                    setForm((current) => ({ ...current, category: nextValue }));
                  }
                }}
              >
                <option value="">Без категории</option>
                {taskCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value={CUSTOM_TASK_OPTION}>Другая категория...</option>
              </select>
              {isCustomCategory && (
                <input
                  type="text"
                  className="ui-input"
                  aria-label="Своя категория"
                  placeholder="Введите название категории"
                  value={form.category}
                  onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                />
              )}
            </div>

            <label className="ui-field min-w-0">
              <span className="ui-field__label">Сложность</span>
              <select
                className="ui-input"
                value={form.difficulty}
                onChange={(event) => setForm((current) => ({ ...current, difficulty: event.target.value }))}
              >
                <option value="easy">Легко</option>
                <option value="medium">Средне</option>
                <option value="hard">Сложно</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Баллы"
              type="number"
              min={1}
              value={form.baseScore}
              onChange={(event) => setForm((current) => ({ ...current, baseScore: event.target.value }))}
              required
            />
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-foreground md:mt-6">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-primary"
                checked={form.isFirstBloodOnly}
                onChange={(event) => setForm((current) => ({ ...current, isFirstBloodOnly: event.target.checked }))}
              />
              <span>Только первое решение (First Blood)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
            <div className="ui-field min-w-0">
              <label htmlFor="task-form-bank" className="ui-field__label">
                Банк (bank_id)
              </label>
              <select
                id="task-form-bank"
                className="ui-input"
                value={isCustomBank ? CUSTOM_TASK_OPTION : form.bankId}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  if (nextValue === CUSTOM_TASK_OPTION) {
                    setIsCustomBank(true);
                    setForm((current) => ({ ...current, bankId: "" }));
                  } else {
                    setIsCustomBank(false);
                    setForm((current) => ({ ...current, bankId: nextValue }));
                  }
                }}
              >
                {banks.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
                <option value={CUSTOM_TASK_OPTION}>Другой банк...</option>
              </select>
              {isCustomBank && (
                <input
                  type="text"
                  className="ui-input"
                  aria-label="Свой банк (bank_id)"
                  placeholder="Например, G4"
                  value={form.bankId}
                  onChange={(event) => setForm((current) => ({ ...current, bankId: event.target.value }))}
                />
              )}
            </div>
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Пул (pool)</span>
              <select
                className="ui-input"
                value={form.pool}
                onChange={(event) => setForm((current) => ({ ...current, pool: event.target.value }))}
              >
                <option value="MAIN">MAIN (Основной)</option>
                <option value="RESERVE">RESERVE (Резерв, скрыт от студентов)</option>
              </select>
            </label>
            <div className="ui-field min-w-0">
              <label htmlFor="task-form-wave" className="ui-field__label">
                Волна (wave)
              </label>
              <select
                id="task-form-wave"
                className="ui-input"
                value={isCustomWave ? CUSTOM_TASK_OPTION : form.wave}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  if (nextValue === CUSTOM_TASK_OPTION) {
                    setIsCustomWave(true);
                    setForm((current) => ({ ...current, wave: "" }));
                  } else {
                    setIsCustomWave(false);
                    setForm((current) => ({ ...current, wave: nextValue }));
                  }
                }}
              >
                <option value="">Без волны</option>
                {waveOptions.map((wave) => (
                  <option key={wave} value={String(wave)}>
                    Волна {wave}
                  </option>
                ))}
                <option value={CUSTOM_TASK_OPTION}>Другая волна...</option>
              </select>
              {isCustomWave && (
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="ui-input"
                  aria-label="Свой номер волны"
                  placeholder="Например, 6"
                  value={form.wave}
                  onChange={(event) => setForm((current) => ({ ...current, wave: event.target.value }))}
                />
              )}
            </div>
          </div>

          <Input
            label="Ссылка на артефакт (artifact_url)"
            placeholder="https://... (несколько через ;)"
            value={form.artifactUrl}
            onChange={(event) => setForm((current) => ({ ...current, artifactUrl: event.target.value }))}
          />

          <Input
            label="Флаг (рекомендуемый шаблон CTF{...}, произвольный формат также допускается)"
            placeholder={
              editingTask
                ? isFlagHashed
                  ? "Флаг уже сохранён (хеш). Оставьте пустым, чтобы не менять"
                  : "Введите флаг повторно для сохранения изменений"
                : "CTF{example}"
            }
            value={form.flag}
            onChange={(event) => setForm((current) => ({ ...current, flag: event.target.value }))}
            disabled={isLoadingSecrets}
            required={!editingTask || !isFlagHashed}
          />
          {editingTask && isFlagHashed && !form.flag.trim() && (
            <div className="text-xs text-muted-foreground">
              Флаг сохранён в защищённом виде (хеш). Оставьте поле пустым, чтобы сохранить текущий флаг, или введите новый для замены.
            </div>
          )}
          {form.flag.trim().length > 0 &&
            (!form.flag.trim().startsWith("CTF{") || !form.flag.trim().endsWith("}")) && (
              <div className="rounded-sm border border-amber-500/30 bg-amber-500/[0.12] px-3 py-2 text-xs leading-relaxed text-warning">
                Предупреждение: флаг не соответствует рекомендуемому шаблону CTF{"{...}"}. Задание будет сохранено и примет этот ответ в точном виде (аналогично импорту).
              </div>
            )}
          {editingTask && previousFlag && (
            <div className="text-xs text-muted-foreground">
              Предыдущий ответ: <strong className="font-mono text-primary">{previousFlag}</strong>
            </div>
          )}

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Внутренний разбор решения (solution_internal, скрыто от студентов)</span>
            <textarea
              className="ui-input ui-textarea"
              rows={2}
              value={form.solutionInternal}
              onChange={(event) => setForm((current) => ({ ...current, solutionInternal: event.target.value }))}
              disabled={isLoadingSecrets}
            />
          </label>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => {
                secretsRequestRef.current += 1;
                setIsLoadingSecrets(false);
                setIsModalOpen(false);
                setEditingTask(null);
                setPreviousFlag("");
                setIsFlagHashed(false);
                setForm(emptyTaskForm);
                resetCustomFieldModes();
              }}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={isSaving || isLoadingSecrets}
            >
              {isSaving ? "Сохраняем..." : isLoadingSecrets ? "Загружаем флаг..." : editingTask ? "Сохранить" : "Создать"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const AdminTestsManagerPage = () => {
  const { push } = useToastStore();
  const [tests, setTests] = useState<CtfTest[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedTestId, setSelectedTestId] = useState("");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);

  // Quiz Question Constructor states
  const [isConstructorOpen, setIsConstructorOpen] = useState(false);
  const [constructorTest, setConstructorTest] = useState<CtfTest | null>(null);
  const [reviewTest, setReviewTest] = useState<CtfTest | null>(null);
  const [pendingReviewCounts, setPendingReviewCounts] = useState<Record<string, number>>({});
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [isQuestionsLoading, setIsQuestionsLoading] = useState(false);
  const constructorRequestIdRef = useRef(0);

  const [questionForm, setQuestionForm] = useState({
    text: "",
    description: "",
    type: "RADIO" as QuizQuestion["type"],
    points: "10",
  });
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  const [optionForm, setOptionForm] = useState({
    text: "",
    isCorrect: false,
    sequenceOrder: "1",
  });
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: "",
    description: "",
    status: "draft" as CtfTest["status"],
    type: "LECTURE" as "LECTURE" | "CONTROL_POINT",
    ktNumber: "",
    timeLimitMinutes: "30",
    passingScore: "50",
    competitionId: "",
    visibilityScope: "ALL" as VisibilityScope,
    targetFlowIds: [] as string[],
    targetGroupIds: [] as string[],
  });

  const computeNextSequenceOrder = (opts: QuizOption[] | undefined): number => {
    if (!opts || opts.length === 0) {
      return 1;
    }
    const maxExisting = opts.reduce((max, opt) => Math.max(max, opt.sequenceOrder ?? 0), 0);
    return Math.max(opts.length + 1, maxExisting + 1);
  };

  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setQuestionForm({
      text: "",
      description: "",
      type: "RADIO",
      points: "10",
    });
  };

  const resetOptionForm = (nextSequenceOrder = 1) => {
    setEditingOptionId(null);
    setOptionForm({
      text: "",
      isCorrect: false,
      sequenceOrder: String(Math.max(1, nextSequenceOrder)),
    });
  };

  const refreshPendingReviewCounts = async () => {
    try {
      const counts = await adminTestsApi.getPendingReviewCounts();
      setPendingReviewCounts(counts || {});
    } catch {
      // Non-blocking badge count
    }
  };

  const loadData = async () => {
    try {
      const [testRows, competitionRows, streamRows, groupRows, pendingCounts] = await Promise.all([
        adminTestsApi.getAll(),
        adminCompetitionsApi.getAll(),
        streamsApi.getAll().catch(() => [] as Stream[]),
        groupsApi.getAll().catch(() => [] as Group[]),
        adminTestsApi.getPendingReviewCounts().catch(() => ({} as Record<string, number>)),
      ]);
      setTests(testRows);
      setCompetitions(competitionRows);
      setStreams(streamRows);
      setGroups(groupRows);
      setPendingReviewCounts(pendingCounts);
      setSelectedTestId(testRows[0]?.id ?? "");
    } catch (error: unknown) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить данные",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [push]);

  const filteredTests = useMemo(
    () =>
      tests.filter((test) =>
        [test.title, test.description, test.status].join(" ").toLowerCase().includes(search.toLowerCase()),
      ),
    [search, tests],
  );

  const handleCreateClick = () => {
    setEditingTestId(null);
    setForm({
      title: "",
      description: "",
      status: "draft",
      type: "LECTURE",
      ktNumber: "",
      timeLimitMinutes: "30",
      passingScore: "50",
      competitionId: "",
      visibilityScope: "ALL",
      targetFlowIds: [],
      targetGroupIds: [],
    });
    setIsModalOpen(true);
  };

  const handleEditTest = (test: CtfTest) => {
    setEditingTestId(test.id);
    setForm({
      title: test.title,
      description: test.description || "",
      status: test.status,
      type: test.type || "LECTURE",
      ktNumber: test.ktNumber != null ? String(test.ktNumber) : "",
      timeLimitMinutes: String(test.timeLimitMinutes),
      passingScore: String(test.passingScore ?? 50),
      competitionId: test.competitionId || "",
      visibilityScope: test.visibilityScope ?? "ALL",
      targetFlowIds: test.targetFlowIds ?? [],
      targetGroupIds: test.targetGroupIds ?? [],
    });
    setIsModalOpen(true);
  };

  const handleDeleteTest = async (id: string) => {
    if (!window.confirm("Вы действительно хотите удалить этот тест?")) {
      return;
    }

    try {
      await adminTestsApi.delete(id);
      setTests((current) => current.filter((t) => t.id !== id));
      if (selectedTestId === id) {
        setSelectedTestId("");
      }
      push({ title: "Тест удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить тест",
        variant: "error",
      });
    }
  };

  const handleStatusChange = async (test: CtfTest, newStatus: CtfTest["status"]) => {
    try {
      const updated = await adminTestsApi.update(test.id, {
        title: test.title,
        description: test.description || undefined,
        status: newStatus,
        type: test.type,
        ktNumber: test.ktNumber,
        timeLimitMinutes: test.timeLimitMinutes,
        passingScore: test.passingScore,
        competitionId: test.competitionId || undefined,
        visibilityScope: test.visibilityScope ?? "ALL",
        targetFlowIds: test.targetFlowIds ?? [],
        targetGroupIds: test.targetGroupIds ?? [],
      });
      setTests((current) => current.map((t) => (t.id === test.id ? updated : t)));
      push({ title: "Статус теста обновлен", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить статус",
        variant: "error",
      });
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      form.visibilityScope === "TARGETED" &&
      form.targetFlowIds.length === 0 &&
      form.targetGroupIds.length === 0
    ) {
      push({ title: "Выберите хотя бы один поток или группу", variant: "error" });
      return;
    }
    setIsSaving(true);

    const parsedPassingScore = form.passingScore.trim() !== "" ? Math.max(0, Number(form.passingScore)) : undefined;
    const payload = {
      title: form.title,
      description: form.description || undefined,
      status: form.status,
      type: form.type,
      ktNumber: form.type === "CONTROL_POINT" && form.ktNumber ? Number(form.ktNumber) : null,
      timeLimitMinutes: Number(form.timeLimitMinutes),
      passingScore: parsedPassingScore !== undefined && Number.isFinite(parsedPassingScore) ? parsedPassingScore : undefined,
      competitionId: form.competitionId || undefined,
      visibilityScope: form.visibilityScope,
      targetFlowIds: form.visibilityScope === "TARGETED" ? form.targetFlowIds : [],
      targetGroupIds: form.visibilityScope === "TARGETED" ? form.targetGroupIds : [],
    };

    try {
      if (editingTestId) {
        const updated = await adminTestsApi.update(editingTestId, payload);
        setTests((current) => current.map((t) => (t.id === editingTestId ? updated : t)));
        push({ title: "Тест обновлен", variant: "success" });
      } else {
        const created = await adminTestsApi.create(payload);
        setTests((current) => [created, ...current]);
        setSelectedTestId(created.id);
        push({ title: "Тест создан", variant: "success" });
      }
      setForm({
        title: "",
        description: "",
        status: "draft",
        type: "LECTURE",
        ktNumber: "",
        timeLimitMinutes: "30",
        passingScore: "50",
        competitionId: "",
        visibilityScope: "ALL",
        targetFlowIds: [],
        targetGroupIds: [],
      });
      setIsModalOpen(false);
      setEditingTestId(null);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить тест",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseQuestionsConstructor = () => {
    constructorRequestIdRef.current += 1;
    setIsConstructorOpen(false);
    setIsQuestionsLoading(false);
    setConstructorTest(null);
    setQuestions([]);
    setSelectedQuestionId(null);
    resetQuestionForm();
    resetOptionForm(1);
  };

  // Quiz Question Constructor handlers
  const handleOpenQuestionsConstructor = (test: CtfTest) => {
    const requestId = constructorRequestIdRef.current + 1;
    constructorRequestIdRef.current = requestId;
    setConstructorTest(test);
    setQuestions([]);
    setSelectedQuestionId(null);
    resetQuestionForm();
    resetOptionForm(1);
    setIsQuestionsLoading(true);
    setIsConstructorOpen(true);

    void adminTestsApi.getAdminQuestions(test.id)
      .then((data) => {
        if (constructorRequestIdRef.current !== requestId) return;
        setQuestions(data);
        if (data.length > 0) {
          setSelectedQuestionId(data[0].id);
          resetOptionForm(computeNextSequenceOrder(data[0].options));
        }
      })
      .catch((error: unknown) => {
        if (constructorRequestIdRef.current !== requestId) return;
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить вопросы теста",
          variant: "error",
        });
      })
      .finally(() => {
        if (constructorRequestIdRef.current === requestId) {
          setIsQuestionsLoading(false);
        }
      });
  };

  const handleSelectQuestion = (q: QuizQuestion) => {
    if (selectedQuestionId !== q.id) {
      setSelectedQuestionId(q.id);
      resetOptionForm(computeNextSequenceOrder(q.options));
      if (editingQuestionId && editingQuestionId !== q.id) {
        resetQuestionForm();
      }
    }
  };

  const handleStartEditQuestion = (q: QuizQuestion) => {
    setSelectedQuestionId(q.id);
    setEditingQuestionId(q.id);
    setQuestionForm({
      text: q.text,
      description: q.description ?? "",
      type: q.type,
      points: String(q.points),
    });
    resetOptionForm(computeNextSequenceOrder(q.options));
  };

  const handleCancelEditQuestion = () => {
    resetQuestionForm();
  };

  const syncTestQuestionStats = (testId: string, updatedQuestions: QuizQuestion[]) => {
    const qCount = updatedQuestions.length;
    const maxScore = updatedQuestions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
    setTests((current) =>
      current.map((t) => (t.id === testId ? { ...t, questionsCount: qCount, maxScore } : t))
    );
  };

  const handleSaveQuestion = async (event: FormEvent) => {
    event.preventDefault();
    if (!constructorTest) return;
    setIsSaving(true);

    try {
      if (editingQuestionId) {
        const existingQuestion = questions.find((q) => q.id === editingQuestionId);
        if (!existingQuestion) {
          resetQuestionForm();
          return;
        }
        const updated = await adminTestsApi.updateQuestion(editingQuestionId, {
          text: questionForm.text,
          description: questionForm.description,
          type: questionForm.type,
          points: Number(questionForm.points),
          ordering: existingQuestion.ordering || 1,
        });
        let updatedOptions = existingQuestion.options;
        if (updated.type === "RADIO") {
          let seenCorrect = false;
          updatedOptions = existingQuestion.options.map((opt) => {
            if (opt.isCorrect) {
              if (!seenCorrect) {
                seenCorrect = true;
                return opt;
              }
              return { ...opt, isCorrect: false };
            }
            return opt;
          });
        }
        const nextQuestions = questions.map((q) =>
          q.id === editingQuestionId ? { ...q, ...updated, options: updatedOptions } : q
        );
        setQuestions(nextQuestions);
        syncTestQuestionStats(constructorTest.id, nextQuestions);
        push({ title: "Вопрос обновлен", variant: "success" });
      } else {
        const nextOrdering = questions.reduce((max, q) => Math.max(max, q.ordering), 0) + 1;
        const created = await adminTestsApi.addQuestion(constructorTest.id, {
          text: questionForm.text,
          description: questionForm.description,
          type: questionForm.type,
          points: Number(questionForm.points),
          ordering: nextOrdering,
        });
        const nextQuestions = [...questions, created];
        setQuestions(nextQuestions);
        syncTestQuestionStats(constructorTest.id, nextQuestions);
        setSelectedQuestionId(created.id);
        resetOptionForm(1);
        push({ title: "Вопрос добавлен", variant: "success" });
      }
      resetQuestionForm();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить вопрос",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!window.confirm("Вы действительно хотите удалить этот вопрос?")) {
      return;
    }
    try {
      await adminTestsApi.deleteQuestion(id);
      const nextQuestions = questions.filter((q) => q.id !== id);
      setQuestions(nextQuestions);
      if (constructorTest) {
        syncTestQuestionStats(constructorTest.id, nextQuestions);
      }
      if (editingQuestionId === id) {
        resetQuestionForm();
      }
      if (selectedQuestionId === id) {
        const fallback = nextQuestions[0] ?? null;
        setSelectedQuestionId(fallback?.id ?? null);
        resetOptionForm(computeNextSequenceOrder(fallback?.options));
      }
      push({ title: "Вопрос удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить вопрос",
        variant: "error",
      });
    }
  };

  const handleStartEditOption = (option: QuizOption) => {
    setEditingOptionId(option.id);
    setOptionForm({
      text: option.text,
      isCorrect: Boolean(option.isCorrect),
      sequenceOrder: String(option.sequenceOrder ?? 1),
    });
  };

  const handleCancelEditOption = () => {
    const activeQuestion = questions.find((q) => q.id === selectedQuestionId);
    resetOptionForm(computeNextSequenceOrder(activeQuestion?.options));
  };

  const handleSaveOption = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedQuestionId) return;
    const activeQuestion = questions.find((q) => q.id === selectedQuestionId);
    if (!activeQuestion) return;
    setIsSaving(true);

    try {
      if (editingOptionId) {
        const parsedSeq =
          activeQuestion.type === "SEQUENCE"
            ? Number(optionForm.sequenceOrder)
            : undefined;
        const updated = await adminTestsApi.updateOption(editingOptionId, {
          text: optionForm.text,
          isCorrect: activeQuestion.type === "SEQUENCE" ? false : optionForm.isCorrect,
          ...(parsedSeq !== undefined ? { sequenceOrder: parsedSeq } : {}),
        });
        let nextSeq = 1;
        setQuestions((current) =>
          current.map((q) => {
            if (q.id !== selectedQuestionId) return q;
            const nextOptions = q.options.map((o) => {
              if (o.id === editingOptionId) {
                return updated;
              }
              if (q.type === "RADIO" && updated.isCorrect) {
                return { ...o, isCorrect: false };
              }
              return o;
            });
            nextSeq = computeNextSequenceOrder(nextOptions);
            return { ...q, options: nextOptions };
          })
        );
        resetOptionForm(nextSeq);
        push({ title: "Вариант ответа обновлен", variant: "success" });
      } else {
        const sequenceOrderValue =
          activeQuestion.type === "SEQUENCE"
            ? Number(optionForm.sequenceOrder || computeNextSequenceOrder(activeQuestion.options))
            : computeNextSequenceOrder(activeQuestion.options);
        const created = await adminTestsApi.addOption(selectedQuestionId, {
          optionText: optionForm.text,
          isCorrect: activeQuestion.type === "SEQUENCE" ? false : optionForm.isCorrect,
          sequenceOrder: sequenceOrderValue,
        });
        let nextSeq = 2;
        setQuestions((current) =>
          current.map((q) => {
            if (q.id === selectedQuestionId) {
              const existingOptions =
                q.type === "RADIO" && created.isCorrect
                  ? q.options.map((o) => ({ ...o, isCorrect: false }))
                  : q.options;
              const nextOptions = [...existingOptions, created];
              nextSeq = computeNextSequenceOrder(nextOptions);
              return { ...q, options: nextOptions };
            }
            return q;
          })
        );
        resetOptionForm(nextSeq);
        push({ title: "Вариант ответа добавлен", variant: "success" });
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить вариант ответа",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteOption = async (optionId: string) => {
    if (!window.confirm("Вы действительно хотите удалить этот вариант ответа?")) {
      return;
    }
    try {
      await adminTestsApi.deleteOption(optionId);
      let nextSeq = 1;
      setQuestions((current) =>
        current.map((q) => {
          if (q.id === selectedQuestionId) {
            const nextOptions = q.options.filter((o) => o.id !== optionId);
            nextSeq = computeNextSequenceOrder(nextOptions);
            return { ...q, options: nextOptions };
          }
          return q;
        })
      );
      if (editingOptionId === optionId) {
        resetOptionForm(nextSeq);
      } else if (!editingOptionId) {
        setOptionForm((prev) => ({ ...prev, sequenceOrder: String(nextSeq) }));
      }
      push({ title: "Вариант ответа удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить вариант ответа",
        variant: "error",
      });
    }
  };

  const handleToggleOptionCorrect = async (option: QuizOption, isCorrect: boolean) => {
    try {
      const updated = await adminTestsApi.updateOption(option.id, {
        isCorrect,
      });
      setQuestions((current) =>
        current.map((q) => {
          if (q.id === selectedQuestionId) {
            return {
              ...q,
              options: q.options.map((o) => {
                if (o.id === option.id) {
                  return { ...o, isCorrect: updated.isCorrect };
                } else if (q.type === "RADIO" && updated.isCorrect) {
                  return { ...o, isCorrect: false };
                }
                return o;
              }),
            };
          }
          return q;
        })
      );
      push({ title: "Ответ обновлен", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить вариант ответа",
        variant: "error",
      });
    }
  };

  const selectedQuestion = questions.find((q) => q.id === selectedQuestionId);

  if (isLoading) {
    return <Loader label="Загружаем тесты..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Тесты и Контрольные точки (КТ)"
        subtitle="Управление предварительными тестами и контрольными точками КТ 1–4."
        actions={
          <Button onClick={handleCreateClick}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Создать тест</span>
          </Button>
        }
      />

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 sm:col-span-2 lg:flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="Название, описание, статус"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          { key: "title", title: "Название" },
          {
            key: "type",
            title: "Тип / КТ",
            render: (test) => {
              if (test.ktNumber) return `КТ ${test.ktNumber}`;
              return test.type === "CONTROL_POINT" ? "Контрольная точка (КТ)" : "Лекционный тест";
            },
          },
          {
            key: "visibilityScope",
            title: "Доступ",
            render: (test) => (
              <span className="text-xs text-muted-foreground">{formatAudienceScopeLabel(test)}</span>
            ),
          },
          {
            key: "questionsCount",
            title: "Вопросов",
            render: (test) => <span className="tabular-nums">{test.questionsCount ?? 0}</span>,
          },
          {
            key: "maxScore",
            title: "Макс. баллов",
            render: (test) => <span className="tabular-nums">{test.maxScore ?? 0}</span>,
          },
          {
            key: "passingScore",
            title: "Проходной балл",
            render: (test) => <span className="tabular-nums">{test.passingScore ?? 0}</span>,
          },
          {
            key: "timeLimitMinutes",
            title: "Лимит, мин",
            render: (test) => <span className="tabular-nums">{test.timeLimitMinutes}</span>,
          },
          {
            key: "status",
            title: "Статус",
            render: (test) => (
              <div className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                <Badge
                  tone={
                    test.status === "published"
                      ? "success"
                      : test.status === "archived"
                        ? "neutral"
                        : "warning"
                  }
                >
                  {testStatusLabels[test.status]}
                </Badge>
                <select
                  aria-label={`Статус теста ${test.title}`}
                  className="ui-input min-h-[40px] w-full px-2.5 py-1 text-xs sm:w-auto md:min-h-[34px]"
                  value={test.status}
                  onChange={(e) => void handleStatusChange(test, e.target.value as CtfTest["status"])}
                >
                  <option value="draft">Черновик</option>
                  <option value="published">Опубликовано</option>
                  <option value="archived">Архив</option>
                </select>
              </div>
            ),
          },
          {
            key: "actions",
            title: "Действия",
            render: (test) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="secondary"
                  onClick={() => handleEditTest(test)}
                >
                  Редактировать
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  onClick={() => handleOpenQuestionsConstructor(test)}
                >
                  Вопросы
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="min-h-[40px] md:min-h-[34px]"
                  onClick={() => setReviewTest(test)}
                >
                  Проверка
                  {(pendingReviewCounts[test.id] ?? 0) > 0 && (
                    <Badge tone="warning" className="ml-1.5 tabular-nums">
                      {pendingReviewCounts[test.id]}
                    </Badge>
                  )}
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={() => void handleDeleteTest(test.id)}
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={filteredTests}
      />

      <Modal open={isModalOpen} size="lg" title={editingTestId ? "Редактировать тест" : "Новый тест"} onClose={() => setIsModalOpen(false)}>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input
            label="Название"
            value={form.title}
            onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
            required
          />

          <MarkdownEditor
            label="Описание (Markdown)"
            rows={5}
            value={form.description}
            onChange={(value) => setForm((current) => ({ ...current, description: value }))}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Тип теста</span>
              <select
                className="ui-input"
                value={form.type}
                onChange={(event) => {
                  const nextType = event.target.value as "LECTURE" | "CONTROL_POINT";
                  setForm((current) => ({
                    ...current,
                    type: nextType,
                    ktNumber: nextType === "LECTURE" ? "" : current.ktNumber,
                  }));
                }}
              >
                <option value="LECTURE">Лекционный / Предварительный тест</option>
                <option value="CONTROL_POINT">Контрольная точка (КТ)</option>
              </select>
            </label>

            <label className="ui-field min-w-0">
              <span className="ui-field__label">Привязка к КТ 1–4 в ведомости</span>
              <select
                className="ui-input"
                value={form.ktNumber}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    ktNumber: event.target.value,
                    type: event.target.value ? "CONTROL_POINT" : current.type,
                  }))
                }
              >
                <option value="">Без прямой привязки к колонке КТ</option>
                <option value="1">КТ 1</option>
                <option value="2">КТ 2</option>
                <option value="3">КТ 3</option>
                <option value="4">КТ 4</option>
              </select>
            </label>
          </div>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Соревнование</span>
            <select
              className="ui-input"
              value={form.competitionId}
              onChange={(event) => setForm((current) => ({ ...current, competitionId: event.target.value }))}
            >
              <option value="">Не связано</option>
              {competitions.map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.title}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Лимит, мин"
              type="number"
              min={1}
              max={480}
              value={form.timeLimitMinutes}
              onChange={(event) => setForm((current) => ({ ...current, timeLimitMinutes: event.target.value }))}
              required
            />
            <Input
              label="Проходной балл"
              type="number"
              min={0}
              value={form.passingScore}
              onChange={(event) => setForm((current) => ({ ...current, passingScore: event.target.value }))}
              required
            />
          </div>

          <AudienceScopeFields
            visibilityScope={form.visibilityScope}
            targetFlowIds={form.targetFlowIds}
            targetGroupIds={form.targetGroupIds}
            streams={streams}
            groups={groups}
            onChange={(next) =>
              setForm((current) => ({
                ...current,
                visibilityScope: next.visibilityScope,
                targetFlowIds: next.targetFlowIds,
                targetGroupIds: next.targetGroupIds,
              }))
            }
          />

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Статус</span>
            <select
              className="ui-input"
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({ ...current, status: event.target.value as CtfTest["status"] }))
              }
            >
              <option value="draft">Черновик</option>
              <option value="published">Опубликовано</option>
              <option value="archived">Архив</option>
            </select>
          </label>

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
              {isSaving ? "Сохраняем..." : (editingTestId ? "Сохранить" : "Создать")}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quiz Question Constructor Modal */}
      <TestConstructorModal
        open={isConstructorOpen}
        title={`Конструктор вопросов: ${constructorTest?.title || ""}`}
        onClose={handleCloseQuestionsConstructor}
        questions={questions}
        selectedQuestionId={selectedQuestionId}
        isQuestionsLoading={isQuestionsLoading}
        onSelectQuestion={handleSelectQuestion}
        onStartEditQuestion={handleStartEditQuestion}
        onDeleteQuestion={(id) => void handleDeleteQuestion(id)}
        questionPanelFooter={
          <form
            onSubmit={handleSaveQuestion}
            className="space-y-3 border-t border-dashed border-border pt-4"
          >
            <h5 className="text-sm font-semibold text-foreground">
              {editingQuestionId ? "Редактировать вопрос" : "Добавить вопрос"}
            </h5>
            <Input
              label="Текст вопроса"
              value={questionForm.text}
              onChange={(e) => setQuestionForm((c) => ({ ...c, text: e.target.value }))}
              required
            />
            <MarkdownEditor
              label="Описание (Markdown)"
              rows={3}
              placeholder="Уточнения, код, формулы, ссылки или изображения..."
              value={questionForm.description}
              onChange={(value) => setQuestionForm((c) => ({ ...c, description: value }))}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="ui-field min-w-0">
                <span className="ui-field__label">Тип</span>
                <select
                  className="ui-input"
                  value={questionForm.type}
                  onChange={(e) =>
                    setQuestionForm((c) => ({
                      ...c,
                      type: e.target.value as QuizQuestion["type"],
                    }))
                  }
                >
                  <option value="RADIO">Один выбор (Radio)</option>
                  <option value="CHECKBOX">Множ. выбор (Checkbox)</option>
                  <option value="SEQUENCE">Последовательность</option>
                  <option value="TEXT">Свободный ответ (текст)</option>
                </select>
              </label>
              <div className="min-w-0">
                <Input
                  label="Баллы"
                  type="number"
                  min={0}
                  value={questionForm.points}
                  onChange={(e) => setQuestionForm((c) => ({ ...c, points: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
                {!editingQuestionId && <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <span>
                  {isSaving ? "Сохранение..." : editingQuestionId ? "Сохранить" : "Добавить"}
                </span>
              </Button>
              {editingQuestionId && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  onClick={handleCancelEditQuestion}
                >
                  Отмена
                </Button>
              )}
            </div>
          </form>
        }
        optionsPanel={
          selectedQuestion ? (
            selectedQuestion.type === "TEXT" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="shrink-0 space-y-1">
                  <h4 className="text-sm font-semibold text-foreground sm:text-base">
                    Свободный текстовый ответ
                  </h4>
                  <div className="break-words text-sm text-muted-foreground">
                    Вопрос: <strong className="text-foreground">{selectedQuestion.text}</strong>
                  </div>
                  {selectedQuestion.description && selectedQuestion.description.trim().length > 0 && (
                    <div className="mt-2 rounded-sm border border-border bg-bg p-3">
                      <MarkdownContent content={selectedQuestion.description} compact />
                    </div>
                  )}
                </div>
                <div className="rounded-sm border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground">
                  Это вопрос со свободным текстовым ответом — студент вводит текст, а преподаватель
                  проверяет ответ и выставляет баллы вручную через кнопку «Проверка».
                </div>
              </div>
            ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="shrink-0 space-y-1">
                <h4 className="text-sm font-semibold text-foreground sm:text-base">
                  Варианты ответов
                </h4>
                <div className="break-words text-sm text-muted-foreground">
                  Вопрос: <strong className="text-foreground">{selectedQuestion.text}</strong>
                </div>
                {selectedQuestion.description && selectedQuestion.description.trim().length > 0 && (
                  <div className="mt-2 rounded-sm border border-border bg-bg p-3">
                    <MarkdownContent content={selectedQuestion.description} compact />
                  </div>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-2 lg:overflow-y-auto lg:pr-1">
                {selectedQuestion.options.map((o) => (
                  <div
                    key={o.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-sm border px-3 py-2.5 transition-colors",
                      o.id === editingOptionId
                        ? "border-2 border-primary bg-muted"
                        : o.isCorrect
                          ? "border-emerald-500/40 bg-emerald-500/[0.08]"
                          : "border-border bg-surface",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      {selectedQuestion.type !== "SEQUENCE" ? (
                        <label
                          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-sm hover:bg-muted"
                          title="Правильный ответ"
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4 shrink-0 accent-primary"
                            checked={Boolean(o.isCorrect)}
                            onChange={(e) => void handleToggleOptionCorrect(o, e.target.checked)}
                            aria-label={`Правильный ответ: ${o.text}`}
                            title="Правильный ответ"
                          />
                        </label>
                      ) : (
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">
                          {o.sequenceOrder ?? 0}
                        </span>
                      )}
                      <span className="min-w-0 break-words text-sm text-foreground">{o.text}</span>
                      {o.isCorrect && (
                        <Badge tone="success" className="shrink-0">
                          Правильный
                        </Badge>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label="Редактировать вариант ответа"
                        title="Редактировать вариант ответа"
                        onClick={() => handleStartEditOption(o)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Удалить вариант ответа"
                        title="Удалить вариант ответа"
                        onClick={() => void handleDeleteOption(o.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-8 lg:w-8"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
                {selectedQuestion.options.length === 0 && (
                  <div className="py-4 text-sm text-muted-foreground">
                    Вариантов ответов нет. Создайте первый вариант ниже.
                  </div>
                )}
              </div>

              {/* Add / Edit Option Form */}
              <form
                onSubmit={handleSaveOption}
                className="shrink-0 space-y-3 border-t border-dashed border-border pt-4"
              >
                <h5 className="text-sm font-semibold text-foreground">
                  {editingOptionId ? "Редактировать вариант ответа" : "Добавить вариант ответа"}
                </h5>
                <Input
                  label="Текст варианта"
                  value={optionForm.text}
                  onChange={(e) => setOptionForm((c) => ({ ...c, text: e.target.value }))}
                  required
                />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  {selectedQuestion.type === "SEQUENCE" ? (
                    <div className="w-full min-w-0 sm:w-32">
                      <Input
                        label="Порядок (1, 2, ...)"
                        type="number"
                        min={1}
                        value={optionForm.sequenceOrder}
                        onChange={(e) =>
                          setOptionForm((c) => ({ ...c, sequenceOrder: e.target.value }))
                        }
                        required
                      />
                    </div>
                  ) : (
                    <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-primary"
                        checked={optionForm.isCorrect}
                        onChange={(e) =>
                          setOptionForm((c) => ({ ...c, isCorrect: e.target.checked }))
                        }
                      />
                      <span>Правильный ответ</span>
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
                      {!editingOptionId && <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />}
                      <span>
                        {isSaving ? "Сохранение..." : editingOptionId ? "Сохранить" : "Добавить"}
                      </span>
                    </Button>
                    {editingOptionId && (
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full sm:w-auto"
                        onClick={handleCancelEditOption}
                      >
                        Отмена
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            </div>
            )
          ) : (
            <div className="flex min-h-[200px] flex-1 items-center justify-center rounded-sm border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              Выберите вопрос, чтобы просмотреть варианты ответов.
            </div>
          )
        }
      />

      <QuizReviewModal
        open={Boolean(reviewTest)}
        test={reviewTest}
        onClose={() => {
          setReviewTest(null);
          void refreshPendingReviewCounts();
        }}
        onReviewUpdated={() => {
          void refreshPendingReviewCounts();
        }}
      />
    </div>
  );
};


const AdminPromoCodesManagerPage = () => {
  const { push } = useToastStore();
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    modifierType: "FIXED_ADD" as PromoCode["modifierType"],
    value: "50",
    maxUses: "1",
  });

  useEffect(() => {
    void adminPromoCodesApi
      .getAll()
      .then(setPromoCodes)
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить промокоды",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  const filteredPromoCodes = useMemo(
    () =>
      promoCodes.filter((promoCode) =>
        [promoCode.code, promoCode.modifierType, promoCode.usedByStudentName || ""]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [promoCodes, search],
  );

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);

    try {
      const created = await adminPromoCodesApi.create({
        code: form.code,
        modifierType: form.modifierType,
        value: Number(form.value) || 0,
        maxUses: Number(form.maxUses) || 1,
      });

      setPromoCodes((current) => [created, ...current]);
      setForm({
        code: "",
        modifierType: "FIXED_ADD",
        value: "50",
        maxUses: "1",
      });
      setIsModalOpen(false);
      push({ title: "Промокод создан", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось создать промокод",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Вы уверены, что хотите удалить этот промокод?")) {
      return;
    }
    setIsSaving(true);
    try {
      await adminPromoCodesApi.delete(id);
      setPromoCodes((current) => current.filter((item) => item.id !== id));
      push({ title: "Промокод удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить промокод",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем промокоды..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Промокоды"
        subtitle="Управление промокодами: начисление и списание баллов CTF, удвоение очков (x2) и временные множители."
        actions={
          <Button onClick={() => setIsModalOpen(true)}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Создать промокод</span>
          </Button>
        }
      />

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 sm:col-span-2 lg:flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="Код, тип, имя студента"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          {
            key: "code",
            title: "Код",
            render: (promoCode) => (
              <span className="font-mono text-xs font-semibold tabular-nums">{promoCode.code}</span>
            ),
          },
          {
            key: "modifierType",
            title: "Тип бонуса",
            render: (promoCode) => {
              switch (promoCode.modifierType as string) {
                case "FIXED_ADD":
                  return "Добавить баллы";
                case "FIXED_SUB":
                  return "Вычесть баллы";
                case "DOUBLE_COEFF":
                  return "Умножить (x2)";
                case "TEMP_MULTIPLIER":
                  return "Временный множитель";
                default:
                  return promoCode.modifierType;
              }
            },
          },
          {
            key: "value",
            title: "Значение",
            render: (promoCode) => <span className="tabular-nums">{promoCode.value}</span>,
          },
          {
            key: "maxUses",
            title: "Использовано",
            render: (promoCode) => (
              <span className="tabular-nums">
                {promoCode.usedCount} из {promoCode.maxUses}
              </span>
            ),
          },
          {
            key: "usedByStudentName",
            title: "Кем использован",
            render: (promoCode) => {
              if (promoCode.usedCount > 0) {
                return (
                  <span className="inline-flex items-center justify-end gap-1.5 md:justify-start">
                    <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>
                      {promoCode.usedByStudentName || "Студент"}{" "}
                      {promoCode.usedAt ? `(${formatDateTime(promoCode.usedAt)})` : ""}
                    </span>
                  </span>
                );
              }
              return <span className="text-muted-foreground">Не использован</span>;
            },
          },
          {
            key: "actions",
            title: "Действия",
            render: (promoCode) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={() => handleDelete(promoCode.id)}
                  disabled={isSaving}
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={filteredPromoCodes}
      />

      <Modal open={isModalOpen} title="Новый промокод" onClose={() => setIsModalOpen(false)}>
        <form className="space-y-4" onSubmit={handleCreate}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Код"
              value={form.code}
              onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
              required
            />
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Тип бонуса</span>
              <select
                className="ui-input"
                value={form.modifierType}
                onChange={(event) =>
                  setForm((current) => ({ ...current, modifierType: event.target.value as PromoCode["modifierType"] }))
                }
                required
              >
                <option value="FIXED_ADD">Добавить баллы</option>
                <option value="FIXED_SUB">Вычесть баллы</option>
                <option value="DOUBLE_COEFF">Умножить (x2)</option>
                <option value="TEMP_MULTIPLIER">Временный множитель</option>
              </select>
            </label>
            <Input
              label="Значение"
              type="number"
              value={form.value}
              onChange={(event) => setForm((current) => ({ ...current, value: event.target.value }))}
              required
            />
            <Input
              label="Лимит использований"
              type="number"
              value={form.maxUses}
              onChange={(event) => setForm((current) => ({ ...current, maxUses: event.target.value }))}
              required
            />
          </div>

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
              {isSaving ? "Сохраняем..." : "Создать"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};


export const AdminGroupsPage = () => {
  const { push } = useToastStore();
  const [groups, setGroups] = useState<any[]>([]);
  const [streams, setStreams] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    streamId: "",
    maxLabs: "0",
    ctfNorm: String(DEFAULT_CTF_NORM),
  });

  const loadData = async () => {
    try {
      const [groupsData, streamsData] = await Promise.all([
        groupsApi.getAll(),
        streamsApi.getAll().catch(() => [])
      ]);
      setGroups(groupsData);
      setStreams(streamsData);
    } catch (error) {
      push({ title: error instanceof Error ? error.message : "Ошибка загрузки", variant: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [push]);

  const handleAddClick = () => {
    setEditingGroupId(null);
    setForm({ name: "", streamId: "", maxLabs: "0", ctfNorm: String(DEFAULT_CTF_NORM) });
    setIsModalOpen(true);
  };

  const handleEditClick = (g: any) => {
    setEditingGroupId(g.id);
    setForm({
      name: g.name,
      streamId: g.streamId || "",
      maxLabs: (g.maxLabs || 0).toString(),
      ctfNorm: String(g.ctfNorm ?? DEFAULT_CTF_NORM),
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNorm = form.ctfNorm.trim();
    if (!/^\d+$/.test(trimmedNorm)) {
      push({
        title: `Норматив CTF должен быть целым числом от ${MIN_CTF_NORM} до ${MAX_CTF_NORM}`,
        variant: "error",
      });
      return;
    }
    const parsedNorm = Number(trimmedNorm);
    if (!Number.isInteger(parsedNorm) || parsedNorm < MIN_CTF_NORM || parsedNorm > MAX_CTF_NORM) {
      push({
        title: `Норматив CTF должен быть целым числом от ${MIN_CTF_NORM} до ${MAX_CTF_NORM}`,
        variant: "error",
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: form.name,
        streamId: form.streamId || undefined,
        maxLabs: form.maxLabs ? Number(form.maxLabs) : 0,
        ctfNorm: parsedNorm,
      };

      if (editingGroupId) {
        await groupsApi.update(editingGroupId, payload);
        push({ title: "Группа обновлена", variant: "success" });
      } else {
        await groupsApi.create(payload);
        push({ title: "Группа создана", variant: "success" });
      }
      await loadData();
      setIsModalOpen(false);
      setEditingGroupId(null);
      setForm({ name: "", streamId: "", maxLabs: "0", ctfNorm: String(DEFAULT_CTF_NORM) });
    } catch (error) {
      push({ title: error instanceof Error ? error.message : "Ошибка", variant: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const filtered = groups.filter((g) => g.name.toLowerCase().includes(search.toLowerCase()));

  if (isLoading) return <Loader label="Загрузка групп..." />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Группы"
        subtitle="Учебные группы, привязка к потокам"
        actions={
          <Button onClick={handleAddClick}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Добавить группу</span>
          </Button>
        }
      />
      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 sm:col-span-2 lg:flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </label>
          </div>
        </div>
      </Card>
      <DataTable
        columns={[
          { key: "name", title: "Группа" },
          { key: "streamId", title: "Поток", render: (g) => streams.find(s => s.id === g.streamId)?.name || "Не назначен" },
          {
            key: "maxLabs",
            title: "Всего лаб. работ",
            render: (g) => <span className="tabular-nums">{g.maxLabs || 0}</span>,
          },
          {
            key: "ctfNorm",
            title: "Норматив CTF",
            render: (g) => <span className="tabular-nums">{g.ctfNorm ?? DEFAULT_CTF_NORM}</span>,
          },
          { key: "actions", title: "Действия", render: (g) => (
            <div className="flex flex-wrap justify-end gap-2 md:justify-start">
              <Button
                size="sm"
                className="min-h-[40px] md:min-h-[34px]"
                variant="secondary"
                onClick={() => handleEditClick(g)}
              >
                Редактировать
              </Button>
              <Button
                size="sm"
                className="min-h-[40px] md:min-h-[34px]"
                variant="danger"
                onClick={async () => {
                  if(!confirm("Удалить?")) return;

                  try {
                    await groupsApi.delete(g.id);
                    push({ title: "Группа удалена", variant: "success" });
                    await loadData();
                  } catch (error) {
                    push({
                      title: error instanceof Error ? error.message : "Не удалось удалить группу",
                      variant: "error",
                    });
                  }
                }}
              >
                Удалить
              </Button>
            </div>
          ) }
        ]}
        rows={filtered}
      />
      <Modal open={isModalOpen} title={editingGroupId ? "Редактировать группу" : "Новая группа"} onClose={() => setIsModalOpen(false)}>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input label="Название" value={form.name} onChange={(e) => setForm(c => ({...c, name: e.target.value}))} required />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Всего лабораторных работ"
              type="number"
              min={0}
              value={form.maxLabs}
              onChange={(e) => setForm(c => ({...c, maxLabs: e.target.value}))}
              required
            />
            <Input
              label="Норматив CTF (баллов для 100%)"
              type="number"
              min={MIN_CTF_NORM}
              max={MAX_CTF_NORM}
              step={1}
              inputMode="numeric"
              value={form.ctfNorm}
              onChange={(e) => setForm(c => ({...c, ctfNorm: e.target.value}))}
              required
            />
          </div>
          <label className="ui-field min-w-0">
            <span className="ui-field__label">Поток (необязательно)</span>
            <select className="ui-input" value={form.streamId} onChange={(e) => setForm(c => ({...c, streamId: e.target.value}))}>
              <option value="">Не назначен (без потока)</option>
              {streams.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {streams.length === 0 && (
            <div className="text-xs leading-relaxed text-muted-foreground">
              Потоки ещё не созданы — группу можно сохранить без потока или{" "}
              <Link to="/admin/streams" className="font-semibold text-primary hover:underline">
                создать поток в разделе «Потоки»
              </Link>
              .
            </div>
          )}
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
              {isSaving ? "Сохранение..." : (editingGroupId ? "Сохранить" : "Добавить")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};


export const AdminStreamsPage = () => {
  const { push } = useToastStore();
  const [streams, setStreams] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [form, setForm] = useState({ name: "" });

  const loadData = async () => {
    try {
      const [streamsData, groupsData] = await Promise.all([
        streamsApi.getAll(),
        groupsApi.getAll().catch(() => []),
      ]);
      setStreams(streamsData);
      setGroups(groupsData);
    } catch (error) {
      push({ title: "Ошибка загрузки", variant: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [push]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {

      await streamsApi.create(form);
      await loadData();
      setIsModalOpen(false);
      setForm({ name: "" });
      push({ title: "Поток создан", variant: "success" });
    } catch (error) {
      push({ title: "Ошибка", variant: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const filtered = streams.filter(s => s.name.toLowerCase().includes(search.toLowerCase()));

  if (isLoading) return <Loader label="Загрузка потоков..." />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Потоки"
        subtitle="Потоки обучения"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Создать поток</span>
            </Button>
            <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>
              Очистить данные курса
            </Button>
          </div>
        }
      />

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-foreground">
              Подготовка к новому семестру (Очистка данных)
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Безопасный сброс академических результатов или полная очистка перед набором новых студентов. Каталог задач CTF и тесты сохраняются.
            </p>
          </div>
          <Button
            variant="danger"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => setIsResetModalOpen(true)}
          >
            Очистить данные курса
          </Button>
        </div>
      </Card>

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 sm:col-span-2 lg:flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </label>
          </div>
        </div>
      </Card>
      <DataTable
        columns={[
          { key: "name", title: "Поток" },
          {
            key: "groupsCount",
            title: "Групп",
            render: (s) => <span className="tabular-nums">{s.groupsCount ?? 0}</span>,
          },
          {
            key: "studentsCount",
            title: "Студентов",
            render: (s) => <span className="tabular-nums">{s.studentsCount ?? 0}</span>,
          },
          {
            key: "actions",
            title: "Действия",
            render: (s) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={async () => {
                    if(!confirm("Удалить?")) return;

                    try {
                      await streamsApi.delete(s.id);
                      push({ title: "Поток удален", variant: "success" });
                      await loadData();
                    } catch (error) {
                      push({
                        title: error instanceof Error ? error.message : "Не удалось удалить поток",
                        variant: "error",
                      });
                    }
                  }}
                >
                  Удалить
                </Button>
              </div>
            ),
          }
        ]}
        rows={filtered}
      />
      <Modal open={isModalOpen} title="Новый поток" onClose={() => setIsModalOpen(false)}>
        <form className="space-y-4" onSubmit={handleCreate}>
          <Input label="Название" value={form.name} onChange={(e) => setForm({name: e.target.value})} required />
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
              {isSaving ? "Сохранение..." : "Добавить"}
            </Button>
          </div>
        </form>
      </Modal>

      <AcademicResetModal
        open={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onSuccess={loadData}
        streams={streams}
        groups={groups}
      />
    </div>
  );
};

export const AdminTestsPage = () => <AdminTestsManagerPage />;
export const AdminTasksPage = () => <AdminTasksManagerPage />;
export const AdminRatingPage = () => {
  const { push } = useToastStore();
  const [activeTab, setActiveTab] = useState<"gradebook" | "ctf">("gradebook");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>("");
  const [ctfMetaReady, setCtfMetaReady] = useState(false);
  const [adjustments, setAdjustments] = useState<ScoreAdjustmentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  const [form, setForm] = useState({
    studentId: "",
    competitionId: "",
    points: "0",
    reason: "",
  });

  const loadAdjustments = async () => {
    try {
      const list = await scoreAdjustmentsApi.getAll();
      setAdjustments(list);
    } catch (error) {
      console.error("Failed to load score adjustments history", error);
    }
  };

  const loadData = async () => {
    try {
      const [studs, comps] = await Promise.all([
        studentsApi.getAll().catch(() => [] as Student[]),
        adminCompetitionsApi.getAll().catch(() => [] as Competition[]),
      ]);
      setStudents(studs);
      setCompetitions(comps);

      if (comps.length > 0) {
        const now = new Date();
        const defaultComp =
          comps.find((c) => getCompetitionWindowState(c, now).isWindowOpen) ||
          comps.find((c) => c.status === "active" || c.status === "published") ||
          comps[0];
        setSelectedCompetitionId((curr) => curr || defaultComp?.id || "");
      }

      setForm((current) => ({
        ...current,
        studentId: current.studentId || studs[0]?.id || "",
        competitionId: current.competitionId || comps[0]?.id || "",
      }));
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить данные",
        variant: "error",
      });
    } finally {
      setCtfMetaReady(true);
    }
  };

  const ctfMetaLoadedRef = useRef(false);

  useEffect(() => {
    if (activeTab !== "ctf" || ctfMetaLoadedRef.current) {
      return;
    }
    ctfMetaLoadedRef.current = true;
    void loadData();
    void loadAdjustments();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== "ctf" || !ctfMetaReady) {
      return;
    }

    setIsLoading(true);

    const parseAndSetRows = (data: string) => {
      try {
        const raw = JSON.parse(data);
        const newRows = raw.map((entry: any, index: number) => ({
          studentId: entry.studentId ?? null,
          place: index + 1,
          participant: entry.username || entry.participant,
          fullName: entry.fullName ?? null,
          group: entry.groupName ?? "Без группы",
          score: entry.ctfScore ?? entry.score ?? entry.totalScore ?? 0,
          solved: entry.solvedCount ?? 0,
          lPercent: entry.lPercent ?? entry.v1 ?? 0,
          kPercent: entry.kPercent ?? 0,
          cPercent: entry.cPercent ?? entry.v2 ?? 0,
          sScore: entry.sScore ?? entry.sCoefficient ?? 0,
          isEligible: entry.isEligible ?? false,
          recommendedGrade: entry.recommendedGrade,
          v1: entry.lPercent ?? entry.v1 ?? 0,
          v2: entry.cPercent ?? entry.v2 ?? 0,
          sCoefficient: entry.sScore ?? entry.sCoefficient ?? 0,
        }));
        setRows(newRows);
        setIsLoading(false);
      } catch (err) {
        console.error("Failed to parse leaderboard data", err);
      }
    };

    const sseUrl = selectedCompetitionId
      ? `/api/leaderboard/live?competitionId=${encodeURIComponent(selectedCompetitionId)}`
      : "/api/leaderboard/live";

    const closeSse = connectSseStream(sseUrl, {
      events: {
        INIT: (event) => {
          parseAndSetRows(event.data);
        },
        UPDATE: (event) => {
          parseAndSetRows(event.data);
        },
      },
      onFallback: () => {
        void leaderboardApi
          .getAll(undefined, undefined, selectedCompetitionId || undefined)
          .then(setRows)
          .catch((error: unknown) => {
            push({
              title: error instanceof Error ? error.message : "Не удалось загрузить рейтинг",
              variant: "error",
            });
          })
          .finally(() => setIsLoading(false));
      },
    });

    return () => {
      closeSse();
    };
  }, [activeTab, ctfMetaReady, selectedCompetitionId, push]);

  const studentFullNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const student of students) {
      const fullName = student.fullName?.trim();
      if (fullName && fullName !== "Студент" && fullName !== "Student New") {
        map.set(student.id, fullName);
      }
    }
    return map;
  }, [students]);

  const resolveStudentName = (row: LeaderboardRow): string => {
    if (row.studentId) {
      const fullName = studentFullNameById.get(row.studentId);
      if (fullName) {
        return fullName;
      }
    }
    return row.fullName?.trim() || row.participant;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.studentId) {
      push({ title: "Выберите студента", variant: "error" });
      return;
    }
    if (!form.reason.trim()) {
      push({ title: "Укажите причину корректировки", variant: "error" });
      return;
    }

    setIsSaving(true);

    try {
      await scoreAdjustmentsApi.createAdjustment({
        studentId: form.studentId,
        competitionId: form.competitionId || undefined,
        points: Number(form.points),
        reason: form.reason,
      });

      push({ title: "Баллы успешно скорректированы", variant: "success" });
      setIsModalOpen(false);
      setForm({
        studentId: students[0]?.id || "",
        competitionId: competitions[0]?.id || "",
        points: "0",
        reason: "",
      });
      void loadData();
      void loadAdjustments();
      void leaderboardApi
        .getAll(undefined, undefined, selectedCompetitionId || undefined)
        .then(setRows)
        .catch(console.error);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скорректировать баллы",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)
        </Button>
        <Button
          variant={activeTab === "ctf" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("ctf")}
        >
          Табло CTF и корректировки баллов
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={true} />
      ) : isLoading ? (
        <Loader label="Загружаем рейтинг..." />
      ) : (
        <>
          <PageHeader
            title="Рейтинг CTF и корректировки"
            subtitle="Административный вид рейтинга с возможностью ручной корректировки баллов участников."
            actions={
              <Button onClick={() => setIsModalOpen(true)}>
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Корректировка баллов</span>
              </Button>
            }
          />

          {competitions.length > 0 && (
            <Card>
              <label className="ui-field max-w-md min-w-0">
                <span className="ui-field__label">Соревнование CTF</span>
                <select
                  aria-label="Соревнование CTF"
                  className="ui-input"
                  value={selectedCompetitionId}
                  onChange={(e) => setSelectedCompetitionId(e.target.value)}
                >
                  <option value="">Все соревнования (сумма баллов)</option>
                  {competitions.map((comp) => {
                    const statusText =
                      comp.status === "completed" || comp.status === "archived"
                        ? "Завершено"
                        : comp.status === "draft"
                          ? "Черновик"
                          : "Активно";
                    return (
                      <option key={comp.id} value={comp.id}>
                        {comp.title} [{statusText}] — {formatAudienceScopeLabel(comp)}
                      </option>
                    );
                  })}
                </select>
              </label>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">Участников</span>
                <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
                  {rows.length}
                </strong>
              </div>
            </Card>
            <Card>
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-muted-foreground">Средний балл</span>
                <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
                  {rows.length > 0
                    ? Math.round(rows.reduce((sum, r) => sum + r.score, 0) / rows.length)
                    : 0}
                </strong>
              </div>
            </Card>
          </div>

          <DataTable
            columns={[
              {
                key: "place",
                title: "Место",
                render: (row: any) => <span className="tabular-nums">{row.place}</span>,
              },
              {
                key: "participant",
                title: "Студент",
                render: (row: LeaderboardRow) => resolveStudentName(row),
              },
              { key: "group", title: "Группа" },
              {
                key: "score",
                title: "Баллы CTF",
                render: (row: any) => <span className="tabular-nums">{row.score}</span>,
              },
              {
                key: "solved",
                title: "Решено задач",
                render: (row: any) => <span className="tabular-nums">{row.solved}</span>,
              },
              {
                key: "lPercent",
                title: "Лаб (L, %)",
                render: (row: any) => (
                  <span className="tabular-nums">{`${(row.lPercent ?? row.v1 ?? 0).toFixed(2)}%`}</span>
                ),
              },
              {
                key: "kPercent",
                title: "КТ (K, %)",
                render: (row: any) => (
                  <span className="tabular-nums">{`${(row.kPercent ?? 0).toFixed(2)}%`}</span>
                ),
              },
              {
                key: "sScore",
                title: "Итог (S, %)",
                render: (row: any) => (
                  <span className="tabular-nums">{`${(row.sScore ?? row.sCoefficient ?? 0).toFixed(2)}%`}</span>
                ),
              },
              {
                key: "isEligible",
                title: "Допуск",
                render: (row: any) => (
                  <Badge tone={row.isEligible ? "success" : "danger"}>
                    {row.isEligible ? "Да" : "Нет"}
                  </Badge>
                ),
              },
              {
                key: "recommendedGrade",
                title: "Рекомендованная оценка",
                render: (row: any) => (
                  <span className="tabular-nums">
                    {row.recommendedGrade != null ? row.recommendedGrade : "—"}
                  </span>
                ),
              },
            ]}
            rows={rows}
          />

          <div className="space-y-4 pt-4">
            <PageHeader
              title="История корректировок баллов"
              subtitle="Записи о ручном изменении баллов участников преподавателями."
            />
            <DataTable
              columns={[
                { key: "participant", title: "Участник" },
                {
                  key: "date",
                  title: "Когда",
                  render: (row: any) => <span className="tabular-nums">{row.date}</span>,
                },
                { key: "reason", title: "За что" },
                {
                  key: "amount",
                  title: "Сколько",
                  render: (row: any) => {
                    const isNegative = row.amount.startsWith("-");
                    return (
                      <span
                        className={
                          isNegative
                            ? "font-bold text-danger tabular-nums"
                            : "font-bold text-success tabular-nums"
                        }
                      >
                        {row.amount}
                      </span>
                    );
                  }
                },
              ]}
              rows={adjustments.map((adj) => ({
                id: adj.id,
                participant: `${adj.studentName} (${adj.username})`,
                date: new Date(adj.createdAt).toLocaleString("ru-RU"),
                reason: adj.reason,
                amount: adj.points > 0 ? `+${adj.points}` : adj.points.toString(),
              }))}
            />
          </div>

          <Modal open={isModalOpen} title="Корректировка баллов" onClose={() => setIsModalOpen(false)}>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Студент</span>
                  <select
                    className="ui-input"
                    value={form.studentId}
                    onChange={(e) => setForm((current) => ({ ...current, studentId: e.target.value }))}
                    required
                  >
                    <option value="" disabled>-- Выберите студента --</option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.fullName} ({student.nickname})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Соревнование</span>
                  <select
                    className="ui-input"
                    value={form.competitionId}
                    onChange={(e) => setForm((current) => ({ ...current, competitionId: e.target.value }))}
                  >
                    <option value="">Не связано с соревнованием</option>
                    {competitions.map((comp) => (
                      <option key={comp.id} value={comp.id}>
                        {comp.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <Input
                label="Баллы (положительное или отрицательное число)"
                type="number"
                value={form.points}
                onChange={(e) => setForm((current) => ({ ...current, points: e.target.value }))}
                required
              />

              <label className="ui-field min-w-0">
                <span className="ui-field__label">Причина корректировки</span>
                <textarea
                  className="ui-input ui-textarea"
                  value={form.reason}
                  onChange={(e) => setForm((current) => ({ ...current, reason: e.target.value }))}
                  placeholder="Укажите причину начисления/списания баллов..."
                  required
                />
              </label>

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
                  {isSaving ? "Сохраняем..." : "Сохранить"}
                </Button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </div>
  );
};
export const AdminPromoCodesPage = () => <AdminPromoCodesManagerPage />;

const AdminLabsManagerPage = () => {
  const { push } = useToastStore();
  const [activeTab, setActiveTab] = useState<"gradebook" | "legacy">("gradebook");
  const [scores, setScores] = useState<LabScore[]>([]);
  const [gradebookRows, setGradebookRows] = useState<GradebookRowDto[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmPreserveDiff, setConfirmPreserveDiff] = useState(false);
  
  const [form, setForm] = useState({
    studentId: "",
    score: "0",
    reason: "Оценка за лабораторную работу",
  });

  const loadData = async () => {
    try {
      const [scoresData, studentsData, gbData] = await Promise.all([
        labScoresApi.getAllScores().catch(() => [] as LabScore[]),
        studentsApi.getAll().catch(() => [] as Student[]),
        gradebookApi.getGradebook().catch(() => [] as GradebookRowDto[]),
      ]);
      setScores(scoresData);
      setStudents(studentsData);
      setGradebookRows(gbData);
      if (studentsData.length > 0) {
        setForm((current) => ({
          ...current,
          studentId: current.studentId || studentsData[0].id,
        }));
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить данные",
        variant: "error",
      });
    }
  };

  useEffect(() => {
    void loadData().finally(() => setIsLoading(false));
  }, [push]);

  const filteredScores = useMemo(
    () =>
      scores
        .filter((score) =>
          [score.studentName, score.studentCode, score.groupName]
            .join(" ")
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .sort(
          (a, b) =>
            compareStudentNames(a.studentName, b.studentName) ||
            a.studentId.localeCompare(b.studentId),
        ),
    [scores, search],
  );

  const filteredStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    const filtered = !query
      ? students
      : students.filter((student) => {
          const nameMatch =
            student.fullName.toLowerCase().includes(query) ||
            (student.lastName && student.lastName.toLowerCase().includes(query)) ||
            (student.middleName && student.middleName.toLowerCase().includes(query)) ||
            (student.firstName && student.firstName.toLowerCase().includes(query));
          const nicknameMatch = student.nickname.toLowerCase().includes(query);
          const codeMatch = student.studentCode && student.studentCode.toLowerCase().includes(query);
          return nameMatch || nicknameMatch || codeMatch;
        });

    return [...filtered].sort(
      (a, b) =>
        compareStudentNames(a.fullName, b.fullName) ||
        a.id.localeCompare(b.id),
    );
  }, [students, studentSearch]);

  const groupedStudents = useMemo(() => {
    const groupsMap: Record<string, Student[]> = {};
    filteredStudents.forEach((student) => {
      const streamName = student.stream || "Без потока";
      const groupName = student.group || "Без группы";
      const label =
        streamName !== "Без потока" || groupName !== "Без группы"
          ? `Поток: ${streamName} | Группа: ${groupName}`
          : "Без группы и потока";
      if (!groupsMap[label]) {
        groupsMap[label] = [];
      }
      groupsMap[label].push(student);
    });

    const sortedGroups: Record<string, Student[]> = {};
    const sortedKeys = Object.keys(groupsMap).sort((a, b) => {
      if (a === "Без группы и потока") return 1;
      if (b === "Без группы и потока") return -1;
      return compareStudentNames(a, b);
    });
    for (const key of sortedKeys) {
      sortedGroups[key] = groupsMap[key];
    }
    return sortedGroups;
  }, [filteredStudents]);

  useEffect(() => {
    if (!isEditing) {
      if (filteredStudents.length > 0) {
        const isSelectedFiltered = filteredStudents.some((s) => s.id === form.studentId);
        if (!isSelectedFiltered) {
          setForm((current) => ({ ...current, studentId: filteredStudents[0].id }));
        }
      } else {
        setForm((current) => ({ ...current, studentId: "" }));
      }
    }
  }, [filteredStudents, isEditing]);

  const gradebookByStudentId = useMemo(
    () => new Map(gradebookRows.map((r) => [r.studentId, r])),
    [gradebookRows],
  );

  const selectedGradebook = useMemo(
    () => (form.studentId ? gradebookByStudentId.get(form.studentId) : undefined),
    [form.studentId, gradebookByStudentId],
  );

  const individualLabSum = useMemo(() => {
    if (!selectedGradebook) return 0;
    let sum = 0;
    for (let i = 1; i <= 8; i++) {
      sum += selectedGradebook.labs?.[i]?.score ?? 0;
    }
    return Math.round(sum * 100) / 100;
  }, [selectedGradebook]);

  const hasExistingIndividualLabs = Boolean(
    selectedGradebook && (individualLabSum > 0 || selectedGradebook.acceptedLabsCount > 0),
  );

  const enteredScoreNum = Number(form.score || 0);
  const requiresDiffConfirmation =
    hasExistingIndividualLabs && Math.round(individualLabSum) !== Math.round(enteredScoreNum);

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setStudentSearch("");
    setIsEditing(false);
    setConfirmPreserveDiff(false);
  };

  const handleAddClick = () => {
    setForm({
      studentId: students[0]?.id || "",
      score: "0",
      reason: "Оценка за лабораторную работу",
    });
    setConfirmPreserveDiff(false);
    setIsEditing(false);
    setIsModalOpen(true);
  };

  const handleEditClick = (row: LabScore) => {
    setForm({
      studentId: row.studentId,
      score: row.score.toString(),
      reason: "Редактирование оценки за лабораторную работу",
    });
    setConfirmPreserveDiff(false);
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.studentId) {
      push({ title: "Выберите студента", variant: "error" });
      return;
    }
    if (requiresDiffConfirmation && !confirmPreserveDiff) {
      push({
        title: "Подтвердите сохранение сводного балла, отличающегося от суммы индивидуальных ЛР",
        variant: "error",
      });
      return;
    }
    setIsSaving(true);

    try {
      await labScoresApi.setScore(form.studentId, Number(form.score), form.reason);
      push({ title: "Баллы за лабораторную успешно сохранены", variant: "success" });
      handleCloseModal();
      await loadData();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить баллы",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("gradebook")}
        >
          Ведомость ЛР 1–8 и КТ 1–4 (по регламенту)
        </Button>
        <Button
          variant={activeTab === "legacy" ? "primary" : "secondary"}
          className="w-full sm:w-auto"
          onClick={() => setActiveTab("legacy")}
        >
          Сводная таблица баллов ЛР
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={true} />
      ) : isLoading ? (
        <Loader label="Загружаем баллы..." />
      ) : (
        <>
          <PageHeader
            title="Лабораторные работы"
            subtitle="Управление баллами участников за выполнение лабораторных работ."
            actions={
              <Button onClick={handleAddClick}>
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Задать баллы</span>
              </Button>
            }
          />

          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
              <div className="min-w-0 sm:col-span-2 lg:flex-1">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Поиск</span>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      className="ui-input pl-9"
                      placeholder="Поиск по студенту, шифру или группе..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                </label>
              </div>
            </div>
          </Card>

          <DataTable
            columns={[
              { key: "studentName", title: "Участник" },
              { key: "groupName", title: "Группа" },
              {
                key: "score",
                title: "Баллы за лаб",
                render: (row) => <span className="tabular-nums">{`${row.score} / 143`}</span>,
              },
              {
                key: "v1Coefficient",
                title: "Доля ЛР (L)",
                render: (row) => (
                  <span className="tabular-nums">{`${(row.v1Coefficient * 100).toFixed(2)}%`}</span>
                ),
              },
              {
                key: "acceptedLabs",
                title: "Зачтено ЛР",
                render: (row) => {
                  const gbRow = gradebookByStudentId.get(row.studentId);
                  return (
                    <span className="tabular-nums">{`${gbRow?.acceptedLabsCount ?? 0}/8`}</span>
                  );
                },
              },
              {
                key: "eligibility",
                title: "Допуск ЛР",
                render: (row) => {
                  const gbRow = gradebookByStudentId.get(row.studentId);
                  const eligible = gbRow?.isEligible ?? false;
                  return (
                    <span className={eligible ? "font-medium text-success" : "font-medium text-danger"}>
                      {formatLabAdmission(gbRow, row.score)}
                    </span>
                  );
                },
              },
              {
                key: "status",
                title: "Статус студента",
                render: (row) => formatStudentStatus(row.status),
              },
              {
                key: "actions",
                title: "Действия",
                render: (row) => (
                  <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                    <Button
                      size="sm"
                      className="min-h-[40px] md:min-h-[34px]"
                      variant="secondary"
                      onClick={() => handleEditClick(row)}
                    >
                      Редактировать
                    </Button>
                  </div>
                ),
              },
            ]}
            rows={filteredScores}
          />

          <Modal open={isModalOpen} title={isEditing ? "Редактировать сводные баллы ЛР" : "Задать сводные баллы ЛР"} onClose={handleCloseModal}>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <p className="m-0 text-sm leading-relaxed text-muted-foreground">
                Сводный балл задаёт общую сумму баллов ЛР (из 143) для расчёта коэффициента L%. Уже выставленные в
                ведомости индивидуальные оценки отдельных работ (ЛР 1–8) сохраняются без перезаписи. Допуск к аттестации
                (8/8 ЛР) определяется по фактически зачтённым работам в ведомости.
              </p>
              {isEditing ? (
                <Input
                  label="Студент"
                  value={scores.find((s) => s.studentId === form.studentId)?.studentName || ""}
                  disabled
                />
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Input
                    label="Поиск студента (по фамилии, отчеству, имени)"
                    placeholder="Введите фамилию, отчество или имя..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                  />
                  <label className="ui-field min-w-0">
                    <span className="ui-field__label">Студент</span>
                    <select
                      className="ui-input"
                      value={form.studentId}
                      onChange={(e) => {
                        setConfirmPreserveDiff(false);
                        setForm((current) => ({ ...current, studentId: e.target.value }));
                      }}
                      required
                    >
                      <option value="" disabled>-- Выберите студента --</option>
                      {Object.entries(groupedStudents).map(([label, list]) => (
                        <optgroup key={label} label={label}>
                          {list.map((student) => (
                            <option key={student.id} value={student.id}>
                              {student.fullName} ({student.nickname || student.studentCode})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {hasExistingIndividualLabs && selectedGradebook && (
                <div className="grid gap-2 rounded-sm border border-border bg-muted p-3 text-xs leading-relaxed">
                  <strong className="text-foreground tabular-nums">
                    Индивидуальные оценки в ведомости (сумма: {individualLabSum.toFixed(2)}, зачтено:{" "}
                    {selectedGradebook.acceptedLabsCount}/8):
                  </strong>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                      const cell = selectedGradebook.labs?.[n];
                      return (
                        <span key={n} className="tabular-nums">
                          ЛР {n}: <strong>{(cell?.score ?? 0).toFixed(2)}</strong>{" "}
                          <span className={cell?.accepted ? "text-success" : "text-muted-foreground"}>
                            {cell?.accepted ? "✓" : "✗"}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                  <span className="text-muted-foreground">
                    Эти ячейки ЛР 1–8 останутся без перезаписи при сохранении сводного балла.
                  </span>
                </div>
              )}

              <Input
                label="Баллы (макс. 143)"
                type="number"
                min={0}
                max={143}
                value={form.score}
                onChange={(e) => {
                  setConfirmPreserveDiff(false);
                  setForm((current) => ({ ...current, score: e.target.value }));
                }}
                required
              />

              {requiresDiffConfirmation && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-amber-500/40 bg-amber-500/[0.1] px-3 py-2.5 text-xs leading-relaxed text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    checked={confirmPreserveDiff}
                    onChange={(e) => setConfirmPreserveDiff(e.target.checked)}
                  />
                  <span>
                    Введённый сводный балл ({enteredScoreNum}) отличается от суммы индивидуальных ЛР (
                    {individualLabSum.toFixed(2)}). Подтверждаю сохранение сводного балла (ячейки ЛР 1–8 не будут
                    перезаписаны, допуск определяется по 8/8 зачтённым работам).
                  </span>
                </label>
              )}

              <label className="ui-field min-w-0">
                <span className="ui-field__label">Причина / Примечание</span>
                <textarea
                  className="ui-input ui-textarea"
                  value={form.reason}
                  onChange={(e) => setForm((current) => ({ ...current, reason: e.target.value }))}
                  required
                />
              </label>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  onClick={handleCloseModal}
                >
                  Отмена
                </Button>
                <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
                  {isSaving ? "Сохраняем..." : "Сохранить"}
                </Button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </div>
  );
};

export const AdminLabsPage = () => <AdminLabsManagerPage />;


