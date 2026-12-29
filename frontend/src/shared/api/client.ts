const API_BASE_URL = import.meta.env.VITE_API_URL ?? "";
const SESSION_COOKIE_NAME = "ctf_session";
const CSRF_COOKIE_NAME = "ctf_csrf";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function expireCookie(name: string): void {
  if (typeof document === "undefined") {
    return;
  }
  document.cookie = `${name}=; Max-Age=0; path=/`;
}

function isMutatingMethod(method: string): boolean {
  const normalized = method.toUpperCase();
  return normalized !== "GET" && normalized !== "HEAD" && normalized !== "OPTIONS";
}

function applyCsrfHeader(headers: Headers, method: string): void {
  if (!isMutatingMethod(method)) {
    return;
  }
  const csrf = readCookie(CSRF_COOKIE_NAME);
  if (csrf) {
    headers.set("X-CSRF-TOKEN", csrf);
  }
}

export interface ApiErrorRateLimit {
  retryAfterSeconds?: number;
  remainingAttemptsMinute?: number;
  maxAttemptsMinute?: number;
  remainingAttemptsHour?: number;
  maxAttemptsHour?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly remainingAttemptsMinute?: number;
  readonly maxAttemptsMinute?: number;
  readonly remainingAttemptsHour?: number;
  readonly maxAttemptsHour?: number;

  constructor(message: string, status: number, rateLimit?: ApiErrorRateLimit) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = rateLimit?.retryAfterSeconds;
    this.remainingAttemptsMinute = rateLimit?.remainingAttemptsMinute;
    this.maxAttemptsMinute = rateLimit?.maxAttemptsMinute;
    this.remainingAttemptsHour = rateLimit?.remainingAttemptsHour;
    this.maxAttemptsHour = rateLimit?.maxAttemptsHour;
  }
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export const QUIZ_DRAFT_STORAGE_PREFIX = "quiz_answers_";

export function clearQuizAnswerDrafts(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(QUIZ_DRAFT_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors
  }
}

export function notifyUnauthorized(): void {
  authTokenStorage.clear();
  clearQuizAnswerDrafts();
  unauthorizedListeners.forEach((listener) => {
    try {
      listener();
    } catch (err) {
      console.error("Error in onUnauthorized listener:", err);
    }
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("auth:unauthorized"));
  }
}

interface ApiErrorBody {
  message?: string;
  error?: string;
  validationErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  remainingAttemptsMinute?: number;
  maxAttemptsMinute?: number;
  remainingAttemptsHour?: number;
  maxAttemptsHour?: number;
}

export const authTokenStorage = {
  /** Non-null when the readable session marker cookie is present. */
  get(): string | null {
    return readCookie(SESSION_COOKIE_NAME) ? "session" : null;
  },

  set(_token: string): void {
    // JWT lives in HttpOnly ctf_access_token; csrf/session cookies are set by the server.
  },

  clear(): void {
    expireCookie(SESSION_COOKIE_NAME);
    expireCookie(CSRF_COOKIE_NAME);
    try {
      localStorage.removeItem("ctf-access-token");
    } catch {
      // Ignore storage access errors
    }
  },
};

const buildUrl = (path: string) => {
  if (path.startsWith("http")) {
    return path;
  }

  return `${API_BASE_URL}${path}`;
};

export function buildSseUrl(path: string, params?: Record<string, string | undefined>): string {
  const base = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  const [urlPath, queryString] = base.split("?");
  const searchParams = new URLSearchParams(queryString || "");

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        searchParams.set(key, value);
      }
    }
  }

  const qs = searchParams.toString();
  return qs ? `${urlPath}?${qs}` : urlPath;
}

export type SseConnectionStatus = "connecting" | "online" | "polling" | "reconnecting";

export interface SseStreamOptions {
  params?: Record<string, string | undefined>;
  events?: Record<string, (event: MessageEvent) => void>;
  onFallback?: () => void;
  onStatusChange?: (status: SseConnectionStatus) => void;
}

interface SseTicketResponse {
  ticket: string;
  expiresInSeconds?: number;
}

