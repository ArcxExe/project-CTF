const QUIZ_DRAFT_PREFIX = "quiz_answers_";

/** Draft key is scoped to both the user and the concrete attempt (issue #112). */
export const quizDraftKey = (userId: string, attemptId: string): string =>
  `${QUIZ_DRAFT_PREFIX}${userId}_${attemptId}`;

/** Removes every locally stored quiz draft (called on logout / 401). */
export function clearQuizDrafts(): void {
  if (typeof localStorage === "undefined") return;
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(QUIZ_DRAFT_PREFIX)) {
      keys.push(key);
    }
  }
  keys.forEach((key) => localStorage.removeItem(key));
}
