import { describe, expect, it } from "vitest";
import { ARCH_EASTER_COMMAND_ITEM, type CommandItem } from "../model/commandPaletteTypes";
import { filterCommandItems, matchesEasterTrigger } from "./filterItems";

const sampleItems: CommandItem[] = [
  { id: "p1", category: "page", title: "Панель управления", sectionLabel: "Обзор", to: "/admin/dashboard" },
  { id: "p2", category: "page", title: "Студенты", sectionLabel: "Учебный процесс", to: "/admin/students" },
  { id: "s1", category: "student", title: "Иванов Иван", subtitle: "ИБ-21 • STD-10", keywords: ["ivanov", "ИБ-21"], to: "/admin/students?search=Иванов%20Иван" },
  { id: "s2", category: "student", title: "Петров Пётр", subtitle: "ИБ-22 • STD-20", keywords: ["petrov"], to: "/admin/students?search=Петров%20Пётр" },
  { id: "g1", category: "group", title: "ИБ-21", to: "/admin/groups?search=ИБ-21" },
  { id: "c1", category: "competition", title: "СуперCTF", to: "/admin/competitions?search=СуперCTF" },
  { id: "c2", category: "competition", title: "CTF", to: "/admin/competitions?search=CTF" },
  { id: "c3", category: "competition", title: "CTF 2026", to: "/admin/competitions?search=CTF%202026" },
  { id: "t1", category: "task", title: "SQL Injection", subtitle: "WEB-1 • web • 100 б.", keywords: ["WEB-1", "MAIN"], to: "/admin/tasks?search=SQL%20Injection" },
];

describe("filterCommandItems", () => {
  it("returns only pages when query is empty or whitespace", () => {
    const groups = filterCommandItems(sampleItems, "   ");
    expect(groups).toHaveLength(1);
    expect(groups[0].category).toBe("page");
    expect(groups[0].label).toBe("Разделы");
    expect(groups[0].items.map((item) => item.id)).toEqual(["p1", "p2"]);
  });

  it("matches case-insensitively across title, subtitle, and keywords with multi-token queries", () => {
    const groups = filterCommandItems(sampleItems, "иван иб-21");
    expect(groups.map((g) => g.category)).toEqual(["student"]);
    expect(groups[0].items.map((item) => item.id)).toEqual(["s1"]);
  });

  it("matches pages by sectionLabel and tasks by code keyword", () => {
    expect(filterCommandItems(sampleItems, "учебный").flatMap((g) => g.items.map((i) => i.id))).toEqual(["p2"]);
    expect(filterCommandItems(sampleItems, "web-1").flatMap((g) => g.items.map((i) => i.id))).toEqual(["t1"]);
  });

  it("ranks exact title match above prefix match above substring match", () => {
    const groups = filterCommandItems(sampleItems, "ctf");
    expect(groups).toHaveLength(1);
    expect(groups[0].items.map((item) => item.title)).toEqual(["CTF", "CTF 2026", "СуперCTF"]);
  });

  it("limits results per entity category (default 6) while keeping all matching categories ordered", () => {
    const manyStudents: CommandItem[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `st-${idx}`,
      category: "student",
      title: `Студент ${idx + 1}`,
      to: `/admin/students?search=${idx + 1}`,
    }));
    const groups = filterCommandItems([...sampleItems, ...manyStudents], "студент");
    expect(groups.map((g) => g.category)).toEqual(["page", "student"]);
    expect(groups[1].items).toHaveLength(6);
  });

  it("returns empty array when nothing matches", () => {
    expect(filterCommandItems(sampleItems, "несуществующий_запрос")).toEqual([]);
  });

  it("treats Russian ё and е as equivalent during matching", () => {
    const itemsWithYo: CommandItem[] = [
      { id: "yo-1", category: "student", title: "Семён Сёмин", to: "/admin/students?search=Семён" },
    ];
    const groups = filterCommandItems(itemsWithYo, "семен");
    expect(groups.map((g) => g.category)).toEqual(["student"]);
    expect(groups[0].items.map((item) => item.id)).toEqual(["yo-1"]);
  });

  it("hides easter items on empty query and non-trigger prefixes like архив or arc", () => {
    const items = [...sampleItems, ARCH_EASTER_COMMAND_ITEM];
    for (const query of ["", "   ", "а", "ар", "арх", "архив", "аналитика", "a", "ar", "arc", "запустить", "терминал"]) {
      const ids = filterCommandItems(items, query).flatMap((g) => g.items.map((i) => i.id));
      expect(ids).not.toContain(ARCH_EASTER_COMMAND_ITEM.id);
    }
  });

  it("shows easter item for explicit Arch triggers regardless of case and extra spaces", () => {
    const items = [...sampleItems, ARCH_EASTER_COMMAND_ITEM];
    for (const query of ["arch", "ARCH Linux", "archlinux", "арч", "арч   линукс", "arch btw", "i use arch"]) {
      const groups = filterCommandItems(items, query);
      expect(groups.flatMap((g) => g.items.map((i) => i.id))).toContain(ARCH_EASTER_COMMAND_ITEM.id);
      const easterGroup = groups.find((g) => g.category === "easter");
      expect(easterGroup?.label).toBe("Терминал");
    }
  });

  it("matchesEasterTrigger respects word boundaries and exact triggers", () => {
    const triggers = ARCH_EASTER_COMMAND_ITEM.triggerQueries ?? [];
    expect(matchesEasterTrigger("arch", triggers)).toBe(true);
    expect(matchesEasterTrigger("arch linux", triggers)).toBe(true);
    expect(matchesEasterTrigger("arch l", triggers)).toBe(true);
    expect(matchesEasterTrigger("арч", triggers)).toBe(true);
    expect(matchesEasterTrigger("арч л", triggers)).toBe(true);
    expect(matchesEasterTrigger("arc", triggers)).toBe(false);
    expect(matchesEasterTrigger("архив", triggers)).toBe(false);
    expect(matchesEasterTrigger("арчи", triggers)).toBe(false);
    expect(matchesEasterTrigger("archive", triggers)).toBe(false);
  });
});