export function connectSseStream(path: string, options: SseStreamOptions = {}): () => void {
  let disposed = false;
  let currentEventSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;
  let fallbackTriggered = false;
  let isInitialAttempt = true;

  const emitStatus = (status: SseConnectionStatus) => {
    if (!disposed) {
      options.onStatusChange?.(status);
    }
  };

  const triggerFallbackOnce = (): boolean => {
    if (!fallbackTriggered && !disposed) {
      fallbackTriggered = true;
      if (options.onFallback) {
        emitStatus("polling");
        options.onFallback();
        return true;
      }
    }
    return false;
  };

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null) {
      return;
    }
    const delayMs = Math.min(30_000, 2_000 * Math.pow(2, retryAttempt));
    retryAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void openStream();
    }, delayMs);
  };

  const openStream = async () => {
    if (disposed) {
      return;
    }
    if (!authTokenStorage.get()) {
      notifyUnauthorized();
      return;
    }

    if (isInitialAttempt) {
      isInitialAttempt = false;
      emitStatus("connecting");
    }

    let ticket: string;
    try {
      const response = await apiRequest<SseTicketResponse>("/api/leaderboard/sse-ticket", {
        method: "POST",
      });
      ticket = response.ticket;
    } catch (err) {
      if (disposed) {
        return;
      }
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        // apiRequest already invoked notifyUnauthorized() on 401; never retry in an infinite loop
        return;
      }
      const didFallback = triggerFallbackOnce();
      if (!didFallback) {
        emitStatus("reconnecting");
      }
      scheduleReconnect();
      return;
    }

    if (disposed || !ticket) {
      return;
    }

    const sseUrl = buildSseUrl(path, {
      ...options.params,
      ticket,
    });
    const es = new EventSource(sseUrl);
    currentEventSource = es;

    es.onopen = () => {
      retryAttempt = 0;
      emitStatus("online");
    };

    if (options.events) {
      for (const [eventName, handler] of Object.entries(options.events)) {
        es.addEventListener(eventName, (rawEvent) => {
          if (disposed) {
            return;
          }
          retryAttempt = 0;
          emitStatus("online");
          handler(rawEvent as MessageEvent);
        });
      }
    }

    es.onerror = () => {
      es.close();
      if (currentEventSource === es) {
        currentEventSource = null;
      }
      if (disposed) {
        return;
      }
      const didFallback = triggerFallbackOnce();
      if (!didFallback) {
        emitStatus("reconnecting");
      }
      scheduleReconnect();
    };
  };

  void openStream();

  return () => {
    disposed = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (currentEventSource) {
      currentEventSource.close();
      currentEventSource = null;
    }
  };
}

const FIELD_LABELS: Record<string, string> = {
  name: "Название",
  title: "Название",
  description: "Описание",
  startDate: "Дата начала",
  endDate: "Дата окончания",
  status: "Статус",
  visibilityScope: "Доступ",
  targetFlowIds: "Потоки",
  targetGroupIds: "Группы",
  taskIds: "Задания CTF",
  streamId: "Поток",
  groupId: "Группа",
  studentId: "Студент",
  email: "Email",
  login: "Логин",
  password: "Пароль",
  currentPassword: "Текущий пароль",
  newPassword: "Новый пароль",
  username: "Имя пользователя",
  studentCode: "Шифр студента",
  flag: "Флаг",
  baseScore: "Баллы",
  code: "Код",
};

export const NETWORK_ERROR_MESSAGE =
  "Не удалось подключиться к серверу. Проверьте соединение и повторите попытку.";

function isRawNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  if (error.name === "AbortError") {
    return false;
  }
  if (error instanceof TypeError) {
    return true;
  }
  const msg = error.message.toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network error") ||
    msg.includes("load failed") ||
    msg.includes("network request failed")
  );
}

async function safeFetch(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (isRawNetworkError(error)) {
      throw new TypeError(NETWORK_ERROR_MESSAGE);
    }
    throw error;
  }
}

