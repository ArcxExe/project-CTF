import type { Identifier, ISODateTime } from "@/shared/types/common";
import type { Challenge } from "@/shared/api/services/challenges";

export type VisibilityScope = "ALL" | "TARGETED";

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
