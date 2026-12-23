import { beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeStore } from "./themeStore";

describe("useThemeStore", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    useThemeStore.setState({ theme: "light" });
  });

  it("cycles through all four themes and persists to localStorage and data-theme", () => {
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(localStorage.getItem("ctf_theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("graphite");
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("warm");
    expect(document.documentElement.getAttribute("data-theme")).toBe("warm");

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("sets a specific theme directly and restores it on syncTheme", () => {
    useThemeStore.getState().setTheme("graphite");
    expect(localStorage.getItem("ctf_theme")).toBe("graphite");
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");

    useThemeStore.setState({ theme: "light" });
    useThemeStore.getState().syncTheme();
    expect(useThemeStore.getState().theme).toBe("graphite");
  });

  it("preserves current in-memory theme when localStorage contains invalid value or throws", () => {
    localStorage.setItem("ctf_theme", "invalid-theme");
    useThemeStore.getState().syncTheme();
    expect(useThemeStore.getState().theme).toBe("light");

    useThemeStore.setState({ theme: "graphite" });
    useThemeStore.getState().syncTheme();
    expect(useThemeStore.getState().theme).toBe("graphite");
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => useThemeStore.getState().syncTheme()).not.toThrow();
    expect(useThemeStore.getState().theme).toBe("graphite");
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");
    spy.mockRestore();
  });
});
