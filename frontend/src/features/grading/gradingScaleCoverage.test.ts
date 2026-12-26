import { describe, expect, it } from "vitest";
import type { GradingScale } from "@/shared/api/services/gradingScales";
import { analyzeGradingScaleCoverage } from "./gradingScaleCoverage";

const scale = (id: string, minScore: number, maxScore: number, flowId = ""): GradingScale => ({
  id,
  flowId,
  minScore,
  maxScore,
  gradeName: "X",
});

describe("analyzeGradingScaleCoverage", () => {
  it("reports no issues for exact contiguous coverage of [0, 100]", () => {
    const result = analyzeGradingScaleCoverage([
      scale("1", 0, 50),
      scale("2", 50, 70),
      scale("3", 70, 85),
      scale("4", 85, 100),
    ]);
    expect(result).toEqual([]);
  });

  it("detects leading, middle, and trailing gaps", () => {
    const result = analyzeGradingScaleCoverage([
      scale("1", 10, 40),
      scale("2", 50, 80),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].gaps).toEqual([
      { min: 0, max: 10 },
      { min: 40, max: 50 },
      { min: 80, max: 100 },
    ]);
    expect(result[0].overlaps).toEqual([]);
  });

  it("detects overlapping ranges per flow independently", () => {
    const result = analyzeGradingScaleCoverage([
      scale("1", 0, 60, "flow-1"),
      scale("2", 50, 100, "flow-1"),
      scale("3", 0, 100, "flow-2"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].flowId).toBe("flow-1");
    expect(result[0].overlaps).toEqual([{ min: 50, max: 60 }]);
    expect(result[0].gaps).toEqual([]);
  });
});
