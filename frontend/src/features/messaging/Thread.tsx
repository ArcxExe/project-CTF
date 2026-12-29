import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  CircleCheck,
  HelpCircle,
  Info,
  Maximize2,
  MessageSquareText,
  PanelRight,
  Paperclip,
  Pin,
  PinOff,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { stripMarkdown } from "@/shared/lib/markdown";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import { AttachmentPreviewModal } from "./AttachmentPreviewModal";
import { ChatAttachmentItem } from "./ChatAttachmentItem";
import { ClearHistory } from "./ClearHistory";
import { ExpandedComposerModal } from "./ExpandedComposerModal";
import { Avatar } from "./Inbox";
import { ThreadFilesSidebar } from "./ThreadFilesSidebar";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENT_SIZE_BYTES,
  clock,
  errorText,
  formatFileSize,
  isAllowedAttachmentFile,
  request,
  subtitle,
  uploadAttachment,
  type Attachment,
  type Contact,
  type History,
  type Message,
  type Progress,
} from "./model";
import { refreshChat, Revision } from "./updates";

function Profile({ contact: c, id }: { contact: Contact; id: string }) {
  const [data, set] = useState<Progress>();
  const [error, fail] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    fail("");
    request<Progress>("/" + id + "/progress").then(value => {
      if (live) set(value);
    }).catch(e => { if (live) fail(errorText(e)); });
    return () => { live = false; };
  }, [id, retry]);
  return <div className="msg-controls">
    <div className="msg-identity"><Avatar name={c.fullName} /><div><strong>{c.fullName}</strong><p>{subtitle(c)}</p></div></div>
    <p>Код студента · {c.studentCode}<br />Поток · {c.flowName ?? "Не указан"}</p>
    {data ? <div className="msg-grid">
      <div className="msg-stat">Лабораторные<strong>{data.accepted} / {data.maxLabs}</strong></div>
      <div className="msg-stat">Баллы CTF<strong>{data.ctf}</strong></div>
      {data.kt.map((v, i) => <div className="msg-stat" key={i}>КТ {i + 1}<strong>{v}</strong></div>)}
    </div> : error ? <p role="alert">{error} <button type="button" className="msg-link" onClick={() => setRetry(n => n + 1)}>Повторить</button></p> : "Загружаем ведомость…"}
  </div>;
}

