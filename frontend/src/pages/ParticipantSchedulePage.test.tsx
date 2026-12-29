import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ParticipantSchedulePage } from "./ParticipantSchedulePage";
import { scheduleApi } from "@/shared/api/services/schedule";

vi.mock("@/shared/api/services/schedule", () => ({
  scheduleApi: {
    getMySchedule: vi.fn(),
    checkIn: vi.fn(),
    cancelCheckIn: vi.fn(),
    downloadAllIcs: vi.fn(),
    downloadSessionIcs: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    download: vi.fn(),
  },
}));

const mockedApi = vi.mocked(scheduleApi);

describe("ParticipantSchedulePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders dynamic counts, opens session modal, and allows self check-in", async () => {
    const now = Date.now();
    const session = {
      id: "sess-1",
      scope: "GROUP" as const,
      groupId: "g-1",
      groupName: "ИБ-101",
      flowId: "f-1",
      flowName: "Поток 1",
      sessionType: "PRACTICE" as const,
      cycleNumber: 2,
      title: "XSS и CSP",
      location: "Ауд. 305",
      description: "Разберём практические задания",
      startsAt: new Date(now - 10 * 60_000).toISOString(),
      endsAt: new Date(now + 60 * 60_000).toISOString(),
      materials: [
        {
          id: "mat-1",
          title: "Методичка XSS",
          category: "LAB" as const,
          originalFilename: "xss.pdf",
          contentType: "application/pdf",
          fileSize: 1024,
        },
      ],
      myAttendanceStatus: null,
      mySelfMarkedAt: null,
      canCheckIn: true,
      canCancelCheckIn: false,
      isOngoing: true,
      checkInOpensAt: new Date(now - 25 * 60_000).toISOString(),
      selfMarkedCount: null,
      presentCount: null,
    };

    mockedApi.getMySchedule.mockResolvedValue({
      lecturesCount: 10,
      practicesCount: 12,
      groupName: "ИБ-101",
      flowName: "Поток 1",
      sessions: [session],
    });
    mockedApi.checkIn.mockResolvedValue({
      ...session,
      myAttendanceStatus: "SELF_MARKED",
      canCheckIn: false,
      canCancelCheckIn: true,
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/participant/schedule"]}>
        <ParticipantSchedulePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("XSS и CSP")).toBeInTheDocument();
    expect(screen.getByText(/Лекций: 10 · Практик: 12/)).toBeInTheDocument();
    expect(screen.getByText(/Можно отметиться/)).toBeInTheDocument();

    await user.click(screen.getByText("XSS и CSP"));
    expect(await screen.findByText("Методичка XSS")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Перейти/i })).toHaveAttribute(
      "href",
      "/participant/materials?material=mat-1",
    );
    expect(screen.getByText("Google Календарь")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Отметить присутствие/i }));
    await waitFor(() => {
      expect(mockedApi.checkIn).toHaveBeenCalledWith("sess-1");
    });
    expect(await screen.findByRole("button", { name: /Отменить отметку/i })).toBeInTheDocument();
  });
});
