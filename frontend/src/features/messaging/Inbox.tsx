import { useState } from "react";
import { Megaphone, MessageCircle, Pin, Search, Settings2, SlidersHorizontal, X } from "lucide-react";
import { stripMarkdown } from "@/shared/lib/markdown";
import { BroadcastComposer } from "./BroadcastComposer";
import { Modal } from "@/shared/ui/Modal/Modal";
import { clock, day, defaultFilters, filterContacts, subtitle, type Contact, type Filters } from "./model";

export function Avatar({ name }: { name: string }) {
  return <span className="msg-avatar" aria-hidden>{name.trim().split(/\s+/).slice(0, 2).map(s => Array.from(s)[0] ?? "").join("").toUpperCase()}</span>;
}

function FilterForm({ contacts, value, apply }: { contacts: Contact[]; value: Filters; apply: (f: Filters) => void }) {
  const [form, set] = useState(value);
  const groups = [...new Map(contacts.map(c => [c.groupId, c.groupName]))]
    .sort((a,b) => a[1].localeCompare(b[1], "ru", { numeric: true }));
  function options(key: "year" | "flow" | "pair" | "answer" | "activity" | "sort" | "read", label: string, items: [string,string][]) {
    return <label>{label}
      <select value={form[key]} onChange={e => set({ ...form, [key]: e.target.value })}>
        {key !== "sort" && <option value="">Все</option>}
        {items.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>;
  }
  const choices = (key: "studyYear" | "flowName" | "pairNumber"): [string,string][] => {
    const entries = [...new Map(contacts.filter(c => c[key] != null).map(c => [String(c[key]), String(c[key])])).entries()];
    return entries.sort((a, b) => key === "flowName"
      ? a[1].localeCompare(b[1], "ru", { numeric: true })
      : Number(a[0]) - Number(b[0]));
  };
  return <form className="msg-controls" onSubmit={e => { e.preventDefault(); apply(form); }}>
    <div className="msg-grid">
      {options("year", "Курс", choices("studyYear"))}
      {options("flow", "Поток", choices("flowName"))}
      {options("pair", "Пара", choices("pairNumber"))}
      {options("activity", "Переписка", [["active", "Есть сообщения"], ["empty", "Нет сообщений"]])}
      {options("read", "Прочтение", [["unread", "Непрочитанные"], ["read", "Прочитанные"]])}
      {options("answer", "Ответ", [["waiting", "Без ответа"], ["done", "Отвечено или закрыто"]])}
      <label>Активность с<input type="date" value={form.start} max={form.end} onChange={e => set({ ...form, start: e.target.value })} /></label>
      <label>По дату<input type="date" value={form.end} min={form.start} onChange={e => set({ ...form, end: e.target.value })} /></label>
    </div>
    <fieldset><legend>Группы</legend><div className="msg-chips">
      {groups.map(([id, name]) => <label key={id}><input type="checkbox" checked={form.groups.includes(id)}
        onChange={e => set({ ...form, groups: e.target.checked ? [...form.groups, id] : form.groups.filter(g => g !== id) })} /> {name}</label>)}
    </div></fieldset>
    {options("sort", "Сортировка", [
      ["time", "Непрочитанные, закреплённые, по активности"],
      ["name", "По ФИО"],
      ["group", "По группе"],
      ["unread", "По числу непрочитанных"],
    ])}
    <label><input type="checkbox" checked={form.pinned} onChange={e => set({ ...form, pinned: e.target.checked })} /> Только закреплённые</label>
    <div className="msg-actions">
      <button type="button" onClick={() => set(defaultFilters)}>Сбросить всё</button>
      <button className="msg-primary">Показать · {filterContacts(contacts, form).length}</button>
    </div>
  </form>;
}

function timestamp(value: string) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString() ? clock(date) : day(date);
}

interface Props {
  contacts: Contact[];
  selected?: string;
  select: (id: string) => void;
  settings: () => void;
}

