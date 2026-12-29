import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Eye, Image as ImageIcon, Link2, Lock, X } from "lucide-react";
import type { Challenge } from "@/shared/api/services/challenges";
import {
  formatFileSize,
  formatMaterialCategoryLabel,
  type CourseMaterial,
} from "@/shared/types/material";
import { cn } from "@/shared/lib/cn";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import {
  classifyAttachmentUrl,
  isAttachmentUrl,
} from "@/shared/ui/TaskAttachments/TaskAttachments";
import { TaskHintsEditor } from "./TaskHintsEditor";
import { splitLinksInput } from "./TaskMaterialsEditor";
import "./TaskEditorModal.css";

export const CUSTOM_TASK_OPTION = "__custom__";

export interface TaskFormState {
  taskCode: string;
  title: string;
  description: string;
  baseScore: string;
  flag: string;
  category: string;
  difficulty: string;
  isFirstBloodOnly: boolean;
  bankId: string;
  pool: string;
  wave: string;
  links: string[];
  pendingLink: string;
  materialIds: string[];
  solutionInternal: string;
}

export const EMPTY_TASK_FORM: TaskFormState = {
  taskCode: "",
  title: "",
  description: "",
  baseScore: "10",
  flag: "",
  category: "",
  difficulty: "easy",
  isFirstBloodOnly: false,
  bankId: "GLOBAL",
  pool: "MAIN",
  wave: "",
  links: [],
  pendingLink: "",
  materialIds: [],
  solutionInternal: "",
};

const DIFFICULTY_OPTIONS: Array<{ value: "easy" | "medium" | "hard"; label: string; dotColor: string }> = [
  { value: "easy", label: "Легко", dotColor: "var(--te-green)" },
  { value: "medium", label: "Средне", dotColor: "var(--te-amber)" },
  { value: "hard", label: "Сложно", dotColor: "var(--te-red)" },
];

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Легко",
  medium: "Средне",
  hard: "Сложно",
};

const QUICK_POINTS = [5, 10, 15, 20, 30] as const;

type ContentTab = "desc" | "materials" | "solution" | "hints";

export interface TaskEditorModalProps {
  open: boolean;
  editingTask: Challenge | null;
  form: TaskFormState;
  onFormChange: (updater: (current: TaskFormState) => TaskFormState) => void;
  isDirty: boolean;
  isSaving: boolean;
  isLoadingSecrets: boolean;
  isFlagHashed: boolean;
  previousFlag: string;
  categoryOptions: string[];
  banks: string[];
  waveOptions: number[];
  isCustomBank: boolean;
  onCustomBankChange: (custom: boolean) => void;
  isCustomWave: boolean;
  onCustomWaveChange: (custom: boolean) => void;
  markdownMaterials: CourseMaterial[];
  isLoadingMaterials: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  onOpenPreview?: () => void;
}

