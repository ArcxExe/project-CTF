import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { useThemeStore } from "@/features/theme/model/themeStore";
import { ThemeToggle } from "./ThemeToggle";

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    useThemeStore.setState({ theme: "light" });
  });

  it("renders four theme radio options in mockup order and switches theme on click", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const group = screen.getByRole("radiogroup", { name: "Выбор темы" });
    expect(group).toBeInTheDocument();

    const radios = screen.getAllByRole("radio");
    expect(radios.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Тёплый уголь",
      "Графит",
      "Ночная (старая)",
      "Светлая",
    ]);

    expect(screen.getByRole("radio", { name: "Светлая" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Графит" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");
    expect(screen.getByRole("radio", { name: "Графит" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Тёплый уголь" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("warm");
    expect(screen.getByRole("radio", { name: "Тёплый уголь" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "Ночная (старая)" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(screen.getByRole("radio", { name: "Ночная (старая)" })).toHaveAttribute("aria-checked", "true");
  });

  it("renders compact radiogroup without full width", () => {
    render(<ThemeToggle compact />);

    const group = screen.getByRole("radiogroup", { name: "Выбор темы" });
    expect(group).toHaveClass("inline-grid");
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });

  it("cycles themes in cycle variant", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle variant="cycle" />);

    const button = screen.getByRole("button", { name: /Переключить тему/ });
    await user.click(button);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    await user.click(button);
    expect(document.documentElement.getAttribute("data-theme")).toBe("graphite");
  });
});
