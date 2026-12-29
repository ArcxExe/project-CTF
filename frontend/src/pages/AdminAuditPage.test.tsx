import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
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
    useAuthStore.setState({ currentUser: null });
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

  it("hides cleanup controls for non-admin instructors", async () => {
    useAuthStore.setState({
      currentUser: {
        id: "inst-1",
        fullName: "Преподаватель",
        email: "inst@example.com",
        role: "admin",
        backendRole: "INSTRUCTOR",
        isBlocked: false,
      },
    });
    render(<AdminAuditPage />);
    await screen.findAllByText("Пашутин Никита Сергеевич");
    expect(screen.queryByRole("button", { name: "Очистка" })).not.toBeInTheDocument();
  });

  it("allows ADMIN to configure auto-retention and run confirmed manual cleanup", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      currentUser: {
        id: "adm-1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
        backendRole: "ADMIN",
        isBlocked: false,
      },
    });
    const getRetentionSpy = vi.spyOn(auditLogsApi, "getRetention").mockResolvedValue({
      autoCleanupEnabled: true,
      retentionDays: 180,
      lastCleanupAt: "2026-12-20T12:00:00Z",
      lastDeletedCount: 12,
      updatedAt: "2026-12-20T12:00:00Z",
    });
    const updateRetentionSpy = vi.spyOn(auditLogsApi, "updateRetention").mockResolvedValue({
      autoCleanupEnabled: true,
      retentionDays: 90,
      lastCleanupAt: "2026-12-20T12:00:00Z",
      lastDeletedCount: 12,
      updatedAt: "2026-12-29T12:00:00Z",
    });
    const cleanupSpy = vi.spyOn(auditLogsApi, "cleanup").mockResolvedValue({
      deletedCount: 5,
      mode: "OLDER_THAN_DAYS",
      olderThanDays: 30,
      cleanedAt: "2026-12-29T12:05:00Z",
    });

    render(<AdminAuditPage />);

    expect(await screen.findByText("Автоочистка: 180 дн.")).toBeInTheDocument();
    expect(getRetentionSpy).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Очистка" }));
    const modal = await screen.findByRole("dialog", { name: "Очистка журнала аудита" });

    const retentionInput = within(modal).getByLabelText("Срок хранения (дней)");
    await user.clear(retentionInput);
    await user.type(retentionInput, "90");
    await user.click(within(modal).getByRole("button", { name: "Сохранить автоочистку" }));

    await waitFor(() => {
      expect(updateRetentionSpy).toHaveBeenCalledWith({
        autoCleanupEnabled: true,
        retentionDays: 90,
      });
    });

    const cleanupInput = within(modal).getByLabelText("Удалить записи старше (дней)");
    await user.clear(cleanupInput);
    await user.type(cleanupInput, "30");
    await user.click(within(modal).getByRole("button", { name: "Очистить сейчас" }));

    const confirmDialog = await screen.findByRole("dialog", {
      name: "Удалить записи старше 30 дн.?",
    });
    await user.click(within(confirmDialog).getByRole("button", { name: "Подтвердить очистку" }));

    await waitFor(() => {
      expect(cleanupSpy).toHaveBeenCalledWith({
        mode: "OLDER_THAN_DAYS",
        olderThanDays: 30,
      });
    });
  });
});
