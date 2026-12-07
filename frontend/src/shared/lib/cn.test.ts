import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("merges conflicting Tailwind utility classes keeping the last one", () => {
    expect(cn("px-4 py-2", "px-6")).toBe("py-2 px-6");
    expect(cn("bg-surface text-foreground", false && "hidden", "text-primary")).toBe(
      "bg-surface text-primary",
    );
  });
});
