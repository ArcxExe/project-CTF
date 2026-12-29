import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Code,
  FileCode2,
  HelpCircle,
  Italic,
  Link as LinkIcon,
  List,
  Paperclip,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { formatFileSize } from "./model";

export interface ExpandedComposerModalProps {
  open: boolean;
  onClose: () => void;
  draft: string;
  onDraftChange: (value: string) => void;
  selectedFile: File | null;
  selectedFilePreviewUrl: string | null;
  onPickFile: () => void;
  onRemoveFile: () => void;
  onSend: () => Promise<boolean>;
  busy: boolean;
  canSend: boolean;
}

type FormatAction = "bold" | "italic" | "code" | "codeblock" | "list" | "link";

function applyFormat(
  textarea: HTMLTextAreaElement | null,
  draft: string,
  action: FormatAction,
): { value: string; start: number; end: number } {
  const start = textarea ? textarea.selectionStart : draft.length;
  const end = textarea ? textarea.selectionEnd : draft.length;
  const selected = draft.slice(start, end);
  const before = draft.slice(0, start);
  const after = draft.slice(end);

  let replacement = "";
  let selStart = start;
  let selEnd = start;

  switch (action) {
    case "bold": {
      const inner = selected || "текст";
      replacement = `**${inner}**`;
      selStart = start + 2;
      selEnd = selStart + inner.length;
      break;
    }
    case "italic": {
      const inner = selected || "текст";
      replacement = `*${inner}*`;
      selStart = start + 1;
      selEnd = selStart + inner.length;
      break;
    }
    case "code": {
      const inner = selected || "код";
      replacement = `\`${inner}\``;
      selStart = start + 1;
      selEnd = selStart + inner.length;
      break;
    }
    case "codeblock": {
      const inner = selected || "код";
      const prefix = before && !before.endsWith("\n") ? "\n" : "";
      const suffix = after && !after.startsWith("\n") ? "\n" : "";
      replacement = `${prefix}\`\`\`\n${inner}\n\`\`\`${suffix}`;
      selStart = start + prefix.length + 4;
      selEnd = selStart + inner.length;
      break;
    }
    case "list": {
      const inner = selected || "пункт";
      const lines = inner.split("\n").map((line) => (line.startsWith("- ") ? line : `- ${line}`));
      const prefix = before && !before.endsWith("\n") ? "\n" : "";
      replacement = `${prefix}${lines.join("\n")}`;
      selStart = start + prefix.length + 2;
      selEnd = start + replacement.length;
      break;
    }
    case "link": {
      const inner = selected || "текст";
      replacement = `[${inner}](https://)`;
      selStart = start + inner.length + 3;
      selEnd = start + replacement.length - 1;
      break;
    }
  }

  return {
    value: (before + replacement + after).slice(0, 3000),
    start: selStart,
    end: selEnd,
  };
}

