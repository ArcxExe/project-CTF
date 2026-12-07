import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./PageHeader";

describe("PageHeader", () => {
  it("renders title, subtitle, and wrapping actions without shrink-0 squeezing the title", () => {
    const { container } = render(
      <PageHeader
        title="Студенты"
        subtitle="Управление списком студентов"
        actions={<button type="button">Добавить</button>}
      />,
    );

    const heading = screen.getByRole("heading", { name: "Студенты" });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText("Управление списком студентов")).toBeInTheDocument();

    const root = container.firstElementChild;
    expect(root).toHaveClass("md:flex-wrap");

    const titleWrapper = heading.parentElement;
    expect(titleWrapper).toHaveClass("min-w-[240px]", "flex-1");

    const actionsWrapper = screen.getByRole("button", { name: "Добавить" }).parentElement;
    expect(actionsWrapper).not.toHaveClass("shrink-0");
    expect(actionsWrapper).toHaveClass("min-w-0", "max-w-full", "flex-wrap");
  });
});
