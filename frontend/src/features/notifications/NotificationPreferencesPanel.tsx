import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Send } from "lucide-react";
import { errorText, request } from "@/features/messaging/model";
import { parseTelegramBotUsername } from "@/features/messaging/Settings";
import {
  notificationsApi,
  type NotificationCategoryPrefs,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
} from "@/shared/api/services/notifications";
import { Button } from "@/shared/ui/Button/Button";

interface CategoryRow {
  key: keyof NotificationCategoryPrefs;
  label: string;
  description: string;
}

const CATEGORY_ROWS: CategoryRow[] = [
  { key: "tests", label: "Тесты", description: "Открытие теста, проверка, доп. попытки" },
  { key: "ctf", label: "CTF и напоминания", description: "Анонс, −1 ч до старта, открытие, −1 ч до конца" },
  { key: "labs", label: "Лабораторные работы", description: "Баллы, зачёт и допуск по ЛР" },
  { key: "kt", label: "Контрольные точки (КТ)", description: "Изменение баллов КТ1–КТ4" },
  { key: "ctfScore", label: "Баллы CTF", description: "Корректировки и бонусы баллов CTF" },
  { key: "exam", label: "Экзамен", description: "Выставление и изменение оценки за экзамен" },
  { key: "materials", label: "Материалы курса", description: "Публикация новых лекций и файлов" },
  { key: "schedule", label: "Расписание занятий", description: "Назначение и изменение лекций и практик" },
  { key: "chat", label: "Чат с преподавателем", description: "Ответы и рассылки преподавателя" },
];

export const PREFERENCES_CHANGED_EVENT = "notifications:preferences-changed";

interface NotificationPreferencesPanelProps {
  compact?: boolean;
}

