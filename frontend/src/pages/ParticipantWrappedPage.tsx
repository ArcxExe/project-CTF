import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { WrappedStoryPlayer } from "@/features/wrapped/ui/WrappedStoryPlayer";
import { ApiError } from "@/shared/api/client";
import { wrappedApi, type WrappedReport } from "@/shared/api/services/wrapped";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";

export const ParticipantWrappedPage = () => {
  const navigate = useNavigate();
  const mountedRef = useRef(true);

  const [report, setReport] = useState<WrappedReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isSendingTelegram, setIsSendingTelegram] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [telegramStatusMessage, setTelegramStatusMessage] = useState<string | null>(null);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramErrorNeedsLink, setTelegramErrorNeedsLink] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isCoolingDown = cooldownSeconds > 0;

  useEffect(() => {
    if (!isCoolingDown) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isCoolingDown]);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setIsUnavailable(false);
    setErrorMessage(null);
    try {
      const data = await wrappedApi.getMyWrapped();
      if (mountedRef.current) {
        setReport(data);
      }
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 403) {
        setIsUnavailable(true);
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : "Не удалось загрузить итоги семестра.",
        );
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleSendTelegram = useCallback(async () => {
    if (isSendingTelegram || cooldownSeconds > 0) {
      return;
    }
    setIsSendingTelegram(true);
    setTelegramStatusMessage(null);
    setTelegramError(null);
    setTelegramErrorNeedsLink(false);

    try {
      const response = await wrappedApi.sendTelegram();
      if (!mountedRef.current) {
        return;
      }
      if (response.retryAfterSeconds > 0) {
        setCooldownSeconds(Math.ceil(response.retryAfterSeconds));
      }
      if (response.queued) {
        setTelegramStatusMessage(
          response.message || "Сводка поставлена в очередь отправки в Telegram.",
        );
      } else {
        const waitSec = Math.max(1, Math.ceil(response.retryAfterSeconds || 60));
        setCooldownSeconds(waitSec);
        setTelegramError(
          response.message || `Повторить отправку можно через ${waitSec} с.`,
        );
      }
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 400) {
        setTelegramError(
          error.message || "Сначала привяжите Telegram в настройках уведомлений.",
        );
        setTelegramErrorNeedsLink(true);
      } else if (error instanceof ApiError && error.status === 429) {
        const waitSec = Math.max(1, Math.ceil(error.retryAfterSeconds ?? 60));
        setCooldownSeconds(waitSec);
        setTelegramError(`Слишком частая отправка. Повторите через ${waitSec} с.`);
      } else {
        setTelegramError(
          error instanceof Error ? error.message : "Не удалось отправить итоги в Telegram.",
        );
      }
    } finally {
      if (mountedRef.current) {
        setIsSendingTelegram(false);
      }
    }
  }, [cooldownSeconds, isSendingTelegram]);

  if (isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-4xl items-center justify-center py-10">
        <Loader label="Собираем твои итоги семестра..." />
      </div>
    );
  }

  if (isUnavailable) {
    return (
      <div className="mx-auto w-full max-w-xl py-8">
        <Card className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-hover text-primary">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-foreground">
              Итоги семестра пока недоступны
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Преподаватель ещё не открыл CTF Wrapped для вашей группы или потока. Загляните
              чуть позже!
            </p>
          </div>
          <div className="flex justify-center">
            <Link
              to="/participant/dashboard"
              className="inline-flex min-h-[40px] items-center justify-center rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              На главную
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (errorMessage || !report) {
    return (
      <div className="mx-auto w-full max-w-xl py-8">
        <Card className="space-y-4 text-center">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-foreground">Не удалось открыть Wrapped</h1>
            <p className="text-sm text-muted-foreground">
              {errorMessage || "Попробуйте обновить страницу."}
            </p>
          </div>
          <div className="flex justify-center gap-2">
            <Button type="button" onClick={() => void loadReport()}>
              Повторить
            </Button>
            <Link
              to="/participant/dashboard"
              className="inline-flex min-h-[40px] items-center justify-center rounded-sm border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover"
            >
              На главную
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="py-2 sm:py-4">
      <WrappedStoryPlayer
        report={report}
        onClose={() => navigate("/participant/dashboard")}
        onSendTelegram={handleSendTelegram}
        isSendingTelegram={isSendingTelegram}
        telegramCooldownSeconds={cooldownSeconds}
        telegramStatusMessage={telegramStatusMessage}
        telegramError={telegramError}
        telegramErrorNeedsLink={telegramErrorNeedsLink}
      />
    </div>
  );
};
