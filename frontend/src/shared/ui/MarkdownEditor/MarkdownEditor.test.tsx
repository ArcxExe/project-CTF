import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MarkdownEditor } from "./MarkdownEditor";

describe("MarkdownEditor", () => {
  it("documents image syntax in the editor hint", () => {
    render(
      <MarkdownEditor
        label="Описание (Markdown)"
        value=""
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByText(/изображения !\[подпись\]\(https:\/\/\.\.\.\)/)).toBeInTheDocument();
  });

  it("renders markdown image in preview tab", async () => {
    render(
      <MarkdownEditor
        label="Описание (Markdown)"
        value="![Диаграмма Spring Boot](https://example.com)"
        onChange={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("tab", { name: "Предпросмотр" }));

    const img = screen.getByRole("img", { name: "Диаграмма Spring Boot" });
    expect(img).toHaveAttribute("src", "https://example.com");
    expect(screen.getByText("Диаграмма Spring Boot")).toBeInTheDocument();
  });
});
