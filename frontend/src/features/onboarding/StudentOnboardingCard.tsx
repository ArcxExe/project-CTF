import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Circle, X } from "lucide-react";
import { Link } from "react-router-dom";
import {
  notificationsApi,
  type NotificationPreferences,
} from "@/shared/api/services/notifications";
import type { StudentDashboardResponse } from "@/shared/api/services/studentDashboard";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Card } from "@/shared/ui/Card/Card";

const INACTIVE_BINDING_STATUSES = new Set([
  "PENDING_BINDING_VERIFICATION",
  "UNLINKED",
  "BLOCKED",
  "DISQUALIFIED",
]);

export function getOnboardingDismissStorageKey(userId: string): string {
  return `ctf_onboarding_dismissed:${userId}`;
}

function readDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(getOnboardingDismissStorageKey(userId)) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(userId: string): void {
  try {
    window.localStorage.setItem(getOnboardingDismissStorageKey(userId), "1");
  } catch {
    // Ignore storage quota or privacy mode errors.
  }
}

export interface StudentOnboardingCardProps {
  userId: string;
  bindingStatus: string;
  dashboard: StudentDashboardResponse;
}

type TelegramCheckState = "loading" | "loaded" | "error";

export const StudentOnboardingCard = ({
  userId,
  bindingStatus,
  dashboard,
}: StudentOnboardingCardProps) => {
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed(userId));
  const [telegramState, setTelegramState] = useState<TelegramCheckState>("loading");
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    setDismissed(readDismissed(userId));
  }, [userId]);

  useEffect(() => {
    if (dismissed) {
      return;
    }

    let cancelled = false;
    setTelegramState("loading");

    void notificationsApi
      .getPreferences()
      .then((prefs) => {
        if (!cancelled) {
          setPreferences(prefs);
          setTelegramState("loaded");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreferences(null);
          setTelegramState("error");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dismissed, userId]);

  if (dismissed) {
    return null;
  }

  const normalizedBinding = (bindingStatus ?? "").toUpperCase();
  const isBindingDone =
    normalizedBinding === "ACTIVE" ||
    (normalizedBinding !== "" && !INACTIVE_BINDING_STATUSES.has(normalizedBinding));

  const isTelegramDone = telegramState === "loaded" && preferences?.telegramLinked === true;

  const hasSolvedTasks = dashboard.activeCompetitions.some((comp) => comp.solvedCount > 0);
  const hasCompletedLabs = (dashboard.labsSummary?.completedCount ?? 0) > 0;
  const availableTestsCount = dashboard.availableTests?.length ?? 0;
  const isStartDone = hasSolvedTasks || hasCompletedLabs || availableTestsCount === 0;

  if (isBindingDone && isTelegramDone && isStartDone) {
    return null;
  }

  const bindingDescription = isBindingDone
    ? "Учётная запись подтверждена и привязана к группе."
    : normalizedBinding === "PENDING_BINDING_VERIFICATION"
      ? "Ожидается подтверждение преподавателем — статус доступен в профиле."
      : "Проверьте статус привязки учётной записи к учебной группе.";

  const telegramDescription =
    telegramState === "loading"
      ? "Проверяем подключение Telegram-бота..."
      : telegramState === "error"
        ? "Не удалось проверить статус. Откройте настройки уведомлений."
        : isTelegramDone
          ? "Telegram-бот подключён — уведомления приходят в мессенджер."
          : preferences?.telegramConfigured === false
            ? "Telegram-бот пока не настроен администратором."
            : "Подключите бота, чтобы получать уведомления о тестах, ЛР и CTF.";

  const startDescription = isStartDone
    ? hasSolvedTasks
      ? "Есть первые решённые задачи — продолжайте в том же духе!"
      : "Обязательных непройденных тестов сейчас нет."
    : `Доступно тестов: ${availableTestsCount}. Начните с входного теста.`;

  const steps = [
    {
      id: "binding",
      title: "Привязка к группе",
      description: bindingDescription,
      done: isBindingDone,
      ctaLabel: isBindingDone ? "Профиль" : "Открыть профиль",
      to: "/participant/profile",
    },
    {
      id: "telegram",
      title: "Telegram-бот",
      description: telegramDescription,
      done: isTelegramDone,
      ctaLabel: isTelegramDone ? "Настройки" : "Подключить",
      to: "/participant/notifications?tab=settings",
    },
    {
      id: "start",
      title: "Входной тест / старт",
      description: startDescription,
      done: isStartDone,
      ctaLabel: isStartDone ? "К тестам" : "Перейти к тесту",
      to: "/participant/test",
    },
  ];

  const completedCount = steps.filter((step) => step.done).length;
  const progressPercent = Math.round((completedCount / steps.length) * 100);

  const handleDismiss = () => {
    writeDismissed(userId);
    setDismissed(true);
  };

  return (
    <Card className="border-primary/25 bg-surface">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-base font-semibold text-foreground">
                Быстрый старт студента
              </h2>
              <Badge tone="info">
                {completedCount} из {steps.length}
              </Badge>
            </div>
            <p className="m-0 text-sm text-muted-foreground">
              Выполните три шага, чтобы настроить профиль и начать обучение на платформе.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-sm px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Скрыть</span>
          </button>
        </div>

        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Прогресс настройки аккаунта"
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {steps.map((step, index) => (
            <div
              key={step.id}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-sm border p-3.5 transition-colors",
                step.done
                  ? "border-success/30 bg-success/[0.06]"
                  : "border-border bg-muted/60",
              )}
            >
              <div className="space-y-1.5">
                <div className="flex items-start gap-2">
                  {step.done ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Шаг {index + 1}
                    </div>
                    <div className="text-sm font-semibold text-foreground">{step.title}</div>
                  </div>
                </div>
                <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                  {step.description}
                </p>
              </div>
              <Link
                to={step.to}
                className={cn(
                  "inline-flex items-center gap-1 self-start text-xs font-semibold transition-colors hover:underline",
                  step.done ? "text-success" : "text-primary",
                )}
              >
                <span>{step.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
};
