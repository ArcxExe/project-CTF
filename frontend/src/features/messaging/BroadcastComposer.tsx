import { useEffect, useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { createUuid, errorText, filterContacts, defaultFilters, request, subtitle, type Contact } from "./model";
import { refreshChat } from "./updates";

type Props = {
  contacts: Contact[];
  visible: Contact[];
  close: () => void;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
};

export function BroadcastComposer({ contacts, visible, close, onStateChange }: Props) {
  const [scope, setScope] = useState(visible.length < contacts.length ? "visible" : "all");
  const [groups, setGroups] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [body, edit] = useState("");
  const [preview, review] = useState<{ id: string; people: Contact[] }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(0);

  useEffect(() => {
    onStateChange?.({ dirty: Boolean(body.trim()) && !sent, busy });
  }, [body, sent, busy, onStateChange]);

  const groupList = [...new Map(contacts.map(c => [c.groupId, c.groupName]))]
    .sort((a,b) => a[1].localeCompare(b[1], "ru", { numeric: true }));
  const years = [...new Set(contacts.flatMap(c => c.studyYear ? [c.studyYear] : []))].sort((a,b) => a-b);
  const flows = [...new Set(contacts.flatMap(c => c.flowName ? [c.flowName] : []))]
    .sort((a,b) => a.localeCompare(b, "ru", { numeric: true }));
  const pairs = [...new Map(contacts.filter(c => c.pairNumber != null).map(c => [
    "pair:" + c.groupId + ":" + c.pairNumber,
    { label: c.groupName + " · Пара " + c.pairNumber, groupName: c.groupName, pairNumber: c.pairNumber! },
  ]))].sort((a,b) => a[1].groupName.localeCompare(b[1].groupName, "ru", { numeric: true }) || a[1].pairNumber - b[1].pairNumber);
  const pool = scope === "visible" ? visible : contacts.filter(c =>
    scope === "all" || scope === "groups" && groups.includes(c.groupId) ||
    scope === "year:" + c.studyYear || c.flowName != null && scope === "flow:" + c.flowName ||
    scope === "pair:" + c.groupId + ":" + c.pairNumber);
  const selected = pool.filter(c => !excluded.includes(c.studentId));
  const rows = filterContacts(pool, { ...defaultFilters, sort: "name", search });
  function toggle(values: string[], id: string) {
    return values.includes(id) ? values.filter(x => x !== id) : [...values,id];
  }
  async function send() {
    if (!preview || busy) return;
    setBusy(true);
    setError("");
    try {
      const recipients = preview.people.map(({ studentId, accountId, groupId, studyYear, flowName, pairNumber }) =>
        ({ studentId, accountId, groupId, studyYear, flowName, pairNumber }));
      const result = await request<{ delivered: number }>("/broadcasts", { id: preview.id, recipients, body: body.trim() });
      setSent(result.delivered);
      refreshChat();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  if (sent) return <div className="msg-controls">
    <h3 role="status"><CheckCircle2 size={20} aria-hidden="true" /> Рассылка отправлена</h3>
    <p>Сообщение добавлено в личные диалоги. Получателей — {sent}.</p>
    <button type="button" className="msg-primary" onClick={close}>Готово</button>
  </div>;

  if (preview) return <div className="msg-controls">
    <h3>Проверьте рассылку</h3>
    <div className="msg-broadcast-preview">{body.trim()}</div>
    <details open>
      <summary>Получатели · {preview.people.length}</summary>
      <div className="msg-recipients">
        {preview.people.map(c => <div key={c.studentId}>{c.fullName} <small>{subtitle(c)}</small></div>)}
      </div>
    </details>
    <p>Каждый получит отдельное сообщение. Студенты не увидят других получателей.</p>
    {error && <p role="alert">{error}</p>}
    <div className="msg-actions">
      <button type="button" className="msg-link" disabled={busy} onClick={() => { review(undefined); setError(""); }}>Изменить</button>
      <button type="button" className="msg-primary" disabled={busy} onClick={send}><Send size={16} aria-hidden="true" />
        {busy ? "Отправляем…" : "Отправить · " + preview.people.length}</button>
    </div>
  </div>;

  return <div className="msg-controls">
    <label>Кому отправить
      <select value={scope} onChange={e => { setScope(e.target.value); setExcluded([]); setSearch(""); }}>
        <option value="all">Студенты всех групп · {contacts.length}</option>
        {visible.length < contacts.length && <option value="visible">По текущим фильтрам · {visible.length}</option>}
        <option value="groups">Выбрать группы</option>
        {years.length > 0 && <optgroup label="Курсы">{years.map(y => <option key={y} value={"year:" + y}>{y} курс</option>)}</optgroup>}
        {flows.length > 0 && <optgroup label="Потоки">{flows.map(f => <option key={f} value={"flow:" + f}>Поток {f}</option>)}</optgroup>}
        {pairs.length > 0 && <optgroup label="Пары">{pairs.map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}</optgroup>}
      </select>
    </label>
    {scope === "groups" && <div className="msg-chips">{groupList.map(([id, name]) =>
      <label key={id}><input type="checkbox" checked={groups.includes(id)} onChange={() => setGroups(toggle(groups,id))} /> {name}</label>)}</div>}
    <details>
      <summary>Получатели · {selected.length} из {pool.length}</summary>
      <input type="search" placeholder="Найти в списке" aria-label="Найти в списке" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="msg-actions">
        <button type="button" className="msg-link" onClick={() => {
          const matches = new Set(rows.map(c => c.studentId));
          setExcluded(pool.filter(c => !matches.has(c.studentId)).map(c => c.studentId));
        }}>{search.trim() ? "Выбрать только найденных" : "Выбрать всех"}</button>
        <button type="button" className="msg-link" onClick={() => setExcluded([...new Set([...excluded, ...rows.map(c => c.studentId)])])}>
          {search.trim() ? "Снять выбор с найденных" : "Снять выбор"}</button>
      </div>
      <div className="msg-recipients">{rows.map(c =>
        <label key={c.studentId}><input type="checkbox" checked={!excluded.includes(c.studentId)}
          onChange={() => setExcluded(toggle(excluded,c.studentId))} /> {c.fullName} <small>{subtitle(c)}</small></label>)}</div>
    </details>
    <label>Текст рассылки<textarea value={body} rows={5} maxLength={3000} className="msg-announcement"
      onChange={e => edit(e.target.value)} placeholder="Напишите объявление…" /></label>
    <div className="msg-actions">
      <small>{body.length} / 3000</small>
      <button type="button" className="msg-primary" disabled={!body.trim() || !selected.length}
        onClick={() => review({ id: createUuid(), people: selected })}>Проверить · {selected.length}</button>
    </div>
  </div>;
}
