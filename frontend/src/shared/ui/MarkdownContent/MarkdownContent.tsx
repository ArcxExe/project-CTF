import { Children, isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { cn } from "@/shared/lib/cn";
import "./MarkdownContent.css";

export interface MarkdownContentProps {
  content?: string | null;
  className?: string;
  compact?: boolean;
  emptyText?: string;
  disableCopy?: boolean;
}

const SAFE_URL_PATTERN = /^((https?:|mailto:)|\/|#)/i;
const SAFE_IMAGE_URL_PATTERN = /^(?:https?:\/\/|\/(?!\/))/i;

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function extractLanguage(children: ReactNode): string | null {
  for (const child of Children.toArray(children)) {
    if (isValidElement<{ className?: string }>(child)) {
      const className = child.props.className ?? "";
      for (const token of className.split(/\s+/)) {
        if (token.startsWith("language-")) {
          const lang = token.slice("language-".length).trim();
          if (lang && lang !== "hljs") {
            return lang;
          }
        }
      }
    }
  }
  return null;
}

function copyTextFallback(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}

const CodeBlock = ({
  children,
  disableCopy = false,
}: {
  children?: ReactNode;
  disableCopy?: boolean;
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const language = extractLanguage(children);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const rawText = extractText(children).replace(/\n$/, "");
    let ok = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(rawText);
        ok = true;
      } catch {
        ok = copyTextFallback(rawText);
      }
    } else {
      ok = copyTextFallback(rawText);
    }

    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1800);
    }
  };

  return (
    <div className="md-code-block">
      <div className="md-code-block__header">
        <span className="md-code-block__lang">{language ?? ""}</span>
        {!disableCopy && (
          <button
            type="button"
            className="md-code-block__copy"
            onClick={() => void handleCopy()}
          >
            {copied ? "Скопировано" : "Копировать"}
          </button>
        )}
      </div>
      <pre className="md-code-block__pre overflow-x-auto">{children}</pre>
    </div>
  );
};

const MarkdownImage = ({
  src,
  alt,
  title,
  disableCopy = false,
}: {
  src?: string;
  alt?: string;
  title?: string;
  disableCopy?: boolean;
}) => {
  const trimmedSrc = src?.trim() ?? "";
  const altText = alt?.trim() ?? "";
  const isSafeSrc = Boolean(trimmedSrc) && SAFE_IMAGE_URL_PATTERN.test(trimmedSrc);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [trimmedSrc]);

  if (!isSafeSrc) {
    return (
      <span className="md-image md-image--fallback" role="note">
        <span>
          {altText ? `Изображение недоступно: ${altText}` : "Некорректная ссылка на изображение"}
        </span>
      </span>
    );
  }

  if (hasError) {
    return (
      <span className="md-image md-image--fallback" role="note">
        <span>
          {altText ? `Не удалось загрузить изображение: ${altText}` : "Не удалось загрузить изображение"}
        </span>
        <span className="md-image__fallback-url">{trimmedSrc}</span>
      </span>
    );
  }

  return (
    <span className="md-image">
      <img
        className={cn("md-image__img", disableCopy && "select-none")}
        src={trimmedSrc}
        alt={altText}
        title={title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={disableCopy ? false : undefined}
        onError={() => setHasError(true)}
      />
      {altText && <span className="md-image__caption">{altText}</span>}
    </span>
  );
};

function buildMarkdownComponents(disableCopy: boolean): Components {
  return {
    a: ({ href, children }) => {
      const trimmed = href?.trim() ?? "";
      if (!trimmed || !SAFE_URL_PATTERN.test(trimmed)) {
        return <span>{children}</span>;
      }
      if (/^https?:/i.test(trimmed)) {
        return (
          <a href={trimmed} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      }
      return <a href={trimmed}>{children}</a>;
    },
    img: ({ src, alt, title }) => (
      <MarkdownImage src={src} alt={alt} title={title} disableCopy={disableCopy} />
    ),
    pre: ({ children }) => <CodeBlock disableCopy={disableCopy}>{children}</CodeBlock>,
    table: ({ children }) => (
      <div className="md-table-wrap overflow-x-auto">
        <table>{children}</table>
      </div>
    ),
  };
}

export const MarkdownContent = ({
  content,
  className,
  compact = false,
  emptyText,
  disableCopy = false,
}: MarkdownContentProps) => {
  const components = useMemo(() => buildMarkdownComponents(disableCopy), [disableCopy]);

  if (!content || !content.trim()) {
    return emptyText ? <p className="text-sm text-muted-foreground">{emptyText}</p> : null;
  }

  return (
    <div
      className={cn(
        "md-content min-w-0 max-w-full",
        compact && "md-content--compact",
        disableCopy && "select-none",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
