import { describe, expect, it } from "vitest";
import type { GradebookRowDto } from "@/shared/api/services/gradebook";
import { computeGradebookRowPreview } from "./gradebookPreview";

const baseRow = (overrides: Partial<GradebookRowDto> = {}): GradebookRowDto => ({
  rowNumber: 1,
  pairNumber: null,
  studentId: "s-1",
  studentCode: null,
  groupId: null,
  fullName: "Иванов Иван",
  groupName: "ИС-1",
  status: "active",
  labs: {},
  totalLab: 0,
  lPercent: 0,
  kt1: 0,
  kt2: 0,
  kt3: 0,
  kt4: 0,
  totalKt: 0,
  kPercent: 0,
  totalPoints: 0,
  ctfScore: 0,
  ctfCoeff: 0,
  cPercent: 100,
  token: null,
  sScore: 0,
  examScore: null,
  isEligible: true,
  acceptedLabsCount: 8,
  recommendedGrade: 2,
  cumulativeGrade: 2,
  grade: 2,
  maxKt1: 25,
  maxKt2: 25,
  maxKt3: 25,
  maxKt4: 25,
  ...overrides,
});

describe("computeGradebookRowPreview", () => {
  it("computes totals, percentages, S% and grade 5 when all thresholds pass", () => {
    const preview = computeGradebookRowPreview(baseRow({ cPercent: 100 }), {
      labs: { 1: "20", 2: "20", 3: "20", 4: "20", 5: "20", 6: "20", 7: "15", 8: "8" },
      kt1: "25",
      kt2: "25",
      kt3: "20",
      kt4: "20",
      examScore: "",
    });

    expect(preview.totalLab).toBe(143);
    expect(preview.lPercent).toBe(100);
    expect(preview.totalKt).toBe(90);
    expect(preview.kPercent).toBe(90);
    expect(preview.totalPoints).toBe(233);
    expect(preview.sScore).toBe(97.5);
    expect(preview.cumulativeGrade).toBe(5);
    expect(preview.finalGrade).toBe(5);
  });

  it("caps cumulative grade at 4 when S >= 85 but K < 60", () => {
    const preview = computeGradebookRowPreview(baseRow({ cPercent: 100 }), {
      labs: { 1: "143" },
      kt1: "50",
      kt2: "0",
      kt3: "0",
      kt4: "0",
      examScore: "",
    });

    expect(preview.sScore).toBe(87.5);
    expect(preview.kPercent).toBe(50);
    expect(preview.cumulativeGrade).toBe(4);
    expect(preview.finalGrade).toBe(4);
  });

  it("forces cumulative grade to 2 when student is not eligible", () => {
    const preview = computeGradebookRowPreview(baseRow({ isEligible: false, cPercent: 100 }), {
      labs: { 1: "143" },
      kt1: "100",
      kt2: "0",
      kt3: "0",
      kt4: "0",
      examScore: "",
    });

    expect(preview.cumulativeGrade).toBe(2);
    expect(preview.finalGrade).toBe(2);
  });

  it("uses max(cumulative, exam) for final grade", () => {
    const preview = computeGradebookRowPreview(baseRow({ cPercent: 0 }), {
      labs: { 1: "80" },
      kt1: "60",
      kt2: "0",
      kt3: "0",
      kt4: "0",
      examScore: "5",
    });

    expect(preview.cumulativeGrade).toBe(2);
    expect(preview.finalGrade).toBe(5);
  });

  it("returns original row values for disqualified students", () => {
    const row = baseRow({ status: "disqualified", totalLab: 10, lPercent: 7, sScore: 3.5, grade: 2 });
    const preview = computeGradebookRowPreview(row, {
      labs: { 1: "143" },
      kt1: "100",
      kt2: "0",
      kt3: "0",
      kt4: "0",
      examScore: "5",
    });

    expect(preview.totalLab).toBe(10);
    expect(preview.sScore).toBe(3.5);
    expect(preview.finalGrade).toBe(2);
  });

  it("supports custom per-group labsCount, maxLabScore, and ktCount", () => {
    const preview = computeGradebookRowPreview(
      baseRow({
        labsCount: 5,
        maxLabScore: 80,
        ktCount: 6,
        maxTotalKt: 150,
        maxKtScores: { 1: 20, 2: 20, 3: 25, 4: 25, 5: 30, 6: 30 },
        cPercent: 100,
      }),
      {
        labs: { 1: "12", 2: "15", 3: "18", 4: "20", 5: "15", 6: "99" },
        kt1: "0",
        kt2: "0",
        kt3: "0",
        kt4: "0",
        kts: { 1: "20", 2: "20", 3: "25", 4: "25", 5: "30", 6: "30" },
        examScore: "",
      },
    );

    expect(preview.totalLab).toBe(80);
    expect(preview.lPercent).toBe(100);
    expect(preview.totalKt).toBe(150);
    expect(preview.kPercent).toBe(100);
    expect(preview.totalPoints).toBe(230);
    expect(preview.sScore).toBe(100);
    expect(preview.finalGrade).toBe(5);
  });
});
