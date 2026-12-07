import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  it("uses semantic primary-foreground text token on primary buttons", () => {
    render(<Button>Сохранить</Button>);
    const btn = screen.getByRole("button", { name: "Сохранить" });
    expect(btn).toHaveClass("bg-primary", "text-primary-foreground");
    expect(btn).not.toHaveClass("text-white");
  });
});
