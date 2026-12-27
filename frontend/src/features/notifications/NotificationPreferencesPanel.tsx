import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  notificationsApi,
  type NotificationCategoryPrefs,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
} from "@/shared/api/services/notifications";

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
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await notificationsApi.getPreferences();
        if (mountedRef.current) {
          setPrefs(data);
        }
      } catch (err) {
        if (mountedRef.current) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить настройки");
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  return (
    <div className="space-y-4">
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
                  ? "Подключите Telegram в профиле, чтобы получать сообщения"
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
                    checked={prefs.siteToasts[row.key]}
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
                    checked={prefs.telegram[row.key]}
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

      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