export function ExpandedComposerModal({
  open,
  onClose,
  draft,
  onDraftChange,
  selectedFile,
  selectedFilePreviewUrl,
  onPickFile,
  onRemoveFile,
  onSend,
  busy,
  canSend,
}: ExpandedComposerModalProps) {
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [hintOpen, setHintOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setMode("write");
    }
  }, [open]);

  const handleFormat = (action: FormatAction) => {
    const next = applyFormat(textareaRef.current, draft, action);
    onDraftChange(next.value);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  const handleSendClick = async () => {
    const ok = await onSend();
    if (ok) {
      onClose();
    }
  };

  const handleClear = () => {
    onDraftChange("");
    onRemoveFile();
    textareaRef.current?.focus();
  };

  return (
    <Modal open={open} title="Редактор сообщения" onClose={onClose} size="xl">
      <div className="msg-expanded-editor">
        <div className="msg-expanded-topbar">
          <div className="msg-expanded-tabs" role="tablist" aria-label="Режим редактора сообщения">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "write"}
              className={mode === "write" ? "msg-expanded-tab active" : "msg-expanded-tab"}
              onClick={() => setMode("write")}
            >
              Редактор
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "preview"}
              className={mode === "preview" ? "msg-expanded-tab active" : "msg-expanded-tab"}
              onClick={() => setMode("preview")}
            >
              Предпросмотр
            </button>
          </div>

          {mode === "write" && (
            <div className="msg-md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
              <button
                type="button"
                title="Жирный (**текст**)"
                aria-label="Жирный"
                onClick={() => handleFormat("bold")}
              >
                <Bold size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Курсив (*текст*)"
                aria-label="Курсив"
                onClick={() => handleFormat("italic")}
              >
                <Italic size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Встроенный код (`код`)"
                aria-label="Код"
                onClick={() => handleFormat("code")}
              >
                <Code size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Блок кода"
                aria-label="Блок кода"
                onClick={() => handleFormat("codeblock")}
              >
                <FileCode2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Список"
                aria-label="Список"
                onClick={() => handleFormat("list")}
              >
                <List size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Ссылка"
                aria-label="Ссылка"
                onClick={() => handleFormat("link")}
              >
                <LinkIcon size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            className="msg-expanded-hint-btn"
            aria-expanded={hintOpen}
            onClick={() => setHintOpen((prev) => !prev)}
          >
            <HelpCircle size={14} aria-hidden="true" />
            <span>Подсказка</span>
          </button>
        </div>

        {hintOpen && (
          <div className="msg-md-hint" role="note">
            <span>
              <code>**жирный**</code> · <code>*курсив*</code> · <code>`код`</code> ·{" "}
              <code>```блок кода```</code> · <code>- список</code> ·{" "}
              <code>[ссылка](https://…)</code>
            </span>
            <button
              type="button"
              aria-label="Скрыть подсказку"
              onClick={() => setHintOpen(false)}
              className="msg-md-hint-close"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        )}

        {mode === "write" ? (
          <textarea
            ref={textareaRef}
            aria-label="Полный редактор сообщения"
            rows={13}
            maxLength={3000}
            value={draft}
            readOnly={busy}
            placeholder="Напишите сообщение… Поддерживается Markdown"
            className="msg-expanded-textarea"
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSend && !busy) {
                e.preventDefault();
                void handleSendClick();
              }
            }}
          />
        ) : (
          <div className="msg-expanded-preview">
            <MarkdownContent content={draft} emptyText="Пока нечего предпросматривать." />
            {selectedFile && (
              <div className="mt-4 border-t border-border pt-3">
                {selectedFilePreviewUrl ? (
                  <img
                    src={selectedFilePreviewUrl}
                    alt={selectedFile.name}
                    className="max-h-60 max-w-full rounded-sm border border-border object-contain"
                  />
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-xs">
                    <Paperclip size={14} aria-hidden="true" />
                    <span className="font-medium">{selectedFile.name}</span>
                    <span className="text-muted-foreground">
                      ({formatFileSize(selectedFile.size)})
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="msg-expanded-footer">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              className="msg-icon"
              disabled={busy}
              title="Прикрепить файл (до 5 МБ)"
              aria-label="Прикрепить файл"
              onClick={onPickFile}
            >
              <Paperclip size={18} aria-hidden="true" />
            </button>
            {selectedFile && (
              <div className="msg-selected-file">
                {selectedFilePreviewUrl ? (
                  <img
                    src={selectedFilePreviewUrl}
                    alt={selectedFile.name}
                    className="msg-selected-thumb"
                  />
                ) : (
                  <Paperclip size={14} className="shrink-0 text-primary" aria-hidden="true" />
                )}
                <span className="truncate text-xs font-medium">{selectedFile.name}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {formatFileSize(selectedFile.size)}
                </span>
                <button
                  type="button"
                  aria-label="Убрать вложение"
                  onClick={onRemoveFile}
                  className="ml-1 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}
            <small className="text-xs text-muted-foreground">{draft.length} / 3000</small>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="msg-icon msg-clear"
              disabled={busy || (!draft && !selectedFile)}
              title="Очистить черновик"
              aria-label="Очистить черновик"
              onClick={handleClear}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
            <button type="button" className="msg-link px-2" onClick={onClose}>
              Свернуть
            </button>
            <button
              type="button"
              className="msg-primary"
              disabled={!canSend || busy}
              onClick={() => void handleSendClick()}
            >
              <Send size={16} aria-hidden="true" />
              <span>Отправить</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
