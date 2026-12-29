import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  CornerDownLeft,
  ExternalLink,
  Flag,
  LayoutGrid,
  Loader2,
  Search,
  Terminal,
  Trophy,
  User,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/shared/lib/cn";
import { filterCommandItems } from "../lib/filterItems";
import type { CommandCategory, CommandItem } from "../model/commandPaletteTypes";
import { loadCommandSearchIndex, type SearchIndexScope } from "../model/searchIndex";

const CATEGORY_ICONS: Record<CommandCategory, LucideIcon> = {
  page: LayoutGrid,
  student: User,
  group: UsersRound,
  competition: Trophy,
  task: Flag,
  easter: Terminal,
};

export const isMacPlatform = (): boolean => {
  if (typeof navigator === "undefined") return false;
  const platform = navigator.platform || navigator.userAgent || "";
  return /mac/i.test(platform);
};

export interface CommandPaletteTriggerProps {
  onClick: () => void;
  variant?: "full" | "icon";
  className?: string;
}

export const CommandPaletteTrigger = ({
  onClick,
  variant = "full",
  className,
}: CommandPaletteTriggerProps) => {
  const shortcutLabel = useMemo(() => (isMacPlatform() ? "⌘K" : "Ctrl+K"), []);

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="Открыть быстрый поиск"
        title={`Быстрый поиск (${shortcutLabel})`}
        className={cn(
          "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Открыть быстрый поиск"
      className={cn(
        "flex h-9 w-full items-center gap-2 rounded-sm border border-border bg-muted px-2.5 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">Поиск...</span>
      <kbd className="shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-sans text-[10px] font-medium leading-none text-muted-foreground">
        {shortcutLabel}
      </kbd>
    </button>
  );
};

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pages: CommandItem[];
  scope: SearchIndexScope | null;
}

export const CommandPalette = ({ open, onOpenChange, pages, scope }: CommandPaletteProps) => {
  const navigate = useNavigate();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [indexState, setIndexState] = useState<{
    scopeKey: string;
    items: CommandItem[];
    errors: string[];
  }>({ scopeKey: "", items: [], errors: [] });
  const [isLoading, setIsLoading] = useState(false);

  const scopeUserId = scope?.userId ?? "";
  const scopeRole = scope?.role ?? null;
  const scopeKey = scopeUserId && scopeRole ? `${scopeUserId}:${scopeRole}` : "";

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const isK = event.code === "KeyK" || event.key?.toLowerCase() === "k";
      if (!isK) return;
      event.preventDefault();
      onOpenChange(!open);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onOpenChange, open]);

  useEffect(() => {
    if (!open) return;

    setQuery("");
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());

    if (!scopeUserId || !scopeRole) {
      setIndexState({ scopeKey: "", items: [], errors: [] });
      setIsLoading(false);
      return () => window.cancelAnimationFrame(frame);
    }

    let cancelled = false;
    setIsLoading(true);
    loadCommandSearchIndex({ userId: scopeUserId, role: scopeRole })
      .then((snapshot) => {
        if (cancelled) return;
        setIndexState({ scopeKey, items: snapshot.items, errors: snapshot.errors });
      })
      .catch(() => {
        if (cancelled) return;
        setIndexState({ scopeKey, items: [], errors: ["данные"] });
      })
      .finally(() => {
        if (cancelled) return;
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [open, scopeKey, scopeRole, scopeUserId]);

  const visibleEntityItems = indexState.scopeKey === scopeKey ? indexState.items : [];
  const visibleErrors = indexState.scopeKey === scopeKey ? indexState.errors : [];
  const allItems = useMemo(() => [...pages, ...visibleEntityItems], [pages, visibleEntityItems]);
  const groups = useMemo(() => filterCommandItems(allItems, query), [allItems, query]);
  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (flatItems.length === 0) return;
    if (activeIndex >= flatItems.length) {
      setActiveIndex(0);
      return;
    }
    const activeItem = flatItems[activeIndex];
    const el = optionRefs.current.get(activeItem.id);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, flatItems]);

  const handleSelect = useCallback(
    (item: CommandItem) => {
      onOpenChange(false);
      if (item.newWindow) {
        window.open(item.to, "_blank", "noopener");
      } else {
        navigate(item.to);
      }
    },
    [navigate, onOpenChange],
  );

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((current) => (current + 1) % flatItems.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((current) => (current - 1 + flatItems.length) % flatItems.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = flatItems[activeIndex];
      if (target) {
        handleSelect(target);
      }
    }
  };

  const activeItem = flatItems[activeIndex];
  const activeOptionId = activeItem ? `${listboxId}-${activeItem.id}` : undefined;
  let runningIndex = 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed left-1/2 top-[12vh] z-50 flex max-h-[76vh] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-md border border-border bg-surface text-foreground shadow-soft focus:outline-none"
        >
          <Dialog.Title className="sr-only">Быстрый поиск и переход</Dialog.Title>

          <div className="flex shrink-0 items-center gap-2.5 border-b border-border px-3.5 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label="Поиск по платформе"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              placeholder={
                scopeRole === "admin"
                  ? "Раздел, студент, группа, соревнование или задание..."
                  : "Раздел, соревнование или задание..."
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {isLoading && (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
                aria-label="Загружаем данные"
              />
            )}
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Закрыть поиск"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {visibleErrors.length > 0 && (
            <div
              role="status"
              className="flex shrink-0 items-center gap-2 border-b border-border bg-muted px-3.5 py-2 text-xs text-muted-foreground"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span>Не удалось загрузить: {visibleErrors.join(", ")}</span>
            </div>
          )}

          <div
            id={listboxId}
            role="listbox"
            aria-label="Результаты поиска"
            className="app-nav-scroll min-h-0 flex-1 overflow-y-auto p-2"
          >
            {groups.length === 0 ? (
              <div className="px-3 py-10 text-center text-sm text-muted-foreground">
                {isLoading && query.trim() ? "Загружаем данные..." : "Ничего не найдено"}
              </div>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => {
                  const Icon = CATEGORY_ICONS[group.category];
                  return (
                    <div key={group.category} className="space-y-1">
                      <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {group.label}
                      </div>
                      {group.items.map((item) => {
                        const itemIndex = runningIndex;
                        runningIndex += 1;
                        const isActive = itemIndex === activeIndex;
                        const optionId = `${listboxId}-${item.id}`;
                        const metaText = item.subtitle ?? item.sectionLabel;

                        return (
                          <button
                            key={item.id}
                            id={optionId}
                            ref={(el) => {
                              if (el) {
                                optionRefs.current.set(item.id, el);
                              } else {
                                optionRefs.current.delete(item.id);
                              }
                            }}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(itemIndex)}
                            onClick={() => handleSelect(item)}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none",
                              isActive
                                ? "bg-muted text-foreground"
                                : "text-foreground/90 hover:bg-surface-hover",
                            )}
                          >
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                isActive ? "text-primary" : "text-muted-foreground",
                              )}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{item.title}</span>
                              {metaText && (
                                <span className="block truncate text-xs text-muted-foreground">
                                  {metaText}
                                </span>
                              )}
                            </span>
                            {item.newWindow ? (
                              <ExternalLink
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            ) : isActive ? (
                              <CornerDownLeft
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted px-3.5 py-2 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-3">
              <span>↑↓ выбор</span>
              <span>Enter перейти</span>
              <span>Esc закрыть</span>
            </div>
            {isLoading && <span>Обновление индекса...</span>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
