import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLabsCreditsTab } from "@/features/labs/AdminLabsCreditsTab";
import { groupsApi } from "@/shared/api/services/groups";
import {
  labsApi,
  type AdminStudentLabSummaryDto,
  type StudentLabsOverviewDto,
} from "@/shared/api/services/labs";
import { ParticipantLabsPage } from "./ParticipantPages";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    getAll: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/labs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/labs")>();
  return {
    ...actual,
    labsApi: {
      ...actual.labsApi,
      getAdminStudents: vi.fn(),
      getAdminStudentLabs: vi.fn(),
      getMyLabs: vi.fn(),
    },
  };
});

const makeSummary = (studentId: string, fullName: string): AdminStudentLabSummaryDto => ({
  studentId,
  fullName,
  studentCode: `ST-${studentId}`,
  groupId: "g1",
  groupName: "ИБ-101",
  status: "active",
  totalScore: 50,
  lPercent: 35,
  acceptedLabsCount: 0,
  pendingConfirmationCount: 1,
  notStartedCount: 7,
  isEligible: false,
  labs: Array.from({ length: 8 }, (_, idx) => ({
    labNumber: idx + 1,
    score: idx === 0 ? 10 : 0,
    maxScore: 10,
    accepted: false,
    status: idx === 0 ? "needs_confirm" : "not_started",
  })),
});

const makeOverview = (studentId: string, fullName: string): StudentLabsOverviewDto => ({
  studentId,
  fullName,
  studentCode: `ST-${studentId}`,
  groupId: "g1",
  groupName: "ИБ-101",
  studentStatus: "active",
  totalScore: 10,
  maxTotalScore: 143,
  lPercent: 6.99,
  acceptedLabsCount: 0,
  pendingConfirmationCount: 1,
  notStartedCount: 7,
  isEligible: false,
  labs: Array.from({ length: 8 }, (_, idx) => ({
    labNumber: idx + 1,
    score: idx === 0 ? 10 : 0,
    maxScore: 10,
    rawScore: 0,
    maxRawScore: 5,
    defenseScore: 0,
    maxDefenseScore: 5,
    penaltyCoefficient: 1,
    accepted: false,
    status: idx === 0 ? "needs_confirm" : "not_started",
    history: [],
  })),
});

describe("Labs views sorting and personal view", () => {
  const unsortedSummaries: AdminStudentLabSummaryDto[] = [
    makeSummary("1", "Яковлев Иван"),
    makeSummary("2", "Ёлкин Сергей"),
    makeSummary("3", "Егоров Андрей"),
    makeSummary("4", "Абрамов Дмитрий"),
  ];

  const expectedOrder = [
    "Абрамов Дмитрий",
    "Егоров Андрей",
    "Ёлкин Сергей",
    "Яковлев Иван",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101" } as never]);
    vi.mocked(labsApi.getAdminStudents).mockResolvedValue(unsortedSummaries);
    vi.mocked(labsApi.getAdminStudentLabs).mockImplementation(async (id) =>
      makeOverview(id, "Абрамов Дмитрий"),
    );
    vi.mocked(labsApi.getMyLabs).mockResolvedValue(makeOverview("4", "Абрамов Дмитрий"));
  });

  it("sorts students alphabetically in AdminLabsCreditsTab", async () => {
    render(<AdminLabsCreditsTab />);

    await waitFor(() => expect(screen.getAllByText("Абрамов Дмитрий").length).toBeGreaterThan(0));

    const list = screen.getByRole("region", { name: "Список студентов" });
    const names = within(list)
      .getAllByRole("button")
      .map((btn) => btn.getAttribute("data-student-name"));
    expect(names).toEqual(expectedOrder);
  });

  it("renders personal labs overview in ParticipantLabsPage", async () => {
    render(<ParticipantLabsPage />);

    await waitFor(() => {
      expect(screen.getByText("10.00 / 143.00")).toBeInTheDocument();
    });
    expect(screen.getByText("0 / 8")).toBeInTheDocument();
    expect(screen.getByText("Нет допуска")).toBeInTheDocument();
  });
});
