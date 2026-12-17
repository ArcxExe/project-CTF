import { describe, expect, it } from "vitest";
import { stripMarkdown } from "./markdown";

describe("stripMarkdown", () => {
  it("unwraps markdown image to its alt text", () => {
    expect(stripMarkdown("![Диаграмма Spring Boot](https://example.com)")).toBe(
      "Диаграмма Spring Boot",
    );
  });
});
