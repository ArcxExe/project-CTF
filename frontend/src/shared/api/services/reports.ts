import { downloadApiFile } from "@/shared/api/client";

export interface FinalStudentReportParams {
  flowId?: string;
  groupId?: string;
  format?: "xlsx" | "csv";
}

export interface SolutionsLogReportParams {
  taskId?: string;
  studentId?: string;
  correct?: boolean;
}

export const reportsApi = {
  async downloadFinalStudentReport(params: FinalStudentReportParams = {}): Promise<void> {
    const format = params.format === "csv" ? "csv" : "xlsx";
    const query = new URLSearchParams();
    query.set("format", format);
    if (params.flowId?.trim()) {
      query.set("flowId", params.flowId.trim());
    }
    if (params.groupId?.trim()) {
      query.set("groupId", params.groupId.trim());
    }
    await downloadApiFile(
      `/api/reports/final-students?${query.toString()}`,
      `final-student-report.${format}`,
      "Не удалось скачать отчёт",
    );
  },

  async downloadSolutionsLog(params: SolutionsLogReportParams = {}): Promise<void> {
    const query = new URLSearchParams();
    query.set("format", "csv");
    if (params.taskId?.trim()) {
      query.set("taskId", params.taskId.trim());
    }
    if (params.studentId?.trim()) {
      query.set("studentId", params.studentId.trim());
    }
    if (typeof params.correct === "boolean") {
      query.set("correct", String(params.correct));
    }
    await downloadApiFile(
      `/api/reports/solutions?${query.toString()}`,
      "solutions-log.csv",
      "Не удалось скачать отчёт",
    );
  },

  async downloadAdminAdjustmentsHistory(): Promise<void> {
    await downloadApiFile(
      "/api/reports/admin-adjustments?format=csv",
      "admin-adjustments.csv",
      "Не удалось скачать отчёт",
    );
  },
};