function useReadMarker(id: string, history: History | undefined, paused: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const sent = useRef(0);
  useEffect(() => {
    const root = box.current;
    if (!root || !history || paused) return;
    sent.current = Math.max(sent.current, history.selfRead);
    const check = () => {
      if (document.hidden || !document.hasFocus() || root.closest('[aria-hidden="true"]') || document.querySelector('[role="dialog"]')) return;
      const bounds = root.getBoundingClientRect();
      const visibleBottom = Math.min(bounds.bottom, window.innerHeight);
      const nodes = root.querySelectorAll<HTMLElement>("[data-incoming]");
      let through = sent.current;
      nodes.forEach(node => {
        const rect = node.getBoundingClientRect();
        if (rect.bottom > Math.max(0, bounds.top) && rect.bottom <= visibleBottom + 1) {
          through = Math.max(through, Number(node.dataset.incoming));
        }
      });
      if (through <= sent.current) return;
      sent.current = through;
      request("/" + id + "/read", { through }).then(refreshChat).catch(() => {
        if (sent.current === through) sent.current = history.selfRead;
      });
    };
    let timer: number;
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(check, 180); };
    root.addEventListener("scroll", schedule);
    window.addEventListener("focus", schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener("scroll", schedule);
      window.removeEventListener("focus", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [history, id, paused]);
  return box;
}

interface Props {
  contact: Contact;
  teacher: boolean;
  close: () => void;
  showProfile: boolean;
  profile: (open: boolean) => void;
  paused: boolean;
  onSidebarChange?: (open: boolean) => void;
}

export function Thread({ contact: c, teacher, close, showProfile, profile, paused, onSidebarChange }: Props) {
  const [id, setId] = useState(c.conversationId);
  const [history, set] = useState<History>();
  const [error, fail] = useState("");
  const [draft, edit] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFilePreviewUrl, setSelectedFilePreviewUrl] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [expandedEditorOpen, setExpandedEditorOpen] = useState(false);
  const [showMdHint, setShowMdHint] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === "undefined" ? true : window.innerWidth >= (teacher ? 1280 : 1024),
  );
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, wait] = useState(false);
  const [paging, page] = useState(false);
  const pagingRef = useRef(false);
  const loadMore = useRef(false);
  const jumpToLatest = useRef(false);
  const [clearing, setClearing] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [divider, mark] = useState<number>();
  const [showJump, setShowJump] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const revision = useContext(Revision);
  const box = useReadMarker(
    id ?? "",
    history,
    paused || showProfile || clearing || expandedEditorOpen || Boolean(previewAttachment),
  );
  const scroll = useRef<number | "end" | "initial" | null>("initial");
  const current = useRef<History>();
  const messages = history?.messages ?? [];
  const last = messages[messages.length - 1];
  const title = teacher ? c.fullName : c.teacherName;

  useEffect(() => {
    if (id) return;
    let live = true;
    const { studentId, accountId, teacherId } = c;
    request<string>("/open", { studentId, accountId, teacherId }).then(value => {
      if (live) setId(value);
    }).catch(e => { if (live) fail(errorText(e)); });
    return () => { live = false; };
  }, [id, c.studentId, c.accountId, c.teacherId, revision]);

  useEffect(() => {
    if (!id || pagingRef.current) return;
    let live = true;
    const previous = current.current;
    if (jumpToLatest.current) {
      jumpToLatest.current = false;
      request<History>("/" + id + "/history?before=" + Number.MAX_SAFE_INTEGER).then(next => {
        if (!live) return;
        scroll.current = "end";
        current.current = next;
        set(next);
        fail("");
      }).catch(e => { if (live) fail(errorText(e)); });
      return () => { live = false; };
    }
    if (previous?.newer && !loadMore.current) {
      return;
    }
    loadMore.current = false;
    const items = previous?.messages ?? [];
    const tail = items[items.length - 1]?.id;
    request<History>("/" + id + "/history" + (tail ? "?after=" + tail : "")).then(next => {
      if (!live) return;
      // A clear can remove part or all of a page cached before this incremental request.
      const kept = next.firstId === undefined ? items : items.filter(m => next.firstId && m.id >= next.firstId);
      if (!previous || (items.length && !kept.length)) {
        scroll.current = "initial";
        mark(next.messages.find(m => m.fromTeacher !== teacher && m.id > next.selfRead)?.id);
      } else {
        const root = box.current;
        if (root && !previous.newer && root.scrollHeight - root.clientHeight - root.scrollTop < 50) scroll.current = "end";
        next.messages = kept.concat(next.messages);
        next.older = kept.length === items.length && previous.older;
      }
      current.current = next;
      set(next);
      fail("");
    }).catch(e => { if (live) fail(errorText(e)); });
    return () => { live = false; };
  }, [id, revision, teacher, box]);

  useEffect(() => {
    onSidebarChange?.(sidebarOpen);
  }, [sidebarOpen, onSidebarChange]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  function jumpToMessage(msgId: number) {
    const target = box.current?.querySelector<HTMLElement>(`#msg-${msgId}`);
    if (!target) return;
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedMsgId(null);
    window.requestAnimationFrame(() => {
      setHighlightedMsgId(msgId);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedMsgId(null);
        highlightTimerRef.current = null;
      }, 1850);
    });
    if (typeof window !== "undefined" && window.innerWidth < 900) {
      setSidebarOpen(false);
    }
  }

  useLayoutEffect(() => {
    const root = box.current;
    if (!root || !history) return;
    const mode = scroll.current;
    if (mode === "initial" && divider) {
      const line = root.querySelector(".msg-divider");
      if (line) root.scrollTop += line.getBoundingClientRect().top - root.getBoundingClientRect().top - 12;
      else root.scrollTop = root.scrollHeight;
    } else if (mode !== null) root.scrollTop = root.scrollHeight - (typeof mode === "number" ? mode : 0);
    scroll.current = null;
  }, [history, box, divider]);

  useEffect(() => {
    if (!selectedFile || !selectedFile.type.toLowerCase().startsWith("image/")) {
      setSelectedFilePreviewUrl(null);
      return;
    }
    if (typeof URL.createObjectURL !== "function") {
      setSelectedFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setSelectedFilePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  function handleTimelineScroll(e: React.UIEvent<HTMLDivElement>) {
    const root = e.currentTarget;
    setShowJump(root.scrollHeight - root.scrollTop - root.clientHeight > 120);
  }

  function handleJumpBottom() {
    const root = box.current;
    if (!root) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (typeof root.scrollTo === "function") {
      root.scrollTo({ top: root.scrollHeight, behavior: reduced ? "auto" : "smooth" });
    } else {
      root.scrollTop = root.scrollHeight;
    }
  }

  async function earlier() {
    if (!id || !history || pagingRef.current) return;
    pagingRef.current = true;
    page(true);
    try {
      const prev = await request<History>("/" + id + "/history?before=" + messages[0].id);
      const root = box.current;
      if (root) scroll.current = root.scrollHeight - root.scrollTop;
      const kept = prev.firstId === undefined ? messages : messages.filter(m => prev.firstId && m.id >= prev.firstId);
      const updated = { ...prev, messages: prev.messages.concat(kept), newer: history.newer && kept.length > 0 };
      current.current = updated;
      set(updated);
    } catch (e) { fail(errorText(e)); } finally {
      pagingRef.current = false;
      page(false);
    }
  }

  async function change(action: string, data: object): Promise<boolean> {
    if (!id || busy) return false;
    wait(true);
    fail("");
    try {
      await request("/" + id + "/" + action, data);
      if (action === "send") {
        if (current.current?.newer) {
          jumpToLatest.current = true;
          mark(undefined);
        }
        edit("");
        scroll.current = "end";
      }
      refreshChat();
      return true;
    } catch (e) {
      fail(errorText(e));
      return false;
    } finally {
      wait(false);
    }
  }
  async function runSearch(nextQuery: string) {
    setSearchQuery(nextQuery);
    if (!id || !nextQuery.trim()) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const results = await request<Message[]>(
        "/" + id + "/search?q=" + encodeURIComponent(nextQuery.trim()),
      );
      setSearchResults(results);
    } catch (e) {
      fail(errorText(e));
    } finally {
      setSearching(false);
    }
  }

  function acceptFile(file: File) {
    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      fail("Размер файла превышает 5 МБ");
      return;
    }
    if (!isAllowedAttachmentFile(file)) {
      fail("Тип файла не поддерживается. Разрешены изображения, PDF, Markdown (.md), TXT и ZIP.");
      return;
    }
    fail("");
    setSelectedFile(file);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    acceptFile(file);
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = event.clipboardData?.files;
    if (!files || files.length === 0) return;
    const imageFile = Array.from(files).find((f) => f.type.toLowerCase().startsWith("image/"));
    if (!imageFile) return;
    event.preventDefault();
    acceptFile(imageFile);
  }

  async function send(): Promise<boolean> {
    if (!(teacher || c.studentCanWrite !== false) || !id || busy) return false;
    if (selectedFile) {
      wait(true);
      fail("");
      try {
        await uploadAttachment(id, selectedFile, draft);
        setSelectedFile(null);
        edit("");
        scroll.current = "end";
        refreshChat();
        return true;
      } catch (e) {
        fail(errorText(e));
        return false;
      } finally {
        wait(false);
      }
    }
    if (draft.trim()) {
      return change("send", { body: draft.trim() });
    }
    return false;
  }

  const canSend = Boolean(history && (draft.trim() || selectedFile));

  return <section className={"msg-thread" + (sidebarOpen ? "" : " sidebar-hidden")}>
    <div className="msg-thread-body">
      <div className="msg-main">
        <header className="msg-thread-header">
          <div className="msg-peer-info">
            {teacher && <button type="button" className="msg-header-btn msg-back" title="Назад к диалогам" aria-label="Назад к диалогам" onClick={close}>
              <ArrowLeft aria-hidden="true" />
            </button>}
            <div className="msg-avatar-wrap">
              <Avatar name={title} />
              <span className="msg-status-dot" aria-hidden="true" />
            </div>
            <div className="msg-text">
              <div className="msg-peer-title-row">
                <strong>{title}</strong>
                <span className="msg-pill-tag">{teacher ? c.groupName : "Преподаватель"}</span>
              </div>
              <small>{teacher ? subtitle(c) : "Чат виден всем преподавателям"}</small>
            </div>
          </div>
          <div className="msg-header-actions">
            <button
              type="button"
              className={searchOpen ? "msg-header-btn active" : "msg-header-btn"}
              disabled={!id}
              title="Поиск по переписке"
              aria-label="Поиск по переписке"
              aria-pressed={searchOpen}
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) {
                  setSearchQuery("");
                  setSearchResults(null);
                }
              }}
            >
              <Search aria-hidden="true" />
            </button>
            {teacher && <>
              {c.waiting && last && (!last.fromTeacher || last.broadcast) && !history?.newer &&
                <button type="button" className="msg-header-btn" disabled={busy} title="Закрыть вопрос без ответа" aria-label="Закрыть вопрос без ответа" onClick={() =>
                  change("preferences", { resolveThrough: last.id })}><CircleCheck aria-hidden="true" /></button>}
              <button type="button" className={c.pinned ? "msg-header-btn active" : "msg-header-btn"} disabled={!id || busy}
                title={c.pinned ? "Открепить" : "Закрепить"} aria-label={c.pinned ? "Открепить" : "Закрепить"}
                onClick={() => change("preferences", { pinned: !c.pinned })}>
                {c.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
              </button>
              <button type="button" className="msg-header-btn" disabled={!id} title="Профиль и успеваемость" aria-label="Профиль и успеваемость" onClick={() => profile(true)}>
                <Info aria-hidden="true" />
              </button>
              <button type="button" className="msg-header-btn msg-clear" disabled={!id || busy} title="Очистить историю студента" aria-label="Очистить историю студента"
                onClick={() => setClearing(true)}><Trash2 aria-hidden="true" /></button>
            </>}
            <button
              type="button"
              className={sidebarOpen ? "msg-header-btn active" : "msg-header-btn"}
              title="Файлы и информация"
              aria-label="Файлы и информация"
              aria-pressed={sidebarOpen}
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              <PanelRight aria-hidden="true" />
            </button>
          </div>
        </header>
        {searchOpen && (
          <div className="msg-search-panel">
            <div className="flex items-center gap-2">
              <Search size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                aria-label="Поиск сообщений"
                placeholder="Поиск по сообщениям…"
                className="ui-input min-h-[34px] flex-1 px-2.5 py-1 text-xs"
                value={searchQuery}
                onChange={(e) => void runSearch(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="msg-header-btn"
                  aria-label="Очистить поиск"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchResults(null);
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            {searching && <small className="text-muted-foreground">Ищем…</small>}
            {!searching && searchResults !== null && (
              searchResults.length === 0 ? (
                <small className="text-muted-foreground">Совпадений не найдено</small>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {searchResults.map((match) => (
                    <button
                      type="button"
                      key={match.id}
                      onClick={() => jumpToMessage(match.id)}
                      className="block w-full rounded-sm border border-border bg-surface px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-surface-hover"
                    >
                      <div className="truncate text-foreground">{stripMarkdown(match.body) || match.body}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {match.fromTeacher ? (match.authorName ?? "Преподаватель") : "Студент"} · {clock(new Date(match.sentAt))}
                      </div>
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        )}
        {error && <div role="alert" className="msg-error">{error} <button type="button" onClick={refreshChat}>Обновить</button></div>}
        <div className="msg-timeline-wrap">
          <div className="msg-timeline" ref={box} aria-label="История переписки" onScroll={handleTimelineScroll}>
            {history?.older && <button type="button" className="msg-load" disabled={paging} onClick={earlier}>Загрузить предыдущие</button>}
            {!messages.length && !error && <div className="msg-empty"><MessageSquareText size={34} aria-hidden="true" />
                {history ? (teacher || c.studentCanWrite !== false ? "Напишите первое сообщение" : "Пока нет сообщений") : "Загружаем переписку…"}</div>}
            {messages.map((m, i) => {
              const own = m.fromTeacher === teacher;
              const author = m.authorId ? history?.authors?.[m.authorId] ?? m.authorName : m.authorName;
              const date = new Date(m.sentAt);
              const dateKey = date.toDateString();
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const isNewDay = !prev || new Date(prev.sentAt).toDateString() !== dateKey;
              const isNextNewDay = !next || new Date(next.sentAt).toDateString() !== dateKey;
              const prevAuthor = prev ? (prev.authorId ? history?.authors?.[prev.authorId] ?? prev.authorName : prev.authorName) : undefined;
              const nextAuthor = next ? (next.authorId ? history?.authors?.[next.authorId] ?? next.authorName : next.authorName) : undefined;
              const isGroupStart =
                isNewDay ||
                m.id === divider ||
                prev.fromTeacher !== m.fromTeacher ||
                prevAuthor !== author;
              const isGroupEnd =
                isNextNewDay ||
                next.id === divider ||
                next.fromTeacher !== m.fromTeacher ||
                nextAuthor !== author;
              const read = m.id <= (history?.peerRead ?? 0);
              const incomingLabel = teacher ? c.fullName : (author ?? c.teacherName);
              const hideDuplicateFilename = Boolean(
                m.attachments &&
                  m.attachments.length === 1 &&
                  m.body.trim() === m.attachments[0].fileName,
              );
              return <Fragment key={m.id}>
                {isNewDay &&
                  <div className="msg-day">{date.toLocaleDateString("ru", { day: "numeric", month: "long", year: "numeric" })}</div>}
                {m.id === divider && <div className="msg-divider">Новые сообщения</div>}
                <div
                  id={`msg-${m.id}`}
                  className={
                    "msg-row " +
                    (own ? "out" : "in") +
                    (isGroupStart ? " group-start" : "") +
                    (isGroupEnd ? " group-end" : "") +
                    (highlightedMsgId === m.id ? " jump-highlight" : "")
                  }
                >
                  {!own && isGroupStart && incomingLabel && (
                    <div className="msg-author-label">{incomingLabel}</div>
                  )}
                  <article className={"msg-bubble" + (own ? " mine" : "")} data-incoming={own ? undefined : m.id}>
                    {!hideDuplicateFilename && m.body.trim() ? (
                      <MarkdownContent content={m.body} compact className="msg-markdown" />
                    ) : null}
                    {m.attachments && m.attachments.length > 0 && (
                      <div className="space-y-1.5">
                        {m.attachments.map((att) => (
                          <ChatAttachmentItem
                            key={att.id}
                            attachment={att}
                            own={own}
                            onPreview={setPreviewAttachment}
                          />
                        ))}
                      </div>
                    )}
                    <footer>{m.fromTeacher && author && author + " · "}{m.broadcast && "Рассылка · "}{m.telegram && teacher && "Telegram · "}{clock(date)}
                      {own && (read ? <CheckCheck size={15} aria-label="Прочитано" /> : <Check size={15} aria-label="Отправлено" />)}
                    </footer>
                  </article>
                </div>
              </Fragment>;
            })}
            {history?.newer && <button type="button" className="msg-load" onClick={() => { loadMore.current = true; refreshChat(); }}>
              Ещё сообщения <ArrowDown size={14} aria-hidden="true" />
            </button>}
          </div>
          {showJump && <button type="button" className="msg-jump-bottom" onClick={handleJumpBottom}>
            <ArrowDown size={14} aria-hidden="true" />
            Вниз к новым
          </button>}
        </div>
        {c.studentCanWrite === false && <div role="status" className="msg-readonly">
          {teacher ? "Студенту отключена отправка сообщений. Вы можете писать." :
            "Преподаватель отключил отправку сообщений. Переписка доступна для чтения."}
        </div>}
        {(teacher || c.studentCanWrite !== false) && <div className="msg-composer">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept={ATTACHMENT_ACCEPT}
            onChange={handleFileChange}
          />
          {selectedFile && (
            <div className="msg-selected-file">
              {selectedFilePreviewUrl ? (
                <img
                  src={selectedFilePreviewUrl}
                  alt={selectedFile.name}
                  className="msg-selected-thumb"
                />
              ) : (
                <Paperclip size={14} className="shrink-0 text-primary" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 truncate text-xs font-medium">{selectedFile.name}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">({formatFileSize(selectedFile.size)})</span>
              <button
                type="button"
                aria-label="Убрать вложение"
                onClick={() => setSelectedFile(null)}
                className="msg-selected-remove"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          {showMdHint && (
            <div className="msg-md-hint" role="note">
              <span>
                <code>**жирный**</code> · <code>*курсив*</code> · <code>`код`</code> ·{" "}
                <code>```блок кода```</code> · <code>- список</code> ·{" "}
                <code>[ссылка](https://…)</code>
              </span>
              <button
                type="button"
                aria-label="Скрыть подсказку"
                onClick={() => setShowMdHint(false)}
                className="msg-md-hint-close"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="msg-composer-box">
            <div className="msg-composer-top">
              <textarea
                ref={composerRef}
                rows={1}
                aria-label="Сообщение"
                maxLength={3000}
                placeholder="Напишите сообщение… (Enter — отправить, Shift+Enter — перенос)"
                value={draft}
                readOnly={busy}
                onChange={e => edit(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia?.("(pointer: coarse)").matches) {
                    e.preventDefault();
                    if (history) void send();
                  }
                }}
              />
              <button
                type="button"
                className="msg-composer-expand"
                disabled={!history || busy}
                title="Открыть полный редактор"
                aria-label="Открыть полный редактор"
                onClick={() => setExpandedEditorOpen(true)}
              >
                <Maximize2 size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="msg-composer-bar">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="msg-tool-btn"
                  disabled={!history || busy}
                  title="Прикрепить файл (до 5 МБ)"
                  aria-label="Прикрепить файл"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={15} aria-hidden="true" />
                  <span>Файл</span>
                </button>
                <button
                  type="button"
                  className="msg-composer-tool"
                  aria-expanded={showMdHint}
                  title="Подсказка по Markdown"
                  aria-label="Подсказка по Markdown"
                  onClick={() => setShowMdHint(prev => !prev)}
                >
                  <HelpCircle size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                {draft.length > 2800 && <small className="text-xs text-muted-foreground">{draft.length}/3000</small>}
                <button
                  type="button"
                  className="msg-send-btn"
                  disabled={!canSend || busy}
                  title="Отправить"
                  aria-label="Отправить"
                  onClick={() => void send()}
                >
                  <span>Отправить</span>
                  <Send size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>}
      </div>
      <ThreadFilesSidebar
        messages={messages}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onJumpToMessage={jumpToMessage}
      />
    </div>
    <AttachmentPreviewModal
      attachment={previewAttachment}
      onClose={() => setPreviewAttachment(null)}
    />
    {(teacher || c.studentCanWrite !== false) && (
      <ExpandedComposerModal
        open={expandedEditorOpen}
        onClose={() => setExpandedEditorOpen(false)}
        draft={draft}
        onDraftChange={edit}
        selectedFile={selectedFile}
        selectedFilePreviewUrl={selectedFilePreviewUrl}
        onPickFile={() => fileInputRef.current?.click()}
        onRemoveFile={() => setSelectedFile(null)}
        onSend={send}
        busy={busy}
        canSend={canSend}
      />
    )}
    {teacher && id && <Modal title="Очистить историю студента" open={clearing} onClose={() => setClearing(false)} closeDisabled={clearBusy}>
      <ClearHistory conversationId={id} name={c.fullName + " · " + c.groupName} close={() => setClearing(false)} onBusyChange={setClearBusy} />
    </Modal>}
    {teacher && id && <Modal title="Профиль студента" open={showProfile} onClose={() => profile(false)}>
      <Profile contact={c} id={id} />
    </Modal>}
  </section>;
}
