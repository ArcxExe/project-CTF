import { apiRequest } from "@/shared/api/client";
import { normalizeSubmitFlagResponse, toChallenge } from "@/shared/api/services/challenges";
import type { BackendChallengeResponse, Challenge, SubmitFlagResponse } from "@/shared/api/services/challenges";
import type { VisibilityScope } from "@/shared/types/competition";

export interface CtfTest {
  id: string;
  competitionId?: string;
  requiredForCtfAccess?: boolean;
  showAnswersAfterSubmit?: boolean;
  answersVisibleUntil?: string | null;
  maxAttempts?: number;
  studentExtraAttempts?: number;
  title: string;
  description: string;
  status: "draft" | "published" | "archived";
  type?: "LECTURE" | "CONTROL_POINT";
  ktNumber?: number | null;
  timeLimitMinutes: number;
  passingScore?: number;
  questionsCount: number;
  maxScore: number;
  createdAt: string;
  updatedAt: string;
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetFlowNames?: string[];
  targetGroupIds?: string[];
  targetGroupNames?: string[];
}

export interface QuizOption {
  id: string;
  questionId: string;
  text: string;
  sequenceOrder?: number;
  isCorrect?: boolean;
}

export interface QuizQuestion {
  id: string;
  testId: string;
  type: "RADIO" | "CHECKBOX" | "SEQUENCE" | "TEXT";
  text: string;
  description?: string;
  points: number;
  ordering: number;
  options: QuizOption[];
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  studentId: string;
  attemptNumber?: number;
  startedAt: string;
  completedAt?: string;
  score: number;
  status: "IN_PROGRESS" | "PENDING_REVIEW" | "COMPLETED";
  serverNow?: string | null;
  remainingSeconds?: number | null;
  draftAnswers?: Record<string, string[]>;
  autoClosedByTimeout?: boolean;
  reviewedAt?: string | null;
  reviewComment?: string | null;
}

export interface AdminQuizAttemptSummary {
  attemptId: string;
  quizId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  groupName: string;
  status: "IN_PROGRESS" | "PENDING_REVIEW" | "COMPLETED";
  startedAt: string;
  completedAt?: string | null;
  autoClosedByTimeout: boolean;
  score: number | null;
  maxScore: number;
  totalQuestions: number;
  textQuestionsCount: number;
  ungradedQuestionsCount: number;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  hasManualKtOverride: boolean;
  attemptNumber?: number;
  usedAttempts?: number;
  allowedAttempts?: number;
  extraAttempts?: number;
}

export interface AdminQuizAnswerReviewItem {
  questionId: string;
  type: "RADIO" | "CHECKBOX" | "SEQUENCE" | "TEXT";
  text: string;
  description?: string | null;
  maxPoints: number;
  ordering: number;
  options: QuizOption[];
  selectedOptionIds: string[];
  textAnswer?: string | null;
  autoIsCorrect?: boolean | null;
  autoPoints: number;
  manualIsCorrect?: boolean | null;
  awardedPoints: number;
  manuallyGraded: boolean;
  manualComment?: string | null;
  gradedByName?: string | null;
  gradedAt?: string | null;
}

export interface AdminQuizAttemptReview {
  attemptId: string;
  quizId: string;
  testTitle: string;
  ktNumber?: number | null;
  studentId: string;
  studentName: string;
  studentCode: string;
  groupName: string;
  status: "IN_PROGRESS" | "PENDING_REVIEW" | "COMPLETED";
  startedAt: string;
  completedAt?: string | null;
  autoClosedByTimeout: boolean;
  score: number | null;
  maxScore: number;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewComment?: string | null;
  hasManualKtOverride: boolean;
  ungradedTextQuestionsCount: number;
  answers: AdminQuizAnswerReviewItem[];
  attemptNumber?: number;
  usedAttempts?: number;
  allowedAttempts?: number;
  extraAttempts?: number;
}

export interface QuizReviewAnswerInput {
  questionId: string;
  isCorrect?: boolean | null;
  awardedPoints?: number | null;
  comment?: string | null;
}

export interface QuizReviewUpdatePayload {
  answers: QuizReviewAnswerInput[];
  reviewComment?: string | null;
  finalize: boolean;
}

