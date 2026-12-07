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

  it("renders accessible toggle button and switches theme on click", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = screen.getByRole("button", { name: "Переключить тему" });
    expect(button).toHaveTextContent("Тема: светлая");

    await user.click(button);
    expect(button).toHaveTextContent("Тема: тёмная");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("hides text label in compact mode while keeping aria-label", () => {
    render(<ThemeToggle compact />);

    const button = screen.getByRole("button", { name: "Переключить тему" });
    expect(button).not.toHaveTextContent("Тема:");
  });
});
