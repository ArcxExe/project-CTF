import { beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeStore } from "./themeStore";

describe("useThemeStore", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    useThemeStore.setState({ theme: "light" });
  });

  it("persists theme toggle to localStorage and data-theme attribute", () => {
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(localStorage.getItem("ctf_theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("falls back safely to light when localStorage contains invalid value or throws", () => {
    localStorage.setItem("ctf_theme", "invalid-theme");
    useThemeStore.getState().syncTheme();
    expect(useThemeStore.getState().theme).toBe("light");

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => useThemeStore.getState().syncTheme()).not.toThrow();
    expect(useThemeStore.getState().theme).toBe("light");
    spy.mockRestore();
  });
});
