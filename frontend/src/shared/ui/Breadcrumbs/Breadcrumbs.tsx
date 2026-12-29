import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/shared/lib/cn";

export interface BreadcrumbItem {
  label: string;
  to: string;
}

const ROOT_HIDDEN_PATHS = new Set([
  "/",
  "/participant",
  "/participant/",
  "/participant/dashboard",
  "/participant/dashboard/",
  "/admin",
  "/admin/",
  "/admin/dashboard",
  "/admin/dashboard/",
]);

const PARTICIPANT_SEGMENTS: Record<string, string> = {
  dashboard: "Главная",
  wrapped: "Итоги семестра",
  profile: "Профиль",
  notifications: "Уведомления",
  competition: "Соревнование",
  competitions: "Соревнования",
  ctf: "CTF-задачи",
  tasks: "CTF-задачи",
  test: "Тесты",
  tests: "Тесты",
  rating: "Ведомость и ЛР",
  materials: "Материалы",
  "promo-code": "Промокоды",
  lottery: "Додеп",
  messages: "Чат с преподавателем",
  support: "ИИ-помощник",
  poker: "Покер",
  drop: "CTF-дроп",
  roulette: "Рулетка",
};

const ADMIN_SEGMENTS: Record<string, string> = {
  dashboard: "Панель управления",
  audit: "Журнал аудита",
  progress: "Прогресс",
  students: "Студенты",
  messages: "Сообщения",
  attendance: "Посещаемость",
  groups: "Группы",
  streams: "Потоки",
  competitions: "Соревнования",
  tests: "Тесты",
  tasks: "Задания",
  materials: "Материалы",
  rating: "Ведомость / Рейтинг",
  "grading-scales": "Шкала оценок",
  "promo-codes": "Промокоды",
  lottery: "Додеп / Лотерея",
  analytics: "Аналитика",
  wrapped: "Итоги семестра",
  "ai-support": "ИИ-поддержка",
  poker: "Покер",
  drop: "CTF-дроп",
  roulette: "Рулетка",
  new: "Создание",
  edit: "Редактирование",
  results: "Результаты",
  review: "Проверка",
};

const UUID_OR_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^\d+$/i;

interface BreadcrumbsContextValue {
  overrideLabel: string | null;
  setOverrideLabel: (label: string | null) => void;
}

const BreadcrumbsContext = createContext<BreadcrumbsContextValue>({
  overrideLabel: null,
  setOverrideLabel: () => {},
});

export function BreadcrumbsProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [override, setOverride] = useState<{ pathname: string; label: string } | null>(null);

  const setOverrideLabel = useCallback(
    (label: string | null) => {
      setOverride(label ? { pathname, label } : null);
    },
    [pathname],
  );

  const value = useMemo(
    () => ({
      overrideLabel: override?.pathname === pathname ? override.label : null,
      setOverrideLabel,
    }),
    [override, pathname, setOverrideLabel],
  );

  return (
    <BreadcrumbsContext.Provider value={value}>
      {children}
    </BreadcrumbsContext.Provider>
  );
}

export function useBreadcrumbTitle(title: string | null | undefined) {
  const { setOverrideLabel } = useContext(BreadcrumbsContext);
  useEffect(() => {
    if (!title) return;
    setOverrideLabel(title);
    return () => setOverrideLabel(null);
  }, [title, setOverrideLabel]);
}

function getDetailFallbackLabel(parentSegment: string | undefined): string {
  switch (parentSegment) {
    case "competitions":
      return "Соревнование";
    case "tasks":
      return "Задача";
    case "tests":
      return "Тест";
    case "students":
      return "Студент";
    case "groups":
      return "Группа";
    case "streams":
      return "Поток";
    case "materials":
      return "Материал";
    default:
      return "Детали";
  }
}

function buildItems(pathname: string, overrideLabel: string | null): BreadcrumbItem[] {
  const trimmed = pathname.replace(/\/+$/, "");
  if (!trimmed || ROOT_HIDDEN_PATHS.has(pathname) || ROOT_HIDDEN_PATHS.has(trimmed)) {
    return [];
  }

  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length < 2) return [];

  const area = parts[0];
  if (area !== "participant" && area !== "admin") return [];

  const segmentMap = area === "admin" ? ADMIN_SEGMENTS : PARTICIPANT_SEGMENTS;
  const homeItem: BreadcrumbItem =
    area === "admin"
      ? { label: "Панель управления", to: "/admin/dashboard" }
      : { label: "Главная", to: "/participant/dashboard" };

  const items: BreadcrumbItem[] = [homeItem];
  let acc = `/${area}`;

  for (let i = 1; i < parts.length; i += 1) {
    const seg = parts[i];
    const prev = parts[i - 1];
    acc += `/${seg}`;
    const isLast = i === parts.length - 1;

    if (isLast && overrideLabel) {
      items.push({ label: overrideLabel, to: acc });
      continue;
    }

    const mapped = segmentMap[seg];
    if (mapped) {
      let to = acc;
      if (area === "participant" && seg === "competitions" && !isLast) {
        to = "/participant/competition";
      } else if (area === "participant" && seg === "tasks" && !isLast) {
        to = "/participant/ctf";
      }
      items.push({ label: mapped, to });
    } else if (UUID_OR_ID_RE.test(seg)) {
      items.push({ label: getDetailFallbackLabel(prev), to: acc });
    } else {
      items.push({ label: decodeURIComponent(seg), to: acc });
    }
  }

  return items;
}

export interface BreadcrumbsProps {
  className?: string;
}

export function Breadcrumbs({ className }: BreadcrumbsProps) {
  const { pathname } = useLocation();
  const { overrideLabel } = useContext(BreadcrumbsContext);
  const items = useMemo(
    () => buildItems(pathname, overrideLabel),
    [pathname, overrideLabel],
  );

  if (items.length <= 1) return null;

  return (
    <nav aria-label="Хлебные крошки" className={cn("mb-3", className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.to}-${idx}`} className="inline-flex min-w-0 items-center gap-1.5">
              {idx > 0 && (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70"
                  aria-hidden="true"
                />
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="truncate font-medium text-foreground"
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  className="truncate transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
