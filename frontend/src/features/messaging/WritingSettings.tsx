import { useContext, useEffect, useRef, useState } from "react";
import { errorText, request } from "./model";
import { refreshChat, Revision } from "./updates";

type Policy = {
  allowed: boolean;
  groups: { id: string; name: string; allowed: boolean }[];
  students: { id: string; groupId: string; fullName: string; allowed: boolean }[];
};

export function WritingSettings() {
  const [policy, setPolicy] = useState<Policy>();
  const [groupId, setGroupId] = useState("");
  const [studentId, setStudentId] = useState("");
  const revision = useContext(Revision);
  const [retry, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  useEffect(() => {
    if (busyRef.current) return;
    let live = true;
    request<Policy>("/writing").then(next => {
      if (live) { setPolicy(next); setReadError(""); }
    }).catch(e => { if (live) setReadError(errorText(e)); });
    return () => { live = false; };
  }, [revision, retry]);

  async function save(scope: "ALL" | "GROUP" | "STUDENT", allowed: boolean) {
    busyRef.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const id = scope === "ALL" ? null : scope === "GROUP" ? groupId : studentId;
      await request("/writing", { scope, id, allowed }, "PUT");
      setPolicy(current => {
        if (!current) return current;
        if (scope === "ALL") return { ...current, allowed };
        if (scope === "GROUP") return { ...current, groups: current.groups.map(g => g.id === id ? { ...g, allowed } : g) };
        return { ...current, students: current.students.map(s => s.id === id ? { ...s, allowed } : s) };
      });
      refreshChat();
      setStatus("Изменения сохранены");
    } catch (e) { setError(errorText(e)); }
    finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const group = policy?.groups.find(g => g.id === groupId);
  const students = policy?.students.filter(s => !groupId || s.groupId === groupId) ?? [];
  const student = students.find(s => s.id === studentId);
  const studentGroup = policy?.groups.find(g => g.id === student?.groupId);
  const toggle = (label: string, scope: "ALL" | "GROUP" | "STUDENT", allowed: boolean) =>
    <label className="msg-toggle"><input type="checkbox" checked={allowed} disabled={busy || !!readError}
      onChange={e => save(scope, e.target.checked)} /> {label}</label>;

  return <div className="msg-controls">
    <p>Ограничения действуют для всех преподавателей. Студенты сохранят доступ к истории и смогут получать ваши сообщения и рассылки.</p>
    {policy && <>
      {toggle("Разрешить студентам писать", "ALL", policy.allowed)}
      {!policy.allowed && <p className="msg-stat">Отправка отключена для всех. Настройки групп и студентов сохраняются.</p>}
      <label>Группа<select value={groupId} disabled={busy} onChange={e => {
        setGroupId(e.target.value); setStudentId(""); setStatus("");
      }}>
        <option value="">Все группы</option>
        {policy.groups.map(g => <option key={g.id} value={g.id}>{g.name}{!g.allowed && " · запрещено"}</option>)}
      </select></label>
      {group && toggle("Разрешить группе писать", "GROUP", group.allowed)}
      <label>Студент<select value={studentId} disabled={busy} onChange={e => { setStudentId(e.target.value); setStatus(""); }}>
        <option value="">Выберите студента</option>
        {students.map(s => <option key={s.id} value={s.id}>{s.fullName} · {policy.groups.find(g => g.id === s.groupId)?.name}
          {!s.allowed && " · запрещено"}</option>)}
      </select></label>
      {student && <>
        {toggle("Разрешить студенту писать", "STUDENT", student.allowed)}
        <p className="msg-stat">{!policy.allowed ? "Действует общий запрет" : !studentGroup?.allowed ?
          "Отправка отключена для группы" : !student.allowed ? "Действует личный запрет" : "Студент может писать"}</p>
      </>}
      <p>Чтобы студент мог писать, отправка должна быть разрешена на всех трёх уровнях.</p>
    </>}
    {(busy || (!policy && !readError)) && <p role="status">Обновляем настройки…</p>}
    {status && !readError && <p role="status">{status}</p>}
    {(error || readError) && <p role="alert">{error || readError} <button className="msg-link"
      onClick={() => { setError(""); reload(n => n + 1); }}>Обновить</button></p>}
  </div>;
}
