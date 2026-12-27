import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { errorText, request } from "./model";
import { refreshChat } from "./updates";

type Preview = { students: number; messages: number; through: number };
type BaseProps = { onBusyChange?: (busy: boolean) => void };
type Props = ({ conversationId: string; name: string; close: () => void } | { conversationId?: never }) & BaseProps;

export function ClearHistory(props: Props) {
  const { conversationId, onBusyChange } = props;
  const [preview, set] = useState<Preview>();
  const [confirmation, confirm] = useState("");
  const [retry, retryPreview] = useState(0);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [done, finish] = useState(false);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    let live = true;
    set(undefined); fail(""); confirm(""); finish(false);
    const target = conversationId ? { scope: "STUDENT", conversationId } : { scope: "ALL" };
    request<Preview>("/history/preview-clear", target).then(value => {
      if (live) set(value);
    }).catch(e => { if (live) fail(errorText(e)); });
    return () => { live = false; };
  }, [conversationId, retry]);

  const allowed = !!preview?.messages && !busy && !error && (conversationId || confirmation === "УДАЛИТЬ");
  async function clear() {
    if (!preview || !allowed) return;
    wait(true);
    try {
      const target = conversationId ? { scope: "STUDENT", conversationId } : { scope: "ALL" };
      await request("/history/clear", { target, through: preview.through, messages: preview.messages, confirmation });
      refreshChat();
      if (props.conversationId) props.close();
      else finish(true);
    } catch (e) { fail(errorText(e)); } finally { wait(false); }
  }

  if (done) return <p role="status">Удалено сообщений — {preview?.messages}. Новые сообщения сохранены.</p>;
  return <div className="msg-controls">
    <h3>{props.conversationId ? props.name : "Очистить историю у всех студентов"}</h3>
    {error ? <p role="alert">{error} <button className="msg-link" onClick={() => retryPreview(n => n + 1)}>Обновить</button></p>
      : !preview ? <p role="status">Считаем сообщения…</p>
      : !preview.messages ? <p>Нет сообщений для удаления.</p> : <>
        <div className="msg-stat">
          {!conversationId && <p>Студентов — {preview.students}</p>}
          <strong>Сообщений к удалению — {preview.messages}</strong>
        </div>
        <p>{conversationId ? "Будет удалена переписка этого аккаунта со всеми преподавателями, включая прежних." :
          "Будут удалены все переписки всех групп, включая архивные. Фильтры списка не учитываются."}
          {" "}Сообщения и рассылки исчезнут у студентов и преподавателей. Отменить удаление нельзя.</p>
        <p>Новые сообщения и уже доставленные уведомления в Telegram останутся. Ответить на удалённое сообщение через бота будет нельзя.</p>
        {!conversationId && <label>Для подтверждения введите УДАЛИТЬ
          <input value={confirmation} onChange={e => confirm(e.target.value)} autoComplete="off" disabled={busy} />
        </label>}
        <div className="msg-actions">
          {props.conversationId && <button className="msg-link" disabled={busy} onClick={props.close}>Отмена</button>}
          <button className="msg-primary msg-delete" disabled={!allowed} onClick={clear}>
            <Trash2 size={16} />{busy ? "Удаляем…" : conversationId ? "Удалить переписку" : "Удалить все переписки"}
          </button>
        </div>
      </>}
  </div>;
}
