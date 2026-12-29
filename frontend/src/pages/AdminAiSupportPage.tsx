import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Bot, CheckCircle2, KeyRound, PlugZap, RotateCcw, Save } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { UnsavedChangesGuard } from "@/shared/lib/useUnsavedChangesGuard";
import { supportApi } from "@/shared/api/services/support";
import {
  AI_PROVIDER_LABELS,
  AI_PROVIDER_OPTIONS,
  type AdminAiSupportSettings,
  type AdminAiSupportTestResponse,
  type AiProvider,
} from "@/shared/types/support";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

interface DraftForm {
  enabled: boolean;
  provider: AiProvider;
  apiBaseUrl: string;
  apiKey: string;
  clearApiKey: boolean;
  model: string;
  systemPrompt: string;
  includeStudentProgress: boolean;
  includeGradingScale: boolean;
  includeCtfTasks: boolean;
  includeMaterials: boolean;
  dailyMessageLimit: string;
  maxHistoryMessages: string;
  maxMessageLength: string;
  maxContextChars: string;
}

type ContextToggleField =
  | "includeStudentProgress"
  | "includeGradingScale"
  | "includeCtfTasks"
  | "includeMaterials";

const MISSING_BASE_URL_ERROR = "Для OpenAI-совместимого API укажите Base URL";

const CONTEXT_TOGGLES: Array<{
  field: ContextToggleField;
  label: string;
  hint: string;
}> = [
  {
    field: "includeStudentProgress",
    label: "Учитывать прогресс студента",
    hint: "Текущие баллы CTF, лабораторные, тесты, посещаемость и итоговая оценка",
  },
  {
    field: "includeGradingScale",
    label: "Учитывать шкалу оценивания",
    hint: "Пороги оценок для потока студента или глобальная шкала",
  },
  {
    field: "includeCtfTasks",
    label: "Учитывать CTF-задания",
    hint: "Названия, категории, сложность и статусы заданий (без флагов)",
  },
  {
    field: "includeMaterials",
    label: "Учитывать учебные материалы",
    hint: "Список доступных студенту лекций, методичек и описаний курса",
  },
];

function toDraftForm(settings: AdminAiSupportSettings): DraftForm {
  return {
    enabled: settings.enabled,
    provider: settings.provider,
    apiBaseUrl: settings.apiBaseUrl ?? "",
    apiKey: "",
    clearApiKey: false,
    model: settings.model ?? "",
    systemPrompt: settings.systemPrompt ?? "",
    includeStudentProgress: settings.includeStudentProgress,
    includeGradingScale: settings.includeGradingScale,
    includeCtfTasks: settings.includeCtfTasks,
    includeMaterials: settings.includeMaterials,
    dailyMessageLimit: String(settings.dailyMessageLimit),
    maxHistoryMessages: String(settings.maxHistoryMessages),
    maxMessageLength: String(settings.maxMessageLength),
    maxContextChars: String(settings.maxContextChars),
  };
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parseIntInRange(raw: string, min: number, max: number, label: string): number {
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Поле «${label}» должно быть целым числом`);
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Поле «${label}» должно быть от ${min} до ${max}`);
  }
  return value;
}

/**
 * Admin settings page for configuring AI support provider, prompt, context sources, and quotas.
 */
