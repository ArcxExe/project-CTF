import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSchedulePanel } from "./AdminSchedulePanel";

const mockListAdmin = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockRemove = vi.fn();
const mockListMaterials = vi.fn();
const mockUpdateCounts = vi.fn();

vi.mock("@/shared/api/services/schedule", () => ({
  scheduleApi: {
    listAdmin: (...args: unknown[]) => mockListAdmin(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    remove: (...args: unknown[]) => mockRemove(...args),
  },
}));

vi.mock("@/shared/api/services/materials", () => ({
  materialsApi: {
    list: (...args: unknown[]) => mockListMaterials(...args),
  },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: {
    updateAttendanceCounts: (...args: unknown[]) => mockUpdateCounts(...args),
  },
}));

const groups = [
  { id: "g1", name: "ИБ-101", lecturesCount: 8, practicesCount: 8 },
];

const streams = [{ id: "s1", name: "Поток 2026" }];

describe("AdminSchedulePanel custom date/time pickers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListAdmin.mockResolvedValue([]);
    mockListMaterials.mockResolvedValue([]);
    mockCreate.mockResolvedValue({});
  });

  it("renders custom date/time pickers instead of native inputs, shifts end time preserving duration, and submits manual end time", async () => {
    const user = userEvent.setup();

    render(
      <AdminSchedulePanel
        groups={groups}
        streams={streams}
        selectedGroupId="g1"
        selectedStreamId=""
      />,
    );

    await waitFor(() => {
      expect(mockListAdmin).toHaveBeenCalled();
    });

    await user.click(screen.getByRole("button", { name: "Назначить занятие" }));
    const modal = screen.getByRole("dialog", { name: "Назначить занятие" });

    // No native date or time inputs in the scheduling modal
    expect(modal.querySelector('input[type="date"]')).toBeNull();
    expect(modal.querySelector('input[type="time"]')).toBeNull();

    // Duration hint renders next to "Конец"
    expect(within(modal).getByText("1 ч 30 м")).toBeInTheDocument();

    // Fill title
    await user.type(
      within(modal).getByLabelText(/Название \/ тема занятия/i),
      "SQL-инъекции",
    );

    // Change start time to 18:00 -> end time shifts to 19:30 preserving 1 ч 30 м
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopover = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopover).getByRole("button", { name: "18:00" }));

    expect(within(modal).getByRole("button", { name: "Начало" })).toHaveTextContent("18:00");
    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("19:30");
    expect(within(modal).getByText("1 ч 30 м")).toBeInTheDocument();

    // Change start time to 23:00 -> end time clamps at 23:59
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopoverLate = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopoverLate).getByRole("button", { name: "23:00" }));
    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("23:59");
    expect(within(modal).getByText("59 мин")).toBeInTheDocument();

    // Switch start back to 18:00 and set custom manual end time 1945 (19:45)
    await user.click(within(modal).getByRole("button", { name: "Начало" }));
    const startPopover2 = within(modal).getByRole("dialog", { name: "Выбор времени начала" });
    await user.click(within(startPopover2).getByRole("button", { name: "18:00" }));

    await user.click(within(modal).getByRole("button", { name: "Конец" }));
    const endPopover = within(modal).getByRole("dialog", { name: "Выбор времени окончания" });
    const manualEndInput = within(endPopover).getByLabelText("Своё время окончания (ЧЧ:ММ)");
    await user.clear(manualEndInput);
    await user.type(manualEndInput, "1945{Enter}");

    expect(within(modal).getByRole("button", { name: "Конец" })).toHaveTextContent("19:45");
    expect(within(modal).getByText("1 ч 45 м")).toBeInTheDocument();

    // Submit form and verify ISO payload times
    await user.click(within(modal).getByRole("button", { name: "Назначить" }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    const payload = mockCreate.mock.calls[0][0] as { startsAt: string; endsAt: string; title: string };
    expect(payload.title).toBe("SQL-инъекции");
    const startDt = new Date(payload.startsAt);
    const endDt = new Date(payload.endsAt);
    expect(startDt.getHours()).toBe(18);
    expect(startDt.getMinutes()).toBe(0);
    expect(endDt.getHours()).toBe(19);
    expect(endDt.getMinutes()).toBe(45);
  });
});
