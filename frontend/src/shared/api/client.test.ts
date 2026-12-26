import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  NETWORK_ERROR_MESSAGE,
  apiRequest,
  authTokenStorage,
  downloadApiFile,
  onUnauthorized,
} from "@/shared/api/client";
import { materialsApi } from "@/shared/api/services/materials";
import type { CourseMaterial } from "@/shared/types/material";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function clearCookies(): void {
  document.cookie = "ctf_session=; Max-Age=0; path=/";
  document.cookie = "ctf_csrf=; Max-Age=0; path=/";
}

function getHeader(init: RequestInit | undefined, name: string): string | null {
  return new Headers(init?.headers).get(name);
}

const sampleMaterial: CourseMaterial = {
  id: "mat-1",
  title: "Lecture 1",
  description: "",
  category: "LECTURE",
  visibilityScope: "ALL",
  originalFilename: "lecture1.pdf",
  contentType: "application/pdf",
  fileSize: 12,
  viewable: true,
  previewType: "PDF",
  published: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

describe("api client transparent token refresh", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let unauthorizedSpy: ReturnType<typeof vi.fn>;
  let unsubscribeUnauthorized: () => void;

  beforeEach(() => {
    clearCookies();
    document.cookie = "ctf_session=1; path=/";
    document.cookie = "ctf_csrf=old-csrf; path=/";

    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    unauthorizedSpy = vi.fn();
    unsubscribeUnauthorized = onUnauthorized(unauthorizedSpy);
  });

  afterEach(() => {
    unsubscribeUnauthorized();
    clearCookies();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("singleFlightRefresh: 4 concurrent 401 requests trigger exactly 1 refresh and all retry", async () => {
    let refreshCalls = 0;
    let pokerCalls = 0;

    fetchMock.mockImplementation((input: string, init?: RequestInit) => {
      if (input === "/api/auth/refresh") {
        refreshCalls += 1;
        expect(init?.method).toBe("POST");
        expect(init?.credentials).toBe("include");
        expect(getHeader(init, "X-CSRF-TOKEN")).toBe("old-csrf");
        return new Promise<Response>((resolve) => {
          setTimeout(() => resolve(jsonResponse({ csrfToken: "old-csrf" }, 200)), 15);
        });
      }

      if (input === "/api/poker") {
        pokerCalls += 1;
        if (pokerCalls <= 4) {
          return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
        }
        return Promise.resolve(jsonResponse({ ok: true, attempt: pokerCalls }, 200));
      }

      throw new Error(`Unexpected fetch call: ${input}`);
    });

    const results = await Promise.all([
      apiRequest<{ ok: boolean; attempt: number }>("/api/poker"),
      apiRequest<{ ok: boolean; attempt: number }>("/api/poker"),
      apiRequest<{ ok: boolean; attempt: number }>("/api/poker"),
      apiRequest<{ ok: boolean; attempt: number }>("/api/poker"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(pokerCalls).toBe(8);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(unauthorizedSpy).not.toHaveBeenCalled();
    expect(authTokenStorage.get()).toBe("session");
  });

  it("retriesMutatingRequestWithUpdatedCsrfAndPreservesBody", async () => {
    const payload = { action: "raise", amount: 250 };
    let pokerAttempt = 0;
    let retryCsrf: string | null = null;
    let retryBody: BodyInit | null | undefined;
    let retryContentType: string | null = null;

    fetchMock.mockImplementation((input: string, init?: RequestInit) => {
      if (input === "/api/auth/refresh") {
        document.cookie = "ctf_csrf=new-csrf; path=/";
        return Promise.resolve(jsonResponse({ csrfToken: "new-csrf" }, 200));
      }

      if (input === "/api/poker") {
        pokerAttempt += 1;
        if (pokerAttempt === 1) {
          expect(getHeader(init, "X-CSRF-TOKEN")).toBe("old-csrf");
          return Promise.resolve(jsonResponse({ message: "Expired" }, 401));
        }
        retryCsrf = getHeader(init, "X-CSRF-TOKEN");
        retryContentType = getHeader(init, "Content-Type");
        retryBody = init?.body;
        return Promise.resolve(jsonResponse({ accepted: true }, 200));
      }

      throw new Error(`Unexpected fetch call: ${input}`);
    });

    const result = await apiRequest<{ accepted: boolean }>("/api/poker", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    expect(result).toEqual({ accepted: true });
    expect(pokerAttempt).toBe(2);
    expect(retryCsrf).toBe("new-csrf");
    expect(retryContentType).toBe("application/json");
    expect(retryBody).toBe(JSON.stringify(payload));
    expect(unauthorizedSpy).not.toHaveBeenCalled();
  });

  it("refreshReturning401CallsNotifyUnauthorizedOnceAndDoesNotLoop", async () => {
    let refreshCalls = 0;
    let pokerCalls = 0;

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        refreshCalls += 1;
        return Promise.resolve(jsonResponse({ message: "Сессия истекла" }, 401));
      }
      if (input === "/api/poker") {
        pokerCalls += 1;
        return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
      }
      throw new Error(`Unexpected fetch call: ${input}`);
    });

    await expect(apiRequest("/api/poker")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });

    expect(refreshCalls).toBe(1);
    expect(pokerCalls).toBe(1);
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(authTokenStorage.get()).toBeNull();
  });

  it.each([
    ["500", () => Promise.resolve(jsonResponse({ message: "Internal error" }, 500)), ApiError, 500],
    ["403", () => Promise.resolve(jsonResponse({ message: "Invalid CSRF token" }, 403)), ApiError, 403],
    ["network error", () => Promise.reject(new TypeError("Failed to fetch")), TypeError, undefined],
  ])(
    "refreshReturning500Or403OrNetworkErrorDoesNotCallNotifyUnauthorized (%s)",
    async (_label, refreshOutcome, expectedError, expectedStatus) => {
      fetchMock.mockImplementation((input: string) => {
        if (input === "/api/auth/refresh") {
          return refreshOutcome();
        }
        if (input === "/api/poker") {
          return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
        }
        throw new Error(`Unexpected fetch call: ${input}`);
      });

      const promise = apiRequest("/api/poker");
      await expect(promise).rejects.toBeInstanceOf(expectedError);
      if (expectedStatus !== undefined) {
        await expect(promise).rejects.toMatchObject({ status: expectedStatus });
      }

      expect(unauthorizedSpy).not.toHaveBeenCalled();
      expect(authTokenStorage.get()).toBe("session");
    }
  );

  it.each([
    "/api/users/me/password",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/refresh",
    "/api/auth/logout",
  ])("skipsRefreshForAuthEndpointsAndPasswordChange (%s)", async (path) => {
    fetchMock.mockImplementation((input: string) => {
      if (input === path) {
        return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
      }
      if (input === "/api/auth/refresh") {
        throw new Error("Should not call refresh endpoint");
      }
      throw new Error(`Unexpected fetch call: ${input}`);
    });

    await expect(apiRequest(path, { method: "POST" })).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(path, expect.any(Object));
    if (path === "/api/users/me/password") {
      expect(unauthorizedSpy).not.toHaveBeenCalled();
      expect(authTokenStorage.get()).toBe("session");
    }
  });

  it("secondConsecutive401AfterSuccessfulRefreshDoesNotLoop", async () => {
    let refreshCalls = 0;
    let pokerCalls = 0;

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        refreshCalls += 1;
        return Promise.resolve(jsonResponse({ csrfToken: "old-csrf" }, 200));
      }
      if (input === "/api/poker") {
        pokerCalls += 1;
        return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
      }
      throw new Error(`Unexpected fetch call: ${input}`);
    });

    await expect(apiRequest("/api/poker")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });

    expect(refreshCalls).toBe(1);
    expect(pokerCalls).toBe(2);
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(authTokenStorage.get()).toBeNull();
  });

  it("retries downloadApiFile after refresh and propagates refresh 500 without logout", async () => {
    const createObjectUrl = vi.fn(() => "blob:mock");
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    }));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    let downloadCalls = 0;
    let refreshCalls = 0;
    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        refreshCalls += 1;
        return Promise.resolve(jsonResponse({ csrfToken: "old-csrf" }, 200));
      }
      if (input === "/api/reports/export") {
        downloadCalls += 1;
        if (downloadCalls === 1) {
          return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
        }
        return Promise.resolve(new Response("csv-content", { status: 200 }));
      }
      throw new Error(`Unexpected fetch call: ${input}`);
    });

    await downloadApiFile("/api/reports/export", "export.csv");
    expect(refreshCalls).toBe(1);
    expect(downloadCalls).toBe(2);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(unauthorizedSpy).not.toHaveBeenCalled();

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        return Promise.resolve(jsonResponse({ message: "Server down" }, 500));
      }
      return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
    });

    await expect(downloadApiFile("/api/reports/export", "export.csv")).rejects.toMatchObject({
      name: "ApiError",
      status: 500,
    });
    expect(unauthorizedSpy).not.toHaveBeenCalled();
    expect(authTokenStorage.get()).toBe("session");
  });

  it("retries materialsApi.fetchViewBlob after refresh and does not logout on refresh 500", async () => {
    let viewCalls = 0;
    let refreshCalls = 0;

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        refreshCalls += 1;
        return Promise.resolve(jsonResponse({ csrfToken: "old-csrf" }, 200));
      }
      if (input === "/api/materials/mat-1/view") {
        viewCalls += 1;
        if (viewCalls === 1) {
          return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
        }
        return Promise.resolve(new Response("pdf-bytes", {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }));
      }
      throw new Error(`Unexpected fetch call: ${input}`);
    });

    const blob = await materialsApi.fetchViewBlob(sampleMaterial);
    expect(refreshCalls).toBe(1);
    expect(viewCalls).toBe(2);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBe("pdf-bytes".length);
    const blobText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(blobText).toBe("pdf-bytes");
    expect(unauthorizedSpy).not.toHaveBeenCalled();

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        return Promise.resolve(jsonResponse({ message: "Server down" }, 500));
      }
      return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
    });

    await expect(materialsApi.fetchViewBlob(sampleMaterial)).rejects.toMatchObject({
      name: "ApiError",
      status: 500,
    });
    expect(unauthorizedSpy).not.toHaveBeenCalled();
    expect(authTokenStorage.get()).toBe("session");

    fetchMock.mockImplementation((input: string) => {
      if (input === "/api/auth/refresh") {
        return Promise.resolve(jsonResponse({ message: "Expired" }, 401));
      }
      return Promise.resolve(jsonResponse({ message: "Unauthorized" }, 401));
    });

    await expect(materialsApi.fetchViewBlob(sampleMaterial)).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(authTokenStorage.get()).toBeNull();
  });

  it.each([
    ["Failed to fetch", new TypeError("Failed to fetch")],
    ["NetworkError", new Error("NetworkError when attempting to fetch resource.")],
    ["Load failed", new TypeError("Load failed")],
  ])("localizes raw browser network error (%s) into Russian", async (_label, rawError) => {
    fetchMock.mockRejectedValueOnce(rawError);

    await expect(apiRequest("/api/tasks")).rejects.toMatchObject({
      message: NETWORK_ERROR_MESSAGE,
    });
  });

  it("preserves AbortError without converting it to network error", async () => {
    const abortError = new DOMException("Aborted", "AbortError");
    fetchMock.mockRejectedValueOnce(abortError);

    await expect(apiRequest("/api/tasks")).rejects.toBe(abortError);
  });

  it("attaches Retry-After and rate-limit fields onto ApiError on HTTP 429", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Too many wrong attempts. Please wait before trying again.",
          retryAfterSeconds: 37,
          remainingAttemptsMinute: 0,
          maxAttemptsMinute: 5,
          remainingAttemptsHour: 18,
          maxAttemptsHour: 25,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "37",
          },
        },
      ),
    );

    await expect(apiRequest("/api/challenges/t1/submit", { method: "POST" })).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      retryAfterSeconds: 37,
      remainingAttemptsMinute: 0,
      maxAttemptsMinute: 5,
      remainingAttemptsHour: 18,
      maxAttemptsHour: 25,
    });
  });

  it("falls back to Retry-After header when 429 body omits retryAfterSeconds", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Too many requests" }), {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "15",
        },
      }),
    );

    await expect(apiRequest("/api/challenges/t1/submit", { method: "POST" })).rejects.toMatchObject({
      name: "ApiError",
      status: 429,
      retryAfterSeconds: 15,
    });
  });
});
