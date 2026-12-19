import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantCompetitionPage } from "./ParticipantPages";
import { competitionsApi } from "@/shared/api/services/competitions";
import { testsApi } from "@/shared/api/services/tests";
import type { Competition } from "@/shared/types/competition";

vi.mock("@/shared/api/services/competitions", async () => {
  const actual = await vi.importActual<typeof import("@/shared/api/services/competitions")>(
    "@/shared/api/services/competitions",
  );
  return {
    ...actual,
    competitionsApi: {
      getAll: vi.fn(),
    },
  };
});

vi.mock("@/shared/api/services/tests", () => ({
  testsApi: {
    getPublished: vi.fn(),
  },
}));

const makeCompetition = (id: string, title: string, description = ""): Competition => ({
  id,
  title,
  description,
  status: "active",
  startsAt: "2026-12-01T10:00:00Z",
  endsAt: null,
  ratingVisible: true,
  promoCodesEnabled: true,
  sumTestPoints: false,
  leaderboardHidden: false,
  hiddenStudentIds: [],
});

describe("ParticipantCompetitionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(testsApi.getPublished).mockResolvedValue([]);
  });

  it("allows hiding and restoring competition description with persistence", async () => {
    const user = userEvent.setup();
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Осень", "Условия осеннего этапа"),
      makeCompetition("c2", "CTF Зима", "Условия зимнего этапа"),
    ]);

    const { unmount } = render(
      <MemoryRouter>
        <ParticipantCompetitionPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Условия осеннего этапа")).toBeInTheDocument();
    expect(screen.getByText("Условия зимнего этапа")).toBeInTheDocument();

    const hideButtons = screen.getAllByRole("button", { name: "Скрыть описание" });
    await user.click(hideButtons[0]);

    expect(screen.queryByText("Условия осеннего этапа")).not.toBeInTheDocument();
    expect(screen.getByText("Условия зимнего этапа")).toBeInTheDocument();

    unmount();

    render(
      <MemoryRouter>
        <ParticipantCompetitionPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Условия зимнего этапа")).toBeInTheDocument();
    expect(screen.queryByText("Условия осеннего этапа")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Показать описание" }));
    expect(screen.getByText("Условия осеннего этапа")).toBeInTheDocument();
  });

  it("does not render description toggle when description is empty or whitespace", async () => {
    vi.mocked(competitionsApi.getAll).mockResolvedValue([
      makeCompetition("c1", "CTF Без описания", "   \n  "),
    ]);

    render(
      <MemoryRouter>
        <ParticipantCompetitionPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("CTF Без описания")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Скрыть описание" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Показать описание" })).not.toBeInTheDocument();
  });
});
