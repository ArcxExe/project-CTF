import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradingScalesApi } from "@/shared/api/services/gradingScales";
import { gradingSettingsApi } from "@/shared/api/services/gradingSettings";
import { streamsApi } from "@/shared/api/services/streams";
import { AdminGradingScalePage } from "./AdminGradingScalePage";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/gradingScales");
vi.mock("@/shared/api/services/gradingSettings");
vi.mock("@/shared/api/services/streams");

describe("AdminGradingScalePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradingScalesApi.getAll).mockResolvedValue([]);
    vi.mocked(gradingSettingsApi.get).mockResolvedValue({ ctfNorm: 40, updatedAt: null });
    vi.mocked(gradingSettingsApi.update).mockImplementation(async (ctfNorm) => ({
      ctfNorm,
      updatedAt: "2026-12-08T10:00:00Z",
    }));
  });

  it("loads current CTF norm and displays it in formula", async () => {
    render(<AdminGradingScalePage />);

    await waitFor(() => {
      expect(screen.getByText(/C = min\(B_CTF \/ 40 × 100, 100\)/)).toBeInTheDocument();
    });

    const input = screen.getByLabelText(/Норматив CTF/i) as HTMLInputElement;
    expect(input.value).toBe("40");
  });

  it("updates CTF norm via gradingSettingsApi.update and refreshes formula", async () => {
    render(<AdminGradingScalePage />);

    const input = await screen.findByLabelText(/Норматив CTF/i);
    await userEvent.clear(input);
    await userEvent.type(input, "120");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить норматив" }));

    await waitFor(() => {
      expect(gradingSettingsApi.update).toHaveBeenCalledWith(120);
    });
    expect(screen.getByText(/C = min\(B_CTF \/ 120 × 100, 100\)/)).toBeInTheDocument();
    expect(mockPush).toHaveBeenCalledWith({
      title: "Норматив CTF обновлён",
      variant: "success",
    });
  });

  it("rejects invalid CTF norm without calling API", async () => {
    render(<AdminGradingScalePage />);

    const input = await screen.findByLabelText(/Норматив CTF/i);
    await userEvent.clear(input);
    await userEvent.type(input, "0");

    const form = input.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(gradingSettingsApi.update).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "error",
      }),
    );
  });
});
