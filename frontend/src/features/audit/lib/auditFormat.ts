import type { AuditLog } from "@/shared/api/services/auditLogs";
import type { BadgeProps } from "@/shared/ui/Badge/Badge";

export interface ActionMeta {
  label: string;
  tone: NonNullable<BadgeProps["tone"]>;
}

export const ACTION_META_MAP: Record<string, ActionMeta> = {
  USER_LOGIN: { label: "Вход в систему", tone: "success" },
  USER_REGISTER: { label: "Регистрация", tone: "info" },
  LOGIN_FAILED: { label: "Неудачный вход", tone: "danger" },
  LOGIN_BLOCKED: { label: "Вход заблокирован", tone: "danger" },
  LOGIN_LOCKOUT: { label: "Блокировка входа", tone: "danger" },
  USER_PASSWORD_CHANGED: { label: "Смена пароля", tone: "warning" },
  ADMIN_PASSWORD_RESET: { label: "Сброс пароля", tone: "danger" },
  REFRESH_TOKEN_REUSE_DETECTED: { label: "Повтор токена сессии", tone: "danger" },
  INITIAL_ADMIN_BOOTSTRAPPED: { label: "Создание админа", tone: "info" },

  GRADEBOOK_UPDATE: { label: "Изменение ведомости", tone: "warning" },
  GRADEBOOK_LAB_DETAIL_UPDATE: { label: "Детали ЛР в ведомости", tone: "info" },
  LAB_SCORE_UPDATE: { label: "Оценка лабораторной", tone: "info" },
  LAB_CREDIT_UPDATE: { label: "Зачёт лабораторной", tone: "success" },
  LAB_ACCEPT_ALL_SCORED: { label: "Зачёт всех ЛР", tone: "success" },

  STUDENT_CREATED: { label: "Создание студента", tone: "success" },
  STUDENT_UPDATED: { label: "Обновление студента", tone: "info" },
  STUDENT_DELETED: { label: "Удаление студента", tone: "danger" },
  STUDENT_STATUS_UPDATED: { label: "Статус студента", tone: "warning" },
  STUDENT_BINDING_APPROVED: { label: "Привязка подтверждена", tone: "success" },
  STUDENT_BINDING_REJECTED: { label: "Привязка отклонена", tone: "warning" },

  GROUP_CREATE: { label: "Создание группы", tone: "success" },
  GROUP_UPDATE: { label: "Обновление группы", tone: "info" },
  GROUP_DELETE: { label: "Удаление группы", tone: "danger" },
  ACADEMIC_SEMESTER_RESET: { label: "Очистка данных курса", tone: "danger" },
  AUDIT_LOG_CLEANUP: { label: "Очистка журнала аудита", tone: "warning" },
  AUDIT_RETENTION_UPDATE: { label: "Настройки хранения аудита", tone: "info" },

  GRADING_SCALE_CREATE: { label: "Создание шкалы оценок", tone: "success" },
  GRADING_SCALE_UPDATE: { label: "Обновление шкалы оценок", tone: "info" },
  GRADING_SCALE_DELETE: { label: "Удаление шкалы оценок", tone: "danger" },

  QUIZ_SUBMIT: { label: "Отправка теста", tone: "success" },
  QUIZ_AUTO_SUBMIT: { label: "Автозавершение теста", tone: "warning" },
  QUIZ_MANUAL_REVIEW: { label: "Ручная проверка теста", tone: "info" },
  QUIZ_QUESTION_CREATE: { label: "Создание вопроса", tone: "success" },
  QUIZ_QUESTION_UPDATE: { label: "Обновление вопроса", tone: "info" },
  QUIZ_QUESTION_DELETE: { label: "Удаление вопроса", tone: "danger" },

  TEST_CREATE: { label: "Создание теста", tone: "success" },
  TEST_UPDATE: { label: "Обновление теста", tone: "info" },
  TEST_DELETE: { label: "Удаление теста", tone: "danger" },
  TEST_CHALLENGE_ADD: { label: "Задание добавлено в тест", tone: "info" },
  TEST_CHALLENGE_REMOVE: { label: "Задание убрано из теста", tone: "warning" },

  COURSE_MATERIAL_CREATED: { label: "Добавлен материал", tone: "success" },
  COURSE_MATERIAL_UPDATED: { label: "Обновлён материал", tone: "info" },
  COURSE_MATERIAL_DELETED: { label: "Удалён материал", tone: "danger" },

  AI_SUPPORT_SETTINGS_UPDATED: { label: "Настройки ИИ-поддержки", tone: "info" },
  DODEP_ACCESS_TOGGLE: { label: "Доступ к Додеп", tone: "warning" },

  SLOTS_CONFIG: { label: "Настройки слотов", tone: "info" },
  SLOTS_SPIN: { label: "Спин в слотах", tone: "neutral" },
  SLOTS_TRANSFER: { label: "Перевод из слотов", tone: "info" },
  SLOTS_CLEAR_HISTORY: { label: "Очистка истории слотов", tone: "warning" },

  LOTTERY_CONFIG_UPDATE: { label: "Настройки лотереи", tone: "info" },
  LOTTERY_CONFIG_TOGGLE: { label: "Переключение лотереи", tone: "warning" },
  LOTTERY_SPIN: { label: "Крутка лотереи", tone: "neutral" },
  LOTTERY_REWARD_APPLY: { label: "Награда лотереи", tone: "success" },
  LOTTERY_PENALTY_AUTO_APPLY: { label: "Штраф лотереи", tone: "danger" },

  CRASH_CONFIG: { label: "Настройки Краш", tone: "info" },
  CRASH_START: { label: "Старт раунда Краш", tone: "neutral" },
  CRASH_TRANSFER: { label: "Перевод из Краш", tone: "info" },

  DROP_CONFIG: { label: "Настройки CTF-drop", tone: "info" },
  DROP_CLEAR_FEED: { label: "Очистка ленты drop", tone: "warning" },
  DROP_OPEN: { label: "Открытие кейса drop", tone: "neutral" },
  DROP_CHOOSE: { label: "Выбор слота drop", tone: "neutral" },

  BLACKJACK_CONFIG: { label: "Настройки Блэкджек", tone: "info" },
  BLACKJACK_TRANSFER: { label: "Перевод из Блэкджек", tone: "info" },
  BLACKJACK_CLEAR_HISTORY: { label: "Очистка истории Блэкджек", tone: "warning" },

  ROULETTE_CONFIG: { label: "Настройки Рулетки", tone: "info" },
  ROULETTE_SPIN: { label: "Спин в Рулетке", tone: "neutral" },
  ROULETTE_TRANSFER: { label: "Перевод из Рулетки", tone: "info" },
  ROULETTE_CLEAR_HISTORY: { label: "Очистка истории Рулетки", tone: "warning" },
};