const localizeMessage = (raw: string): string => {
  const trimmed = raw.trim();
  const map: Record<string, string> = {
    "Failed to fetch": NETWORK_ERROR_MESSAGE,
    "Load failed": NETWORK_ERROR_MESSAGE,
    "NetworkError when attempting to fetch resource.": NETWORK_ERROR_MESSAGE,
    "Invalid credentials": "Неверный логин (email) или пароль. Проверьте введённые данные.",
    "Bad credentials": "Неверный логин (email) или пароль. Проверьте введённые данные.",
    "Current password is incorrect": "Текущий пароль введён неверно.",
    "New password must differ from current password": "Новый пароль должен отличаться от текущего.",
    "Password must be between 8 and 72 characters": "Длина пароля должна быть от 8 до 72 символов.",
    "Too many authentication attempts. Please try again in a minute.":
      "Слишком много попыток входа или регистрации. Подождите минуту и попробуйте снова.",
    "Too many wrong attempts. Please wait before trying again.":
      "Слишком много неверных попыток. Подождите немного перед следующей отправкой.",
    "Hourly wrong flag attempt limit reached. Please try again later.":
      "Превышен часовой лимит неверных попыток для этого задания. Попробуйте позже.",
    "User is blocked": "Учётная запись заблокирована. Обратитесь к преподавателю или администратору.",
    "Student account is blocked": "Учётная запись студента заблокирована. Обратитесь к администратору.",
    "User account is blocked": "Учётная запись заблокирована. Обратитесь к администратору.",
    "Email already registered": "Этот email уже зарегистрирован.",
    "User with this email already exists": "Этот email уже зарегистрирован.",
    "Username already taken": "Это имя пользователя уже занято.",
    "User with this username already exists": "Это имя пользователя уже занято.",
    "Username may only contain letters, digits, '.', '_' or '-' (3-50 chars)":
      "Имя пользователя может содержать только латинские буквы, цифры и символы '.', '_', '-' (от 3 до 50 символов, без @).",
    "Invalid or unavailable student registration code":
      "Некорректный или уже привязанный шифр / токен студента.",
    "Student code not registered": "Шифр / токен студента не найден в списке курса.",
    "Invalid student code": "Шифр / токен студента не найден в списке курса.",
    "This student code is already linked": "Этот шифр студента уже привязан к другой учётной записи.",
    "Student code already claimed": "Этот шифр студента уже привязан к другой учётной записи.",
    "Cannot manually set status to PENDING_BINDING_VERIFICATION":
      "Статус ожидания привязки нельзя установить вручную.",
    "Student not found": "Профиль студента не найден.",
    "Competition not found": "Соревнование не найдено.",
    "Competition is not available": "Соревнование недоступно.",
    "startDate cannot be after endDate": "Дата начала соревнования не может быть позже даты окончания.",
    "Quiz not found": "Тест не найден.",
    "Quiz is not published": "Тест ещё не опубликован.",
    "Test is not published": "Тест ещё не опубликован.",
    "Active quiz attempt is required to view questions":
      "Для просмотра вопросов необходимо начать попытку прохождения теста.",
    "No active attempt found for this quiz": "Активная попытка прохождения теста не найдена.",
    "Quiz time limit exceeded": "Время на прохождение теста истекло.",
    "Invalid promo code": "Промокод не найден или введён неверно. Проверьте код и попробуйте снова.",
    "Promo code already used by this student": "Вы уже использовали этот промокод ранее.",
    "Promo code usage limit reached": "Лимит использований этого промокода исчерпан.",
    "Group not found": "Группа не найдена.",
    "Group exists with this name": "Группа с таким названием уже существует.",
    "Group with this name already exists": "Группа с таким названием уже существует.",
    "Access Denied": "Недостаточно прав для выполнения операции.",
    "Access is denied": "Недостаточно прав для выполнения операции.",
    "HTTP 401": "Требуется авторизация. Войдите в систему заново.",
    "HTTP 403": "Недостаточно прав для выполнения операции.",
    "HTTP 404": "Запрошенный ресурс не найден.",
    "HTTP 429": "Слишком много запросов. Подождите немного и попробуйте снова.",
    "HTTP 500": "Внутренняя ошибка сервера. Повторите попытку позже.",
    "HTTP 502": "Сервер временно недоступен (502). Повторите попытку.",
    "HTTP 503": "Сервис временно недоступен (503). Повторите попытку.",
    "Unexpected server error": "Внутренняя ошибка сервера. Повторите попытку позже.",
    "Validation failed": "Проверьте правильность заполнения полей формы.",
  };

  if (map[trimmed]) {
    return map[trimmed];
  }
  if (trimmed.startsWith("Student is not allowed to start quiz in status:")) {
    return "Прохождение теста недоступно для текущего статуса вашей учётной записи.";
  }
  if (trimmed.startsWith("Student not found:")) {
    return "Профиль студента не найден.";
  }
  return trimmed;
};

