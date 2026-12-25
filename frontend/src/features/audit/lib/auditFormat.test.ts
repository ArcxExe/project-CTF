import { describe, expect, it } from "vitest";
import {
  buildDateRangeBounds,
  formatSummary,
  formatTargetDisplay,
  getActionMeta,
  getActorDisplay,
  getRoleMeta,
} from "./auditFormat";
import type { AuditLog } from "@/shared/api/services/auditLogs";

const makeLog = (overrides: Partial<AuditLog> = {}): AuditLog => ({
  id: "1",
  timestamp: "2026-12-25T10:07:51Z",
  user: "nikpsh",
  username: "nikpsh",
  role: "STUDENT",
  action: "USER_LOGIN",
  target: "USER:abc",
  ip: "127.0.0.1",
  ...overrides,
});

describe("auditFormat", () => {
  it("maps known actions and normalizes participant role to Студент", () => {
    expect(getActionMeta("GRADEBOOK_UPDATE")).toEqual({
      label: "Изменение ведомости",
      tone: "warning",
    });
    expect(getRoleMeta("PARTICIPANT")).toEqual({
      label: "Студент",
      tone: "neutral",
      normalized: "STUDENT",
    });
    expect(getRoleMeta("ADMIN").label).toBe("Администратор");
  });

  it("prefers actorFullName with login and group subtitle over raw login", () => {
    const actor = getActorDisplay(
      makeLog({
        actorFullName: "Пашутин Никита Сергеевич",
        actorGroupName: "ЗИАИТ-104",
      }),
    );
    expect(actor).toEqual({
      primary: "Пашутин Никита Сергеевич",
      secondary: "nikpsh · ЗИАИТ-104",
      isStudent: true,
    });

    const staff = getActorDisplay(
      makeLog({
        user: "instructor",
        username: "instructor",
        role: "ADMIN",
        actorFullName: null,
      }),
    );
    expect(staff).toEqual({
      primary: "instructor",
      secondary: null,
      isStudent: false,
    });
  });

  it("formats targetLabel and friendly prefixes for technical target ids", () => {
    expect(formatTargetDisplay(makeLog({ targetLabel: "Соколов Дмитрий" }))).toBe(
      "Соколов Дмитрий",
    );
    expect(formatTargetDisplay(makeLog({ target: "SLOTS:1", targetLabel: null }))).toBe(
      "Автомат слотов #1",
    );
    expect(formatTargetDisplay(makeLog({ target: "SLOTS:uuid-1", targetLabel: null }))).toBe(
      "Сессия слотов",
    );
    expect(formatTargetDisplay(makeLog({ target: "DODEP:1", targetLabel: null }))).toBe(
      "Доступ к Додеп",
    );
  });

  it("formats USER_LOGIN SUCCESS and old/new diffs cleanly", () => {
    expect(formatSummary(makeLog({ newValue: "SUCCESS" }))).toBe("Успешный вход");
    expect(
      formatSummary(
        makeLog({ action: "GRADEBOOK_UPDATE", oldValue: "kt=[0]", newValue: "kt=[99]" }),
      ),
    ).toBe("kt=[0] → kt=[99]");
  });

  it("builds ISO start/end boundaries for local dates", () => {
    const bounds = buildDateRangeBounds("2026-12-01", "2026-12-25");
    expect(bounds.from).toBeTruthy();
    expect(bounds.to).toBeTruthy();
    expect(new Date(bounds.from!).getTime()).toBeLessThan(new Date(bounds.to!).getTime());
  });
});