export const TaskEditorModal = ({
  open,
  editingTask,
  form,
  onFormChange,
  isDirty,
  isSaving,
  isLoadingSecrets,
  isFlagHashed,
  previousFlag,
  categoryOptions,
  banks,
  waveOptions,
  isCustomBank,
  onCustomBankChange,
  isCustomWave,
  onCustomWaveChange,
  markdownMaterials,
  isLoadingMaterials,
  onSubmit,
  onClose,
  onOpenPreview,
}: TaskEditorModalProps) => {
  const [activeTab, setActiveTab] = useState<ContentTab>("desc");
  const [descMode, setDescMode] = useState<"edit" | "preview">("edit");
  const [solutionMode, setSolutionMode] = useState<"edit" | "preview">("edit");
  const [isNewCatOpen, setIsNewCatOpen] = useState(false);
  const [newCatDraft, setNewCatDraft] = useState("");
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [docSearch, setDocSearch] = useState("");
  const [docCategoryFilter, setDocCategoryFilter] = useState("ALL");
  const [flagValidationError, setFlagValidationError] = useState<string | null>(null);
  const [showDirtyConfirm, setShowDirtyConfirm] = useState(false);

  const descTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const flagInputRef = useRef<HTMLInputElement | null>(null);
  const newCatInputRef = useRef<HTMLInputElement | null>(null);
  const dirtyTitleId = useId();
  const dirtyDescriptionId = useId();

  useEffect(() => {
    if (!open) {
      setActiveTab("desc");
      setDescMode("edit");
      setSolutionMode("edit");
      setIsNewCatOpen(false);
      setNewCatDraft("");
      setCustomCategories([]);
      setDocSearch("");
      setDocCategoryFilter("ALL");
      setFlagValidationError(null);
      setShowDirtyConfirm(false);
      return;
    }
    setActiveTab("desc");
    setDescMode("edit");
    setSolutionMode("edit");
    setIsNewCatOpen(false);
    setNewCatDraft("");
    setCustomCategories([]);
    setDocSearch("");
    setDocCategoryFilter("ALL");
    setFlagValidationError(null);
    setShowDirtyConfirm(false);
  }, [open, editingTask?.id]);

  useEffect(() => {
    if (!open || !isDirty) {
      setShowDirtyConfirm(false);
    }
  }, [open, isDirty]);

  useEffect(() => {
    if (isNewCatOpen) {
      requestAnimationFrame(() => newCatInputRef.current?.focus());
    }
  }, [isNewCatOpen]);

  const requestClose = () => {
    if (isSaving) {
      return;
    }
    if (isDirty) {
      setShowDirtyConfirm(true);
      return;
    }
    onClose();
  };

  const confirmDiscardAndClose = () => {
    setShowDirtyConfirm(false);
    onClose();
  };

  const mergedCategoryOptions = useMemo(() => {
    const items: string[] = [];
    const seen = new Set<string>();
    const addUnique = (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      items.push(trimmed);
    };
    categoryOptions.forEach(addUnique);
    customCategories.forEach(addUnique);
    if (form.category.trim()) {
      addUnique(form.category);
    }
    return items;
  }, [categoryOptions, customCategories, form.category]);

  const materialCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of markdownMaterials) {
      const cat = item.category?.trim();
      if (cat) {
        set.add(cat);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
  }, [markdownMaterials]);

  const selectedMaterialSet = useMemo(() => new Set(form.materialIds), [form.materialIds]);

  const filteredMaterials = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return markdownMaterials.filter((item) => {
      if (docCategoryFilter !== "ALL" && item.category !== docCategoryFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalFilename.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [markdownMaterials, docSearch, docCategoryFilter]);

  const matTotal = form.links.length + form.materialIds.length;
  const numericPoints = Math.max(0, Number(form.baseScore) || 0);
  const normalizedDifficulty = DIFFICULTY_LABELS[form.difficulty] ? form.difficulty : "easy";

  const footerSummary = useMemo(() => {
    const parts = [form.taskCode.trim() || "Без кода"];
    if (form.category.trim()) {
      parts.push(form.category.trim());
    }
    parts.push(
      DIFFICULTY_LABELS[normalizedDifficulty] ?? "Легко",
      `${numericPoints} б.`,
      `Материалов: ${matTotal}`,
    );
    return parts.join(" · ");
  }, [form.taskCode, form.category, normalizedDifficulty, numericPoints, matTotal]);

  const handleMarkdownTool = (tool: "bold" | "italic" | "code" | "img") => {
    const current = form.description;
    const ta = descMode === "edit" ? descTextareaRef.current : null;

    const applyUpdate = (nextValue: string, selStart?: number, selEnd?: number) => {
      onFormChange((prev) => ({ ...prev, description: nextValue }));
      if (descMode !== "edit") {
        setDescMode("edit");
      }
      requestAnimationFrame(() => {
        const el = descTextareaRef.current;
        if (!el) return;
        el.focus();
        if (selStart !== undefined && selEnd !== undefined) {
          el.setSelectionRange(selStart, selEnd);
        }
      });
    };

    if (ta) {
      const start = ta.selectionStart ?? current.length;
      const end = ta.selectionEnd ?? current.length;
      const selected = current.slice(start, end);
      let replacement = "";
      let nextStart = start;
      let nextEnd = end;

      if (tool === "bold") {
        const inner = selected || "жирный";
        replacement = `**${inner}**`;
        nextStart = start + 2;
        nextEnd = nextStart + inner.length;
      } else if (tool === "italic") {
        const inner = selected || "курсив";
        replacement = `*${inner}*`;
        nextStart = start + 1;
        nextEnd = nextStart + inner.length;
      } else if (tool === "code") {
        const inner = selected || "# логи или код";
        replacement = `\n\`\`\`bash\n${inner}\n\`\`\`\n`;
        nextStart = start + 9;
        nextEnd = nextStart + inner.length;
      } else {
        const inner = selected || "подпись";
        replacement = `\n![${inner}](https://...)\n`;
        nextStart = start + 3;
        nextEnd = nextStart + inner.length;
      }

      applyUpdate(current.slice(0, start) + replacement + current.slice(end), nextStart, nextEnd);
      return;
    }

    const snippet = {
      bold: "**жирный**",
      italic: "*курсив*",
      code: "\n```bash\n# логи или код\n```\n",
      img: "\n![подпись](https://...)\n",
    }[tool];
    applyUpdate(current + snippet);
  };

  const handleGenerateFlagTemplate = () => {
    const clean = (form.taskCode.trim() || "task").toLowerCase().replace(/[^a-z0-9]/g, "_");
    const suffix = Math.random().toString(36).slice(2, 7);
    const nextFlag = `CTF{${clean}_${suffix}}`;
    setFlagValidationError(null);
    onFormChange((prev) => ({ ...prev, flag: nextFlag }));
  };

  const handleAddLink = () => {
    const parsed = splitLinksInput(form.pendingLink);
    if (parsed.length === 0) {
      return;
    }
    onFormChange((prev) => {
      const seen = new Set(prev.links);
      const nextLinks = [...prev.links];
      for (const item of parsed) {
        if (!seen.has(item)) {
          seen.add(item);
          nextLinks.push(item);
        }
      }
      return { ...prev, links: nextLinks, pendingLink: "" };
    });
  };

  const handleLinkKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAddLink();
    }
  };

  const handleRemoveLink = (index: number) => {
    onFormChange((prev) => ({
      ...prev,
      links: prev.links.filter((_, i) => i !== index),
    }));
  };

  const handleToggleMaterial = (materialId: string) => {
    onFormChange((prev) => {
      const exists = prev.materialIds.includes(materialId);
      return {
        ...prev,
        materialIds: exists
          ? prev.materialIds.filter((id) => id !== materialId)
          : [...prev.materialIds, materialId],
      };
    });
  };

  const handleCreateCustomCategory = () => {
    const name = newCatDraft.trim();
    if (!name) {
      return;
    }
    const existing = mergedCategoryOptions.find(
      (option) => option.toLowerCase() === name.toLowerCase(),
    );
    const chosen = existing ?? name;
    if (!existing) {
      setCustomCategories((prev) => [...prev, chosen]);
    }
    onFormChange((prev) => ({ ...prev, category: chosen }));
    setNewCatDraft("");
    setIsNewCatOpen(false);
  };

  const handleNewCatKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleCreateCustomCategory();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setIsNewCatOpen(false);
      setNewCatDraft("");
    }
  };

  const handleFormSubmit = (event: FormEvent) => {
    const requiresFlag = !editingTask || !isFlagHashed;
    if (requiresFlag && !form.flag.trim()) {
      event.preventDefault();
      setFlagValidationError("Укажите флаг ответа");
      setActiveTab("desc");
      requestAnimationFrame(() => flagInputRef.current?.focus());
      return;
    }
    setFlagValidationError(null);
    onSubmit(event);
  };

  const isFlagRequired = !editingTask || !isFlagHashed;
  const flagTrimmed = form.flag.trim();
  const hasNonStandardFlagFormat =
    flagTrimmed.length > 0 && (!flagTrimmed.startsWith("CTF{") || !flagTrimmed.endsWith("}"));

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          requestClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="te-overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className="te-modal"
          onEscapeKeyDown={(event) => {
            if (isSaving) {
              event.preventDefault();
              return;
            }
            if (isNewCatOpen) {
              event.preventDefault();
              setIsNewCatOpen(false);
              setNewCatDraft("");
              return;
            }
            if (showDirtyConfirm) {
              event.preventDefault();
              setShowDirtyConfirm(false);
              return;
            }
            if (isDirty) {
              event.preventDefault();
              setShowDirtyConfirm(true);
            }
          }}
          onPointerDownOutside={(event) => {
            if (isSaving || showDirtyConfirm || isDirty) {
              event.preventDefault();
              if (isDirty && !isSaving && !showDirtyConfirm) {
                setShowDirtyConfirm(true);
              }
            }
          }}
          onInteractOutside={(event) => {
            if (isSaving || showDirtyConfirm || isDirty) {
              event.preventDefault();
            }
          }}
        >
          <header className="te-modal-head">
            <div className="te-mh-left">
              <Dialog.Title className="te-mh-title">
                {editingTask ? "Редактировать задание" : "Новое задание"}
              </Dialog.Title>
              <span className="te-mh-badge">{form.taskCode.trim() || "NEW"}</span>
            </div>
            <div className="te-mh-right">
              {onOpenPreview && (
                <button type="button" className="te-btn-ghost" onClick={onOpenPreview}>
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Предпросмотр</span>
                </button>
              )}
              <button
                type="button"
                className="te-close-btn"
                aria-label="Закрыть"
                title="Закрыть"
                disabled={isSaving}
                onClick={requestClose}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          <form className="te-form" onSubmit={handleFormSubmit}>
            <div className="te-modal-body">
              {/* LEFT COLUMN: Task Content */}
              <section className="te-main-col">
                <div className="te-title-row">
                  <div>
                    <label htmlFor="te-task-code" className="te-field-lbl">
                      Код задания
                    </label>
                    <input
                      id="te-task-code"
                      className="te-inp mono"
                      placeholder="IR-013"
                      value={form.taskCode}
                      onChange={(event) =>
                        onFormChange((prev) => ({ ...prev, taskCode: event.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="te-task-title" className="te-field-lbl">
                      Название задания
                    </label>
                    <input
                      id="te-task-title"
                      className="te-inp"
                      placeholder="Например: Анализ подозрительного трафика nginx"
                      value={form.title}
                      onChange={(event) =>
                        onFormChange((prev) => ({ ...prev, title: event.target.value }))
                      }
                      required
                    />
                  </div>
                </div>

                <div className="te-content-tabs" role="tablist" aria-label="Разделы задания">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "desc"}
                    className={cn("te-ctab", activeTab === "desc" && "active")}
                    onClick={() => setActiveTab("desc")}
                  >
                    Условие (Markdown)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "materials"}
                    className={cn("te-ctab", activeTab === "materials" && "active")}
                    onClick={() => setActiveTab("materials")}
                  >
                    <span>Материалы</span>
                    <span className="te-ctab-cnt" data-testid="te-materials-count">
                      {matTotal}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "solution"}
                    className={cn("te-ctab", activeTab === "solution" && "active")}
                    onClick={() => setActiveTab("solution")}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Разбор решения</span>
                  </button>
                  {editingTask && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "hints"}
                      className={cn("te-ctab", activeTab === "hints" && "active")}
                      onClick={() => setActiveTab("hints")}
                    >
                      Подсказки
                    </button>
                  )}
                </div>

                {/* Tab 1: Description + Flag */}
                {activeTab === "desc" && (
                  <div className="te-tab-pane" role="tabpanel" aria-label="Условие (Markdown)">
                    <div className="te-md-box">
                      <div className="te-md-bar">
                        <div className="te-md-tools">
                          <button
                            type="button"
                            className="te-md-tool"
                            title="Жирный текст"
                            onClick={() => handleMarkdownTool("bold")}
                          >
                            B
                          </button>
                          <button
                            type="button"
                            className="te-md-tool"
                            title="Курсив"
                            style={{ fontStyle: "italic" }}
                            onClick={() => handleMarkdownTool("italic")}
                          >
                            I
                          </button>
                          <button
                            type="button"
                            className="te-md-tool"
                            title="Блок кода"
                            onClick={() => handleMarkdownTool("code")}
                          >
                            &lt;/&gt; Код
                          </button>
                          <button
                            type="button"
                            className="te-md-tool"
                            title="Вставить изображение"
                            onClick={() => handleMarkdownTool("img")}
                          >
                            <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Картинка</span>
                          </button>
                        </div>
                        <div className="te-seg-mini" role="group" aria-label="Режим описания">
                          <button
                            type="button"
                            className={cn(descMode === "edit" && "active")}
                            aria-pressed={descMode === "edit"}
                            onClick={() => setDescMode("edit")}
                          >
                            Редактор
                          </button>
                          <button
                            type="button"
                            className={cn(descMode === "preview" && "active")}
                            aria-pressed={descMode === "preview"}
                            onClick={() => setDescMode("preview")}
                          >
                            Предпросмотр
                          </button>
                        </div>
                      </div>

                      {descMode === "edit" ? (
                        <textarea
                          ref={descTextareaRef}
                          className="te-md-textarea"
                          aria-label="Текст условия"
                          placeholder="Опишите условие задания. Для логов, конфигов и кода используйте блоки ```...```"
                          value={form.description}
                          onChange={(event) =>
                            onFormChange((prev) => ({
                              ...prev,
                              description: event.target.value,
                            }))
                          }
                        />
                      ) : (
                        <div className="te-md-preview">
                          <MarkdownContent
                            content={form.description}
                            emptyText="Предпросмотр пуст — введите описание"
                          />
                        </div>
                      )}
                    </div>

                    <div className="te-flag-card">
                      <div className="te-flag-top">
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <span aria-hidden="true" style={{ fontSize: 12 }}>🚩</span>
                          <label
                            htmlFor="te-flag-input"
                            className="te-field-lbl"
                            style={{ margin: 0 }}
                          >
                            Флаг ответа
                          </label>
                        </div>
                        <span className="te-flag-hint">
                          Шаблон CTF&#123;...&#125; или произвольный формат
                        </span>
                      </div>
                      <div className="te-flag-row">
                        <input
                          ref={flagInputRef}
                          id="te-flag-input"
                          className="te-inp mono"
                          placeholder={
                            editingTask
                              ? isFlagHashed
                                ? "Флаг уже сохранён (хеш). Оставьте пустым, чтобы не менять"
                                : "Введите флаг повторно для сохранения изменений"
                              : "CTF{example_flag}"
                          }
                          value={form.flag}
                          onChange={(event) => {
                            if (flagValidationError) {
                              setFlagValidationError(null);
                            }
                            onFormChange((prev) => ({ ...prev, flag: event.target.value }));
                          }}
                          disabled={isLoadingSecrets}
                          required={isFlagRequired}
                        />
                        <button
                          type="button"
                          className="te-btn-subtle"
                          title="Подставить шаблон"
                          disabled={isLoadingSecrets}
                          onClick={handleGenerateFlagTemplate}
                        >
                          <span aria-hidden="true">🎲</span>
                          <span>Шаблон</span>
                        </button>
                      </div>

                      {flagValidationError && (
                        <div className="te-flag-error" role="alert">
                          {flagValidationError}
                        </div>
                      )}
                      {editingTask && isFlagHashed && !flagTrimmed && (
                        <div className="te-flag-note">
                          Флаг сохранён в защищённом виде (хеш). Оставьте поле пустым, чтобы
                          сохранить текущий флаг, или введите новый для замены.
                        </div>
                      )}
                      {hasNonStandardFlagFormat && (
                        <div className="te-flag-warn">
                          Предупреждение: флаг не соответствует рекомендуемому шаблону
                          CTF&#123;...&#125;. Задание будет сохранено и примет этот ответ в точном
                          виде (аналогично импорту).
                        </div>
                      )}
                      {editingTask && previousFlag && (
                        <div className="te-flag-prev">
                          Предыдущий ответ: <strong>{previousFlag}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 2: Materials */}
                {activeTab === "materials" && (
                  <div className="te-tab-pane" role="tabpanel" aria-label="Материалы">
                    <div className="te-mat-section">
                      <div className="te-mat-title">Ссылки (сайты или файлы)</div>
                      <div className="te-flag-row">
                        <input
                          type="text"
                          className="te-inp compact"
                          aria-label="Ссылка на материал"
                          placeholder="https://tacto.space/login или https://.../file.pdf"
                          value={form.pendingLink}
                          onChange={(event) =>
                            onFormChange((prev) => ({
                              ...prev,
                              pendingLink: event.target.value,
                            }))
                          }
                          onKeyDown={handleLinkKeyDown}
                        />
                        <button
                          type="button"
                          className="te-btn-subtle"
                          style={{ height: 36 }}
                          onClick={handleAddLink}
                          disabled={!form.pendingLink.trim()}
                        >
                          + Добавить
                        </button>
                      </div>

                      {form.links.length > 0 && (
                        <div className="te-link-list">
                          {form.links.map((url, index) => {
                            const isUrl = isAttachmentUrl(url);
                            const meta = isUrl ? classifyAttachmentUrl(url) : null;
                            return (
                              <div key={`${index}-${url}`} className="te-link-chip">
                                <div className="te-link-chip-main">
                                  <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="te-link-chip-url" title={url}>
                                    {url}
                                  </span>
                                  {meta && (
                                    <span className={cn("te-pill", !meta.isFile && "neutral")}>
                                      {meta.isFile && meta.extension
                                        ? `Файл · ${meta.extension}`
                                        : "Сайт"}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="te-link-del-btn"
                                  aria-label={`Удалить ссылку ${url}`}
                                  onClick={() => handleRemoveLink(index)}
                                >
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="te-mat-section grow">
                      <div className="te-mat-title">
                        Markdown-документы из «Материалы» (только чтение)
                      </div>
                      <div className="te-flag-row">
                        <input
                          type="text"
                          className="te-inp compact"
                          aria-label="Поиск Markdown-материалов"
                          placeholder="Найти .md материал..."
                          value={docSearch}
                          onChange={(event) => setDocSearch(event.target.value)}
                        />
                        <select
                          className="te-sel"
                          style={{ width: 170, flexShrink: 0 }}
                          aria-label="Фильтр категорий материалов"
                          value={docCategoryFilter}
                          onChange={(event) => setDocCategoryFilter(event.target.value)}
                        >
                          <option value="ALL">Все категории</option>
                          {materialCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {formatMaterialCategoryLabel(cat)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="te-docs-scroll">
                        {isLoadingMaterials ? (
                          <div className="te-mat-empty">Загружаем список .md материалов...</div>
                        ) : filteredMaterials.length === 0 ? (
                          <div className="te-mat-empty">
                            {markdownMaterials.length === 0
                              ? "Во вкладке «Материалы» пока нет .md файлов."
                              : "Подходящих .md материалов не найдено."}
                          </div>
                        ) : (
                          filteredMaterials.map((doc) => {
                            const isAttached = selectedMaterialSet.has(doc.id);
                            return (
                              <div
                                key={doc.id}
                                className={cn("te-md-doc-row", isAttached && "attached")}
                              >
                                <div className="te-doc-info">
                                  <div className="te-doc-tags">
                                    <span>{doc.title}</span>
                                    <span className="te-pill">
                                      {formatMaterialCategoryLabel(doc.category)}
                                    </span>
                                    {!doc.published && (
                                      <span className="te-pill hidden">Скрыт</span>
                                    )}
                                  </div>
                                  <div className="te-doc-sub">
                                    {doc.originalFilename} · {formatFileSize(doc.fileSize)}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="te-attach-btn"
                                  aria-pressed={isAttached}
                                  onClick={() => handleToggleMaterial(doc.id)}
                                >
                                  {isAttached ? "✓ Прикреплено" : "Прикрепить"}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab 3: Internal Solution */}
                {activeTab === "solution" && (
                  <div className="te-tab-pane" role="tabpanel" aria-label="Разбор решения">
                    <div className="te-secret-banner">
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        <strong>Внутренний разбор (solution_internal)</strong> — скрыт от студентов,
                        доступен только преподавателям и администраторам.
                      </span>
                    </div>
                    <div className="te-md-box">
                      <div className="te-md-bar">
                        <span className="te-md-bar-label">
                          Пошаговое решение / Writeup (Markdown)
                        </span>
                        <div className="te-seg-mini" role="group" aria-label="Режим разбора">
                          <button
                            type="button"
                            className={cn(solutionMode === "edit" && "active")}
                            aria-pressed={solutionMode === "edit"}
                            onClick={() => setSolutionMode("edit")}
                          >
                            Редактор
                          </button>
                          <button
                            type="button"
                            className={cn(solutionMode === "preview" && "active")}
                            aria-pressed={solutionMode === "preview"}
                            onClick={() => setSolutionMode("preview")}
                          >
                            Предпросмотр
                          </button>
                        </div>
                      </div>
                      {solutionMode === "edit" ? (
                        <textarea
                          className="te-md-textarea"
                          aria-label="Внутренний разбор решения"
                          placeholder="Опишите ход решения, команды и способ получения флага..."
                          value={form.solutionInternal}
                          disabled={isLoadingSecrets}
                          onChange={(event) =>
                            onFormChange((prev) => ({
                              ...prev,
                              solutionInternal: event.target.value,
                            }))
                          }
                        />
                      ) : (
                        <div className="te-md-preview">
                          <MarkdownContent
                            content={form.solutionInternal}
                            emptyText="Разбор решения пока не заполнен."
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 4: Hints (edit mode only) */}
                {activeTab === "hints" && editingTask && (
                  <div className="te-tab-pane" role="tabpanel" aria-label="Подсказки">
                    <TaskHintsEditor taskId={editingTask.id} />
                  </div>
                )}
              </section>

              {/* RIGHT COLUMN: Parameter Inspector */}
              <aside className="te-side-col" aria-label="Параметры задания">
                {/* Difficulty: strictly 3 levels in 1 row */}
                <div>
                  <span className="te-field-lbl">Сложность</span>
                  <div className="te-diff-grid" role="group" aria-label="Сложность">
                    {DIFFICULTY_OPTIONS.map((opt) => {
                      const active = normalizedDifficulty === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          data-d={opt.value}
                          aria-pressed={active}
                          className={cn("te-diff-btn", active && "active")}
                          onClick={() =>
                            onFormChange((prev) => ({ ...prev, difficulty: opt.value }))
                          }
                        >
                          <span
                            className="te-diff-dot"
                            style={{ background: opt.dotColor }}
                            aria-hidden="true"
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Points: default 10 + 5 quick chips */}
                <div>
                  <label htmlFor="te-points-input" className="te-field-lbl">
                    Баллы
                  </label>
                  <div className="te-pts-wrap">
                    <input
                      id="te-points-input"
                      className="te-pts-input"
                      type="number"
                      min={1}
                      required
                      value={form.baseScore}
                      onChange={(event) =>
                        onFormChange((prev) => ({ ...prev, baseScore: event.target.value }))
                      }
                    />
                    <div className="te-pts-chips" role="group" aria-label="Быстрый выбор баллов">
                      {QUICK_POINTS.map((pts) => (
                        <button
                          key={pts}
                          type="button"
                          className={cn("te-pts-chip", numericPoints === pts && "active")}
                          aria-pressed={numericPoints === pts}
                          onClick={() =>
                            onFormChange((prev) => ({ ...prev, baseScore: String(pts) }))
                          }
                        >
                          {pts}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* First Blood toggle */}
                <label className={cn("te-fb-toggle", form.isFirstBloodOnly && "active")}>
                  <span>
                    <span aria-hidden="true">🩸 </span>
                    Только первое решение (First Blood)
                  </span>
                  <input
                    type="checkbox"
                    checked={form.isFirstBloodOnly}
                    onChange={(event) =>
                      onFormChange((prev) => ({
                        ...prev,
                        isFirstBloodOnly: event.target.checked,
                      }))
                    }
                  />
                </label>

                {/* Category + inline creator */}
                <div>
                  <label htmlFor="te-cat-select" className="te-field-lbl">
                    Категория
                  </label>
                  <div className="te-cat-row">
                    <select
                      id="te-cat-select"
                      className="te-sel"
                      value={form.category}
                      onChange={(event) =>
                        onFormChange((prev) => ({ ...prev, category: event.target.value }))
                      }
                    >
                      <option value="">Без категории</option>
                      {mergedCategoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={cn("te-add-cat-toggle", isNewCatOpen && "open")}
                      aria-label="Создать свою категорию"
                      aria-expanded={isNewCatOpen}
                      title="Создать свою категорию"
                      onClick={() => setIsNewCatOpen((openState) => !openState)}
                    >
                      +
                    </button>
                  </div>
                  {isNewCatOpen && (
                    <div className="te-new-cat-row">
                      <input
                        ref={newCatInputRef}
                        type="text"
                        aria-label="Новая категория"
                        placeholder="Новая категория (Enter)..."
                        value={newCatDraft}
                        onChange={(event) => setNewCatDraft(event.target.value)}
                        onKeyDown={handleNewCatKeyDown}
                      />
                      <button
                        type="button"
                        className="te-new-cat-ok"
                        onClick={handleCreateCustomCategory}
                      >
                        ОК
                      </button>
                    </div>
                  )}
                </div>

                {/* Bank placement */}
                <div className="te-placement-card">
                  <div className="te-mat-title" style={{ marginBottom: 2 }}>
                    Размещение в банке
                  </div>

                  <div>
                    <label htmlFor="te-bank-select" className="te-field-lbl">
                      Банк
                    </label>
                    <select
                      id="te-bank-select"
                      className="te-sel"
                      value={isCustomBank ? CUSTOM_TASK_OPTION : form.bankId}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        if (nextValue === CUSTOM_TASK_OPTION) {
                          onCustomBankChange(true);
                          onFormChange((prev) => ({ ...prev, bankId: "" }));
                        } else {
                          onCustomBankChange(false);
                          onFormChange((prev) => ({ ...prev, bankId: nextValue }));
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
                        className="te-inp compact te-custom-subinput"
                        aria-label="Свой банк (bank_id)"
                        placeholder="Например, G4"
                        value={form.bankId}
                        onChange={(event) =>
                          onFormChange((prev) => ({ ...prev, bankId: event.target.value }))
                        }
                      />
                    )}
                  </div>

                  <div>
                    <label htmlFor="te-pool-select" className="te-field-lbl">
                      Пул
                    </label>
                    <select
                      id="te-pool-select"
                      className="te-sel"
                      value={form.pool}
                      onChange={(event) =>
                        onFormChange((prev) => ({ ...prev, pool: event.target.value }))
                      }
                    >
                      <option value="MAIN">MAIN (Основной)</option>
                      <option value="RESERVE">RESERVE (Резерв, скрыт от студентов)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="te-wave-select" className="te-field-lbl">
                      Волна
                    </label>
                    <select
                      id="te-wave-select"
                      className="te-sel"
                      value={isCustomWave ? CUSTOM_TASK_OPTION : form.wave}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        if (nextValue === CUSTOM_TASK_OPTION) {
                          onCustomWaveChange(true);
                          onFormChange((prev) => ({ ...prev, wave: "" }));
                        } else {
                          onCustomWaveChange(false);
                          onFormChange((prev) => ({ ...prev, wave: nextValue }));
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
                        className="te-inp compact te-custom-subinput"
                        aria-label="Свой номер волны"
                        placeholder="Например, 6"
                        value={form.wave}
                        onChange={(event) =>
                          onFormChange((prev) => ({ ...prev, wave: event.target.value }))
                        }
                      />
                    )}
                  </div>
                </div>
              </aside>
            </div>

            {/* Sticky Footer */}
            <footer className="te-modal-foot">
              <span className="te-foot-summary" data-testid="te-foot-summary">
                {footerSummary}
              </span>
              <div className="te-foot-actions">
                <button type="button" className="te-btn-cancel" onClick={onClose}>
                  Отмена
                </button>
                <button
                  type="submit"
                  className="te-btn-primary"
                  disabled={isSaving || isLoadingSecrets}
                >
                  {isSaving
                    ? "Сохраняем..."
                    : isLoadingSecrets
                      ? "Загружаем флаг..."
                      : editingTask
                        ? "Сохранить"
                        : "Создать задание"}
                </button>
              </div>
            </footer>
          </form>

          {showDirtyConfirm && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={dirtyTitleId}
              aria-describedby={dirtyDescriptionId}
              className="te-dirty-backdrop"
            >
              <div className="te-dirty-dialog">
                <div className="te-dirty-head">
                  <span className="te-dirty-icon">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 id={dirtyTitleId} className="te-dirty-title">
                      Несохранённые изменения
                    </h3>
                    <p id={dirtyDescriptionId} className="te-dirty-desc">
                      Есть несохранённые изменения. Закрыть без сохранения?
                    </p>
                  </div>
                </div>
                <div className="te-dirty-actions">
                  <button
                    type="button"
                    className="te-btn-cancel"
                    onClick={() => setShowDirtyConfirm(false)}
                  >
                    Остаться
                  </button>
                  <button
                    type="button"
                    className="te-btn-danger"
                    onClick={confirmDiscardAndClose}
                  >
                    Закрыть без сохранения
                  </button>
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