const getErrorMessage = (body: unknown, fallback: string) => {
  if (!body || typeof body !== "object") {
    return localizeMessage(fallback);
  }

  const errorBody = body as ApiErrorBody;
  if (errorBody.validationErrors && Object.keys(errorBody.validationErrors).length > 0) {
    return Object.entries(errorBody.validationErrors)
      .map(([field, msg]) => {
        const label = FIELD_LABELS[field] || field;
        const localizedMsg =
          msg === "не должно равняться null" || msg === "must not be null"
            ? "обязательно для заполнения"
            : msg === "не должно быть пустым" || msg === "must not be blank"
            ? "не может быть пустым"
            : localizeMessage(msg);
        return `Поле «${label}»: ${localizedMsg}`;
      })
      .join("; ");
  }

  const raw = errorBody.message ?? errorBody.error ?? fallback;
  return localizeMessage(raw);
};

const REFRESH_SKIP_PATHS = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/users/me/password",
];

let inFlightRefresh: Promise<boolean> | null = null;

function extractPathname(input: string): string {
  const candidate =
    API_BASE_URL && input.startsWith(API_BASE_URL)
      ? input.slice(API_BASE_URL.length)
      : input;
  try {
    return new URL(candidate, "http://localhost").pathname;
  } catch {
    const clean = candidate.split(/[?#]/)[0];
    return clean.startsWith("/") ? clean : `/${clean}`;
  }
}

function shouldSkipRefresh(input: string): boolean {
  const pathname = extractPathname(input);
  return REFRESH_SKIP_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

async function parseErrorBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("Content-Type") ?? "";
  try {
    return contentType.includes("application/json")
      ? await response.json()
      : await response.text();
  } catch {
    return null;
  }
}

function refreshSession(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async (): Promise<boolean> => {
    try {
      const headers = new Headers();
      applyCsrfHeader(headers, "POST");

      const response = await safeFetch(buildUrl("/api/auth/refresh"), {
        method: "POST",
        headers,
        credentials: "include",
      });

      if (response.ok) {
        return true;
      }

      if (response.status === 401) {
        return false;
      }

      const body = await parseErrorBody(response);
      let rateLimit: ApiErrorRateLimit | undefined;
    if (response.status === 429) {
      const errorBody = body && typeof body === "object" ? (body as ApiErrorBody) : undefined;
      const retryAfterHeader = response.headers.get("Retry-After");
      const parsedHeader =
        retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())
          ? Number.parseInt(retryAfterHeader.trim(), 10)
          : undefined;
      const retryAfterSeconds =
        typeof errorBody?.retryAfterSeconds === "number" && Number.isFinite(errorBody.retryAfterSeconds)
          ? Math.max(0, Math.ceil(errorBody.retryAfterSeconds))
          : parsedHeader;
      rateLimit = {
        retryAfterSeconds,
        remainingAttemptsMinute:
          typeof errorBody?.remainingAttemptsMinute === "number"
            ? errorBody.remainingAttemptsMinute
            : undefined,
        maxAttemptsMinute:
          typeof errorBody?.maxAttemptsMinute === "number"
            ? errorBody.maxAttemptsMinute
            : undefined,
        remainingAttemptsHour:
          typeof errorBody?.remainingAttemptsHour === "number"
            ? errorBody.remainingAttemptsHour
            : undefined,
        maxAttemptsHour:
          typeof errorBody?.maxAttemptsHour === "number"
            ? errorBody.maxAttemptsHour
            : undefined,
      };
    }

    throw new ApiError(getErrorMessage(body, `HTTP ${response.status}`), response.status, rateLimit);
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function fetchWithAuthRefresh(
  input: string,
  init: RequestInit = {},
  options?: { skipRefresh?: boolean }
): Promise<Response> {
  const url = buildUrl(input);
  const method = init.method ?? "GET";
  const requestInit: RequestInit = {
    ...init,
    credentials: init.credentials ?? "include",
  };

  const response = await safeFetch(url, requestInit);

  if (
    response.status !== 401 ||
    options?.skipRefresh ||
    shouldSkipRefresh(input)
  ) {
    return response;
  }

  const refreshed = await refreshSession();
  if (!refreshed) {
    return response;
  }

  const retryHeaders = new Headers(init.headers);
  if (isMutatingMethod(method)) {
    const csrf = readCookie(CSRF_COOKIE_NAME);
    if (csrf) {
      retryHeaders.set("X-CSRF-TOKEN", csrf);
    } else {
      retryHeaders.delete("X-CSRF-TOKEN");
    }
  }

  return safeFetch(url, {
    ...requestInit,
    headers: retryHeaders,
  });
}

export const DODEP_DISABLED_EVENT = "dodep:disabled";

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const method = init.method ?? "GET";
  applyCsrfHeader(headers, method);

  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetchWithAuthRefresh(path, {
    ...init,
    headers,
    credentials: "include",
  });

  const contentType = response.headers.get("Content-Type") ?? "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    if (response.status === 403 && response.headers.get("X-Dodep-Disabled") === "true") {
      window.dispatchEvent(new Event(DODEP_DISABLED_EVENT));
    }
    const isPasswordCheckFailure =
      response.status === 401 && path.startsWith("/api/users/me/password");
    if (response.status === 401 && !isPasswordCheckFailure) {
      notifyUnauthorized();
    }

    let rateLimit: ApiErrorRateLimit | undefined;
    if (response.status === 429) {
      const errorBody = body && typeof body === "object" ? (body as ApiErrorBody) : undefined;
      const retryAfterHeader = response.headers.get("Retry-After");
      const parsedHeader =
        retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())
          ? Number.parseInt(retryAfterHeader.trim(), 10)
          : undefined;
      const retryAfterSeconds =
        typeof errorBody?.retryAfterSeconds === "number" && Number.isFinite(errorBody.retryAfterSeconds)
          ? Math.max(0, Math.ceil(errorBody.retryAfterSeconds))
          : parsedHeader;
      rateLimit = {
        retryAfterSeconds,
        remainingAttemptsMinute:
          typeof errorBody?.remainingAttemptsMinute === "number"
            ? errorBody.remainingAttemptsMinute
            : undefined,
        maxAttemptsMinute:
          typeof errorBody?.maxAttemptsMinute === "number"
            ? errorBody.maxAttemptsMinute
            : undefined,
        remainingAttemptsHour:
          typeof errorBody?.remainingAttemptsHour === "number"
            ? errorBody.remainingAttemptsHour
            : undefined,
        maxAttemptsHour:
          typeof errorBody?.maxAttemptsHour === "number"
            ? errorBody.maxAttemptsHour
            : undefined,
      };
    }

    throw new ApiError(getErrorMessage(body, `HTTP ${response.status}`), response.status, rateLimit);
  }

  return body as T;
}

export async function downloadApiFile(
  path: string,
  fallbackFilename: string,
  errorPrefix = "Ошибка выгрузки файла"
): Promise<void> {
  const response = await fetchWithAuthRefresh(path, { credentials: "include" });

  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized();
    }

    const contentType = response.headers.get("Content-Type") ?? "";
    let body: unknown = null;
    try {
      body = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
    } catch {
      body = null;
    }

    const fallback = `HTTP ${response.status}`;
    const resolvedMessage =
      typeof body === "string" && body.trim().length > 0
        ? localizeMessage(body)
        : getErrorMessage(body, fallback);

    throw new ApiError(
      resolvedMessage && resolvedMessage !== fallback
        ? resolvedMessage
        : `${errorPrefix} (${response.status})`,
      response.status
    );
  }

  const blob = await response.blob();
  const link = document.createElement("a");
  link.href = window.URL.createObjectURL(blob);
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(link.href);
}
