import type { GradingScale } from "@/shared/api/services/gradingScales";

export interface ScoreRange {
  min: number;
  max: number;
}

export interface GradingScaleCoverageIssue {
  flowId: string;
  gaps: ScoreRange[];
  overlaps: ScoreRange[];
}

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function analyzeGradingScaleCoverage(scales: GradingScale[]): GradingScaleCoverageIssue[] {
  const grouped = new Map<string, GradingScale[]>();
  for (const scale of scales) {
    const key = scale.flowId || "";
    const list = grouped.get(key) ?? [];
    list.push(scale);
    grouped.set(key, list);
  }

  const issues: GradingScaleCoverageIssue[] = [];

  for (const [flowId, group] of grouped.entries()) {
    if (group.length === 0) continue;
    const sorted = [...group].sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore);
    const gaps: ScoreRange[] = [];
    const overlaps: ScoreRange[] = [];

    if (sorted[0].minScore > 0) {
      gaps.push({ min: 0, max: round2(sorted[0].minScore) });
    }

    let coveredMax = sorted[0].maxScore;
    for (let i = 1; i < sorted.length; i++) {
      const current = sorted[i];
      if (current.minScore < coveredMax) {
        overlaps.push({
          min: round2(current.minScore),
          max: round2(Math.min(coveredMax, current.maxScore)),
        });
      } else if (current.minScore > coveredMax) {
        gaps.push({
          min: round2(coveredMax),
          max: round2(current.minScore),
        });
      }
      if (current.maxScore > coveredMax) {
        coveredMax = current.maxScore;
      }
    }

    if (coveredMax < 100) {
      gaps.push({ min: round2(coveredMax), max: 100 });
    }

    if (gaps.length > 0 || overlaps.length > 0) {
      issues.push({ flowId, gaps, overlaps });
    }
  }

  return issues;
}