export interface StudentQuizAnswerReviewItem {
  questionId: string;
  questionNumber?: number;
  type?: "RADIO" | "CHECKBOX" | "SEQUENCE" | "TEXT" | null;
  text?: string | null;
  description?: string | null;
  maxPoints?: number;
  ordering: number;
  selectedOptionTexts: string[];
  textAnswer?: string | null;
  isCorrect?: boolean | null;
  verdict?: "CORRECT" | "PARTIAL" | "INCORRECT" | null;
  awardedPoints?: number | null;
  manualComment?: string | null;
}

export interface StudentQuizReview {
  attemptId: string;
  quizId: string;
  attemptNumber?: number;
  answersVisible?: boolean;
  answersVisibleUntil?: string | null;
  status: "PENDING_REVIEW" | "COMPLETED";
  completedAt?: string | null;
  autoClosedByTimeout: boolean;
  score?: number | null;
  maxScore?: number | null;
  reviewedAt?: string | null;
  reviewComment?: string | null;
  answers: StudentQuizAnswerReviewItem[];
}

export interface TestStudentAttemptGrant {
  studentId: string;
  studentName: string;
  studentCode: string;
  groupName: string;
  extraAttempts: number;
  usedAttempts: number;
  allowedAttempts: number;
  updatedAt?: string | null;
}

export function computeInitialRemainingMs(
  attempt: Pick<QuizAttempt, "startedAt" | "serverNow" | "remainingSeconds" | "status">,
  timeLimitMinutes: number | null | undefined,
  fallbackNowMs: number = Date.now(),
): number | null {
  if (
    attempt.status === "COMPLETED" ||
    attempt.status === "PENDING_REVIEW" ||
    !timeLimitMinutes ||
    timeLimitMinutes <= 0
  ) {
    return null;
  }
  if (typeof attempt.remainingSeconds === "number" && Number.isFinite(attempt.remainingSeconds)) {
    return Math.max(0, attempt.remainingSeconds * 1000);
  }
  const startedMs = new Date(attempt.startedAt).getTime();
  if (Number.isNaN(startedMs)) {
    return null;
  }
  const parsedServerNow = attempt.serverNow ? new Date(attempt.serverNow).getTime() : Number.NaN;
  const referenceNowMs = !Number.isNaN(parsedServerNow) ? parsedServerNow : fallbackNowMs;
  return Math.max(0, startedMs + timeLimitMinutes * 60000 - referenceNowMs);
}

export interface CtfTestPayload {
  competitionId?: string;
  requiredForCtfAccess?: boolean;
  showAnswersAfterSubmit?: boolean;
  answersVisibleUntil?: string | null;
  maxAttempts?: number;
  title: string;
  description?: string;
  status?: CtfTest["status"];
  type?: "LECTURE" | "CONTROL_POINT";
  ktNumber?: number | null;
  timeLimitMinutes: number;
  passingScore?: number;
  questionsCount?: number;
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetGroupIds?: string[];
}

interface BackendTestResponse {
  id: string;
  competitionId?: string;
  requiredForCtfAccess?: boolean;
  showAnswersAfterSubmit?: boolean;
  answersVisibleUntil?: string | null;
  maxAttempts?: number;
  studentExtraAttempts?: number;
  title: string;
  description?: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  type?: "LECTURE" | "CONTROL_POINT";
  ktNumber?: number | null;
  timeLimitMinutes: number;
  passingScore?: number;
  questionsCount: number;
  maxScore?: number;
  createdAt: string;
  updatedAt: string;
  visibilityScope?: VisibilityScope;
  targetFlowIds?: string[];
  targetFlowNames?: string[];
  targetGroupIds?: string[];
  targetGroupNames?: string[];
}

const statusMap: Record<BackendTestResponse["status"], CtfTest["status"]> = {
  DRAFT: "draft",
  PUBLISHED: "published",
  ARCHIVED: "archived",
};

const backendStatusMap: Record<CtfTest["status"], BackendTestResponse["status"]> = {
  draft: "DRAFT",
  published: "PUBLISHED",
  archived: "ARCHIVED",
};

