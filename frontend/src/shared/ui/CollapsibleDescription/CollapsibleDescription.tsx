import { useEffect, useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";

export const HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY = "ctf-hidden-competition-descriptions";

export interface CollapsibleDescriptionProps {
  storageKey: string;
  content?: string | null;
  compact?: boolean;
  className?: string;
}

const readHiddenIds = (): Set<string> => {
  if (typeof window === "undefined") {
    return new Set();
  }
  try {
    const raw = window.localStorage.getItem(HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY);
    if (!raw) {
      return new Set();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return new Set();
    }
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
};

const writeHiddenIds = (ids: ReadonlySet<string>): void => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY,
      JSON.stringify(Array.from(ids)),
    );
  } catch {
    // Ignore storage access errors (private browsing, quota exceeded)
  }
};

export const CollapsibleDescription = ({
  storageKey,
  content,
  compact = true,
  className,
}: CollapsibleDescriptionProps) => {
  const [isHidden, setIsHidden] = useState<boolean>(() => readHiddenIds().has(storageKey));
  const contentId = useId();

  useEffect(() => {
    setIsHidden(readHiddenIds().has(storageKey));
  }, [storageKey]);

  if (!content || !content.trim()) {
    return null;
  }

  const handleToggle = () => {
    const nextHidden = !isHidden;
    setIsHidden(nextHidden);
    const ids = readHiddenIds();
    if (nextHidden) {
      ids.add(storageKey);
    } else {
      ids.delete(storageKey);
    }
    writeHiddenIds(ids);
  };

  return (
    <div className={cn("min-w-0", className)}>
      <button
        type="button"
        aria-expanded={!isHidden}
        aria-controls={contentId}
        className="inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={handleToggle}
      >
        <span>{isHidden ? "Показать описание" : "Скрыть описание"}</span>
        {isHidden ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
      </button>

      {!isHidden && (
        <div id={contentId} className="mt-1">
          <MarkdownContent content={content} compact={compact} />
        </div>
      )}
    </div>
  );
};
