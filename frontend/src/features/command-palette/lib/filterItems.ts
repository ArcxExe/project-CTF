import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type CommandCategory,
  type CommandGroup,
  type CommandItem,
} from "../model/commandPaletteTypes";

export interface FilterCommandOptions {
  perCategoryLimit?: number;
  emptyQueryCategories?: readonly CommandCategory[];
}

const DEFAULT_PER_CATEGORY_LIMIT = 6;
const DEFAULT_EMPTY_QUERY_CATEGORIES: readonly CommandCategory[] = ["page"];

const normalize = (value: string): string =>
  value.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");

export const matchesEasterTrigger = (
  normalizedQuery: string,
  triggers: readonly string[],
): boolean => {
  const query = normalize(normalizedQuery);
  if (!query || triggers.length === 0) return false;

  const normalizedTriggers = triggers.map(normalize).filter(Boolean);
  if (normalizedTriggers.includes(query)) {
    return true;
  }

  const hasLatinArchTrigger = normalizedTriggers.some(
    (trigger) =>
      trigger === "arch" || trigger.startsWith("arch ") || trigger.startsWith("archlinux"),
  );
  if (
    hasLatinArchTrigger &&
    query.length >= 4 &&
    (query === "arch" ||
      query.startsWith("arch ") ||
      normalizedTriggers.some((trigger) => trigger.startsWith(query)))
  ) {
    return true;
  }

  const hasCyrillicArchTrigger = normalizedTriggers.some(
    (trigger) => trigger === "арч" || trigger.startsWith("арч "),
  );
  if (hasCyrillicArchTrigger && (query === "арч" || query.startsWith("арч "))) {
    return true;
  }

  return normalizedTriggers.some((trigger) => query.startsWith(`${trigger} `));
};

const getSearchableText = (item: CommandItem): string =>
  normalize(
    [item.title, item.subtitle, item.sectionLabel, ...(item.keywords ?? [])]
      .filter(Boolean)
      .join(" "),
  );

const scoreItem = (item: CommandItem, query: string, tokens: readonly string[]): number | null => {
  const title = normalize(item.title);
  const fullText = getSearchableText(item);

  if (!tokens.every((token) => fullText.includes(token))) {
    return null;
  }

  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  if (tokens.every((token) => title.includes(token))) {
    const words = title.split(" ");
    if (tokens.every((token) => words.some((word) => word.startsWith(token)))) {
      return 2;
    }
    return 3;
  }
  return 4;
};

export const filterCommandItems = (
  items: readonly CommandItem[],
  query: string,
  options?: FilterCommandOptions,
): CommandGroup[] => {
  const perCategoryLimit = options?.perCategoryLimit ?? DEFAULT_PER_CATEGORY_LIMIT;
  const emptyQueryCategories = options?.emptyQueryCategories ?? DEFAULT_EMPTY_QUERY_CATEGORIES;
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    const allowed = new Set(emptyQueryCategories);
    return CATEGORY_ORDER.filter((category) => allowed.has(category))
      .map((category) => ({
        category,
        label: CATEGORY_LABELS[category],
        items: items.filter((item) => item.category === category),
      }))
      .filter((group) => group.items.length > 0);
  }

  const tokens = normalizedQuery.split(" ").filter(Boolean);
  const buckets = new Map<CommandCategory, Array<{ item: CommandItem; score: number }>>();

  for (const item of items) {
    if (item.category === "easter" || item.triggerQueries) {
      if (!matchesEasterTrigger(normalizedQuery, item.triggerQueries ?? [])) {
        continue;
      }
      const bucket = buckets.get(item.category);
      if (bucket) {
        bucket.push({ item, score: 0 });
      } else {
        buckets.set(item.category, [{ item, score: 0 }]);
      }
      continue;
    }

    const score = scoreItem(item, normalizedQuery, tokens);
    if (score === null) continue;
    const bucket = buckets.get(item.category);
    if (bucket) {
      bucket.push({ item, score });
    } else {
      buckets.set(item.category, [{ item, score }]);
    }
  }

  const groups: CommandGroup[] = [];
  for (const category of CATEGORY_ORDER) {
    const entries = buckets.get(category);
    if (!entries || entries.length === 0) continue;
    entries.sort(
      (a, b) => a.score - b.score || a.item.title.localeCompare(b.item.title, "ru"),
    );
    const limited =
      category === "page" ? entries : entries.slice(0, Math.max(0, perCategoryLimit));
    if (limited.length === 0) continue;
    groups.push({
      category,
      label: CATEGORY_LABELS[category],
      items: limited.map((entry) => entry.item),
    });
  }

  return groups;
};