const toTest = (response: BackendTestResponse): CtfTest => ({
  id: response.id,
  competitionId: response.competitionId,
  requiredForCtfAccess: Boolean(response.requiredForCtfAccess),
  showAnswersAfterSubmit: response.showAnswersAfterSubmit ?? true,
  answersVisibleUntil: response.answersVisibleUntil ?? null,
  maxAttempts: response.maxAttempts && response.maxAttempts >= 1 ? response.maxAttempts : 1,
  studentExtraAttempts: response.studentExtraAttempts ?? 0,
  title: response.title,
  description: response.description ?? "",
  status: statusMap[response.status],
  type: response.type ?? "LECTURE",
  ktNumber: response.ktNumber ?? null,
  timeLimitMinutes: response.timeLimitMinutes,
  passingScore: response.passingScore ?? 0,
  questionsCount: response.questionsCount ?? 0,
  maxScore: response.maxScore ?? 0,
  createdAt: response.createdAt,
  updatedAt: response.updatedAt,
  visibilityScope: response.visibilityScope ?? "ALL",
  targetFlowIds: response.targetFlowIds ?? [],
  targetFlowNames: response.targetFlowNames ?? [],
  targetGroupIds: response.targetGroupIds ?? [],
  targetGroupNames: response.targetGroupNames ?? [],
});

const toBackendPayload = (payload: CtfTestPayload) => {
  const showAnswersAfterSubmit = payload.showAnswersAfterSubmit ?? true;
  return {
    competitionId: payload.competitionId || undefined,
    requiredForCtfAccess: Boolean(payload.competitionId && payload.requiredForCtfAccess),
    showAnswersAfterSubmit,
    answersVisibleUntil: showAnswersAfterSubmit ? (payload.answersVisibleUntil || null) : null,
    maxAttempts: payload.maxAttempts && payload.maxAttempts >= 1 ? payload.maxAttempts : 1,
    title: payload.title,
    description: payload.description,
    status: backendStatusMap[payload.status ?? "draft"],
    type: payload.type ?? "LECTURE",
    ktNumber: payload.type === "CONTROL_POINT" ? (payload.ktNumber ?? null) : null,
    timeLimitMinutes: payload.timeLimitMinutes,
    visibilityScope: payload.visibilityScope ?? "ALL",
    targetFlowIds: payload.visibilityScope === "TARGETED" ? (payload.targetFlowIds ?? []) : [],
    targetGroupIds: payload.visibilityScope === "TARGETED" ? (payload.targetGroupIds ?? []) : [],
    ...(payload.passingScore !== undefined ? { passingScore: payload.passingScore } : {}),
    ...(payload.questionsCount !== undefined ? { questionsCount: payload.questionsCount } : {}),
  };
};

