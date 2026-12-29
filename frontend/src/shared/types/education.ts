import type { Identifier, ISODateTime } from "@/shared/types/common";

export interface GroupLabConfig {
  labNumber: number;
  maxRawScore: number;
  maxDefenseScore: number;
}

export interface GroupKtConfig {
  ktNumber: number;
  maxScore: number;
}

export interface Group {
  id: Identifier;
  name: string;
  streamId?: Identifier;
  streamName?: string;
  studentsCount?: number;
  maxLabs?: number;
  labsCount?: number;
  ktCount?: number;
  maxLabScore?: number;
  labConfigs?: GroupLabConfig[];
  ktConfigs?: GroupKtConfig[];
  ctfNorm?: number;
  lecturesCount?: number;
  practicesCount?: number;
  createdAt?: ISODateTime;
}

export interface Stream {
  id: Identifier;
  name: string;
  academicYear?: string;
  groupsCount?: number;
  studentsCount?: number;
  createdAt?: ISODateTime;
}

export interface Student {
  id: Identifier;
  userId?: Identifier;
  fullName: string;
  firstName?: string;
  lastName?: string;
  middleName?: string;
  nickname: string;
  email: string;
  studentCode?: string;
  tokenInfo?: string | null;
  groupId?: Identifier;
  group: string;
  streamId?: Identifier;
  stream: string;
  /** Number of the pair the student belongs to, null for individual work. */
  pairNumber?: number | null;
  status: "active" | "blocked" | "out_of_rating" | "disqualified" | "pending_binding_verification";
  createdBy?: string;
  createdAt?: ISODateTime;
  updatedAt?: ISODateTime;
}