export const COMMON_AUDIT_ACTIONS: string[] = Object.keys(ACTION_META_MAP);

export function getActionMeta(actionType: string): ActionMeta {
  const key = (actionType || "").trim().toUpperCase();
  const known = ACTION_META_MAP[key];
  if (known) {
    return known;
  }
  if (key.startsWith("CRASH_")) {
    return { label: `Краш: ${key.slice("CRASH_".length)}`, tone: "neutral" };
  }
  if (key.startsWith("BLACKJACK_")) {
    return { label: `Блэкджек: ${key.slice("BLACKJACK_".length)}`, tone: "neutral" };
  }
  return {
    label: actionType?.trim() || "Событие",
    tone: "neutral",
  };
}

export interface RoleMeta {
  label: string;
  tone: NonNullable<BadgeProps["tone"]>;
  normalized: string;
}

export function getRoleMeta(role: string): RoleMeta {
  const upper = (role || "").trim().toUpperCase();
  if (upper === "STUDENT" || upper === "PARTICIPANT") {
    return { label: "Студент", tone: "neutral", normalized: "STUDENT" };
  }
  if (upper === "ADMIN") {
    return { label: "Администратор", tone: "info", normalized: "ADMIN" };
  }
  if (upper === "INSTRUCTOR" || upper === "STAFF") {
    return { label: "Преподаватель", tone: "info", normalized: "INSTRUCTOR" };
  }
  if (upper === "SYSTEM") {
    return { label: "Система", tone: "neutral", normalized: "SYSTEM" };
  }
  if (upper === "ANONYMOUS") {
    return { label: "Аноним", tone: "danger", normalized: "ANONYMOUS" };
  }
  return { label: role || "—", tone: "neutral", normalized: upper };
}