export const testsApi = {
  async getPublished(): Promise<CtfTest[]> {
    const response = await apiRequest<BackendTestResponse[]>("/api/tests");
    return response.map(toTest);
  },

  async getAttempts(): Promise<QuizAttempt[]> {
    return apiRequest<QuizAttempt[]>("/api/quizzes/attempts");
  },

  async getChallenges(testId: string): Promise<Challenge[]> {
    const response = await apiRequest<BackendChallengeResponse[]>(`/api/tests/${testId}/challenges`);
    return response.map(toChallenge);
  },

  async submitChallengeFlag(testId: string, challengeId: string, flag: string): Promise<SubmitFlagResponse> {
    const res = await apiRequest<Record<string, unknown>>(`/api/tests/${testId}/challenges/${challengeId}/submit`, {
      method: "POST",
      body: JSON.stringify({ flag }),
    });
    return normalizeSubmitFlagResponse(res, challengeId);
  },

  async getQuestions(testId: string): Promise<QuizQuestion[]> {
    const response = await apiRequest<any[]>(`/api/quizzes/${testId}/questions`);
    return response.map(item => ({
      id: item.id,
      testId: item.testId,
      type: item.type,
      text: item.text,
      description: item.description ?? "",
      points: item.points,
      ordering: item.ordering,
      options: (item.options || []).map((opt: any) => ({
        id: opt.id,
        questionId: opt.questionId,
        text: opt.optionText,
        sequenceOrder: opt.sequenceOrder
      }))
    }));
  },

  async startQuiz(testId: string): Promise<QuizAttempt> {
    return apiRequest<QuizAttempt>(`/api/quizzes/${testId}/start`, {
      method: "POST"
    });
  },

  async saveDraft(quizId: string, answers: Record<string, string[]>): Promise<QuizAttempt> {
    const payload = Object.entries(answers).map(([questionId, ans]) => ({
      questionId,
      answers: ans,
    }));

    return apiRequest<QuizAttempt>(`/api/quizzes/${quizId}/draft`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async submitAnswers(quizId: string, answers: Record<string, string[]>): Promise<QuizAttempt> {
    // Transform Record<string, string[]> to List<QuestionAnswerDTO> expected by the backend
    const payload = Object.entries(answers).map(([questionId, ans]) => ({
      questionId,
      answers: ans
    }));

    return apiRequest<QuizAttempt>(`/api/quizzes/${quizId}/submit`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  async getMyReview(quizId: string, attemptId?: string): Promise<StudentQuizReview> {
    const query = attemptId ? `?attemptId=${encodeURIComponent(attemptId)}` : "";
    return apiRequest<StudentQuizReview>(`/api/quizzes/${quizId}/my-review${query}`);
  }
};

export const adminTestsApi = {
  async getAll(): Promise<CtfTest[]> {
    const response = await apiRequest<BackendTestResponse[]>("/api/admin/tests");
    return response.map(toTest);
  },

  async getById(testId: string): Promise<CtfTest> {
    const all = await this.getAll();
    const found = all.find((t) => t.id === testId);
    if (!found) {
      throw new Error(`Тест с идентификатором ${testId} не найден`);
    }
    return found;
  },

  async create(payload: CtfTestPayload): Promise<CtfTest> {
    const response = await apiRequest<BackendTestResponse>("/api/admin/tests", {
      method: "POST",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toTest(response);
  },

  async getChallenges(testId: string): Promise<Challenge[]> {
    const response = await apiRequest<BackendChallengeResponse[]>(`/api/admin/tests/${testId}/challenges`);
    return response.map(toChallenge);
  },

  async addChallenge(testId: string, challengeId: string): Promise<CtfTest> {
    await apiRequest<void>(`/api/admin/tests/${testId}/challenges/${challengeId}`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    return this.getById(testId);
  },

  async removeChallenge(testId: string, challengeId: string): Promise<CtfTest> {
    await apiRequest<void>(`/api/admin/tests/${testId}/challenges/${challengeId}`, {
      method: "DELETE",
    });
    return this.getById(testId);
  },

  async update(id: string, payload: CtfTestPayload): Promise<CtfTest> {
    const response = await apiRequest<BackendTestResponse>(`/api/admin/tests/${id}`, {
      method: "PUT",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toTest(response);
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/tests/${id}`, {
      method: "DELETE",
    });
  },

  async clone(id: string): Promise<CtfTest> {
    const response = await apiRequest<BackendTestResponse>(`/api/admin/tests/${id}/clone`, {
      method: "POST",
    });
    return toTest(response);
  },

  async cloneQuestion(testId: string, questionId: string): Promise<QuizQuestion> {
    const entry = await apiRequest<any>(`/api/admin/tests/${testId}/questions/${questionId}/clone`, {
      method: "POST",
    });
    return {
      id: entry.question.id,
      testId: entry.question.testId,
      type: entry.question.type,
      text: entry.question.text,
      description: entry.question.description ?? "",
      points: entry.question.points,
      ordering: entry.question.ordering,
      options: (entry.options || []).map((o: any) => ({
        id: o.id,
        questionId: o.questionId,
        text: o.optionText || "",
        isCorrect: o.correct !== undefined ? o.correct : o.isCorrect,
        sequenceOrder: o.sequenceOrder,
      })),
    };
  },

  async getAdminQuestions(testId: string): Promise<QuizQuestion[]> {
    const response = await apiRequest<any[]>(`/api/admin/quizzes/tests/${testId}/questions`);
    return response.map((entry) => ({
      id: entry.question.id,
      testId: entry.question.testId,
      type: entry.question.type,
      text: entry.question.text,
      description: entry.question.description ?? "",
      points: entry.question.points,
      ordering: entry.question.ordering,
      options: (entry.options || []).map((o: any) => ({
        id: o.id,
        questionId: o.questionId,
        text: o.optionText || "",
        isCorrect: o.correct !== undefined ? o.correct : o.isCorrect,
        sequenceOrder: o.sequenceOrder,
      })),
    }));
  },

  async addQuestion(
    testId: string,
    payload: { type: string; text: string; description?: string; points: number; ordering: number },
  ): Promise<QuizQuestion> {
    const response = await apiRequest<any>(`/api/admin/quizzes/tests/${testId}/questions`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return {
      id: response.id,
      testId: response.testId,
      type: response.type,
      text: response.text,
      description: response.description ?? "",
      points: response.points,
      ordering: response.ordering,
      options: [],
    };
  },

  async updateQuestion(id: string, payload: Partial<QuizQuestion>): Promise<QuizQuestion> {
    const response = await apiRequest<any>(`/api/admin/quizzes/questions/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    return {
      id: response.id,
      testId: response.testId,
      type: response.type,
      text: response.text,
      description: response.description ?? "",
      points: response.points,
      ordering: response.ordering,
      options: [],
    };
  },

  async deleteQuestion(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/quizzes/questions/${id}`, {
      method: "DELETE",
    });
  },

  async addOption(questionId: string, payload: { optionText: string, isCorrect: boolean, sequenceOrder?: number }): Promise<QuizOption> {
    const body: Record<string, any> = {
      optionText: payload.optionText,
      isCorrect: payload.isCorrect,
      correct: payload.isCorrect,
    };
    if (payload.sequenceOrder !== undefined) {
      body.sequenceOrder = payload.sequenceOrder;
    }
    const response = await apiRequest<any>(`/api/admin/quizzes/questions/${questionId}/options`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return {
      id: response.id,
      questionId: response.questionId,
      text: response.optionText || "",
      isCorrect: response.correct !== undefined ? response.correct : response.isCorrect,
      sequenceOrder: response.sequenceOrder,
    };
  },

  async updateOption(id: string, payload: Partial<QuizOption>): Promise<QuizOption> {
    const body: any = {};
    if (payload.text !== undefined) body.optionText = payload.text;
    if (payload.isCorrect !== undefined) {
      body.isCorrect = payload.isCorrect;
      body.correct = payload.isCorrect;
    }
    if (payload.sequenceOrder !== undefined) body.sequenceOrder = payload.sequenceOrder;
    if (payload.questionId !== undefined) body.questionId = payload.questionId;

    const response = await apiRequest<any>(`/api/admin/quizzes/options/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    return {
      id: response.id,
      questionId: response.questionId,
      text: response.optionText || "",
      isCorrect: response.correct !== undefined ? response.correct : response.isCorrect,
      sequenceOrder: response.sequenceOrder,
    };
  },

  async deleteOption(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/quizzes/options/${id}`, {
      method: "DELETE",
    });
  },

  async getPendingReviewCounts(): Promise<Record<string, number>> {
    return apiRequest<Record<string, number>>("/api/admin/quizzes/pending-counts");
  },

  async getAttemptSummaries(
    testId: string,
    params?: { status?: "ALL" | "PENDING_REVIEW" | "COMPLETED"; groupId?: string; search?: string },
  ): Promise<AdminQuizAttemptSummary[]> {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.groupId) query.set("groupId", params.groupId);
    if (params?.search && params.search.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return apiRequest<AdminQuizAttemptSummary[]>(
      `/api/admin/quizzes/tests/${testId}/attempts${qs ? `?${qs}` : ""}`,
    );
  },

  async getAttemptReview(attemptId: string): Promise<AdminQuizAttemptReview> {
    const response = await apiRequest<any>(`/api/admin/quizzes/attempts/${attemptId}/review`);
    return {
      ...response,
      answers: (response.answers || []).map((item: any) => ({
        ...item,
        options: (item.options || []).map((o: any) => ({
          id: o.id,
          questionId: o.questionId,
          text: o.optionText ?? o.text ?? "",
          isCorrect: o.correct !== undefined ? o.correct : o.isCorrect,
          sequenceOrder: o.sequenceOrder,
        })),
      })),
    };
  },

  async saveAttemptReview(
    attemptId: string,
    payload: QuizReviewUpdatePayload,
  ): Promise<AdminQuizAttemptReview> {
    const response = await apiRequest<any>(`/api/admin/quizzes/attempts/${attemptId}/review`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    return {
      ...response,
      answers: (response.answers || []).map((item: any) => ({
        ...item,
        options: (item.options || []).map((o: any) => ({
          id: o.id,
          questionId: o.questionId,
          text: o.optionText ?? o.text ?? "",
          isCorrect: o.correct !== undefined ? o.correct : o.isCorrect,
          sequenceOrder: o.sequenceOrder,
        })),
      })),
    };
  },

  async getAttemptGrants(testId: string): Promise<TestStudentAttemptGrant[]> {
    return apiRequest<TestStudentAttemptGrant[]>(`/api/admin/quizzes/tests/${testId}/attempt-grants`);
  },

  async grantExtraAttempt(
    testId: string,
    studentId: string,
    payload: { delta?: number; extraAttempts?: number } = { delta: 1 },
  ): Promise<TestStudentAttemptGrant> {
    return apiRequest<TestStudentAttemptGrant>(
      `/api/admin/quizzes/tests/${testId}/students/${studentId}/grant-attempt`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },
};
