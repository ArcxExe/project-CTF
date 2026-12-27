import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { errorText, request, type Routing } from "./model";
import { refreshChat } from "./updates";

export function GroupChatSettings({ groupId, onSaved }: { groupId: string; onSaved: () => void }) {
  const [routing, setRouting] = useState<Routing>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    request<Routing>("/routing").then(setRouting).catch(e => setError(errorText(e)));
  }, []);
  const group = routing?.groups.find(g => g.id === groupId);
  if (!routing || !group) return <p>{error || (routing ? "Группа не найдена" : "Загрузка…")}</p>;
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await request("/routing/" + groupId, {
        studyYear: Number(data.get("year")) || null, teacherId: data.get("teacher") || null,
      }, "PUT");
      refreshChat();
      onSaved();
    } catch (e) { setError(errorText(e)); setSaving(false); }
  }}>
    <Input label="Курс" type="number" name="year" min={1} max={12} defaultValue={group.studyYear ?? ""} placeholder="Не указан" />
    <label className="ui-field">
      <span className="ui-field__label">Преподаватель для уведомлений в Telegram</span>
      <select className="ui-input" name="teacher" defaultValue={group.teacherId ?? ""}>
        <option value="">Без уведомлений в Telegram</option>
        {group.teacherId && !routing.teachers.some(t => t.id === group.teacherId) &&
          <option value={group.teacherId} disabled>Преподаватель недоступен</option>}
        {routing.teachers.map(t => <option key={t.id} value={t.id}>{t.username}</option>)}
      </select>
    </label>
    <p className="text-sm text-muted-foreground">На сайте общую переписку видят все преподаватели. При смене назначения может открыться другой диалог. Право студентов писать меняется в разделе «Сообщения → Кто может писать».</p>
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={saving}>Сохранить</Button>
  </form>;
}
