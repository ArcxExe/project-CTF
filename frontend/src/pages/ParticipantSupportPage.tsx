import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  Bot,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { supportApi } from "@/shared/api/services/support";
import { cn } from "@/shared/lib/cn";
import type { SupportChatMessage, SupportChatState } from "@/shared/types/support";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const STARTER_PROMPTS = [
  "Какие у меня сейчас баллы и оценка?",
  "Какие учебные материалы доступны по курсу?",
  "Сколько баллов нужно до следующей оценки?",
  "Подскажи идею для CTF-задания",
];

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createOptimisticId(): string {
  return `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Student AI support chat page with Markdown assistant rendering, starter prompts,
 * daily quota tracking, and confirmation modal for clearing visible chat history.
 */
export const ParticipantSupportPage = () => {
  const { push } = useToastStore();
  const [chatState, setChatState] = useState<SupportChatState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadChat = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await supportApi.getChatState();
      setChatState(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить чат поддержки";
      setLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    const el = feedEndRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatState?.messages.length, isSending]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  }, [draft]);

  const sendText = async (rawText: string, fromTextarea: boolean) => {
    if (!chatState || !chatState.enabled || !chatState.configured) return;
    if (isSending || chatState.remainingToday <= 0) return;

    const trimmed = rawText.trim();
    if (!trimmed) return;
    if (trimmed.length > chatState.maxMessageLength) {
      push({
        title: `Сообщение не должно превышать ${chatState.maxMessageLength} символов`,
        variant: "error",
      });
      return;
    }

    const optimisticId = createOptimisticId();
    const optimisticMessage: SupportChatMessage = {
      id: optimisticId,
      role: "USER",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    if (fromTextarea) {
      setDraft("");
    }
    setIsSending(true);
    setChatState((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, optimisticMessage],
          }
        : prev,
    );

    try {
      const response = await supportApi.sendMessage(trimmed);
      setChatState((prev) => {
        if (!prev) return prev;
        const withoutOptimistic = prev.messages.filter((msg) => msg.id !== optimisticId);
        return {
          ...prev,
          messages: [...withoutOptimistic, response.userMessage, response.assistantMessage],
          remainingToday: response.remainingToday,
          dailyLimit: response.dailyLimit,
        };
      });
    } catch (error) {
      setChatState((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter((msg) => msg.id !== optimisticId),
            }
          : prev,
      );
      if (fromTextarea) {
        setDraft((currentDraft) => (currentDraft === "" ? rawText : currentDraft));
      }
      push({
        title:
          error instanceof Error ? error.message : "Не удалось отправить сообщение в поддержку",
        variant: "error",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendText(draft, true);
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendText(draft, true);
    }
  };

  const handleConfirmClear = async () => {
    setIsClearing(true);
    try {
      await supportApi.clearChat();
      setChatState((prev) => (prev ? { ...prev, messages: [] } : prev));
      setIsClearModalOpen(false);
      push({ title: "История чата очищена", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось очистить историю чата",
        variant: "error",
      });
    } finally {
      setIsClearing(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загрузка чата поддержки..." />;
  }

  if (!chatState) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Поддержка"
          subtitle="ИИ-помощник по курсу, баллам, материалам и CTF-заданиям"
        />
        <Card className="space-y-3">
          <div className="text-sm text-danger">
            {loadError ?? "Не удалось загрузить чат поддержки"}
          </div>
          <Button type="button" variant="secondary" onClick={() => void loadChat()}>
            Повторить загрузку
          </Button>
        </Card>
      </div>
    );
  }

  if (!chatState.enabled || !chatState.configured) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Поддержка"
          subtitle="ИИ-помощник по курсу, баллам, материалам и CTF-заданиям"
        />
        <Card className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-amber-500/30 bg-amber-500/[0.12] text-warning">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">
                {!chatState.enabled
                  ? "ИИ-поддержка сейчас отключена"
                  : "ИИ-поддержка ещё не настроена"}
              </div>
              <p className="text-sm text-muted-foreground">
                {!chatState.enabled
                  ? "Чат поддержки временно отключён. Если вам нужна помощь по курсу, обратитесь к преподавателю или администратору курса."
                  : "ИИ-помощник сейчас недоступен, так как сервис ещё не настроен. Обратитесь к преподавателю или администратору курса."}
              </p>
            </div>
          </div>
          <Link
            to="/participant/messages"
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Написать преподавателю →
          </Link>
        </Card>
      </div>
    );
  }

  const isLimitReached = chatState.remainingToday <= 0;
  const isOverLimit = draft.length > chatState.maxMessageLength;
  const canSend =
    !isSending && !isLimitReached && draft.trim().length > 0 && !isOverLimit;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Поддержка"
        subtitle="ИИ-помощник по курсу, баллам, материалам и CTF-заданиям"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isLimitReached ? "warning" : "info"}>
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Осталось сегодня: {chatState.remainingToday} из {chatState.dailyLimit}
              </span>
            </Badge>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={chatState.messages.length === 0 || isSending || isClearing}
              onClick={() => setIsClearModalOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Очистить чат</span>
            </Button>
          </div>
        }
      />

      <Card className="flex min-h-[520px] flex-col p-0 sm:p-0">
        <div
          aria-live="polite"
          className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 max-h-[62vh]"
        >
          {chatState.messages.length === 0 && !isSending ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-5 py-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-blue-500/25 bg-blue-500/[0.1] text-primary">
                <Bot className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="max-w-lg space-y-1.5">
                <h2 className="text-base font-semibold text-foreground">
                  Чем помочь по курсу?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Задайте вопрос о вашей успеваемости, шкале оценок, доступных материалах или
                  попросите подсказку по открытым CTF-заданиям.
                </p>
              </div>
              <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isLimitReached || isSending}
                    onClick={() => void sendText(prompt, false)}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-muted/60 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-55 sm:text-sm"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {chatState.messages.map((message) => {
                const isUser = message.role === "USER";
                const timeLabel = formatTime(message.createdAt);
                return (
                  <div
                    key={message.id}
                    className={cn("flex w-full", isUser ? "justify-end" : "justify-start")}
                  >
                    <div
                      className={cn(
                        "min-w-0 max-w-[90%] rounded-md border px-3.5 py-2.5 sm:max-w-[78%]",
                        isUser
                          ? "border-primary/30 bg-primary text-primary-foreground"
                          : "border-border bg-muted/50 text-foreground",
                      )}
                    >
                      <div
                        className={cn(
                          "mb-1 flex items-center gap-1.5 text-[11px] font-medium",
                          isUser ? "text-primary-foreground/80" : "text-muted-foreground",
                        )}
                      >
                        {isUser ? (
                          <User className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Bot className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                        )}
                        <span>{isUser ? "Вы" : "ИИ-помощник"}</span>
                        {timeLabel && <span>· {timeLabel}</span>}
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {message.content}
                        </p>
                      ) : (
                        <MarkdownContent content={message.content} compact />
                      )}
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
                    <Bot className="h-4 w-4 animate-pulse text-primary" aria-hidden="true" />
                    <span>Бот печатает…</span>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={feedEndRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-2.5 border-t border-border bg-surface p-3 sm:p-4"
        >
          {isLimitReached && (
            <div className="rounded-sm border border-amber-500/30 bg-amber-500/[0.1] px-3 py-2 text-xs text-warning">
              Дневной лимит сообщений исчерпан. Вы сможете продолжить диалог завтра.
            </div>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <textarea
                ref={textareaRef}
                aria-label="Сообщение в поддержку"
                rows={2}
                maxLength={chatState.maxMessageLength}
                disabled={isSending || isLimitReached}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder={
                  isLimitReached
                    ? "Дневной лимит сообщений исчерпан"
                    : "Задайте вопрос по курсу, баллам или заданиям… (Enter — отправить, Shift+Enter — новая строка)"
                }
                className="block w-full resize-none rounded-sm border border-border bg-bg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <Button
              type="submit"
              disabled={!canSend}
              className="shrink-0 sm:self-end"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{isSending ? "Отправка..." : "Отправить"}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Enter — отправить, Shift+Enter — перенос строки</span>
            <span className={cn(isOverLimit && "font-medium text-danger")}>
              {draft.length} / {chatState.maxMessageLength}
            </span>
          </div>
        </form>
      </Card>

      <Modal
        open={isClearModalOpen}
        title="Очистить историю чата?"
        onClose={() => {
          if (!isClearing) {
            setIsClearModalOpen(false);
          }
        }}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Все сообщения из текущего диалога будут скрыты, а контекст беседы начнётся заново.
            Дневной лимит сообщений при этом не сбрасывается.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isClearing}
              onClick={() => setIsClearModalOpen(false)}
            >
              Отмена
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={isClearing}
              onClick={() => void handleConfirmClear()}
            >
              {isClearing ? "Очищаем..." : "Очистить"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