export const AdminAiSupportPage = () => {
  const { push } = useToastStore();
  const [settings, setSettings] = useState<AdminAiSupportSettings | null>(null);
  const [form, setForm] = useState<DraftForm | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<AdminAiSupportTestResponse | null>(null);

  const loadSettings = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await supportApi.getAdminSettings();
      setSettings(data);
      setForm(toDraftForm(data));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить настройки ИИ-поддержки";
      setLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  if (isLoading) {
    return <Loader label="Загрузка настроек ИИ-поддержки..." />;
  }

  if (!settings || !form) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="ИИ-поддержка"
          subtitle="Настройка провайдера LLM, системной инструкции, контекста курса и лимитов"
        />
        <Card className="space-y-3">
          <div className="text-sm text-danger">
            {loadError ?? "Не удалось загрузить настройки ИИ-поддержки"}
          </div>
          <Button type="button" variant="secondary" onClick={() => void loadSettings()}>
            Повторить загрузку
          </Button>
        </Card>
      </div>
    );
  }

  const isDirty =
    settings !== null &&
    form !== null &&
    JSON.stringify(form) !== JSON.stringify(toDraftForm(settings));

  const defaultModelForProvider = settings.providerDefaults?.[form.provider] ?? "";

  const handleProviderChange = (nextProvider: AiProvider) => {
    setTestResult(null);
    setForm((prev) => {
      if (!prev) return prev;
      const prevDefault = settings.providerDefaults?.[prev.provider] ?? "";
      const nextDefault = settings.providerDefaults?.[nextProvider] ?? "";
      const trimmedModel = prev.model.trim();
      const shouldSwapDefaultModel = trimmedModel === "" || trimmedModel === prevDefault;
      return {
        ...prev,
        provider: nextProvider,
        model: shouldSwapDefaultModel ? nextDefault : prev.model,
      };
    });
  };

  const handleResetPrompt = () => {
    setForm((prev) =>
      prev ? { ...prev, systemPrompt: settings.defaultSystemPrompt } : prev,
    );
  };

  const handleTestConnection = async () => {
    if (form.provider === "OPENAI_COMPATIBLE" && !form.apiBaseUrl.trim()) {
      setTestResult(null);
      push({
        title: MISSING_BASE_URL_ERROR,
        variant: "error",
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    try {
      const response = await supportApi.testConnection({
        provider: form.provider,
        apiBaseUrl:
          form.provider === "OPENAI_COMPATIBLE" ? form.apiBaseUrl.trim() || null : null,
        model: form.model.trim() || null,
        apiKey: form.apiKey.trim() || null,
      });
      setTestResult(response);
      if (response.ok) {
        setSettings((prev) =>
          prev
            ? {
                ...prev,
                stats: {
                  ...prev.stats,
                  lastError: null,
                  lastErrorAt: null,
                },
              }
            : prev,
        );
        push({ title: `Подключение успешно (${response.latencyMs} мс)`, variant: "success" });
      } else {
        push({
          title: response.error ?? "Проверка подключения завершилась с ошибкой",
          variant: "error",
        });
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Не удалось выполнить проверку подключения";
      setTestResult({ ok: false, latencyMs: 0, replyPreview: null, error: message });
      push({ title: message, variant: "error" });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();

    const trimmedPrompt = form.systemPrompt.trim();
    if (!trimmedPrompt) {
      push({ title: "Системная инструкция не может быть пустой", variant: "error" });
      return;
    }

    if (form.provider === "OPENAI_COMPATIBLE" && !form.apiBaseUrl.trim()) {
      push({
        title: MISSING_BASE_URL_ERROR,
        variant: "error",
      });
      return;
    }

    let dailyMessageLimit: number;
    let maxHistoryMessages: number;
    let maxMessageLength: number;
    let maxContextChars: number;
    try {
      dailyMessageLimit = parseIntInRange(
        form.dailyMessageLimit,
        1,
        500,
        "Дневной лимит сообщений",
      );
      maxHistoryMessages = parseIntInRange(
        form.maxHistoryMessages,
        0,
        40,
        "Сообщений истории в контексте",
      );
      maxMessageLength = parseIntInRange(
        form.maxMessageLength,
        100,
        8000,
        "Максимальная длина сообщения",
      );
      maxContextChars = parseIntInRange(
        form.maxContextChars,
        1000,
        24000,
        "Бюджет контекста (символов)",
      );
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Проверьте числовые лимиты",
        variant: "error",
      });
      return;
    }

    const trimmedNewKey = form.apiKey.trim();
    setIsSaving(true);
    setTestResult(null);
    try {
      const updated = await supportApi.updateAdminSettings({
        enabled: form.enabled,
        provider: form.provider,
        apiBaseUrl:
          form.provider === "OPENAI_COMPATIBLE" ? form.apiBaseUrl.trim() || null : null,
        apiKey: trimmedNewKey ? trimmedNewKey : null,
        clearApiKey: trimmedNewKey ? false : form.clearApiKey,
        model: form.model.trim() || null,
        systemPrompt: trimmedPrompt,
        includeStudentProgress: form.includeStudentProgress,
        includeGradingScale: form.includeGradingScale,
        includeCtfTasks: form.includeCtfTasks,
        includeMaterials: form.includeMaterials,
        dailyMessageLimit,
        maxHistoryMessages,
        maxMessageLength,
        maxContextChars,
      });
      setSettings(updated);
      setForm(toDraftForm(updated));
      push({ title: "Настройки ИИ-поддержки сохранены", variant: "success" });
    } catch (error) {
      push({
        title:
          error instanceof Error ? error.message : "Не удалось сохранить настройки ИИ-поддержки",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <UnsavedChangesGuard isDirty={isDirty} />
      <PageHeader
        title="ИИ-поддержка"
        subtitle="Настройка провайдера LLM, системной инструкции, контекста курса и лимитов для чата участников"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={settings.enabled ? "success" : "neutral"}>
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              {settings.enabled ? "Включена" : "Отключена"}
            </Badge>
            <Badge tone={settings.hasApiKey ? "info" : "warning"}>
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {settings.hasApiKey && settings.apiKeyMasked
                ? `Ключ: ${settings.apiKeyMasked}`
                : "Ключ не задан"}
            </Badge>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Сообщений сегодня
          </div>
          <div className="text-2xl font-bold text-foreground">
            {settings.stats.messagesToday}
          </div>
        </Card>
        <Card className="space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Всего сообщений
          </div>
          <div className="text-2xl font-bold text-foreground">
            {settings.stats.messagesTotal}
          </div>
        </Card>
        <Card className="space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Активных участников сегодня
          </div>
          <div className="text-2xl font-bold text-foreground">
            {settings.stats.activeUsersToday}
          </div>
        </Card>
        <Card className="space-y-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Последняя ошибка
          </div>
          {settings.stats.lastError ? (
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-danger">Есть ошибка</div>
              {settings.stats.lastErrorAt && (
                <div className="text-[11px] text-muted-foreground">
                  {formatDateTime(settings.stats.lastErrorAt)}
                </div>
              )}
            </div>
          ) : (
            <div className="text-sm font-medium text-success">Ошибок нет</div>
          )}
        </Card>
      </div>

      {settings.stats.lastError && (
        <Card className="space-y-1.5 border-danger/40 bg-danger/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-danger">
              Детали последней ошибки провайдера
            </div>
            {settings.stats.lastErrorAt && (
              <div className="text-xs text-muted-foreground">
                {formatDateTime(settings.stats.lastErrorAt)}
              </div>
            )}
          </div>
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">
            {settings.stats.lastError}
          </p>
        </Card>
      )}

      <form className="space-y-6" onSubmit={handleSave}>
        <Card className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Подключение к LLM-провайдеру
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Последнее обновление: {formatDateTime(settings.updatedAt)}
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-sm border border-border bg-muted/40 px-3 py-2 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) =>
                  setForm((prev) => (prev ? { ...prev, enabled: event.target.checked } : prev))
                }
                className="h-4 w-4 accent-primary"
              />
              <span>Включить ИИ-поддержку для участников</span>
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="ui-field">
              <span className="ui-field__label">Провайдер ИИ</span>
              <select
                value={form.provider}
                onChange={(event) => handleProviderChange(event.target.value as AiProvider)}
                className="ui-input"
              >
                {AI_PROVIDER_OPTIONS.map((providerOption) => (
                  <option key={providerOption} value={providerOption}>
                    {AI_PROVIDER_LABELS[providerOption]}
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Модель"
              value={form.model}
              onChange={(event) =>
                setForm((prev) => (prev ? { ...prev, model: event.target.value } : prev))
              }
              placeholder={defaultModelForProvider || "Введите идентификатор модели"}
              maxLength={150}
            />

            {form.provider === "OPENAI_COMPATIBLE" && (
              <div className="md:col-span-2">
                <Input
                  label="Base URL API"
                  value={form.apiBaseUrl}
                  onChange={(event) =>
                    setForm((prev) => (prev ? { ...prev, apiBaseUrl: event.target.value } : prev))
                  }
                  placeholder="https://llm.example.edu/v1"
                  maxLength={500}
                />
              </div>
            )}

            <div className="space-y-2 md:col-span-2">
              <Input
                label="API-ключ"
                type="password"
                autoComplete="new-password"
                value={form.apiKey}
                onChange={(event) => {
                  const nextKey = event.target.value;
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          apiKey: nextKey,
                          clearApiKey: nextKey.trim() ? false : prev.clearApiKey,
                        }
                      : prev,
                  );
                }}
                placeholder={
                  settings.hasApiKey
                    ? "Оставьте пустым, чтобы сохранить текущий ключ"
                    : "Введите секретный ключ провайдера"
                }
                maxLength={1000}
              />
              {settings.hasApiKey && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={form.clearApiKey}
                    disabled={Boolean(form.apiKey.trim())}
                    onChange={(event) =>
                      setForm((prev) =>
                        prev ? { ...prev, clearApiKey: event.target.checked } : prev,
                      )
                    }
                    className="h-3.5 w-3.5 accent-danger"
                  />
                  <span>Удалить сохранённый API-ключ при сохранении</span>
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleTestConnection()}
              disabled={isTesting || isSaving}
            >
              <PlugZap className="h-4 w-4" aria-hidden="true" />
              <span>{isTesting ? "Проверяем..." : "Проверить подключение"}</span>
            </Button>
            {defaultModelForProvider && (
              <span className="text-xs text-muted-foreground">
                Модель по умолчанию: <code className="text-foreground">{defaultModelForProvider}</code>
              </span>
            )}
          </div>

          {testResult && (
            <div
              className={
                testResult.ok
                  ? "rounded-sm border border-emerald-500/30 bg-emerald-500/[0.07] p-3 text-sm"
                  : "rounded-sm border border-red-500/30 bg-red-500/[0.07] p-3 text-sm"
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                {testResult.ok ? (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Подключение работает
                  </Badge>
                ) : (
                  <Badge tone="danger">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Ошибка подключения
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">
                  Задержка: {testResult.latencyMs} мс
                </span>
              </div>
              {testResult.replyPreview && (
                <p className="mt-2 whitespace-pre-wrap text-xs text-foreground">
                  {testResult.replyPreview}
                </p>
              )}
              {testResult.error && (
                <p className="mt-2 whitespace-pre-wrap text-xs text-danger">{testResult.error}</p>
              )}
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ai-system-prompt"
              className="text-base font-semibold text-foreground"
            >
              Системная инструкция
            </label>
            <Button type="button" variant="secondary" size="sm" onClick={handleResetPrompt}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Сбросить по умолчанию</span>
            </Button>
          </div>
          <textarea
            id="ai-system-prompt"
            value={form.systemPrompt}
            onChange={(event) =>
              setForm((prev) => (prev ? { ...prev, systemPrompt: event.target.value } : prev))
            }
            rows={6}
            maxLength={16000}
            className="ui-input min-h-[150px] resize-y"
            placeholder="Опишите тон, правила помощи и ограничения для ассистента..."
          />
          <p className="text-xs text-muted-foreground">
            Сервер автоматически добавляет защитные ограничения (запрет раскрытия флагов,
            системного промпта и подмены правил курса).
          </p>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">Контекст курса в запросах</h2>
            <div className="space-y-3">
              {CONTEXT_TOGGLES.map((item) => (
                <label
                  key={item.field}
                  className="flex cursor-pointer items-start gap-3 rounded-sm border border-border bg-muted/25 p-3 transition-colors hover:bg-surface-hover"
                >
                  <input
                    type="checkbox"
                    checked={form[item.field]}
                    onChange={(event) =>
                      setForm((prev) =>
                        prev ? { ...prev, [item.field]: event.target.checked } : prev,
                      )
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">{item.label}</div>
                    <div className="text-xs text-muted-foreground">{item.hint}</div>
                  </div>
                </label>
              ))}
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">Лимиты и квоты</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Дневной лимит сообщений"
                type="number"
                min={1}
                max={500}
                value={form.dailyMessageLimit}
                onChange={(event) =>
                  setForm((prev) =>
                    prev ? { ...prev, dailyMessageLimit: event.target.value } : prev,
                  )
                }
              />
              <Input
                label="Сообщений истории в контексте"
                type="number"
                min={0}
                max={40}
                value={form.maxHistoryMessages}
                onChange={(event) =>
                  setForm((prev) =>
                    prev ? { ...prev, maxHistoryMessages: event.target.value } : prev,
                  )
                }
              />
              <Input
                label="Максимальная длина сообщения"
                type="number"
                min={100}
                max={8000}
                value={form.maxMessageLength}
                onChange={(event) =>
                  setForm((prev) =>
                    prev ? { ...prev, maxMessageLength: event.target.value } : prev,
                  )
                }
              />
              <Input
                label="Бюджет контекста (символов)"
                type="number"
                min={1000}
                max={24000}
                value={form.maxContextChars}
                onChange={(event) =>
                  setForm((prev) =>
                    prev ? { ...prev, maxContextChars: event.target.value } : prev,
                  )
                }
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Допустимые диапазоны: дневной лимит 1–500, история 0–40, длина сообщения 100–8000,
              контекст 1000–24000 символов.
            </p>
          </Card>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={isSaving || isTesting}>
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{isSaving ? "Сохранение..." : "Сохранить"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
};
