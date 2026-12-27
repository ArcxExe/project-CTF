import { apiRequest } from "@/shared/api/client";

export interface StudentDashboardCompetition {
  id: string;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  status: string;
  solvedCount: number;
  totalTasks: number;
  testMode: boolean;
  accessLocked?: boolean;
}

export interface StudentDashboardTest {
  id: string;
  title: string;
  endsAt: string | null;
  remainingAttempts: number;
  inProgress?: boolean;
  timeLimitMinutes?: number | null;
}

export interface StudentDashboardLabsSummary {
  completedCount: number;
  totalCount: number;
  pendingCount: number;
}

export interface StudentDashboardMaterial {
  id: string;
  title: string;
  categoryName: string;
  createdAt: string;
}

export interface GradingScaleInterval {
  minScore: number;
  maxScore: number;
  grade: number;
}

export interface StudentDashboardGradeTarget {
  grade: number;
  threshold: number;
  pointsRemaining: number;
  achieved: boolean;
}

export interface StudentDashboardResponse {
  fullName: string;
  groupName: string | null;
  bindingStatus: string;
  totalScore: number;
  currentGrade: number | null;
  nextGrade: number | null;
  pointsToNextGrade: number | null;
  gradeTargets?: StudentDashboardGradeTarget[];
  labScore: number;
  labMax: number;
  ctfScore: number;
  ktScore: number;
  ktMax?: number;
  ctfNorm?: number;
  isEligible?: boolean;
  lPercent?: number;
  kPercent?: number;
  cPercent?: number;
  examScore?: number | null;
  gradingScale?: GradingScaleInterval[];
  activeCompetitions: StudentDashboardCompetition[];
  upcomingCompetitions: StudentDashboardCompetition[];
  availableTests: StudentDashboardTest[];
  labsSummary: StudentDashboardLabsSummary;
  recentMaterials: StudentDashboardMaterial[];
}

export const studentDashboardApi = {
  async getDashboard(): Promise<StudentDashboardResponse> {
    return apiRequest<StudentDashboardResponse>("/api/student/dashboard");
  },
};
