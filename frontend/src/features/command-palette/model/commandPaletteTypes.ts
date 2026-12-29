export type CommandCategory = "page" | "student" | "group" | "competition" | "task" | "easter";

export interface CommandItem {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  keywords?: string[];
  to: string;
  newWindow?: boolean;
  sectionLabel?: string;
  triggerQueries?: readonly string[];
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
  "easter",
];

export const CATEGORY_LABELS: Record<CommandCategory, string> = {
  page: "Разделы",
  student: "Студенты",
  group: "Группы",
  competition: "Соревнования",
  task: "Задания",
  easter: "Терминал",
};

export const ARCH_EASTER_COMMAND_ITEM: CommandItem = {
  id: "easter:/arch",
  category: "easter",
  title: "Запустить Arch Linux",
  subtitle: "Полноценный Arch Linux в браузере",
  to: "/arch",
  triggerQueries: [
    "arch",
    "arch linux",
    "archlinux",
    "арч",
    "арч линукс",
    "arch btw",
    "i use arch",
  ],
};