export function NotificationPreferencesPanel({
  compact = false,
}: NotificationPreferencesPanelProps) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [chatNumber, setChatNumber] = useState("");
  const [expired, setExpired] = useState(false);
  const mountedRef = useRef(true);

  const loadPreferences = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const data = await notificationsApi.getPreferences();
      if (mountedRef.current) {
        setPrefs(data);
      }
      window.dispatchEvent(new CustomEvent(PREFERENCES_CHANGED_EVENT, { detail: data }));
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Не удалось загрузить настройки");
      }
    } finally {
      if (mountedRef.current && showSpinner) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadPreferences(true);
    return () => {
      mountedRef.current = false;
    };
  }, [loadPreferences]);

  useEffect(() => {
    if (!linkUrl) return;
    const timer = window.setTimeout(() => setExpired(true), 5 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [linkUrl]);

  const applyPatch = async (patch: NotificationPreferencesPatch) => {
    if (!prefs || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await notificationsApi.updatePreferences(patch);
      if (mountedRef.current) {
        setPrefs(updated);
      }
      window.dispatchEvent(new CustomEvent(PREFERENCES_CHANGED_EVENT, { detail: updated }));
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Не удалось сохранить настройки");
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const runTelegramAction = async (action: () => Promise<void>, refreshAfter = true) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await action();
      if (refreshAfter) {
        await loadPreferences(false);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(errorText(err));
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  if (loading && !prefs) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Загружаем настройки…</span>
      </div>
    );
  }

  if (!prefs) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error ?? "Настройки уведомлений недоступны"}
      </p>
    );
  }

  const tgAvailable = prefs.telegramLinked;
  const botName = linkUrl ? parseTelegramBotUsername(linkUrl) : null;
  const canConfirm =
    !saving && /^[1-9]\d{0,15}$/.test(chatNumber) && Number.isSafeInteger(Number(chatNumber));

  return (
    <div className="space-y-4">
      <div className="rounded-sm border border-border bg-muted/30 p-3.5 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-muted text-primary">
              <Send className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-foreground">Telegram-бот</div>
              {!prefs.telegramConfigured && (
                <p className="text-muted-foreground">
                  Уведомления в Telegram пока не подключены администратором.
                </p>
              )}
              {prefs.telegramConfigured && !prefs.telegramLinked && (
                <p className="text-muted-foreground">
                  Подключите Telegram, чтобы получать оценки, результаты тестов, напоминания о CTF и
                  ответы преподавателя.
                </p>
              )}
              {prefs.telegramLinked && (
                <p className="text-muted-foreground">
                  Личный чат привязан. Чтобы ответить преподавателю, используйте «Ответить» на его
                  сообщении в Telegram.
                </p>
              )}
            </div>
          </div>

          {prefs.telegramLinked && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={() =>
                void runTelegramAction(async () => {
                  await request("/telegram", undefined, "DELETE");
                  if (!mountedRef.current) return;
                  setLinkUrl("");
                  setExpired(false);
                  setChatNumber("");
                })
              }
            >
              Отвязать Telegram
            </Button>
          )}

          {prefs.telegramConfigured && !prefs.telegramLinked && !linkUrl && (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() =>
                void runTelegramAction(async () => {
                  const nextUrl = (await request<{ url: string }>("/telegram/link", {})).url;
                  if (!mountedRef.current) return;
                  setLinkUrl(nextUrl);
                  setExpired(false);
                  setChatNumber("");
                }, false)
              }
            >
              Подключить Telegram
            </Button>
          )}
        </div>

        {prefs.telegramConfigured && !prefs.telegramLinked && linkUrl && (
          <div className="mt-3 space-y-2.5 border-t border-border pt-3">
            {!expired ? (
              botName ? (
                <div className="space-y-2.5">
                  <ol className="list-decimal space-y-1 pl-5 text-foreground">
                    <li>Откройте бота по ссылке ниже и нажмите «Старт» в Telegram.</li>
                    <li>
                      Бот пришлёт номер вашего чата. Скопируйте цифры и вставьте сюда в течение 5
                      минут.
                    </li>
                  </ol>
                  <a
                    className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
                    href={linkUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Открыть @{botName}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="ui-field min-w-[200px] flex-1">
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
                      size="sm"
                      disabled={!canConfirm}
                      onClick={() =>
                        void runTelegramAction(async () => {
                          await request("/telegram/confirm", { chatId: Number(chatNumber) });
                          if (!mountedRef.current) return;
                          setLinkUrl("");
                          setExpired(false);
                          setChatNumber("");
                        })
                      }
                    >
                      Подключить мой чат
                    </Button>
                  </div>
                </div>
              ) : (
                <p role="alert" className="text-danger">
                  Некорректная ссылка бота. Обратитесь к администратору.
                </p>
              )
            ) : (
              <p role="status" className="text-muted-foreground">
                Срок действия ссылки истёк. Получите новую ссылку и снова нажмите «Старт» в
                Telegram.
              </p>
            )}
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={() =>
                  void runTelegramAction(async () => {
                    const nextUrl = (await request<{ url: string }>("/telegram/link", {})).url;
                    if (!mountedRef.current) return;
                    setLinkUrl(nextUrl);
                    setExpired(false);
                    setChatNumber("");
                  }, false)
                }
              >
                Получить новую ссылку
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className={`grid gap-2.5 ${compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-sm border border-border bg-muted/40 p-3 text-xs">
          <div>
            <div className="font-semibold text-foreground">Всплывающие уведомления на сайте</div>
            <div className="mt-0.5 text-muted-foreground">
              Показывать подсказку в углу экрана при открытой вкладке
            </div>
          </div>
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-primary"
            checked={prefs.siteToastsEnabled}
            disabled={saving}
            onChange={(e) => void applyPatch({ siteToastsEnabled: e.target.checked })}
          />
        </label>

        <label
          className={`flex items-center justify-between gap-3 rounded-sm border border-border bg-muted/40 p-3 text-xs ${
            tgAvailable ? "cursor-pointer" : "opacity-60"
          }`}
        >
          <div>
            <div className="font-semibold text-foreground">Уведомления в Telegram</div>
            <div className="mt-0.5 text-muted-foreground">
              {tgAvailable
                ? "Главный переключатель отправки в бота"
                : prefs.telegramConfigured
                  ? "Подключите Telegram выше, чтобы получать сообщения"
                  : "Бот Telegram пока не настроен администратором"}
            </div>
          </div>
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-primary"
            checked={tgAvailable ? prefs.telegramEnabled : false}
            disabled={saving || !tgAvailable}
            onChange={(e) => void applyPatch({ telegramEnabled: e.target.checked })}
          />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Категория</th>
              <th className="px-2 py-2 text-center font-medium">История</th>
              <th className="px-2 py-2 text-center font-medium">Тосты</th>
              <th className="py-2 pl-2 text-center font-medium">Telegram</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {CATEGORY_ROWS.map((row) => (
              <tr key={row.key}>
                <td className="py-2.5 pr-3">
                  <div className="font-medium text-foreground">{row.label}</div>
                  <div className="text-[11px] text-muted-foreground">{row.description}</div>
                </td>
                <td className="px-2 py-2.5 text-center text-muted-foreground">Всегда</td>
                <td className="px-2 py-2.5 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${row.label}: тосты на сайте`}
                    className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                    checked={Boolean(prefs.siteToasts[row.key] ?? true)}
                    disabled={saving || !prefs.siteToastsEnabled}
                    onChange={(e) =>
                      void applyPatch({ siteToasts: { [row.key]: e.target.checked } })
                    }
                  />
                </td>
                <td className="py-2.5 pl-2 text-center">
                  <input
                    type="checkbox"
                    aria-label={`${row.label}: Telegram`}
                    className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                    checked={Boolean(prefs.telegram[row.key] ?? true)}
                    disabled={saving || !tgAvailable || !prefs.telegramEnabled}
                    onChange={(e) =>
                      void applyPatch({ telegram: { [row.key]: e.target.checked } })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={Boolean(prefs.quietHoursEnabled)}
              disabled={saving || !tgAvailable}
              onChange={(e) => void applyPatch({ quietHoursEnabled: e.target.checked })}
            />
            <span>Тихие часы в Telegram</span>
          </label>
          <div className="flex items-center gap-2 text-muted-foreground">
            <label className="inline-flex items-center gap-1">
              <span>с</span>
              <select
                aria-label="Начало тихих часов"
                className="rounded border border-border bg-surface px-1.5 py-1 text-xs text-foreground"
                value={prefs.quietHoursStart ?? 23}
                disabled={saving || !tgAvailable || !prefs.quietHoursEnabled}
                onChange={(e) => void applyPatch({ quietHoursStart: Number(e.target.value) })}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1">
              <span>до</span>
              <select
                aria-label="Окончание тихих часов"
                className="rounded border border-border bg-surface px-1.5 py-1 text-xs text-foreground"
                value={prefs.quietHoursEnd ?? 8}
                disabled={saving || !tgAvailable || !prefs.quietHoursEnabled}
                onChange={(e) => void applyPatch({ quietHoursEnd: Number(e.target.value) })}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Во время тихих часов откладываются несрочные уведомления в Telegram (старт и скорое окончание CTF доставляются сразу).
        </p>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
