import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Send,
  Settings,
  Unlink,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { errorText, request, type Telegram } from "@/features/messaging/model";
import {
  notificationsApi,
  type NotificationCategoryPrefs,
} from "@/shared/api/services/notifications";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";

interface LinkResponse {
  url: string;
  expiresAt?: string | null;
}

const TOTAL_TG_CATEGORIES = 8;

function countEnabledCategories(prefs: NotificationCategoryPrefs): number {
  return [
    prefs.tests,
    prefs.ctf,
    prefs.labs,
    prefs.kt,
    prefs.ctfScore,
    prefs.exam,
    prefs.materials,
    prefs.chat,
  ].filter(Boolean).length;
}

function formatCountdown(expiresAt: string | null | undefined, nowMs: number): string | null {
  if (!expiresAt) return null;
  const target = Date.parse(expiresAt);
  if (Number.isNaN(target)) return null;
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return "истекло";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function StudentTelegramCard() {
  const { push } = useToastStore();
  const [state, setState] = useState<Telegram | null>(null);
  const [enabledCategories, setEnabledCategories] = useState<number | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [chatIdInput, setChatIdInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isUnlinkOpen, setIsUnlinkOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await request<Telegram>("/telegram");
      if (!mountedRef.current) return;
      setState(data);
      setExpiresAt(data.expiresAt ?? null);
      if (data.linked) {
        setLinkUrl(null);
        setChatIdInput("");
        setConfirmError(null);
        try {
          const prefs = await notificationsApi.getPreferences();
          if (mountedRef.current) {
            setEnabledCategories(countEnabledCategories(prefs.telegram));
          }
        } catch {
          if (mountedRef.current) {
            setEnabledCategories(null);
          }
        }
      } else {
        setEnabledCategories(null);
      }
    } catch (e) {
      if (mountedRef.current) {
        setError(errorText(e));
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const effectiveExpiresAt = expiresAt ?? state?.expiresAt ?? null;
  const countdown = useMemo(
    () => formatCountdown(effectiveExpiresAt, nowMs),
    [effectiveExpiresAt, nowMs],
  );
  const isPending = Boolean(
    state &&
      state.configured &&
      !state.linked &&
      (linkUrl || state.pendingConfirmation || effectiveExpiresAt),
  );

  useEffect(() => {
    if (!isPending || !effectiveExpiresAt || countdown === "истекло") return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPending, effectiveExpiresAt, countdown]);

  const handleStartLink = async () => {
    setBusy(true);
    setConfirmError(null);
    setError(null);
    try {
      const res = await request<LinkResponse>("/telegram/link", {});
      if (!mountedRef.current) return;
      setLinkUrl(res.url);
      setExpiresAt(res.expiresAt ?? null);
      setNowMs(Date.now());
      setState((prev) =>
        prev
          ? {
              ...prev,
              linked: false,
              pendingConfirmation: false,
              expiresAt: res.expiresAt ?? prev.expiresAt,
              remainingConfirmAttempts: 5,
            }
          : prev,
      );
      push({ title: "Ссылка для подключения Telegram создана", variant: "success" });
    } catch (e) {
      if (mountedRef.current) {
        setError(errorText(e));
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleConfirm = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = chatIdInput.trim();
    const numericId = Number(cleaned);
    if (!cleaned || !Number.isInteger(numericId) || numericId <= 0) {
      setConfirmError("Введите корректный числовой код из сообщения бота.");
      return;
    }

    setBusy(true);
    setConfirmError(null);
    try {
      await request("/telegram/confirm", { chatId: numericId });
      if (!mountedRef.current) return;
      setLinkUrl(null);
      setExpiresAt(null);
      setChatIdInput("");
      push({ title: "Telegram успешно подключён", variant: "success" });
      await loadState();
    } catch (e) {
      if (mountedRef.current) {
        setConfirmError(errorText(e));
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleUnlink = async () => {
    setBusy(true);
    try {
      await request("/telegram", undefined, "DELETE");
      if (!mountedRef.current) return;
      setIsUnlinkOpen(false);
      setLinkUrl(null);
      setExpiresAt(null);
      setEnabledCategories(null);
      push({ title: "Telegram отключён", variant: "success" });
      await loadState();
    } catch (e) {
      if (mountedRef.current) {
        push({ title: errorText(e), variant: "error" });
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const botUsername = state?.botUsername?.replace(/^@/, "") || null;
  const botUrl = linkUrl ?? (botUsername ? `https://t.me/${botUsername}` : null);

  return (
    <Card>
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <Send className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Уведомления в Telegram
              </h3>
              <p className="text-xs text-muted-foreground">
                Получайте сообщения о новых тестах, оценках и ответах преподавателя
              </p>
            </div>
          </div>

          {!loading && state?.linked && !state.deliveryError && (
            <Badge tone="success">
              <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
              Подключён
            </Badge>
          )}
          {!loading && state?.linked && state.deliveryError && (
            <Badge tone="danger">
              <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
              {state.deliveryError === "blocked" ? "Бот заблокирован" : "Чат недоступен"}
            </Badge>
          )}
          {!loading && state && !state.configured && (
            <Badge tone="neutral">Не настроен</Badge>
          )}
          {!loading && isPending && <Badge tone="warning">Ожидает подтверждения</Badge>}
        </div>

        {loading && (
          <p className="text-sm text-muted-foreground">Проверяем статус подключения…</p>
        )}

        {!loading && error && !state && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </span>
            <Button type="button" size="sm" variant="secondary" onClick={() => void loadState()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Повторить
            </Button>
          </div>
        )}

        {!loading && state && !state.configured && (
          <p className="text-sm text-muted-foreground">
            Интеграция с Telegram-ботом сейчас не настроена администратором платформы.
          </p>
        )}

        {!loading && state && state.configured && !state.linked && !isPending && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-sm text-muted-foreground">
              Аккаунт Telegram ещё не привязан.
              {error ? ` ${error}` : ""}
            </p>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handleStartLink()}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Подключить Telegram
            </Button>
          </div>
        )}

        {!loading && isPending && (
          <div className="space-y-3 rounded-sm border border-border bg-muted/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                Откройте бота{" "}
                {botUrl ? (
                  <a
                    href={botUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    {botUsername ? `@${botUsername}` : "в Telegram"}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="font-semibold text-foreground">
                    {botUsername ? `@${botUsername}` : "платформы"}
                  </span>
                )}
                , нажмите «Start» и введите полученный код ниже.
              </div>
              {countdown && (
                <span className="shrink-0 rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-xs font-medium text-foreground tabular-nums">
                  {countdown === "истекло" ? "Ссылка истекла" : `Осталось ${countdown}`}
                </span>
              )}
            </div>

            {typeof state?.remainingConfirmAttempts === "number" &&
              state.remainingConfirmAttempts < 5 && (
                <p className="text-xs font-medium text-warning">
                  Осталось попыток подтверждения: {state.remainingConfirmAttempts} из 5
                </p>
              )}

            <form className="flex flex-col gap-2.5 sm:flex-row sm:items-end" onSubmit={handleConfirm}>
              <div className="min-w-0 flex-1">
                <Input
                  label="Код из бота (Chat ID)"
                  inputMode="numeric"
                  placeholder="Например, 123456789"
                  value={chatIdInput}
                  onChange={(e) => setChatIdInput(e.target.value)}
                  disabled={busy}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button type="submit" size="sm" disabled={busy || !chatIdInput.trim()}>
                  Подтвердить
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleStartLink()}
                >
                  Новая ссылка
                </Button>
              </div>
            </form>

            {confirmError && (
              <p role="alert" className="text-xs font-medium text-danger">
                {confirmError}
              </p>
            )}
          </div>
        )}

        {!loading && state && state.linked && (
          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 text-sm text-muted-foreground">
              {enabledCategories !== null ? (
                <p className="tabular-nums">
                  Активных категорий уведомлений:{" "}
                  <strong className="text-foreground">
                    {enabledCategories} из {TOTAL_TG_CATEGORIES}
                  </strong>
                </p>
              ) : (
                <p>Telegram привязан к вашему аккаунту.</p>
              )}
              {state.deliveryError && (
                <p className="text-xs font-medium text-danger">
                  {state.deliveryError === "blocked"
                    ? "Доставка остановлена: бот заблокирован в Telegram. Разблокируйте бота и нажмите «Отключить», затем подключите заново."
                    : "Доставка остановлена: чат недоступен. Переподключите Telegram."}
                </p>
              )}
              {!state.enabled && !state.deliveryError && (
                <p className="text-xs font-medium text-warning">
                  Отправка уведомлений в Telegram сейчас приостановлена в настройках.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/participant/notifications?tab=settings"
                className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Settings className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Настроить категории</span>
              </Link>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-danger"
                disabled={busy}
                onClick={() => setIsUnlinkOpen(true)}
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Отключить</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={isUnlinkOpen}
        title="Отключить Telegram?"
        description="Вы перестанете получать уведомления о тестах, оценках и сообщениях преподавателя в Telegram. При необходимости его можно будет подключить снова."
        confirmLabel="Отключить"
        cancelLabel="Отмена"
        variant="danger"
        isLoading={busy}
        onConfirm={handleUnlink}
        onCancel={() => setIsUnlinkOpen(false)}
      />
    </Card>
  );
}
