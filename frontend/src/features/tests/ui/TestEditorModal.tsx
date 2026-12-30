import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Image as ImageIcon, X } from "lucide-react";
import type { CtfTest } from "@/shared/api/services/tests";
import type { Competition, VisibilityScope } from "@/shared/types/competition";
import type { Group, Stream } from "@/shared/types/education";
import { formatAudienceScopeLabel } from "@/features/academic/ui/AudienceScopeFields";
import { cn } from "@/shared/lib/cn";
import { DatePicker, TimePicker, toIsoDate } from "@/shared/ui/DateTimePicker";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import "./TestEditorModal.css";

export interface TestFormState {
  title: string;
  description: string;
  status: CtfTest["status"];
  type: "LECTURE" | "CONTROL_POINT";
  ktNumber: string;
  timeLimitMinutes: string;
  passingScore: string;
  maxAttempts: string;
  showAnswersAfterSubmit: boolean;
  answersVisibleUntil: string;
  competitionId: string;
  requiredForCtfAccess: boolean;
  visibilityScope: VisibilityScope;
  targetFlowIds: string[];
  targetGroupIds: string[];
}

export const EMPTY_TEST_FORM: TestFormState = {
  title: "",
  description: "",
  status: "draft",
  type: "LECTURE",
  ktNumber: "",
  timeLimitMinutes: "30",
  passingScore: "50",
  maxAttempts: "1",
  showAnswersAfterSubmit: true,
  answersVisibleUntil: "",
  competitionId: "",
  requiredForCtfAccess: false,
  visibilityScope: "ALL",
  targetFlowIds: [],
  targetGroupIds: [],
};

const STATUS_OPTIONS: Array<{
  value: CtfTest["status"];
  label: string;
  dotColor: string;
}> = [
  { value: "draft", label: "Черновик", dotColor: "var(--tze-amber)" },
  { value: "published", label: "Активен", dotColor: "var(--tze-green)" },
  { value: "archived", label: "Закрыт", dotColor: "var(--tze-slate)" },
];

const STATUS_META: Record<CtfTest["status"], { label: string; dotColor: string }> = {
  draft: { label: "Черновик", dotColor: "var(--tze-amber)" },
  published: { label: "Активен", dotColor: "var(--tze-green)" },
  archived: { label: "Закрыт", dotColor: "var(--tze-slate)" },
};

const TIME_LIMIT_PRESETS: Array<{ label: string; minutes: number }> = [
  { label: "15м", minutes: 15 },
  { label: "30м", minutes: 30 },
  { label: "45м", minutes: 45 },
  { label: "60м", minutes: 60 },
  { label: "∞", minutes: 0 },
];

type DeadlinePreset = "none" | "24h" | "7d" | null;

const pad2 = (n: number): string => String(n).padStart(2, "0");

const formatLocalDateTimeInput = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

const splitLocalDateTime = (value: string): { date: string; time: string } => {
  const trimmed = value.trim();
  if (!trimmed) {
    return { date: "", time: "" };
  }
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
  if (!match) {
    return { date: "", time: "" };
  }
  return { date: match[1] ?? "", time: match[2] ?? "" };
};

export interface TestEditorModalProps {
  open: boolean;
  editingTestId: string | null;
  form: TestFormState;
  onFormChange: (updater: (current: TestFormState) => TestFormState) => void;
  isDirty: boolean;
  isSaving: boolean;
  competitions: Competition[];
  streams: Stream[];
  groups: Group[];
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
}

