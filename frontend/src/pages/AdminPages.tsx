import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useInRouterContext, useSearchParams } from "react-router-dom";
import { Copy, Download, Eye, Pencil, Plus, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { cn } from "@/shared/lib/cn";
import { getCompetitionWindowState } from "@/shared/lib/competitionWindow";
import { useUrlSearchQuery } from "@/shared/lib/useUrlSearchQuery";
import { connectSseStream, type SseConnectionStatus } from "@/shared/api/client";
import { adminChallengesApi } from "@/shared/api/services/challenges";
import type { Challenge, TaskImportResultDto } from "@/shared/api/services/challenges";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import { materialsApi } from "@/shared/api/services/materials";
import type { CourseMaterial } from "@/shared/types/material";
import { AdminPromoCodesView } from "@/features/promo/ui/AdminPromoCodesView";
import { TaskHintsEditor } from "@/features/challenges/ui/TaskHintsEditor";
import { splitLinksInput, TaskMaterialsEditor } from "@/features/challenges/ui/TaskMaterialsEditor";
import { adminTestsApi } from "@/shared/api/services/tests";
import type { CtfTest, QuizQuestion, QuizOption } from "@/shared/api/services/tests";
import type { Competition, VisibilityScope } from "@/shared/types/competition";
import { studentsApi } from "@/shared/api/services/students";
import type { Group, GroupKtConfig, GroupLabConfig, Stream, Student } from "@/shared/types/education";
import { ScoreAdjustmentHistorySection } from "@/features/academic/ui/ScoreAdjustmentHistorySection";
import { ScoreAdjustmentModal } from "@/features/academic/ui/ScoreAdjustmentModal";
import { leaderboardApi } from "@/shared/api/services/leaderboard";
import type { LeaderboardRow } from "@/shared/api/services/leaderboard";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { DataTable, type RowKey } from "@/shared/ui/DataTable/DataTable";
import { TasksBulkActionBar } from "@/features/challenges/ui/TasksBulkActionBar";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownEditor } from "@/shared/ui/MarkdownEditor/MarkdownEditor";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { LiveStatusBadge } from "@/shared/ui/LiveStatusBadge/LiveStatusBadge";
import "./pages.css";

import { groupsApi } from "@/shared/api/services/groups";
import {
  DEFAULT_CTF_NORM,
  MAX_CTF_NORM,
  MIN_CTF_NORM,
} from "@/shared/api/services/gradingSettings";
import { streamsApi } from "@/shared/api/services/streams";
import { AcademicResetModal } from "@/features/academic/ui/AcademicResetModal";
import { useAuthStore } from "@/features/auth/model/authStore";
import { GroupChatSettings } from "@/features/messaging/GroupChatSettings";
import { AudienceScopeFields, formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
import { GradebookView } from "@/features/gradebook/GradebookView";
import { AdminLabsCreditsTab } from "@/features/labs/AdminLabsCreditsTab";
import { TestConstructorModal } from "@/features/tests/ui/TestConstructorModal";
import { TestStudentPreviewModal } from "@/features/tests/ui/TestStudentPreviewModal";
import { QuizReviewModal } from "@/features/tests/ui/QuizReviewModal";
import { TaskStudentPreviewModal } from "@/features/challenges/ui/TaskStudentPreviewModal";
import type { TaskPreviewData } from "@/features/challenges/ui/TaskStudentPreviewModal";

export const testStatusLabels: Record<CtfTest["status"], string> = {
  draft: "Черновик",
  published: "Опубликовано",
  archived: "Архив",
};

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
  links: [] as string[],
  pendingLink: "",
  materialIds: [] as string[],
  solutionInternal: "",
};

