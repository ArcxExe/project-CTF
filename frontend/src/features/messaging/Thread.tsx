import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, Check, CheckCheck, CircleCheck, Info, Lock, MessageSquareText, Pin, PinOff, Send, Trash2 } from "lucide-react";
import { ClearHistory } from "./ClearHistory";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Avatar } from "./Inbox";
import { clock, errorText, request, subtitle, type Contact, type History, type Progress } from "./model";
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
}

export function Thread({ contact: c, teacher, close, showProfile, profile, paused }: Props) {
  const [id, setId] = useState(c.conversationId);
  const [history, set] = useState<History>();
  const [error, fail] = useState("");
  const [draft, edit] = useState("");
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
  const box = useReadMarker(id ?? "", history, paused || showProfile || clearing);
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

  async function change(action: string, data: object) {
    if (!id || busy) return;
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
    } catch (e) { fail(errorText(e)); } finally { wait(false); }
  }
  function send() {
    if ((teacher || c.studentCanWrite !== false) && draft.trim()) void change("send", { body: draft.trim() });
  }

  return <section className="msg-thread">
    <header>
      {teacher && <button type="button" className="msg-icon msg-back" title="Назад к диалогам" aria-label="Назад к диалогам" onClick={close}>
        <ArrowLeft aria-hidden="true" />
      </button>}
      <Avatar name={title} />
      <div className="msg-text"><strong>{title}</strong><small>{teacher ? subtitle(c) : "Чат виден всем преподавателям"}</small></div>
      {teacher && <>
        {c.waiting && last && (!last.fromTeacher || last.broadcast) && !history?.newer &&
          <button type="button" className="msg-icon" disabled={busy} title="Закрыть вопрос без ответа" aria-label="Закрыть вопрос без ответа" onClick={() =>
            change("preferences", { resolveThrough: last.id })}><CircleCheck aria-hidden="true" /></button>}
        <button type="button" className="msg-icon" disabled={!id || busy}
          title={c.pinned ? "Открепить" : "Закрепить"} aria-label={c.pinned ? "Открепить" : "Закрепить"}
          onClick={() => change("preferences", { pinned: !c.pinned })}>
          {c.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
        </button>
        <button type="button" className="msg-icon" disabled={!id} title="Профиль и успеваемость" aria-label="Профиль и успеваемость" onClick={() => profile(true)}>
          <Info aria-hidden="true" />
        </button>
        <button type="button" className="msg-icon msg-clear" disabled={!id || busy} title="Очистить историю студента" aria-label="Очистить историю студента"
          onClick={() => setClearing(true)}><Trash2 aria-hidden="true" /></button>
      </>}
    </header>
    <div className="msg-protect-notice">
      <Lock size={13} aria-hidden="true" />
      <span>Сообщения защищены от пересылки в Telegram</span>
    </div>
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
          const read = m.id <= (history?.peerRead ?? 0);
          return <Fragment key={m.id}>
            {(!i || new Date(messages[i - 1].sentAt).toDateString() !== date.toDateString()) &&
              <div className="msg-day">{date.toLocaleDateString("ru", { day: "numeric", month: "long", year: "numeric" })}</div>}
            {m.id === divider && <div className="msg-divider">Новые сообщения</div>}
            <article className={"msg-bubble" + (own ? " mine" : "")} data-incoming={own ? undefined : m.id}>
              {m.body}
              <footer>{m.fromTeacher && author && author + " · "}{m.broadcast && "Рассылка · "}{m.telegram && teacher && "Telegram · "}{clock(date)}
                {own && (read ? <CheckCheck size={15} aria-label="Прочитано" /> : <Check size={15} aria-label="Отправлено" />)}
              </footer>
            </article>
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
      <textarea ref={composerRef} rows={1} aria-label="Сообщение" maxLength={3000} placeholder="Напишите сообщение…" value={draft}
        readOnly={busy} onChange={e => edit(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia?.("(pointer: coarse)").matches) {
            e.preventDefault();
            if (history) send();
          }
        }} />
      {draft.length > 2800 && <small>{draft.length}/3000</small>}
      <button type="button" className="msg-primary" disabled={!history || !draft.trim() || busy} title="Отправить" aria-label="Отправить" onClick={send}>
        <Send size={19} aria-hidden="true" />
      </button>
    </div>}
    {teacher && id && <Modal title="Очистить историю студента" open={clearing} onClose={() => setClearing(false)} closeDisabled={clearBusy}>
      <ClearHistory conversationId={id} name={c.fullName + " · " + c.groupName} close={() => setClearing(false)} onBusyChange={setClearBusy} />
    </Modal>}
    {teacher && id && <Modal title="Профиль студента" open={showProfile} onClose={() => profile(false)}>
      <Profile contact={c} id={id} />
    </Modal>}
  </section>;
}
