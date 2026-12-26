import type { Identifier, ISODateTime } from "@/shared/types/common";
import type { Challenge } from "@/shared/api/services/challenges";

export type VisibilityScope = "ALL" | "TARGETED";

export type RequiredTestAttemptStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "PENDING_REVIEW"
  | "COMPLETED";

export interface RequiredTestAccess {
  testId: Identifier;
  title: string;
  passingScore: number;
  bestScore: number | null;
  attemptStatus: RequiredTestAttemptStatus;
  passed: boolean;
}

export interface Competition {
  id: Identifier;
  title: string;
  description: string;
  status: "draft" | "published" | "archived" | "active" | "completed";
  startsAt: ISODateTime | null;
  endsAt: ISODateTime | null;
  ratingVisible: boolean;
  promoCodesEnabled: boolean;
  testId?: Identifier;
  createdAt?: ISODateTime;
  updatedAt?: ISODateTime;
  sumTestPoints: boolean;
  leaderboardHidden: boolean;
  testMode?: boolean;
  accessLocked?: boolean;
  requiredTests?: RequiredTestAccess[];
  hiddenStudentIds: string[];
  tasks?: Challenge[];
  taskIds?: Identifier[];
  tasksCount?: number;
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetFlowNames?: string[];
  targetGroupIds?: string[];
  targetGroupNames?: string[];
}
