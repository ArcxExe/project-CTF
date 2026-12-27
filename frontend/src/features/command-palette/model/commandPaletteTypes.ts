export type CommandCategory = "page" | "student" | "group" | "competition" | "task";

export interface CommandItem {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  keywords?: string[];
  to: string;
  newWindow?: boolean;
  sectionLabel?: string;
}

export interface CommandGroup {
  category: CommandCategory;
  label: string;
  items: CommandItem[];
}

export interface SearchIndexSnapshot {
  items: CommandItem[];
  errors: string[];
  loadedAt: number;
}

export const CATEGORY_ORDER: readonly CommandCategory[] = [
  "page",
  "student",
  "group",
  "competition",
  "task",
];

export const CATEGORY_LABELS: Record<CommandCategory, string> = {
  page: "Разделы",
  student: "Студенты",
  group: "Группы",
  competition: "Соревнования",
  task: "Задания",
};
