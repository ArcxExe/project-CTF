import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { DodepGuard } from "./DodepGuard";
import { DodepAccessControl } from "./DodepAccessControl";

const response = (enabled: boolean) => Response.json({ enabled });

function renderGame() {
  render(
    <MemoryRouter initialEntries={["/participant/lottery#slots"]}>
      <Routes>
        <Route element={<DodepGuard />}>
          <Route path="/participant/lottery" element={<div>Слоты</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("recovers from a hung status request and ignores its late response", async () => {
  vi.useFakeTimers();
  let resolve!: (value: Response) => void;
  const fetch = vi.fn()
    .mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }))
    .mockResolvedValueOnce(response(false));
  vi.stubGlobal("fetch", fetch);
  renderGame();
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => resolve(response(true)));
  expect(screen.getByText("Додеп закрыт преподавателем")).toBeVisible();
});

it("discards status from before the tab was hidden and refreshes when visible", async () => {
  const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  let resolve!: (value: Response) => void;
  const fetch = vi.fn()
    .mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }))
    .mockResolvedValueOnce(response(false));
  vi.stubGlobal("fetch", fetch);
  renderGame();
  visibility.mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  expect(fetch).toHaveBeenCalledTimes(1);
  visibility.mockReturnValue(false);
  fireEvent(document, new Event("visibilitychange"));
  await act(async () => resolve(response(true)));
  expect(screen.queryByText("Слоты")).toBeNull();
  expect(screen.getByText("Додеп закрыт преподавателем")).toBeVisible();
});

it("reflects another teacher's update on focus", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response(false));
  vi.stubGlobal("fetch", fetch);
  render(<DodepAccessControl />);
  await screen.findByText("Закрыть Додеп");
  fireEvent.focus(window);
  expect(await screen.findByText("Открыть Додеп")).toBeEnabled();
});

it("flags an invalid status response and lets the teacher retry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(response(true)));
  render(<DodepAccessControl />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось подтвердить состояние доступа");
  fireEvent.click(screen.getByText("Повторить"));
  expect(await screen.findByText("Закрыть Додеп")).toBeEnabled();
});

it("blocks direct links until access is confirmed and checks again on focus", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(false)).mockResolvedValueOnce(response(true));
  vi.stubGlobal("fetch", fetch);
  renderGame();
  expect(screen.queryByText("Слоты")).not.toBeInTheDocument();
  expect(await screen.findByText("Додеп закрыт преподавателем")).toBeVisible();
  expect(screen.getByText("На платформу")).toHaveAttribute("href", "/participant/dashboard");
  fireEvent.focus(window);
  expect(await screen.findByText("Слоты")).toBeVisible();
});

it("unmounts an open game only on a global denial, even during a stale status request", async () => {
  let resolve!: (value: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  const fetch = vi.fn().mockResolvedValueOnce(response(true))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(new Response(null, { status: 403, headers: { "X-Dodep-Disabled": "true" } }));
  vi.stubGlobal("fetch", fetch);
  renderGame();
  await screen.findByText("Слоты");
  await expect(apiRequest("/api/lottery/slots")).rejects.toThrow();
  expect(screen.getByText("Слоты")).toBeVisible();
  fireEvent.focus(window);
  await act(async () => {
    await expect(apiRequest("/api/lottery/slots")).rejects.toThrow();
    resolve(response(true));
  });
  expect(screen.queryByText("Слоты")).not.toBeInTheDocument();
  expect(screen.getByText("Додеп закрыт преподавателем")).toBeVisible();
});

it("keeps games inaccessible if the initial request fails and offers retry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(response(true)));
  renderGame();
  fireEvent.click(await screen.findByText("Проверить снова"));
  expect(await screen.findByText("Слоты")).toBeVisible();
});

it("shows loading feedback on retry while status check is in flight", async () => {
  let resolveRetry!: (value: Response) => void;
  const fetch = vi.fn()
    .mockRejectedValueOnce(new Error())
    .mockReturnValueOnce(new Promise<Response>(done => { resolveRetry = done; }));
  vi.stubGlobal("fetch", fetch);
  renderGame();
  const retry = await screen.findByRole("button", { name: "Проверить снова" });
  fireEvent.click(retry);
  expect(screen.getByRole("button", { name: "Проверяем…" })).toBeDisabled();
  await act(async () => resolveRetry(response(true)));
  expect(await screen.findByText("Слоты")).toBeVisible();
});

it("ignores stale reads and focus events during a teacher's save", async () => {
  let resolveRead!: (value: Response) => void;
  let resolveWrite!: (value: Response) => void;
  const fetch = vi.fn().mockResolvedValueOnce(response(true))
    .mockReturnValueOnce(new Promise<Response>(done => { resolveRead = done; }))
    .mockReturnValueOnce(new Promise<Response>(done => { resolveWrite = done; }));
  vi.stubGlobal("fetch", fetch);
  render(<DodepAccessControl />);
  const button = await screen.findByText("Закрыть Додеп");
  fireEvent.focus(window);
  fireEvent.click(button);
  fireEvent.focus(window);
  expect(fetch).toHaveBeenCalledTimes(3);
  await act(async () => resolveWrite(response(false)));
  await act(async () => resolveRead(response(true)));
  expect(screen.getByText("Открыть Додеп")).toBeEnabled();
});

it("lets a teacher close and reopen the whole section without writing individual settings", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(true))
    .mockResolvedValueOnce(response(false)).mockResolvedValueOnce(response(true));
  vi.stubGlobal("fetch", fetch);
  render(<DodepAccessControl />);
  fireEvent.click(await screen.findByText("Закрыть Додеп"));
  fireEvent.click(await screen.findByText("Открыть Додеп"));
  await screen.findByText("Закрыть Додеп");
  expect(fetch).toHaveBeenCalledTimes(3);
  for (const [i, enabled] of [false, true].entries()) {
    expect(fetch).toHaveBeenNthCalledWith(i + 2, expect.stringContaining("/api/admin/dodep/access"),
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ enabled }) }));
  }
});
