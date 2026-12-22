import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { poker, type ChatMessage } from "./api";

type Props = {
  table: string;
  author?: string;
  version: number;
  open: boolean;
  toggle: () => void;
};

const time = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });

export function TableChat({ table, author, version, open, toggle }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const latest = messages[messages.length - 1]?.id ?? 0;
  const unread = version > latest;

  // Table polling carries only the newest message ID. Never poll the whole chat on each turn.
  useEffect(() => {
    if (!open || !unread || sending) return;
    let active = true;
    setLoadFailed(false);
    poker.chat(table).then(rows => {
      if (active) setMessages(rows);
    }, () => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [open, table, unread, latest, sending, attempt]);

  useLayoutEffect(() => {
    if (!open) follow.current = true;
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, latest]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendFailed(false);
    try {
      const rows = await poker.postChat(table, text);
      follow.current = true;
      setMessages(rows);
      setLoadFailed(false);
      setDraft("");
    } catch {
      setSendFailed(true);
    } finally {
      setSending(false);
    }
  }

  if (!open) return <button type="button" className="pk-chat-toggle" aria-label="Чат стола"
    title="Чат стола" aria-expanded={false} onClick={toggle}>
    <MessageCircle size={21}/>{unread && <span role="status" aria-label="Новые сообщения"/>}
  </button>;

  return <aside className="pk-chat-window" aria-label="Чат стола">
    <header><MessageCircle size={18}/>Чат стола
      <button type="button" aria-label="Закрыть чат" onClick={toggle}><X size={18}/></button>
    </header>
    <div className="pk-chat-log" ref={log} role="log" aria-label="Сообщения игроков" onScroll={event => {
      const el = event.currentTarget;
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    }}>
      {!messages.length && !loadFailed && <p>{unread ? "Загрузка…" : "Здесь пока тихо. Напишите первым!"}</p>}
      {messages.map(m => <div key={m.id} className={m.author === author ? "pk-chat-own" : undefined}>
        <div><strong>{m.author === author ? "Вы" : m.name}</strong><time>{time.format(m.at)}</time></div>
        {m.text}
      </div>)}
    </div>
    {loadFailed && <button type="button" onClick={() => retry(n => n + 1)}>Повторить загрузку чата</button>}
    {sendFailed && <p role="alert">Не удалось отправить. Попробуйте ещё раз.</p>}
    <form onSubmit={send}>
      <input type="text" aria-label="Сообщение" placeholder="Сообщение…" autoComplete="off"
        maxLength={300} value={draft} readOnly={sending} onChange={e => setDraft(e.target.value)}/>
      <button type="submit" aria-label="Отправить сообщение" disabled={!draft.trim() || sending}><Send size={18}/></button>
    </form>
  </aside>;
}