export const TestEditorModal = ({
  open,
  editingTestId,
  form,
  onFormChange,
  isDirty,
  isSaving,
  competitions,
  streams,
  groups,
  onSubmit,
  onClose,
}: TestEditorModalProps) => {
  const [descMode, setDescMode] = useState<"edit" | "preview">("edit");
  const [activeDeadlinePreset, setActiveDeadlinePreset] = useState<DeadlinePreset>("none");
  const [showDirtyConfirm, setShowDirtyConfirm] = useState(false);

  const descTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const titleId = useId();
  const answersLabelId = useId();
  const dirtyTitleId = useId();
  const dirtyDescriptionId = useId();

  useEffect(() => {
    setDescMode("edit");
    setActiveDeadlinePreset(form.answersVisibleUntil ? null : "none");
    setShowDirtyConfirm(false);
    // Reset local UI state only when opening/closing or switching target test
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingTestId]);

  useEffect(() => {
    if (!open || !isDirty) {
      setShowDirtyConfirm(false);
    }
  }, [open, isDirty]);

  const requestClose = () => {
    if (isSaving) return;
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

  const streamNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of streams) {
      map.set(s.id, s.name);
    }
    return map;
  }, [streams]);

  const groupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      map.set(g.id, g.name);
    }
    return map;
  }, [groups]);

  const groupStreamById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      if (g.streamId) {
        map.set(g.id, g.streamId);
      }
    }
    return map;
  }, [groups]);

  const statusMeta = STATUS_META[form.status] ?? STATUS_META.draft;
  const parsedTimeLimit =
    form.timeLimitMinutes.trim() === "" ? 0 : Math.max(0, Number(form.timeLimitMinutes) || 0);
  const parsedPassingScore =
    form.passingScore.trim() === "" ? 0 : Math.max(0, Number(form.passingScore) || 0);
  const parsedAttempts = Math.max(1, Number(form.maxAttempts) || 1);

  const audienceSummary = useMemo(
    () =>
      formatAudienceScopeLabel({
        visibilityScope: form.visibilityScope,
        targetFlowIds: form.targetFlowIds,
        targetFlowNames: form.targetFlowIds
          .map((id) => streamNameById.get(id))
          .filter((name): name is string => Boolean(name)),
        targetGroupIds: form.targetGroupIds,
        targetGroupNames: form.targetGroupIds
          .map((id) => groupNameById.get(id))
          .filter((name): name is string => Boolean(name)),
      }),
    [
      form.visibilityScope,
      form.targetFlowIds,
      form.targetGroupIds,
      streamNameById,
      groupNameById,
    ],
  );

  const footerSummary = useMemo(() => {
    const timeLabel = parsedTimeLimit > 0 ? `${parsedTimeLimit} мин` : "Без лимита";
    return [
      statusMeta.label,
      timeLabel,
      `Порог ${parsedPassingScore}`,
      `${parsedAttempts} поп.`,
      audienceSummary,
    ].join(" · ");
  }, [statusMeta.label, parsedTimeLimit, parsedPassingScore, parsedAttempts, audienceSummary]);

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
        const inner = selected || "код или пример";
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
      code: "\n```bash\nкод или пример\n```\n",
      img: "\n![подпись](https://...)\n",
    }[tool];
    applyUpdate(current + snippet);
  };

  const { date: deadlineDate, time: deadlineTime } = useMemo(
    () => splitLocalDateTime(form.answersVisibleUntil),
    [form.answersVisibleUntil],
  );

  const handleDeadlinePreset = (preset: "none" | "24h" | "7d") => {
    setActiveDeadlinePreset(preset);
    if (preset === "none") {
      onFormChange((prev) => ({ ...prev, answersVisibleUntil: "" }));
      return;
    }
    const offsetMs = preset === "24h" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const target = new Date(Date.now() + offsetMs);
    onFormChange((prev) => ({
      ...prev,
      answersVisibleUntil: formatLocalDateTimeInput(target),
    }));
  };

  const handleDeadlineDateChange = (nextDate: string) => {
    setActiveDeadlinePreset(null);
    const nextTime = deadlineTime || "23:59";
    onFormChange((prev) => ({
      ...prev,
      answersVisibleUntil: `${nextDate}T${nextTime}`,
    }));
  };

  const handleDeadlineTimeChange = (nextTime: string) => {
    setActiveDeadlinePreset(null);
    const nextDate = deadlineDate || toIsoDate(new Date());
    onFormChange((prev) => ({
      ...prev,
      answersVisibleUntil: `${nextDate}T${nextTime}`,
    }));
  };

  const handleClearDeadline = () => {
    setActiveDeadlinePreset("none");
    onFormChange((prev) => ({ ...prev, answersVisibleUntil: "" }));
  };

  const toggleFlow = (flowId: string, checked: boolean) => {
    onFormChange((prev) => {
      const nextFlows = checked
        ? Array.from(new Set([...prev.targetFlowIds, flowId]))
        : prev.targetFlowIds.filter((id) => id !== flowId);
      const nextGroups = checked
        ? prev.targetGroupIds.filter((groupId) => groupStreamById.get(groupId) !== flowId)
        : prev.targetGroupIds;
      return {
        ...prev,
        targetFlowIds: nextFlows,
        targetGroupIds: nextGroups,
      };
    });
  };

  const toggleGroup = (groupId: string, checked: boolean) => {
    onFormChange((prev) => {
      const nextGroups = checked
        ? Array.from(new Set([...prev.targetGroupIds, groupId]))
        : prev.targetGroupIds.filter((id) => id !== groupId);
      const parentFlowId = checked ? groupStreamById.get(groupId) : undefined;
      const nextFlows = parentFlowId
        ? prev.targetFlowIds.filter((flowId) => flowId !== parentFlowId)
        : prev.targetFlowIds;
      return {
        ...prev,
        targetFlowIds: nextFlows,
        targetGroupIds: nextGroups,
      };
    });
  };

  const isDeadlineDisabled = !form.showAnswersAfterSubmit;
  const isNoneChipActive =
    !form.answersVisibleUntil || activeDeadlinePreset === "none";
  const isCtfGateEnabled = Boolean(form.competitionId);
  const isCtfGateChecked = Boolean(form.competitionId && form.requiredForCtfAccess);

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
        <Dialog.Overlay className="tze-overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className="tze-modal"
          onEscapeKeyDown={(event) => {
            if (isSaving) {
              event.preventDefault();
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
          <header className="tze-modal-head">
            <div className="tze-mh-left">
              <Dialog.Title className="tze-mh-title">
                {editingTestId ? "Редактировать тест" : "Новый тест"}
              </Dialog.Title>
              <span
                className="tze-status-badge"
                data-status={form.status}
                data-testid="tze-header-status"
              >
                <span
                  className="tze-status-dot"
                  style={{ background: statusMeta.dotColor }}
                  aria-hidden="true"
                />
                <span>{statusMeta.label}</span>
              </span>
            </div>
            <button
              type="button"
              className="tze-close-btn"
              aria-label="Закрыть"
              title="Закрыть"
              disabled={isSaving}
              onClick={requestClose}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <form className="tze-form" onSubmit={onSubmit}>
            <div className="tze-modal-body">
              {/* LEFT COLUMN: Content & Answers Visibility */}
              <section className="tze-main-col">
                <div>
                  <label htmlFor={titleId} className="tze-field-lbl">
                    Название теста
                  </label>
                  <input
                    id={titleId}
                    className="tze-title-input"
                    placeholder="Например: КТ №2 — Сетевая безопасность и анализ трафика"
                    value={form.title}
                    onChange={(event) =>
                      onFormChange((prev) => ({ ...prev, title: event.target.value }))
                    }
                    required
                  />
                </div>

                <div className="tze-md-wrap">
                  <span className="tze-field-lbl">Описание (Markdown)</span>
                  <div className="tze-md-box">
                    <div className="tze-md-bar">
                      <div className="tze-md-tools">
                        <button
                          type="button"
                          className="tze-md-tool"
                          title="Жирный текст"
                          onClick={() => handleMarkdownTool("bold")}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          className="tze-md-tool"
                          title="Курсив"
                          style={{ fontStyle: "italic" }}
                          onClick={() => handleMarkdownTool("italic")}
                        >
                          I
                        </button>
                        <button
                          type="button"
                          className="tze-md-tool"
                          title="Блок кода"
                          onClick={() => handleMarkdownTool("code")}
                        >
                          &lt;/&gt; Код
                        </button>
                        <button
                          type="button"
                          className="tze-md-tool"
                          title="Вставить изображение"
                          onClick={() => handleMarkdownTool("img")}
                        >
                          <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Картинка</span>
                        </button>
                      </div>
                      <div className="tze-seg-mini" role="group" aria-label="Режим описания">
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
                        className="tze-md-textarea"
                        aria-label="Текст описания"
                        placeholder="Опишите тему, правила и рекомендации по прохождению теста..."
                        value={form.description}
                        onChange={(event) =>
                          onFormChange((prev) => ({
                            ...prev,
                            description: event.target.value,
                          }))
                        }
                      />
                    ) : (
                      <div className="tze-md-preview">
                        <MarkdownContent
                          content={form.description}
                          emptyText="Предпросмотр пуст — введите описание"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Answers visibility card */}
                <div className="tze-answers-card">
                  <div className="tze-answers-top">
                    <div className="tze-answers-text">
                      <span
                        id={answersLabelId}
                        className="tze-answers-title"
                        onClick={() =>
                          onFormChange((prev) => ({
                            ...prev,
                            showAnswersAfterSubmit: !prev.showAnswersAfterSubmit,
                          }))
                        }
                      >
                        Показывать вопросы и ответы после сдачи
                      </span>
                      <p className="tze-answers-desc">
                        Если выключено (или после указанной даты), студент увидит только итоговый
                        балл, общий комментарий и комментарии к заданиям по их номерам.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.showAnswersAfterSubmit}
                      aria-labelledby={answersLabelId}
                      className="tze-switch"
                      onClick={() =>
                        onFormChange((prev) => ({
                          ...prev,
                          showAnswersAfterSubmit: !prev.showAnswersAfterSubmit,
                        }))
                      }
                    >
                      <span className="tze-switch-thumb" aria-hidden="true" />
                    </button>
                  </div>

                  <div
                    className={cn("tze-answers-deadline", isDeadlineDisabled && "is-disabled")}
                    aria-disabled={isDeadlineDisabled}
                  >
                    <div className="tze-deadline-head">
                      <span className="tze-field-lbl" style={{ margin: 0 }}>
                        Показывать ответы до (необязательно)
                      </span>
                      <div
                        className="tze-deadline-chips"
                        role="group"
                        aria-label="Быстрый выбор срока показа ответов"
                      >
                        {(
                          [
                            { id: "none", label: "Без срока" },
                            { id: "24h", label: "+24 ч" },
                            { id: "7d", label: "+7 дн." },
                          ] as const
                        ).map((preset) => {
                          const isActive =
                            preset.id === "none"
                              ? isNoneChipActive
                              : activeDeadlinePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              className={cn("tze-deadline-chip", isActive && "active")}
                              aria-pressed={isActive}
                              disabled={isDeadlineDisabled}
                              onClick={() => handleDeadlinePreset(preset.id)}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="tze-deadline-row">
                      <DatePicker
                        label="Дата показа ответов"
                        value={deadlineDate}
                        placeholder="ДД.ММ.ГГГГ"
                        hideLabel
                        placement="top"
                        disabled={isDeadlineDisabled}
                        triggerClassName="tze-dt-trigger"
                        onChange={handleDeadlineDateChange}
                      />
                      <TimePicker
                        mode="any"
                        label="Время показа ответов"
                        value={deadlineTime}
                        placeholder="ЧЧ:ММ"
                        hideLabel
                        placement="top"
                        align="right"
                        disabled={isDeadlineDisabled}
                        triggerClassName="tze-dt-trigger"
                        onChange={handleDeadlineTimeChange}
                      />
                      <button
                        type="button"
                        className="tze-clear-btn"
                        aria-label="Очистить дату показа ответов"
                        title="Очистить дату"
                        disabled={isDeadlineDisabled || !form.answersVisibleUntil}
                        onClick={handleClearDeadline}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* RIGHT COLUMN: Inspector */}
              <aside className="tze-side-col" aria-label="Параметры теста">
                {/* Status Segmented Bar */}
                <div>
                  <span className="tze-field-lbl">Статус публикации</span>
                  <div
                    className="tze-status-grid"
                    role="group"
                    aria-label="Статус публикации"
                  >
                    {STATUS_OPTIONS.map((opt) => {
                      const active = form.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          data-status={opt.value}
                          aria-pressed={active}
                          className={cn("tze-status-btn", active && "active")}
                          onClick={() =>
                            onFormChange((prev) => ({ ...prev, status: opt.value }))
                          }
                        >
                          <span
                            className="tze-status-dot"
                            style={{ background: opt.dotColor }}
                            aria-hidden="true"
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Card 1: Parameters */}
                <div className="tze-card">
                  <div className="tze-card-title">Параметры прохождения</div>
                  <div className="tze-params-grid">
                    <div className="tze-num-field">
                      <label htmlFor="tze-time-limit" className="tze-num-lbl">
                        Лимит, мин
                      </label>
                      <input
                        id="tze-time-limit"
                        className="tze-num-input"
                        type="number"
                        min={0}
                        max={480}
                        placeholder="∞"
                        value={parsedTimeLimit === 0 ? "" : form.timeLimitMinutes}
                        onChange={(event) => {
                          const raw = event.target.value;
                          onFormChange((prev) => ({
                            ...prev,
                            timeLimitMinutes: raw === "" ? "0" : raw,
                          }));
                        }}
                      />
                    </div>

                    <div className="tze-num-field">
                      <label htmlFor="tze-passing-score" className="tze-num-lbl">
                        Порог (балл)
                      </label>
                      <input
                        id="tze-passing-score"
                        className="tze-num-input"
                        type="number"
                        min={0}
                        required
                        value={form.passingScore}
                        onChange={(event) =>
                          onFormChange((prev) => ({
                            ...prev,
                            passingScore: event.target.value,
                          }))
                        }
                      />
                    </div>

                    <div className="tze-num-field">
                      <label htmlFor="tze-max-attempts" className="tze-num-lbl">
                        Попыток
                      </label>
                      <input
                        id="tze-max-attempts"
                        className="tze-num-input"
                        type="number"
                        min={1}
                        max={100}
                        required
                        value={form.maxAttempts}
                        onChange={(event) =>
                          onFormChange((prev) => ({
                            ...prev,
                            maxAttempts: event.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div
                    className="tze-limit-chips"
                    role="group"
                    aria-label="Быстрый выбор лимита времени"
                  >
                    {TIME_LIMIT_PRESETS.map((preset) => {
                      const active = parsedTimeLimit === preset.minutes;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          aria-pressed={active}
                          className={cn("tze-limit-chip", active && "active")}
                          onClick={() =>
                            onFormChange((prev) => ({
                              ...prev,
                              timeLimitMinutes: String(preset.minutes),
                            }))
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Card 2: Academic Process & Access */}
                <div className="tze-card">
                  <div className="tze-card-title">Учебный процесс и доступ</div>

                  <div>
                    <label htmlFor="tze-test-type" className="tze-field-lbl">
                      Тип теста
                    </label>
                    <select
                      id="tze-test-type"
                      className="tze-sel"
                      value={form.type}
                      onChange={(event) => {
                        const nextType = event.target.value as "LECTURE" | "CONTROL_POINT";
                        onFormChange((prev) => ({
                          ...prev,
                          type: nextType,
                          ktNumber: nextType === "LECTURE" ? "" : prev.ktNumber,
                        }));
                      }}
                    >
                      <option value="LECTURE">Лекционный / Предварительный тест</option>
                      <option value="CONTROL_POINT">Контрольная точка (КТ)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="tze-kt-number" className="tze-field-lbl">
                      Привязка к КТ в ведомости (1–12)
                    </label>
                    <select
                      id="tze-kt-number"
                      className="tze-sel"
                      value={form.ktNumber}
                      onChange={(event) => {
                        const nextKt = event.target.value;
                        onFormChange((prev) => ({
                          ...prev,
                          ktNumber: nextKt,
                          type: nextKt ? "CONTROL_POINT" : prev.type,
                        }));
                      }}
                    >
                      <option value="">Без прямой привязки к колонке КТ</option>
                      {Array.from({ length: 12 }, (_, idx) => idx + 1).map((num) => (
                        <option key={num} value={String(num)}>
                          КТ {num}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="tze-visibility-scope" className="tze-field-lbl">
                      Кому доступно
                    </label>
                    <select
                      id="tze-visibility-scope"
                      className="tze-sel"
                      value={form.visibilityScope}
                      onChange={(event) => {
                        const nextScope = event.target.value as VisibilityScope;
                        onFormChange((prev) => ({
                          ...prev,
                          visibilityScope: nextScope,
                          targetFlowIds: nextScope === "ALL" ? [] : prev.targetFlowIds,
                          targetGroupIds: nextScope === "ALL" ? [] : prev.targetGroupIds,
                        }));
                      }}
                    >
                      <option value="ALL">Для всех студентов</option>
                      <option value="TARGETED">Выбранные потоки и группы</option>
                    </select>
                  </div>

                  {form.visibilityScope === "TARGETED" && (
                    <div className="tze-audience-box">
                      <p className="tze-audience-hint">
                        Выбор потока открывает доступ всем его группам. Выбор конкретных групп
                        автоматически снимает родительский поток.
                      </p>

                      <div>
                        <div className="tze-audience-group-head">
                          <span className="tze-audience-group-title">
                            Потоки (выбрано: {form.targetFlowIds.length})
                          </span>
                          {form.targetFlowIds.length > 0 && (
                            <button
                              type="button"
                              className="tze-audience-reset"
                              onClick={() =>
                                onFormChange((prev) => ({ ...prev, targetFlowIds: [] }))
                              }
                            >
                              Сбросить
                            </button>
                          )}
                        </div>
                        <div className="tze-audience-list">
                          {streams.map((stream) => (
                            <label key={stream.id} className="tze-audience-item">
                              <input
                                type="checkbox"
                                checked={form.targetFlowIds.includes(stream.id)}
                                onChange={(e) => toggleFlow(stream.id, e.target.checked)}
                              />
                              <span className="tze-audience-item-label">{stream.name}</span>
                            </label>
                          ))}
                          {streams.length === 0 && (
                            <div className="tze-audience-empty">Нет доступных потоков</div>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="tze-audience-group-head">
                          <span className="tze-audience-group-title">
                            Группы (выбрано: {form.targetGroupIds.length})
                          </span>
                          {form.targetGroupIds.length > 0 && (
                            <button
                              type="button"
                              className="tze-audience-reset"
                              onClick={() =>
                                onFormChange((prev) => ({ ...prev, targetGroupIds: [] }))
                              }
                            >
                              Сбросить
                            </button>
                          )}
                        </div>
                        <div className="tze-audience-list">
                          {groups.map((group) => {
                            const streamName =
                              group.streamName ||
                              (group.streamId ? streamNameById.get(group.streamId) : undefined);
                            return (
                              <label key={group.id} className="tze-audience-item">
                                <input
                                  type="checkbox"
                                  checked={form.targetGroupIds.includes(group.id)}
                                  onChange={(e) => toggleGroup(group.id, e.target.checked)}
                                />
                                <span className="tze-audience-item-label">
                                  {group.name}
                                  {streamName && (
                                    <span className="tze-audience-stream"> ({streamName})</span>
                                  )}
                                </span>
                              </label>
                            );
                          })}
                          {groups.length === 0 && (
                            <div className="tze-audience-empty">Нет доступных групп</div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Card 3: CTF Integration */}
                <div className="tze-card">
                  <div className="tze-card-title">Интеграция с CTF</div>

                  <div>
                    <label htmlFor="tze-competition-select" className="tze-field-lbl">
                      Соревнование
                    </label>
                    <select
                      id="tze-competition-select"
                      className="tze-sel"
                      value={form.competitionId}
                      onChange={(event) => {
                        const nextCompetitionId = event.target.value;
                        onFormChange((prev) => ({
                          ...prev,
                          competitionId: nextCompetitionId,
                          requiredForCtfAccess: nextCompetitionId
                            ? prev.requiredForCtfAccess
                            : false,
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
                  </div>

                  <label
                    className={cn(
                      "tze-ctf-gate",
                      !isCtfGateEnabled && "is-disabled",
                      isCtfGateChecked && "is-active",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isCtfGateChecked}
                      disabled={!isCtfGateEnabled}
                      onChange={(event) =>
                        onFormChange((prev) => ({
                          ...prev,
                          requiredForCtfAccess: event.target.checked,
                        }))
                      }
                    />
                    <span className="tze-ctf-gate-body">
                      <span className="tze-ctf-gate-title">
                        <span aria-hidden="true">🔑 </span>
                        Требуется для допуска к CTF
                      </span>
                      <span className="tze-ctf-gate-desc">
                        Студент сможет открыть задачи выбранного CTF только после завершения теста
                        с баллом не ниже проходного.
                      </span>
                    </span>
                  </label>
                </div>
              </aside>
            </div>

            {/* Sticky Footer */}
            <footer className="tze-modal-foot">
              <span className="tze-foot-summary" data-testid="tze-foot-summary">
                {footerSummary}
              </span>
              <div className="tze-foot-actions">
                <button type="button" className="tze-btn-cancel" onClick={requestClose}>
                  Отмена
                </button>
                <button type="submit" className="tze-btn-primary" disabled={isSaving}>
                  {isSaving
                    ? "Сохраняем..."
                    : editingTestId
                      ? "Сохранить"
                      : "Создать тест"}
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
              className="tze-dirty-backdrop"
            >
              <div className="tze-dirty-dialog">
                <div className="tze-dirty-head">
                  <span className="tze-dirty-icon">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 id={dirtyTitleId} className="tze-dirty-title">
                      Несохранённые изменения
                    </h3>
                    <p id={dirtyDescriptionId} className="tze-dirty-desc">
                      Есть несохранённые изменения. Закрыть без сохранения?
                    </p>
                  </div>
                </div>
                <div className="tze-dirty-actions">
                  <button
                    type="button"
                    className="tze-btn-cancel"
                    onClick={() => setShowDirtyConfirm(false)}
                  >
                    Остаться
                  </button>
                  <button
                    type="button"
                    className="tze-btn-danger"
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
