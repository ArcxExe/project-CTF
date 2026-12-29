import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAttachmentBlob } from "./model";

describe("fetchAttachmentBlob", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    document.cookie = "ctf_session=1; path=/";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    document.cookie = "ctf_session=; Max-Age=0; path=/";
    vi.restoreAllMocks();
  });

  it("uses cookie credentials without sending fake 'Bearer session' Authorization header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("# Hello", {
        status: 200,
        headers: { "Content-Type": "text/markdown" },
      }),
    );
    global.fetch = fetchMock;

    const blob = await fetchAttachmentBlob("att-123");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/messages/attachments/att-123");
    expect(init.credentials).toBe("include");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBeNull();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(7);
  });

  it("surfaces backend error message and HTTP status on failure", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Файл вложения недоступен" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(fetchAttachmentBlob("att-missing")).rejects.toThrow("Файл вложения недоступен");
  });
});