export function Inbox({ contacts, selected, select, settings }: Props) {
  const [filters, set] = useState(defaultFilters);
  const [advanced, show] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastState, setBroadcastState] = useState({ dirty: false, busy: false });
  const rows = filterContacts(contacts, filters);
  const filtered = JSON.stringify({ ...filters, search: "", tab: "all" }) !== JSON.stringify(defaultFilters);
  const tabs = [
    ["all", "Все"], ["unread", "Непрочитанные"], ["waiting", "Без ответа"], ["pinned", "Закреплённые"], ["new", "Без переписки"],
  ];
  return <aside className="msg-inbox">
    <div className="msg-inbox-head">
      <div className="msg-actions"><h1>Сообщения</h1>
        <div className="msg-actions">
          <button type="button" className="msg-link msg-broadcast" disabled={!contacts.length}
            onClick={() => { setBroadcastState({ dirty: false, busy: false }); setBroadcastOpen(true); }}>
            <Megaphone size={16} aria-hidden="true" /> Рассылка
          </button>
          <button type="button" className="msg-icon" title="Настройки чата и Telegram" aria-label="Настройки чата и Telegram" onClick={settings}>
            <Settings2 aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="msg-search">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Поиск студентов" placeholder="ФИО, группа или код" value={filters.search}
          onChange={e => set({ ...filters, search: e.target.value })} />
        <button type="button" className="msg-icon" aria-pressed={filtered} title="Фильтры и сортировка" aria-label="Фильтры и сортировка" onClick={() => show(true)}>
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </div>
      <div className="msg-tabs">{tabs.map(([id, label]) => {
        const count = filterContacts(contacts, { ...filters, tab: id }, false).length;
        return <button type="button" key={id} aria-pressed={filters.tab === id} onClick={() => set({ ...filters, tab: id })}>
          {label}{count > 0 && <span> {count}</span>}</button>;
      })}</div>
      {filtered && <button type="button" className="msg-link" onClick={() => set(defaultFilters)}>Сбросить фильтры <X size={14} aria-hidden="true" /></button>}
    </div>
    <div className="msg-list">
      {rows.map(c => <button type="button" key={c.studentId} className="msg-contact" aria-current={selected === c.studentId}
        onClick={() => select(c.studentId)}>
        <Avatar name={c.fullName} />
        <span className="msg-text">
          <strong>{c.fullName}</strong>
          <small>{subtitle(c)}</small>
          <span className={c.unread ? "msg-bold" : ""}>
            {c.fromTeacher && (c.ownPreview ? "Вы" : c.previewAuthor || "Преподаватель") + ": "}
            {c.preview ? (stripMarkdown(c.preview) || c.preview) : "Начать переписку"}
          </span>
        </span>
        <span className="msg-meta">
          {c.sentAt && <time>{timestamp(c.sentAt)}</time>}
          {c.pinned && <Pin size={13} aria-label="Закреплено" />}
          {c.unread > 0 ? <span className="msg-dot" aria-label={"Непрочитанных: " + c.unread}>{c.unread}</span> :
            c.waiting && <MessageCircle size={15} aria-label="Без ответа" />}
        </span>
      </button>)}
      {!rows.length && <div className="msg-empty">{contacts.length ? "Никого не нашли по этим условиям" :
        "Здесь появятся студенты всех групп с подтверждёнными аккаунтами."}
        {contacts.length > 0 && <button type="button" className="msg-link" onClick={() => set(defaultFilters)}>Сбросить фильтры</button>}
      </div>}
    </div>
    {broadcastOpen && <Modal open onClose={() => setBroadcastOpen(false)} title="Новая рассылка"
      isDirty={broadcastState.dirty} closeDisabled={broadcastState.busy}>
      <BroadcastComposer contacts={contacts} visible={rows} close={() => setBroadcastOpen(false)} onStateChange={setBroadcastState} />
    </Modal>}
    <Modal open={advanced} onClose={() => show(false)} title="Фильтры и сортировка">
      <FilterForm contacts={contacts} value={filters} apply={next => { set(next); show(false); }} />
    </Modal>
  </aside>;
}
