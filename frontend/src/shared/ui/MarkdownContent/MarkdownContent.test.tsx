import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "./MarkdownContent";

describe("MarkdownContent images", () => {
  it("renders external https image with alt caption and safe attributes", () => {
    render(<MarkdownContent content="![Диаграмма Spring Boot](https://example.com)" />);

    const img = screen.getByRole("img", { name: "Диаграмма Spring Boot" });
    expect(img).toHaveAttribute("src", "https://example.com");
    expect(img).toHaveAttribute("alt", "Диаграмма Spring Boot");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("decoding", "async");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(screen.getByText("Диаграмма Spring Boot")).toBeInTheDocument();
  });

  it("renders relative and http images", () => {
    const { rerender } = render(<MarkdownContent content="![Схема](/assets/diagram.png)" />);
    expect(screen.getByRole("img", { name: "Схема" })).toHaveAttribute("src", "/assets/diagram.png");

    rerender(<MarkdownContent content="![HTTP схема](http://example.com/diagram.png)" />);
    expect(screen.getByRole("img", { name: "HTTP схема" })).toHaveAttribute(
      "src",
      "http://example.com/diagram.png",
    );
  });

  it("renders image without caption when alt text is empty", () => {
    const { container } = render(<MarkdownContent content="![](https://example.com/diagram.png)" />);

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("src", "https://example.com/diagram.png");
    expect(img).toHaveAttribute("alt", "");
    expect(container.querySelector(".md-image__caption")).toBeNull();
  });

  it("blocks unsafe or unsupported image URLs and shows fallback", () => {
    const cases = [
      "![XSS](javascript:alert(1))",
      "![SVG](data:image/svg+xml;base64,PHN2Zz4=)",
      "![Mail](mailto:user@example.com)",
      "![Proto](//evil.example/a.png)",
    ];

    for (const markdown of cases) {
      const { unmount } = render(<MarkdownContent content={markdown} />);
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(screen.getByRole("note")).toHaveTextContent(/Изображение недоступно:|Некорректная ссылка на изображение/);
      unmount();
    }
  });

  it("shows fallback on image load error and recovers when URL changes", () => {
    const { rerender } = render(
      <MarkdownContent content="![Сломанная схема](https://example.com/broken.png)" />,
    );

    const brokenImg = screen.getByRole("img", { name: "Сломанная схема" });
    fireEvent.error(brokenImg);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Не удалось загрузить изображение: Сломанная схема");
    expect(screen.getByRole("note")).toHaveTextContent("https://example.com/broken.png");

    rerender(<MarkdownContent content="![Рабочая схема](https://example.com/fixed.png)" />);
    const fixedImg = screen.getByRole("img", { name: "Рабочая схема" });
    expect(fixedImg).toHaveAttribute("src", "https://example.com/fixed.png");
  });
});
