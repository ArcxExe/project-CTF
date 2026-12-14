import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradingScalesApi } from "@/shared/api/services/gradingScales";
import { streamsApi } from "@/shared/api/services/streams";
import { AdminGradingScalePage } from "./AdminGradingScalePage";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/gradingScales");
vi.mock("@/shared/api/services/streams");

describe("AdminGradingScalePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradingScalesApi.getAll).mockResolvedValue([]);
  });

  it("displays N_CTF formula and link to groups without global norm form", async () => {
    render(
      <MemoryRouter>
        <AdminGradingScalePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/C = min\(B_CTF \/ N_CTF × 100, 100\)/)).toBeInTheDocument();
    });

    expect(screen.queryByLabelText(/Норматив CTF/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сохранить норматив" })).not.toBeInTheDocument();
    const groupsLink = screen.getByRole("link", { name: /«Группы»/i });
    expect(groupsLink).toHaveAttribute("href", "/admin/groups");
  });
});
