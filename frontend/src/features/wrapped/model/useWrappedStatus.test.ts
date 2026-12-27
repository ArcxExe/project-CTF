import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { wrappedApi, type WrappedStatus } from "@/shared/api/services/wrapped";
import { useWrappedStatus } from "./useWrappedStatus";

vi.mock("@/shared/api/services/wrapped", () => ({
  wrappedApi: {
    getStatus: vi.fn(),
  },
}));

const availableStatus: WrappedStatus = {
  available: true,
  showBanner: true,
  periodTitle: "Осень 2026",
  telegramLinked: true,
};

describe("useWrappedStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads status once on mount", async () => {
    vi.mocked(wrappedApi.getStatus).mockResolvedValueOnce(availableStatus);

    const { result } = renderHook(() => useWrappedStatus());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.status).toBeNull();

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(wrappedApi.getStatus).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual(availableStatus);
  });

  it("returns { available: false } gracefully if the request rejects", async () => {
    vi.mocked(wrappedApi.getStatus).mockRejectedValueOnce(new Error("Network error"));

    const { result } = renderHook(() => useWrappedStatus());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(wrappedApi.getStatus).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({
      available: false,
      showBanner: false,
      periodTitle: "",
      telegramLinked: false,
    });
  });

  it("updates status when refresh() is called", async () => {
    vi.mocked(wrappedApi.getStatus)
      .mockResolvedValueOnce({
        available: false,
        showBanner: false,
        periodTitle: "Осень 2026",
        telegramLinked: false,
      })
      .mockResolvedValueOnce(availableStatus);

    const { result } = renderHook(() => useWrappedStatus());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.status?.available).toBe(false);

    await act(async () => {
      await result.current.refresh();
    });

    expect(wrappedApi.getStatus).toHaveBeenCalledTimes(2);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.status).toEqual(availableStatus);
  });
});