export interface ActorDisplay {
  primary: string;
  secondary: string | null;
  isStudent: boolean;
}

export function getActorDisplay(log: AuditLog): ActorDisplay {
  const fullName = log.actorFullName?.trim();
  const username = (log.username || log.user || "").trim();
  const groupName = log.actorGroupName?.trim();

  if (fullName) {
    const parts = [username, groupName].filter(Boolean);
    return {
      primary: fullName,
      secondary: parts.length > 0 ? parts.join(" · ") : null,
      isStudent: true,
    };
  }

  const upperRole = (log.role || "").trim().toUpperCase();
  const upperName = username.toUpperCase();
  if (upperRole === "SYSTEM" || upperName === "SYSTEM") {
    return { primary: "Система", secondary: null, isStudent: false };
  }
  if (upperRole === "ANONYMOUS" || upperName === "ANONYMOUS") {
    return { primary: "Аноним", secondary: null, isStudent: false };
  }

  return {
    primary: username || "Система",
    secondary: null,
    isStudent: false,
  };
}

export function formatTargetDisplay(log: AuditLog): string {
  const resolved = log.targetLabel?.trim();
  if (resolved) {
    return resolved;
  }

  const raw = (log.target || log.targetObject || "").trim();
  if (!raw) {
    return "—";
  }

  if (raw === "SLOTS:1") return "Автомат слотов #1";
  if (raw.startsWith("SLOTS:")) return "Сессия слотов";
  if (raw === "LOTTERY:1") return "Лотерея";
  if (raw.startsWith("LOTTERY_SPIN:")) return "Крутка лотереи";
  if (raw === "DODEP:1") return "Доступ к Додеп";
  if (raw === "CRASH:1") return "Настройки Краш";
  if (raw.startsWith("CRASH:")) return "Раунд Краш";
  if (raw === "BLACKJACK:1") return "Настройки Блэкджек";
  if (raw.startsWith("BLACKJACK:")) return "Раунд Блэкджек";
  if (raw === "ROULETTE:1") return "Настройки Рулетки";
  if (raw.startsWith("ROULETTE:")) return "Раунд Рулетки";
  if (raw === "CTF-drop" || raw.startsWith("CTF-drop:")) return "CTF-drop";
  if (raw.startsWith("GRADING_SCALE:")) return "Шкала оценивания";
  if (raw === "ai_support_settings") return "Настройки ИИ-поддержки";
  if (raw.startsWith("REFRESH_FAMILY:")) return "Сессия токена";
  if (raw.startsWith("LOGIN_HASH:")) return "Неизвестный логин";

  return raw;
}

export function formatSummary(log: AuditLog): string {
  const action = (log.action || log.actionType || "").trim().toUpperCase();
  const oldVal = log.oldValue?.trim();
  const newVal = log.newValue?.trim();
  const details = log.details?.trim();

  if (action === "USER_LOGIN" && (newVal === "SUCCESS" || details === "SUCCESS")) {
    return "Успешный вход";
  }
  if (oldVal && newVal) {
    return `${oldVal} → ${newVal}`;
  }
  return newVal || oldVal || details || "—";
}

export function formatAuditTimestamp(timestamp: string): {
  date: string;
  time: string;
  full: string;
} {
  if (!timestamp) {
    return { date: "—", time: "", full: "—" };
  }
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return { date: timestamp, time: "", full: timestamp };
  }
  const date = parsed.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const time = parsed.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return { date, time, full: `${date}, ${time}` };
}

export function buildDateRangeBounds(
  fromDate: string,
  toDate: string,
): { from?: string; to?: string } {
  const result: { from?: string; to?: string } = {};

  if (fromDate) {
    const start = new Date(`${fromDate}T00:00:00.000`);
    if (!Number.isNaN(start.getTime())) {
      result.from = start.toISOString();
    }
  }
  if (toDate) {
    const end = new Date(`${toDate}T23:59:59.999`);
    if (!Number.isNaN(end.getTime())) {
      result.to = end.toISOString();
    }
  }

  return result;
}

export function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