const AdminTasksManagerPage = () => {
  const { push } = useToastStore();
  const [tasks, setTasks] = useState<Challenge[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const urlSearch = useUrlSearchQuery();
  const prevUrlSearchRef = useRef(urlSearch);
  const [search, setSearch] = useState(urlSearch);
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
  const [initialTaskForm, setInitialTaskForm] = useState(emptyTaskForm);
  const [deleteTarget, setDeleteTarget] = useState<Challenge | null>(null);
  const [previewTask, setPreviewTask] = useState<TaskPreviewData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<Set<RowKey>>(new Set());
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [isCustomBank, setIsCustomBank] = useState(false);
  const [isCustomWave, setIsCustomWave] = useState(false);
  const [availableMaterials, setAvailableMaterials] = useState<CourseMaterial[]>([]);
  const [isLoadingMaterials, setIsLoadingMaterials] = useState(false);

  const markdownMaterials = useMemo(
    () =>
      availableMaterials.filter(
        (m) =>
          m.previewType === "MARKDOWN" ||
          m.originalFilename.toLowerCase().endsWith(".md"),
      ),
    [availableMaterials],
  );

  useEffect(() => {
    if (!isModalOpen) {
      return;
    }
    if (typeof materialsApi?.list !== "function") {
      return;
    }
    let cancelled = false;
    setIsLoadingMaterials(true);
    Promise.resolve(materialsApi.list())
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) {
          setAvailableMaterials(rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailableMaterials([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingMaterials(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isModalOpen]);

  const isTaskFormDirty = useMemo(
    () => !isLoadingSecrets && JSON.stringify(form) !== JSON.stringify(initialTaskForm),
    [form, initialTaskForm, isLoadingSecrets],
  );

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

  useEffect(() => {
    setSelectedTaskKeys(new Set());
  }, [search, categoryFilter, poolFilter, bankFilter]);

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

  useEffect(() => {
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setSearch(urlSearch);
    }
  }, [urlSearch]);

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

  const handleCloneTask = async (task: Challenge) => {
    try {
      const cloned = await adminChallengesApi.clone(task.id);
      setTasks((current) => [cloned, ...current]);
      push({ title: `Создана копия: «${cloned.title}»`, variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось дублировать задание",
        variant: "error",
      });
    }
  };

  const mergeFormLinks = () => {
    const pending = splitLinksInput(form.pendingLink);
    if (pending.length === 0) {
      return form.links;
    }
    const seen = new Set(form.links);
    const merged = [...form.links];
    for (const item of pending) {
      if (!seen.has(item)) {
        seen.add(item);
        merged.push(item);
      }
    }
    return merged;
  };

  const handleOpenTaskDraftPreview = () => {
    const attachments = mergeFormLinks();
    const attachedMaterials = form.materialIds
      .map((id) => {
        const found = markdownMaterials.find((m) => m.id === id);
        if (found) {
          return {
            id: found.id,
            title: found.title,
            category: found.category,
            originalFilename: found.originalFilename,
            fileSize: found.fileSize,
          };
        }
        return editingTask?.attachedMaterials?.find((m) => m.id === id) ?? null;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    setPreviewTask({
      id: editingTask?.id,
      taskCode: form.taskCode.trim() || undefined,
      title: form.title,
      description: form.description,
      category: form.category.trim() || undefined,
      difficulty: form.difficulty,
      points: Number(form.baseScore) || 0,
      baseScore: Number(form.baseScore) || 0,
      attachments,
      attachedMaterials,
      isFirstBloodOnly: form.isFirstBloodOnly,
      pool: form.pool || "MAIN",
    });
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);

    try {
      const parsedWave = form.wave.trim() ? Number(form.wave.trim()) : undefined;
      const attachments = mergeFormLinks();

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
        materialIds: form.materialIds,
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
      setInitialTaskForm(emptyTaskForm);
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
    const nextForm = {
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
      links: [...(task.attachments || [])],
      pendingLink: "",
      materialIds: (task.attachedMaterials || []).map((m) => m.id),
      solutionInternal: "",
    };

    setEditingTask(task);
    setForm(nextForm);
    setInitialTaskForm(nextForm);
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
      setInitialTaskForm((current) => ({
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) {
      return;
    }

    setIsDeleting(true);
    try {
      await adminChallengesApi.delete(deleteTarget.id);
      setTasks((current) => current.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      push({ title: "Задание удалено", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить задание",
        variant: "error",
      });
    } finally {
      setIsDeleting(false);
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
                setInitialTaskForm(emptyTaskForm);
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

      <TasksBulkActionBar
        selectedIds={Array.from(selectedTaskKeys).map(String)}
        banks={banks}
        categories={taskCategoryOptions}
        onClearSelection={() => setSelectedTaskKeys(new Set())}
        onCompleted={loadTasksData}
      />

      <DataTable
        getRowKey={(task) => task.id}
        selectable
        selectedKeys={selectedTaskKeys}
        onSelectionChange={setSelectedTaskKeys}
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
                  onClick={() => setPreviewTask(task)}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Предпросмотр</span>
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="secondary"
                  onClick={() => void handleCloneTask(task)}
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Дублировать</span>
                </Button>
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
                  onClick={() => setDeleteTarget(task)}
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
        isDirty={isTaskFormDirty}
        onClose={() => {
          secretsRequestRef.current += 1;
          setIsLoadingSecrets(false);
          setIsModalOpen(false);
          setEditingTask(null);
          setPreviousFlag("");
          setForm(emptyTaskForm);
          setInitialTaskForm(emptyTaskForm);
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

          <TaskMaterialsEditor
            links={form.links}
            onLinksChange={(links) => setForm((current) => ({ ...current, links }))}
            pendingLinkInput={form.pendingLink}
            onPendingLinkInputChange={(pendingLink) =>
              setForm((current) => ({ ...current, pendingLink }))
            }
            selectedMaterialIds={form.materialIds}
            onSelectedMaterialIdsChange={(materialIds) =>
              setForm((current) => ({ ...current, materialIds }))
            }
            markdownMaterials={markdownMaterials}
            isLoadingMaterials={isLoadingMaterials}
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

          {editingTask && <TaskHintsEditor taskId={editingTask.id} />}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:mr-auto sm:w-auto"
              onClick={handleOpenTaskDraftPreview}
            >
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Предпросмотр</span>
            </Button>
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

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Удалить задание?"
        description={
          deleteTarget && (
            <>
              Задание <strong className="text-foreground">«{deleteTarget.title}»</strong>
              {deleteTarget.taskCode ? ` (${deleteTarget.taskCode})` : ""} будет удалено из банка
              заданий безвозвратно.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <TaskStudentPreviewModal
        open={Boolean(previewTask)}
        task={previewTask}
        onClose={() => setPreviewTask(null)}
      />
    </div>
  );
};

const toDateTimeLocalInputValue = (value?: string | null): string => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
};

const fromDateTimeLocalInputValue = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};

const formatDateTimeShort = (value?: string | null): string => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const emptyTestForm = {
  title: "",
  description: "",
  status: "draft" as CtfTest["status"],
  type: "LECTURE" as "LECTURE" | "CONTROL_POINT",
  ktNumber: "",
  timeLimitMinutes: "30",
  passingScore: "50",
  maxAttempts: "1",
  showAnswersAfterSubmit: true,
  answersVisibleUntil: "",
  competitionId: "",
  requiredForCtfAccess: false,
  visibilityScope: "ALL" as VisibilityScope,
  targetFlowIds: [] as string[],
  targetGroupIds: [] as string[],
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

  const [form, setForm] = useState(emptyTestForm);
  const [initialTestForm, setInitialTestForm] = useState(emptyTestForm);
  const [deleteTestTarget, setDeleteTestTarget] = useState<CtfTest | null>(null);
  const [isDeletingTest, setIsDeletingTest] = useState(false);
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<QuizQuestion | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [deleteOptionTarget, setDeleteOptionTarget] = useState<QuizOption | null>(null);
  const [isDeletingOption, setIsDeletingOption] = useState(false);
  const [previewTest, setPreviewTest] = useState<CtfTest | null>(null);
  const [previewQuestions, setPreviewQuestions] = useState<QuizQuestion[] | undefined>(undefined);
  const [isCloningQuestion, setIsCloningQuestion] = useState(false);

  const isTestFormDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialTestForm),
    [form, initialTestForm],
  );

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
    setForm(emptyTestForm);
    setInitialTestForm(emptyTestForm);
    setIsModalOpen(true);
  };

  const handleEditTest = (test: CtfTest) => {
    const nextForm = {
      title: test.title,
      description: test.description || "",
      status: test.status,
      type: test.type || "LECTURE",
      ktNumber: test.ktNumber != null ? String(test.ktNumber) : "",
      timeLimitMinutes: String(test.timeLimitMinutes),
      passingScore: String(test.passingScore ?? 50),
      maxAttempts: String(test.maxAttempts ?? 1),
      showAnswersAfterSubmit: test.showAnswersAfterSubmit ?? true,
      answersVisibleUntil: toDateTimeLocalInputValue(test.answersVisibleUntil),
      competitionId: test.competitionId || "",
      requiredForCtfAccess: Boolean(test.requiredForCtfAccess),
      visibilityScope: test.visibilityScope ?? "ALL",
      targetFlowIds: test.targetFlowIds ?? [],
      targetGroupIds: test.targetGroupIds ?? [],
    };
    setEditingTestId(test.id);
    setForm(nextForm);
    setInitialTestForm(nextForm);
    setIsModalOpen(true);
  };

  const handleConfirmDeleteTest = async () => {
    if (!deleteTestTarget || isDeletingTest) {
      return;
    }

    setIsDeletingTest(true);
    try {
      await adminTestsApi.delete(deleteTestTarget.id);
      setTests((current) => current.filter((t) => t.id !== deleteTestTarget.id));
      if (selectedTestId === deleteTestTarget.id) {
        setSelectedTestId("");
      }
      setDeleteTestTarget(null);
      push({ title: "Тест удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить тест",
        variant: "error",
      });
    } finally {
      setIsDeletingTest(false);
    }
  };

  const handleStatusChange = async (test: CtfTest, newStatus: CtfTest["status"]) => {
    if (test.status === "published" && newStatus === "archived") {
      const confirmed = window.confirm(
        `Архивировать опубликованный тест «${test.title}»? Студенты потеряют к нему доступ.`,
      );
      if (!confirmed) return;
    }
    try {
      const updated = await adminTestsApi.update(test.id, {
        title: test.title,
        description: test.description || undefined,
        status: newStatus,
        type: test.type,
        ktNumber: test.ktNumber,
        timeLimitMinutes: test.timeLimitMinutes,
        passingScore: test.passingScore,
        maxAttempts: test.maxAttempts ?? 1,
        showAnswersAfterSubmit: test.showAnswersAfterSubmit ?? true,
        answersVisibleUntil: (test.showAnswersAfterSubmit ?? true) ? (test.answersVisibleUntil ?? null) : null,
        competitionId: test.competitionId || undefined,
        requiredForCtfAccess: Boolean(test.requiredForCtfAccess),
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
    const parsedMaxAttempts = Math.max(1, Math.min(100, Number(form.maxAttempts) || 1));
    const payload = {
      title: form.title,
      description: form.description || undefined,
      status: form.status,
      type: form.type,
      ktNumber: form.type === "CONTROL_POINT" && form.ktNumber ? Number(form.ktNumber) : null,
      timeLimitMinutes: Number(form.timeLimitMinutes),
      passingScore: parsedPassingScore !== undefined && Number.isFinite(parsedPassingScore) ? parsedPassingScore : undefined,
      maxAttempts: parsedMaxAttempts,
      showAnswersAfterSubmit: form.showAnswersAfterSubmit,
      answersVisibleUntil: form.showAnswersAfterSubmit
        ? fromDateTimeLocalInputValue(form.answersVisibleUntil)
        : null,
      competitionId: form.competitionId || undefined,
      requiredForCtfAccess: Boolean(form.competitionId && form.requiredForCtfAccess),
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
      setForm(emptyTestForm);
      setInitialTestForm(emptyTestForm);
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
        const sorted = [...data].sort((a, b) => (a.ordering ?? 0) - (b.ordering ?? 0));
        setQuestions(sorted);
        if (sorted.length > 0) {
          setSelectedQuestionId(sorted[0].id);
          resetOptionForm(computeNextSequenceOrder(sorted[0].options));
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

  const handleCloneTest = async (test: CtfTest) => {
    try {
      const cloned = await adminTestsApi.clone(test.id);
      setTests((current) => [cloned, ...current]);
      push({ title: `Создана копия: «${cloned.title}»`, variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось дублировать тест",
        variant: "error",
      });
    }
  };

  const handleCloneQuestion = async (question: QuizQuestion) => {
    if (!constructorTest || isCloningQuestion) return;
    setIsCloningQuestion(true);
    try {
      const cloned = await adminTestsApi.cloneQuestion(constructorTest.id, question.id);
      const nextQuestions = [...questions, cloned];
      setQuestions(nextQuestions);
      syncTestQuestionStats(constructorTest.id, nextQuestions);
      setSelectedQuestionId(cloned.id);
      push({ title: "Вопрос продублирован", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось дублировать вопрос",
        variant: "error",
      });
    } finally {
      setIsCloningQuestion(false);
    }
  };

  const [isReorderingQuestions, setIsReorderingQuestions] = useState(false);

  const handleMoveQuestion = async (questionId: string, direction: "up" | "down") => {
    if (isReorderingQuestions) return;
    const currentIndex = questions.findIndex((q) => q.id === questionId);
    if (currentIndex === -1) return;
    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    const reordered = [...questions];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, moved);

    const updates: Array<{ question: QuizQuestion; newOrdering: number }> = [];
    const normalized = reordered.map((q, idx) => {
      const nextOrdering = idx + 1;
      if (q.ordering !== nextOrdering) {
        updates.push({ question: q, newOrdering: nextOrdering });
      }
      return { ...q, ordering: nextOrdering };
    });

    if (updates.length === 0) return;

    const previousQuestions = questions;
    setQuestions(normalized);
    setIsReorderingQuestions(true);
    try {
      await Promise.all(
        updates.map(({ question, newOrdering }) =>
          adminTestsApi.updateQuestion(question.id, {
            text: question.text,
            description: question.description ?? "",
            type: question.type,
            points: Number(question.points),
            ordering: newOrdering,
          }),
        ),
      );
    } catch (error) {
      setQuestions(previousQuestions);
      push({
        title: error instanceof Error ? error.message : "Не удалось изменить порядок вопросов",
        variant: "error",
      });
    } finally {
      setIsReorderingQuestions(false);
    }
  };

  const handleRequestDeleteQuestion = (id: string) => {
    const target = questions.find((q) => q.id === id) ?? null;
    if (target) {
      setDeleteQuestionTarget(target);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!deleteQuestionTarget || isDeletingQuestion) {
      return;
    }
    const id = deleteQuestionTarget.id;
    setIsDeletingQuestion(true);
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
      setDeleteQuestionTarget(null);
      push({ title: "Вопрос удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить вопрос",
        variant: "error",
      });
    } finally {
      setIsDeletingQuestion(false);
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

  const handleConfirmDeleteOption = async () => {
    if (!deleteOptionTarget || isDeletingOption) {
      return;
    }
    const optionId = deleteOptionTarget.id;
    setIsDeletingOption(true);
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
      setDeleteOptionTarget(null);
      push({ title: "Вариант ответа удален", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить вариант ответа",
        variant: "error",
      });
    } finally {
      setIsDeletingOption(false);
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
        subtitle="Управление предварительными тестами и контрольными точками КТ."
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
          {
            key: "title",
            title: "Название",
            render: (test) => {
              const linkedComp = test.competitionId
                ? competitions.find((c) => c.id === test.competitionId)
                : undefined;
              return (
                <div className="space-y-1">
                  <div className="font-medium text-foreground">{test.title}</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {test.requiredForCtfAccess && test.competitionId && (
                      <>
                        <Badge tone="info">Допуск к CTF</Badge>
                        {linkedComp && (
                          <span className="text-xs text-muted-foreground">{linkedComp.title}</span>
                        )}
                      </>
                    )}
                    {(test.maxAttempts ?? 1) > 1 && (
                      <Badge tone="neutral">Попыток: {test.maxAttempts}</Badge>
                    )}
                    {test.showAnswersAfterSubmit === false ? (
                      <Badge tone="warning">Ответы скрыты</Badge>
                    ) : test.answersVisibleUntil ? (
                      <Badge tone="neutral">
                        Ответы до {formatDateTimeShort(test.answersVisibleUntil)}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              );
            },
          },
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
                  onClick={() => {
                    setPreviewQuestions(undefined);
                    setPreviewTest(test);
                  }}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Предпросмотр</span>
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="secondary"
                  onClick={() => void handleCloneTest(test)}
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Дублировать</span>
                </Button>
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
                  onClick={() => setDeleteTestTarget(test)}
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={filteredTests}
      />

      <Modal
        open={isModalOpen}
        size="lg"
        title={editingTestId ? "Редактировать тест" : "Новый тест"}
        onClose={() => setIsModalOpen(false)}
        isDirty={isTestFormDirty}
      >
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
              <span className="ui-field__label">Привязка к КТ в ведомости (1–12)</span>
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
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((num) => (
                  <option key={num} value={String(num)}>
                    КТ {num}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Соревнование</span>
            <select
              className="ui-input"
              value={form.competitionId}
              onChange={(event) => {
                const nextCompetitionId = event.target.value;
                setForm((current) => ({
                  ...current,
                  competitionId: nextCompetitionId,
                  requiredForCtfAccess: nextCompetitionId ? current.requiredForCtfAccess : false,
                }));
              }}
            >
              <option value="">Не связано</option>
              {competitions.map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.title}
                </option>
              ))}
            </select>
          </label>

          <label
            className={cn(
              "flex items-start gap-2.5 rounded-sm border border-border bg-muted/50 px-3 py-2.5 text-sm text-foreground",
              form.competitionId ? "cursor-pointer" : "cursor-not-allowed opacity-60",
            )}
          >
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              checked={Boolean(form.competitionId && form.requiredForCtfAccess)}
              disabled={!form.competitionId}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  requiredForCtfAccess: event.target.checked,
                }))
              }
            />
            <span className="space-y-0.5">
              <span className="block font-medium">Требуется для допуска к CTF</span>
              <span className="block text-xs text-muted-foreground">
                Студент сможет открыть задачи выбранного CTF только после завершения этого теста (статус COMPLETED) с баллом не ниже проходного.
              </span>
            </span>
          </label>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
            <Input
              label="Количество попыток"
              type="number"
              min={1}
              max={100}
              value={form.maxAttempts}
              onChange={(event) => setForm((current) => ({ ...current, maxAttempts: event.target.value }))}
              required
            />
          </div>

          <div className="space-y-3 rounded-sm border border-border bg-muted/50 px-3.5 py-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                checked={form.showAnswersAfterSubmit}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    showAnswersAfterSubmit: event.target.checked,
                    answersVisibleUntil: event.target.checked ? current.answersVisibleUntil : "",
                  }))
                }
              />
              <span className="space-y-0.5">
                <span className="block font-medium">Показывать вопросы и ответы после сдачи</span>
                <span className="block text-xs text-muted-foreground">
                  Если выключено (или после указанной даты), студент увидит только итоговый балл, общий комментарий и комментарии к заданиям по их номерам.
                </span>
              </span>
            </label>

            {form.showAnswersAfterSubmit && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="ui-field min-w-0 flex-1">
                  <span className="ui-field__label">Показывать ответы до (необязательно)</span>
                  <input
                    type="datetime-local"
                    className="ui-input"
                    value={form.answersVisibleUntil}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        answersVisibleUntil: event.target.value,
                      }))
                    }
                  />
                </label>
                {form.answersVisibleUntil && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => setForm((current) => ({ ...current, answersVisibleUntil: "" }))}
                  >
                    Сбросить дату
                  </Button>
                )}
              </div>
            )}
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
        onDeleteQuestion={handleRequestDeleteQuestion}
        onCloneQuestion={(q) => void handleCloneQuestion(q)}
        isCloningQuestion={isCloningQuestion}
        onPreviewTest={
          constructorTest
            ? () => {
                setPreviewQuestions(questions);
                setPreviewTest(constructorTest);
              }
            : undefined
        }
        onMoveQuestion={(id, dir) => void handleMoveQuestion(id, dir)}
        isReordering={isReorderingQuestions}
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
                        onClick={() => setDeleteOptionTarget(o)}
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

      <ConfirmModal
        isOpen={Boolean(deleteTestTarget)}
        title="Удалить тест?"
        description={
          deleteTestTarget && (
            <>
              Тест <strong className="text-foreground">«{deleteTestTarget.title}»</strong> будет
              удалён вместе со всеми его вопросами и вариантами ответов. Это действие необратимо.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeletingTest}
        onConfirm={handleConfirmDeleteTest}
        onCancel={() => setDeleteTestTarget(null)}
      />

      <ConfirmModal
        isOpen={Boolean(deleteQuestionTarget)}
        title="Удалить вопрос?"
        description={
          deleteQuestionTarget && (
            <>
              Вопрос <strong className="text-foreground">«{deleteQuestionTarget.text}»</strong> и
              все его варианты ответов будут удалены безвозвратно.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeletingQuestion}
        onConfirm={handleConfirmDeleteQuestion}
        onCancel={() => setDeleteQuestionTarget(null)}
      />

      <ConfirmModal
        isOpen={Boolean(deleteOptionTarget)}
        title="Удалить вариант ответа?"
        description={
          deleteOptionTarget && (
            <>
              Вариант ответа{" "}
              <strong className="text-foreground">«{deleteOptionTarget.text}»</strong> будет удалён
              из вопроса.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeletingOption}
        onConfirm={handleConfirmDeleteOption}
        onCancel={() => setDeleteOptionTarget(null)}
      />

      <TestStudentPreviewModal
        open={Boolean(previewTest)}
        test={previewTest}
        questions={previewQuestions}
        onClose={() => {
          setPreviewTest(null);
          setPreviewQuestions(undefined);
        }}
      />
    </div>
  );
};


const DEFAULT_LAB_CONFIGS: GroupLabConfig[] = [
  { labNumber: 1, maxRawScore: 8, maxDefenseScore: 2 },
  { labNumber: 2, maxRawScore: 10, maxDefenseScore: 2 },
  { labNumber: 3, maxRawScore: 10, maxDefenseScore: 2 },
  { labNumber: 4, maxRawScore: 12, maxDefenseScore: 3 },
  { labNumber: 5, maxRawScore: 20, maxDefenseScore: 4 },
  { labNumber: 6, maxRawScore: 24, maxDefenseScore: 4 },
  { labNumber: 7, maxRawScore: 16, maxDefenseScore: 4 },
  { labNumber: 8, maxRawScore: 18, maxDefenseScore: 4 },
];

const getDefaultLabConfig = (labNumber: number): GroupLabConfig =>
  DEFAULT_LAB_CONFIGS[labNumber - 1] ?? { labNumber, maxRawScore: 10, maxDefenseScore: 2 };

const resizeLabConfigs = (current: GroupLabConfig[], targetCount: number): GroupLabConfig[] => {
  const safeCount = Math.max(1, Math.min(20, Math.round(targetCount) || 8));
  return Array.from({ length: safeCount }, (_, i) => {
    const labNumber = i + 1;
    const existing = current.find((c) => c.labNumber === labNumber);
    return existing ? { ...existing } : { ...getDefaultLabConfig(labNumber) };
  });
};

const resizeKtConfigs = (current: GroupKtConfig[], targetCount: number): GroupKtConfig[] => {
  const safeCount = Math.max(1, Math.min(12, Math.round(targetCount) || 4));
  return Array.from({ length: safeCount }, (_, i) => {
    const ktNumber = i + 1;
    const existing = current.find((c) => c.ktNumber === ktNumber);
    return existing ? { ...existing } : { ktNumber, maxScore: 25 };
  });
};

export const AdminGroupsPage = () => {
  const { push } = useToastStore();
  const admin = useAuthStore(s => s.currentUser?.backendRole === "ADMIN");
  const [chatGroup, setChatGroup] = useState<Group | null>(null);
  const [groups, setGroups] = useState<any[]>([]);
  const [streams, setStreams] = useState<any[]>([]);
  const urlSearch = useUrlSearchQuery();
  const prevUrlSearchRef = useRef(urlSearch);
  const [search, setSearch] = useState(urlSearch);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showCurriculum, setShowCurriculum] = useState(false);
  const [curriculumTouched, setCurriculumTouched] = useState(false);
  const defaultGroupForm = {
    name: "",
    streamId: "",
    maxLabs: "0",
    ctfNorm: String(DEFAULT_CTF_NORM),
    ktCount: "4",
    lecturesCount: "8",
    practicesCount: "8",
    labConfigs: DEFAULT_LAB_CONFIGS.map((c) => ({ ...c })),
    ktConfigs: resizeKtConfigs([], 4),
  };
  const [form, setForm] = useState(defaultGroupForm);
  const [initialGroupForm, setInitialGroupForm] = useState(defaultGroupForm);
  const isGroupFormDirty =
    form.name !== initialGroupForm.name ||
    form.streamId !== initialGroupForm.streamId ||
    form.maxLabs !== initialGroupForm.maxLabs ||
    form.ctfNorm !== initialGroupForm.ctfNorm ||
    form.lecturesCount !== initialGroupForm.lecturesCount ||
    form.practicesCount !== initialGroupForm.practicesCount ||
    curriculumTouched;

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
    const nextForm = {
      name: "",
      streamId: "",
      maxLabs: "0",
      ctfNorm: String(DEFAULT_CTF_NORM),
      ktCount: "4",
      lecturesCount: "8",
      practicesCount: "8",
      labConfigs: DEFAULT_LAB_CONFIGS.map((c) => ({ ...c })),
      ktConfigs: resizeKtConfigs([], 4),
    };
    setEditingGroupId(null);
    setShowCurriculum(false);
    setCurriculumTouched(false);
    setForm(nextForm);
    setInitialGroupForm(nextForm);
    setIsModalOpen(true);
  };

  const handleEditClick = (g: any) => {
    const labsCount = g.labsCount && g.labsCount > 0 ? g.labsCount : (g.maxLabs && g.maxLabs > 0 ? g.maxLabs : 8);
    const ktCount = g.ktCount && g.ktCount > 0 ? g.ktCount : 4;
    const nextForm = {
      name: g.name,
      streamId: g.streamId || "",
      maxLabs: (g.maxLabs || 0).toString(),
      ctfNorm: String(g.ctfNorm ?? DEFAULT_CTF_NORM),
      ktCount: String(ktCount),
      lecturesCount: String(g.lecturesCount ?? 8),
      practicesCount: String(g.practicesCount ?? 8),
      labConfigs: Array.isArray(g.labConfigs) && g.labConfigs.length > 0
        ? g.labConfigs.map((c: GroupLabConfig) => ({ ...c }))
        : resizeLabConfigs([], labsCount),
      ktConfigs: Array.isArray(g.ktConfigs) && g.ktConfigs.length > 0
        ? g.ktConfigs.map((c: GroupKtConfig) => ({ ...c }))
        : resizeKtConfigs([], ktCount),
    };
    setEditingGroupId(g.id);
    setShowCurriculum(false);
    setCurriculumTouched(false);
    setForm(nextForm);
    setInitialGroupForm(nextForm);
    setIsModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await groupsApi.delete(deleteTarget.id);
      push({ title: "Группа удалена", variant: "success" });
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить группу",
        variant: "error",
      });
    } finally {
      setIsDeleting(false);
    }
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
      const parsedLectures = Number(form.lecturesCount);
      const parsedPractices = Number(form.practicesCount);
      const payload: Parameters<typeof groupsApi.create>[0] = {
        name: form.name,
        streamId: form.streamId || undefined,
        maxLabs: curriculumTouched
          ? form.labConfigs.length
          : (form.maxLabs ? Number(form.maxLabs) : 0),
        ctfNorm: parsedNorm,
        lecturesCount: Number.isInteger(parsedLectures) && parsedLectures >= 1 && parsedLectures <= 30 ? parsedLectures : 8,
        practicesCount: Number.isInteger(parsedPractices) && parsedPractices >= 1 && parsedPractices <= 30 ? parsedPractices : 8,
      };
      if (curriculumTouched) {
        payload.ktCount = form.ktConfigs.length;
        payload.labConfigs = form.labConfigs;
        payload.ktConfigs = form.ktConfigs;
      }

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
      setCurriculumTouched(false);
      setShowCurriculum(false);
      setForm(defaultGroupForm);
    } catch (error) {
      push({ title: error instanceof Error ? error.message : "Ошибка", variant: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setSearch(urlSearch);
    }
  }, [urlSearch]);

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
            title: "ЛР (кол-во / макс. б.)",
            render: (g) => {
              const count = g.labsCount ?? (g.maxLabs && g.maxLabs > 0 ? g.maxLabs : 8);
              const maxScore = g.maxLabScore;
              return (
                <span className="tabular-nums">
                  {count}
                  {typeof maxScore === "number" ? ` (${maxScore} б.)` : ""}
                </span>
              );
            },
          },
          {
            key: "ktCount",
            title: "КТ",
            render: (g) => <span className="tabular-nums">{g.ktCount ?? 4}</span>,
          },
          {
            key: "ctfNorm",
            title: "Норматив CTF",
            render: (g) => <span className="tabular-nums">{g.ctfNorm ?? DEFAULT_CTF_NORM}</span>,
          },
          {
            key: "attendanceCounts",
            title: "Лекции / Практики",
            render: (g) => (
              <span className="tabular-nums">
                {g.lecturesCount ?? 8} / {g.practicesCount ?? 8}
              </span>
            ),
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
              {admin && <Button size="sm" variant="secondary" className="min-h-[40px] md:min-h-[34px]" onClick={() => setChatGroup(g)}>
                Курс и чат
              </Button>}
              <Button
                size="sm"
                className="min-h-[40px] md:min-h-[34px]"
                variant="danger"
                onClick={() => setDeleteTarget(g)}
              >
                Удалить
              </Button>
            </div>
          ) }
        ]}
        rows={filtered}
      />
      {chatGroup && <Modal open title={`Курс и чат · ${chatGroup.name}`} onClose={() => setChatGroup(null)}>
        <GroupChatSettings groupId={chatGroup.id} onSaved={() => {
          setChatGroup(null);
          push({ title: "Настройки группы сохранены", variant: "success" });
        }} />
      </Modal>}
      <Modal
        open={isModalOpen}
        title={editingGroupId ? "Редактировать группу" : "Новая группа"}
        onClose={() => setIsModalOpen(false)}
        isDirty={isGroupFormDirty}
      >
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Input label="Название" value={form.name} onChange={(e) => setForm(c => ({...c, name: e.target.value}))} required />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Всего лабораторных работ"
              type="number"
              min={0}
              max={20}
              value={form.maxLabs}
              onChange={(e) => {
                const raw = e.target.value;
                setForm((c) => {
                  const num = Number(raw);
                  const nextLabs = Number.isInteger(num) && num >= 1 && num <= 20
                    ? resizeLabConfigs(c.labConfigs, num)
                    : c.labConfigs;
                  return { ...c, maxLabs: raw, labConfigs: nextLabs };
                });
              }}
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Количество лекций"
              type="number"
              min={1}
              max={30}
              step={1}
              inputMode="numeric"
              value={form.lecturesCount}
              onChange={(e) => setForm(c => ({...c, lecturesCount: e.target.value}))}
              required
            />
            <Input
              label="Количество практик"
              type="number"
              min={1}
              max={30}
              step={1}
              inputMode="numeric"
              value={form.practicesCount}
              onChange={(e) => setForm(c => ({...c, practicesCount: e.target.value}))}
              required
            />
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-semibold text-foreground">Структура курса: </span>
                <span className="text-muted-foreground tabular-nums">
                  {form.labConfigs.length} ЛР (макс.{" "}
                  {form.labConfigs.reduce((sum, l) => sum + l.maxRawScore + l.maxDefenseScore, 0).toFixed(0)} б.) ·{" "}
                  {form.ktConfigs.length} КТ (макс.{" "}
                  {form.ktConfigs.reduce((sum, k) => sum + k.maxScore, 0).toFixed(0)} б.)
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setShowCurriculum((prev) => !prev)}
              >
                {showCurriculum ? "Скрыть баллы" : "Настроить ЛР и КТ"}
              </Button>
            </div>

            {showCurriculum && (
              <div className="space-y-4 pt-2 border-t border-border">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Количество КТ (1–12)"
                    type="number"
                    min={1}
                    max={12}
                    value={form.ktCount}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = Number(raw);
                      setCurriculumTouched(true);
                      setForm((c) => ({
                        ...c,
                        ktCount: raw,
                        ktConfigs: Number.isInteger(num) && num >= 1 && num <= 12
                          ? resizeKtConfigs(c.ktConfigs, num)
                          : c.ktConfigs,
                      }));
                    }}
                  />
                  <div className="flex items-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCurriculumTouched(true);
                        setForm((c) => ({
                          ...c,
                          maxLabs: "8",
                          ktCount: "4",
                          labConfigs: DEFAULT_LAB_CONFIGS.map((l) => ({ ...l })),
                          ktConfigs: resizeKtConfigs([], 4),
                        }));
                      }}
                    >
                      Сбросить на стандарт (8 ЛР / 143 б., 4 КТ)
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">Макс. баллы за каждую ЛР</div>
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {form.labConfigs.map((lab) => (
                      <div
                        key={lab.labNumber}
                        className="grid grid-cols-[56px_1fr_1fr_64px] items-center gap-2 text-xs"
                      >
                        <span className="font-medium text-foreground">ЛР {lab.labNumber}</span>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          step="0.5"
                          aria-label={`ЛР ${lab.labNumber} основной балл`}
                          className="ui-input py-1 text-xs"
                          value={lab.maxRawScore}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCurriculumTouched(true);
                            setForm((c) => ({
                              ...c,
                              labConfigs: c.labConfigs.map((item) =>
                                item.labNumber === lab.labNumber ? { ...item, maxRawScore: val } : item,
                              ),
                            }));
                          }}
                        />
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          step="0.5"
                          aria-label={`ЛР ${lab.labNumber} защита`}
                          className="ui-input py-1 text-xs"
                          value={lab.maxDefenseScore}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCurriculumTouched(true);
                            setForm((c) => ({
                              ...c,
                              labConfigs: c.labConfigs.map((item) =>
                                item.labNumber === lab.labNumber ? { ...item, maxDefenseScore: val } : item,
                              ),
                            }));
                          }}
                        />
                        <span className="text-right font-mono tabular-nums text-muted-foreground">
                          = {(lab.maxRawScore + lab.maxDefenseScore).toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">Макс. баллы за каждую КТ</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {form.ktConfigs.map((kt) => (
                      <label key={kt.ktNumber} className="space-y-1 text-xs">
                        <span className="text-muted-foreground">КТ {kt.ktNumber}</span>
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          step="0.5"
                          aria-label={`КТ ${kt.ktNumber} макс балл`}
                          className="ui-input py-1 text-xs"
                          value={kt.maxScore}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 25);
                            setCurriculumTouched(true);
                            setForm((c) => ({
                              ...c,
                              ktConfigs: c.ktConfigs.map((item) =>
                                item.ktNumber === kt.ktNumber ? { ...item, maxScore: val } : item,
                              ),
                            }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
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

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Удалить группу?"
        description={
          deleteTarget && (
            <>
              Учебная группа <strong className="text-foreground">«{deleteTarget.name}»</strong>{" "}
              будет удалена. Студенты группы могут остаться без привязки к учебной группе.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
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
  const [editingStream, setEditingStream] = useState<Stream | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Stream | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [form, setForm] = useState({ name: "", academicYear: "" });
  const [initialForm, setInitialForm] = useState({ name: "", academicYear: "" });

  const isFormDirty =
    form.name.trim() !== initialForm.name.trim() ||
    form.academicYear.trim() !== initialForm.academicYear.trim();

  const openCreateModal = () => {
    setEditingStream(null);
    const next = { name: "", academicYear: "" };
    setForm(next);
    setInitialForm(next);
    setIsModalOpen(true);
  };

  const openEditModal = (stream: Stream) => {
    setEditingStream(stream);
    const next = { name: stream.name, academicYear: stream.academicYear ?? "" };
    setForm(next);
    setInitialForm(next);
    setIsModalOpen(true);
  };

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const trimmedYear = form.academicYear.trim();
    if (!trimmedName) {
      push({ title: "Укажите название потока", variant: "error" });
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: trimmedName,
        ...(trimmedYear ? { academicYear: trimmedYear } : {}),
      };
      if (editingStream) {
        await streamsApi.update(editingStream.id, payload);
        push({ title: "Поток обновлён", variant: "success" });
      } else {
        await streamsApi.create(payload);
        push({ title: "Поток создан", variant: "success" });
      }
      await loadData();
      setIsModalOpen(false);
      setEditingStream(null);
      setForm({ name: "", academicYear: "" });
      setInitialForm({ name: "", academicYear: "" });
    } catch (error) {
      push({
        title: error instanceof Error && error.message ? error.message : "Не удалось сохранить поток",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await streamsApi.delete(deleteTarget.id);
      push({ title: "Поток удален", variant: "success" });
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить поток",
        variant: "error",
      });
    } finally {
      setIsDeleting(false);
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
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Создать поток</span>
            </Button>
            <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Очистить данные курса</span>
            </Button>
          </div>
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
                  variant="ghost"
                  onClick={() => openEditModal(s)}
                >
                  Редактировать
                </Button>
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={() => setDeleteTarget(s)}
                >
                  Удалить
                </Button>
              </div>
            ),
          }
        ]}
        rows={filtered}
      />
      <Modal
        open={isModalOpen}
        title={editingStream ? "Редактировать поток" : "Новый поток"}
        onClose={() => {
          setIsModalOpen(false);
          setEditingStream(null);
        }}
        isDirty={isFormDirty}
      >
        <form className="space-y-4" onSubmit={handleSave}>
          <Input
            label="Название"
            value={form.name}
            onChange={(e) => setForm((curr) => ({ ...curr, name: e.target.value }))}
            required
          />
          <Input
            label="Учебный год (необязательно, например 2026/2027)"
            value={form.academicYear}
            placeholder="2026/2027"
            onChange={(e) => setForm((curr) => ({ ...curr, academicYear: e.target.value }))}
          />

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => {
                setIsModalOpen(false);
                setEditingStream(null);
              }}
            >
              Отмена
            </Button>
            <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
              {isSaving ? "Сохранение..." : editingStream ? "Сохранить" : "Добавить"}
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

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Удалить поток?"
        description={
          deleteTarget && (
            <>
              Поток <strong className="text-foreground">«{deleteTarget.name}»</strong> будет удалён.
              Привязанные учебные группы останутся без потока.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export const AdminTestsPage = () => <AdminTestsManagerPage />;
export const AdminTasksPage = () => <AdminTasksManagerPage />;
type AdminRatingTab = "gradebook" | "labs" | "ctf";

const isValidAdminRatingTab = (value: string | null | undefined): value is AdminRatingTab =>
  value === "labs" || value === "ctf" || value === "gradebook";

const resolveInitialAdminRatingTab = (initialTab?: AdminRatingTab): AdminRatingTab => {
  if (initialTab) return initialTab;
  if (typeof window !== "undefined") {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (isValidAdminRatingTab(tabParam)) {
      return tabParam;
    }
  }
  return "gradebook";
};

const AdminRatingPageContent = ({
  activeTab,
  onSelectTab,
}: {
  activeTab: AdminRatingTab;
  onSelectTab: (tab: AdminRatingTab) => void;
}) => {
  const { push } = useToastStore();
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>("");
  const [ctfMetaReady, setCtfMetaReady] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [preselectedStudentId, setPreselectedStudentId] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<SseConnectionStatus>("connecting");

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
        const ratedComps = comps.filter((c) => !c.testMode);
        const defaultComp =
          ratedComps.find((c) => getCompetitionWindowState(c, now).isWindowOpen) ||
          ratedComps.find((c) => c.status === "active" || c.status === "published") ||
          ratedComps[0] ||
          comps.find((c) => getCompetitionWindowState(c, now).isWindowOpen) ||
          comps.find((c) => c.status === "active" || c.status === "published") ||
          comps[0];
        setSelectedCompetitionId((curr) => curr || defaultComp?.id || "");
      }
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
      onStatusChange: setSseStatus,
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

  const handleAdjustmentSuccess = () => {
    setHistoryRefreshKey((k) => k + 1);
    void loadData();
    void leaderboardApi
      .getAll(undefined, undefined, selectedCompetitionId || undefined)
      .then(setRows)
      .catch(console.error);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant={activeTab === "gradebook" ? "primary" : "secondary"}
          aria-pressed={activeTab === "gradebook"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("gradebook")}
        >
          Ведомость курса (Рейтинг ЛР 1–8 / КТ 1–4 / CTF)
        </Button>
        <Button
          variant={activeTab === "labs" ? "primary" : "secondary"}
          aria-pressed={activeTab === "labs"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("labs")}
        >
          Лабораторные и зачёты
        </Button>
        <Button
          variant={activeTab === "ctf" ? "primary" : "secondary"}
          aria-pressed={activeTab === "ctf"}
          className="w-full sm:w-auto"
          onClick={() => onSelectTab("ctf")}
        >
          Табло CTF и корректировки баллов
        </Button>
      </div>

      {activeTab === "gradebook" ? (
        <GradebookView editable={true} />
      ) : activeTab === "labs" ? (
        <AdminLabsCreditsTab />
      ) : isLoading ? (
        <Loader label="Загружаем рейтинг..." />
      ) : (
        <>
          <PageHeader
            title="Рейтинг CTF и корректировки"
            subtitle="Административный вид рейтинга с возможностью ручной корректировки баллов участников."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <LiveStatusBadge status={sseStatus} />
                <Button
                  onClick={() => {
                    setPreselectedStudentId(null);
                    setIsModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Корректировка баллов</span>
                </Button>
              </div>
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
                        {comp.title}
                        {comp.testMode ? " (тестовое)" : ""} [{statusText}] — {formatAudienceScopeLabel(comp)}
                      </option>
                    );
                  })}
                </select>
              </label>
            </Card>
          )}

          {competitions.find((c) => c.id === selectedCompetitionId)?.testMode && (
            <div
              role="status"
              className="rounded-sm border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
            >
              <strong>Тестовое CTF:</strong> показаны тренировочные результаты. Эти баллы условные и не учитываются в общем рейтинге, ведомости и играх.
            </div>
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
              {
                key: "actions",
                title: "Действия",
                render: (row: LeaderboardRow) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="min-h-[40px] md:min-h-[34px]"
                    disabled={!row.studentId}
                    onClick={() => {
                      if (!row.studentId) return;
                      setPreselectedStudentId(row.studentId);
                      setIsModalOpen(true);
                    }}
                  >
                    Корректировать
                  </Button>
                ),
              },
            ]}
            rows={rows}
            getRowKey={(row, idx) => row.studentId ?? `${row.participant}-${idx}`}
          />

          <div className="pt-4">
            <ScoreAdjustmentHistorySection
              competitions={competitions}
              refreshKey={historyRefreshKey}
            />
          </div>

          <ScoreAdjustmentModal
            open={isModalOpen}
            students={students}
            competitions={competitions}
            defaultCompetitionId={selectedCompetitionId}
            defaultStudentId={preselectedStudentId}
            onClose={() => {
              setIsModalOpen(false);
              setPreselectedStudentId(null);
            }}
            onSuccess={handleAdjustmentSuccess}
          />
        </>
      )}
    </div>
  );
};
export const AdminPromoCodesPage = () => <AdminPromoCodesView />;

const AdminRatingPageWithRouter = ({ initialTab }: { initialTab?: AdminRatingTab }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: AdminRatingTab = isValidAdminRatingTab(tabParam)
    ? tabParam
    : (initialTab ?? "gradebook");

  const handleSelectTab = (nextTab: AdminRatingTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", nextTab);
        return next;
      },
      { replace: true },
    );
  };

  return <AdminRatingPageContent activeTab={activeTab} onSelectTab={handleSelectTab} />;
};

const AdminRatingPageStandalone = ({ initialTab }: { initialTab?: AdminRatingTab }) => {
  const [activeTab, setActiveTab] = useState<AdminRatingTab>(() =>
    resolveInitialAdminRatingTab(initialTab),
  );
  return <AdminRatingPageContent activeTab={activeTab} onSelectTab={setActiveTab} />;
};

export const AdminRatingPage = ({ initialTab }: { initialTab?: AdminRatingTab } = {}) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <AdminRatingPageWithRouter initialTab={initialTab} />;
  }
  return <AdminRatingPageStandalone initialTab={initialTab} />;
};

export const AdminLabsPage = () => <AdminRatingPage initialTab="labs" />;


