import { useState } from "react";
import { cn } from "@/shared/lib/cn";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import "./MarkdownEditor.css";

export interface MarkdownEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
}

export const MarkdownEditor = ({
  label,
  value,
  onChange,
  rows = 8,
  placeholder,
  disabled = false,
}: MarkdownEditorProps) => {
  const [mode, setMode] = useState<"write" | "preview">("write");

  return (
    <div className="ui-field md-editor min-w-0">
      <div className="md-editor__bar">
        <span className="ui-field__label">{label}</span>
        <div className="md-editor__tabs" role="tablist" aria-label={label}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            className={cn("md-editor__tab", mode === "write" && "md-editor__tab--active")}
            onClick={() => setMode("write")}
          >
            Редактор
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "preview"}
            className={cn("md-editor__tab", mode === "preview" && "md-editor__tab--active")}
            onClick={() => setMode("preview")}
          >
            Предпросмотр
          </button>
        </div>
      </div>

      {mode === "write" ? (
        <>
          <textarea
            className="ui-input ui-textarea md-editor__textarea"
            rows={rows}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            disabled={disabled}
          />
          <span className="md-editor__hint">
            Поддерживается Markdown: **жирный**, `код`, ```lang … ``` (блоки кода с сохранением отступов), списки, таблицы и изображения ![подпись](https://...).
          </span>
        </>
      ) : (
        <div className="md-editor__preview">
          <MarkdownContent content={value} emptyText="Нет текста для предпросмотра." />
        </div>
      )}
    </div>
  );
};
