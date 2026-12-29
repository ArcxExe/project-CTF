import type { AttendanceStatus, SessionType } from "@/shared/types/attendance";
import type { MaterialCategory } from "@/shared/types/material";

export type ScheduleScope = "GROUP" | "STREAM";

export interface ScheduleMaterialRef {
  id: string;
  title: string;
  category: MaterialCategory;
  originalFilename: string;
  contentType: string;
  fileSize: number;
}

export interface ScheduleSession {
  id: string;
  scope: ScheduleScope;
  groupId: string | null;
  groupName: string | null;
  flowId: string | null;
  flowName: string | null;
  sessionType: SessionType;
  cycleNumber: number;
  title: string;
  location: string | null;
  description: string | null;
  startsAt: string;
  endsAt: string;
  materials: ScheduleMaterialRef[];
  myAttendanceStatus: AttendanceStatus | null;
  mySelfMarkedAt: string | null;
  canCheckIn: boolean;
  canCancelCheckIn: boolean;
  isOngoing: boolean;
  checkInOpensAt: string;
  selfMarkedCount: number | null;
  presentCount: number | null;
}

export interface StudentScheduleOverview {
  lecturesCount: number;
  practicesCount: number;
  groupName: string | null;
  flowName: string | null;
  sessions: ScheduleSession[];
}

export interface ScheduleSessionPayload {
  scope: ScheduleScope;
  groupId?: string | null;
  flowId?: string | null;
  sessionType: SessionType;
  cycleNumber: number;
  title: string;
  location?: string | null;
  description?: string | null;
  startsAt: string;
  endsAt: string;
  materialIds: string[];
  notifyStudents: boolean;
}
