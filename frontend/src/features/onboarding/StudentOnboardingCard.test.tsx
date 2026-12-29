import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { notificationsApi, type NotificationPreferences } from "@/shared/api/services/notifications";
import type { StudentDashboardResponse } from "@/shared/api/services/studentDashboard";
import {
  getOnboardingDismissStorageKey,
  StudentOnboardingCard,
} from "./StudentOnboardingCard";

const basePrefs: NotificationPreferences = {
  siteToastsEnabled: true,
  telegramConfigured: true,
  telegramLinked: false,
  telegramEnabled: true,
  siteToasts: {
    tests: true,
    ctf: true,
    labs: true,
    kt: true,
    ctfScore: true,
    exam: true,
    materials: true,
    chat: true,
  },
  telegram: {
    tests: true,
    ctf: true,
    labs: true,
    kt: true,
    ctfScore: true,
    exam: true,
    materials: true,
    chat: true,
  },
};

function makeDashboard(
  overrides: Partial<StudentDashboardResponse> = {},
): StudentDashboardResponse {
  return {
    fullName: "Иванов Иван",
    groupName: "ИБ-21",
    bindingStatus: "PENDING_BINDING_VERIFICATION",
    totalScore: 0,
    currentGrade: null,
    nextGrade: 3,
    pointsToNextGrade: 50,
    labScore: 0,
    labMax: 40,
    ctfScore: 0,
    ktScore: 0,
    activeCompetitions: [],
    upcomingCompetitions: [],
    availableTests: [
      {
        id: "test-1",
        title: "Входной тест",
        endsAt: null,
        remainingAttempts: 1,
      },
    ],
    labsSummary: {
      completedCount: 0,
      totalCount: 8,
      pendingCount: 0,
    },
    recentMaterials: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("StudentOnboardingCard", () => {
  it("renders all 3 steps with progress counter and links", async () => {
    vi.spyOn(notificationsApi, "getPreferences").mockResolvedValue({
      ...basePrefs,
      telegramLinked: false,
    });

    render(
      <MemoryRouter>
        <StudentOnboardingCard
          userId="user-1"
          bindingStatus="PENDING_BINDING_VERIFICATION"
          dashboard={makeDashboard()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Быстрый старт студента")).toBeInTheDocument();
    expect(screen.getByText("0 из 3")).toBeInTheDocument();
    expect(screen.getByText("Привязка к группе")).toBeInTheDocument();
    expect(screen.getByText("Telegram-бот")).toBeInTheDocument();
    expect(screen.getByText("Входной тест / старт")).toBeInTheDocument();

    expect(
      await screen.findByText(/Подключите бота, чтобы получать уведомления/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Открыть профиль/i })).toHaveAttribute(
      "href",
      "/participant/profile",
    );
    expect(screen.getByRole("link", { name: /Подключить/i })).toHaveAttribute(
      "href",
      "/participant/notifications?tab=settings",
    );
    expect(screen.getByRole("link", { name: /Перейти к тесту/i })).toHaveAttribute(
      "href",
      "/participant/test",
    );
  });

  it("hides automatically when all 3 steps are completed", async () => {
    vi.spyOn(notificationsApi, "getPreferences").mockResolvedValue({
      ...basePrefs,
      telegramLinked: true,
    });

    const { container } = render(
      <MemoryRouter>
        <StudentOnboardingCard
          userId="user-2"
          bindingStatus="ACTIVE"
          dashboard={makeDashboard({
            bindingStatus: "ACTIVE",
            availableTests: [],
          })}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it("degrades gracefully when Telegram preferences request fails", async () => {
    vi.spyOn(notificationsApi, "getPreferences").mockRejectedValue(new Error("Network error"));

    render(
      <MemoryRouter>
        <StudentOnboardingCard
          userId="user-3"
          bindingStatus="ACTIVE"
          dashboard={makeDashboard({
            bindingStatus: "ACTIVE",
            availableTests: [],
          })}
        />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Не удалось проверить статус/),
    ).toBeInTheDocument();
    expect(screen.getByText("2 из 3")).toBeInTheDocument();
  });

  it("persists dismissal in localStorage under user-scoped key", async () => {
    vi.spyOn(notificationsApi, "getPreferences").mockResolvedValue(basePrefs);

    const { container } = render(
      <MemoryRouter>
        <StudentOnboardingCard
          userId="user-42"
          bindingStatus="PENDING_BINDING_VERIFICATION"
          dashboard={makeDashboard()}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Скрыть/i }));

    expect(window.localStorage.getItem(getOnboardingDismissStorageKey("user-42"))).toBe("1");
    expect(container).toBeEmptyDOMElement();
  });

  it("stays hidden if already dismissed in localStorage", () => {
    const spy = vi.spyOn(notificationsApi, "getPreferences").mockResolvedValue(basePrefs);
    window.localStorage.setItem(getOnboardingDismissStorageKey("user-99"), "1");

    const { container } = render(
      <MemoryRouter>
        <StudentOnboardingCard
          userId="user-99"
          bindingStatus="PENDING_BINDING_VERIFICATION"
          dashboard={makeDashboard()}
        />
      </MemoryRouter>,
    );

    expect(container).toBeEmptyDOMElement();
    expect(spy).not.toHaveBeenCalled();
  });
});
