import { useEffect, useRef, useState } from "react";
import { ExternalLink, Send } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { errorText, request, type Telegram } from "./model";
import { parseTelegramBotUsername } from "./Settings";

const PREF_LABELS = [
  ["enabled", "Получать уведомления в Telegram"],
  ["notifyChat", "Ответы и рассылки преподавателя (можно отвечать прямо из Telegram)"],
  ["notifyGrades", "Баллы, лабораторные, тесты и оценки за экзамен"],
  ["notifyEvents", "Новые материалы, соревнования и системные события"],
] as const;

export function StudentTelegramCard() {
  const [state, setState] = useState<Telegram>();
  const [url, setUrl] = useState("");
  const [chatNumber, setChatNumber] = useState("");
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!url) return;
    const timer = window.setTimeout(() => setExpired(true), 5 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [url]);

  async function run(action?: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action?.();
      const next = await request<Telegram>("/telegram");
      if (mountedRef.current) setState(next);
    } catch (e) {
      if (mountedRef.current) setError(errorText(e));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  useEffect(() => {
    void run();
  }, []);

  const botName = url ? parseTelegramBotUsername(url) : null;
  const canConfirm =
    !busy && /^[1-9]\d{0,15}$/.test(chatNumber) && Number.isSafeInteger(Number(chatNumber));

  return (
    <Card>
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
            <Send className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-foreground">Уведомления в Telegram</h3>
            <p className="text-xs text-muted-foreground">
              Ответы преподавателя, оценки, тесты и события курса
            </p>
          </div>
        </div>

        {!state && !error && (
          <p className="text-sm text-muted-foreground">Загружаем настройки Telegram…</p>
        )}

        {state && !state.configured && (
          <p className="text-sm text-muted-foreground">
            Уведомления в Telegram пока не подключены администратором.
          </p>
        )}

        {state?.configured && !state.linked && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Подключите Telegram, чтобы получать ответы преподавателя, оценки, результаты тестов и
              важные события. Отвечать преподавателю можно прямо в Telegram через «Ответить» на
              уведомлении.
            </p>
            {url && !expired && (
              botName ? (
                <div className="space-y-3 rounded-sm border border-border bg-muted/40 p-3.5">
                  <ol className="list-decimal space-y-1.5 pl-5 text-foreground">
                    <li>Откройте бота по ссылке ниже и нажмите «Старт» в Telegram.</li>
                    <li>
                      Бот пришлёт номер вашего чата. Скопируйте цифры и вставьте сюда в течение 5
                      минут.
                    </li>
                  </ol>
                  <a
                    className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Открыть @{botName}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <label className="ui-field block">
                    <span className="ui-field__label">Номер чата из сообщения бота</span>
                    <input
                      className="ui-input"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="Только цифры"
                      value={chatNumber}
                      onChange={(e) => setChatNumber(e.target.value.trim())}
                    />
                  </label>
                  <Button
                    type="button"
                    disabled={!canConfirm}
                    onClick={() =>
                      void run(() =>
                        request("/telegram/confirm", { chatId: Number(chatNumber) }),
                      )
                    }
                  >
                    Подключить мой чат
                  </Button>
                </div>
              ) : (
                <p role="alert" className="text-sm text-danger">
                  Некорректная ссылка бота. Обратитесь к администратору.
                </p>
              )
            )}
            {expired && (
              <p role="status" className="text-sm text-muted-foreground">
                Срок действия ссылки истёк. Получите новую ссылку и снова нажмите «Старт» в
                Telegram.
              </p>
            )}
            <div>
              <Button
                type="button"
                variant={url && !expired ? "secondary" : "primary"}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const nextUrl = (await request<{ url: string }>("/telegram/link", {})).url;
                    if (!mountedRef.current) return;
                    setUrl(nextUrl);
                    setExpired(false);
                    setChatNumber("");
                  })
                }
              >
                {url ? "Получить новую ссылку" : "Подключить Telegram"}
              </Button>
            </div>
          </div>
        )}

        {state?.linked && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Личный чат привязан. Чтобы ответить преподавателю, используйте «Ответить» на его
              сообщении в Telegram.
            </p>
            <div className="space-y-2.5">
              {PREF_LABELS.map(([key, label]) => {
                const checked = key === "enabled" ? state.enabled : (state[key] ?? true);
                return (
                  <label key={key} className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-primary"
                      checked={checked}
                      disabled={busy}
                      onChange={(e) =>
                        void run(() =>
                          request(
                            "/telegram",
                            {
                              enabled: state.enabled,
                              includeProfile: state.includeProfile,
                              includeText: state.includeText,
                              notifyChat: state.notifyChat ?? true,
                              notifyGrades: state.notifyGrades ?? true,
                              notifyEvents: state.notifyEvents ?? true,
                              [key]: e.target.checked,
                            },
                            "PUT",
                          ),
                        )
                      }
                    />
                    <span className="text-foreground">{label}</span>
                  </label>
                );
              })}
            </div>
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await request("/telegram", undefined, "DELETE");
                    if (!mountedRef.current) return;
                    setUrl("");
                    setExpired(false);
                    setChatNumber("");
                  })
                }
              >
                Отвязать Telegram
              </Button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}{" "}
            {!state && (
              <button type="button" className="underline" onClick={() => void run()}>
                Повторить
              </button>
            )}
          </p>
        )}
      </div>
    </Card>
  );
}
