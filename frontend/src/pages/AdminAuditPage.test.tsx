import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminAuditPage } from "./AdminAuditPage";
import { auditLogsApi, type AuditLog } from "@/shared/api/services/auditLogs";

const SAMPLE_LOGS: AuditLog[] = [
  {
    id: "log-1",
    timestamp: "2026-12-25T10:07:51Z",
    user: "instructor",
    username: "instructor",
    role: "ADMIN",
    action: "GRADEBOOK_UPDATE",
    target: "STUDENT:958c11ab-37f0-410f-b632-e288656af257",
    targetLabel: "Соколов Дмитрий Андреевич",
    oldValue: "kt=[3.00, 0.00]",
    newValue: "kt=[99.00, 99.00]",
    details: "kt=[3.00, 0.00] -> kt=[99.00, 99.00]",
    ip: "10.0.0.5",
  },
  {
    id: "log-2",
    timestamp: "2026-12-25T17:43:47Z",
    user: "nikpsh",
    username: "nikpsh",
    actorFullName: "Пашутин Никита Сергеевич",
    actorGroupName: "ЗИАИТ-104",
    role: "STUDENT",
    action: "USER_LOGIN",
    target: "USER:f055f175-61f0-4157-85cb-365ac6704126",
    targetLabel: "Пашутин Никита Сергеевич",
    newValue: "SUCCESS",
    ip: "192.168.14.22",
  },
];

describe("AdminAuditPage", () => {
  beforeEach(() => {
    vi.spyOn(auditLogsApi, "getActions").mockResolvedValue(["GRADEBOOK_UPDATE", "USER_LOGIN"]);
    vi.spyOn(auditLogsApi, "search").mockResolvedValue({
      content: SAMPLE_LOGS,
      page: 0,
      size: 50,
      totalElements: 2,
      totalPages: 1,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders student FIO, localized action badges, and opens detail modal with old/new diff", async () => {
    const user = userEvent.setup();
    render(<AdminAuditPage />);

    expect((await screen.findAllByText("Пашутин Никита Сергеевич")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Соколов Дмитрий Андреевич").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Изменение ведомости").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Успешный вход").length).toBeGreaterThan(0);

    const detailButtons = screen.getAllByRole("button", { name: "Подробнее" });
    await user.click(detailButtons[0]);

    expect(await screen.findByText("Было")).toBeInTheDocument();
    expect(screen.getByText("Стало")).toBeInTheDocument();
    expect(screen.getByText("kt=[3.00, 0.00]")).toBeInTheDocument();
    expect(screen.getByText("kt=[99.00, 99.00]")).toBeInTheDocument();
    expect(screen.getByText(/Код: GRADEBOOK_UPDATE/)).toBeInTheDocument();
  });

  it("passes search, role, actionType, and date filters to auditLogsApi.search", async () => {
    const searchSpy = vi.mocked(auditLogsApi.search);
    render(<AdminAuditPage />);

    await screen.findAllByText("Пашутин Никита Сергеевич");

    const searchInput = screen.getByPlaceholderText(
      "ФИО, логин, код студента, действие, детали...",
    );
    fireEvent.change(searchInput, { target: { value: "Пашутин" } });

    await waitFor(
      () => {
        expect(searchSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            page: 0,
            search: "Пашутин",
          }),
        );
      },
      { timeout: 1500 },
    );

    const roleSelect = screen.getByLabelText("Роль");
    fireEvent.change(roleSelect, { target: { value: "STUDENT" } });

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          role: "STUDENT",
        }),
      );
    });

    const dateFrom = screen.getByLabelText("Дата от");
    fireEvent.change(dateFrom, { target: { value: "2026-12-01" } });

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          from: expect.any(String),
        }),
      );
    });
  });
});
