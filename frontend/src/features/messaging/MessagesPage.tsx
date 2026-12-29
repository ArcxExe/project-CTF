import { useContext, useEffect, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/features/auth/model/authStore";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Inbox } from "./Inbox";
import { Settings } from "./Settings";
import { Thread } from "./Thread";
import { errorText, request, type Contact } from "./model";
import { refreshChat, Revision } from "./updates";
import "./messages.css";

export default function MessagesPage() {
  const user = useAuthStore(s => s.currentUser);
  const teacher = user?.role === "admin";
  const [params, navigate] = useSearchParams();
  const [settings, configure] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [contacts, set] = useState<Contact[]>();
  const [error, fail] = useState("");
  const revision = useContext(Revision);
  useEffect(() => {
    let live = true;
    request<Contact[]>("").then(rows => {
      if (live) { set(rows); fail(""); }
    }).catch(e => { if (live) fail(errorText(e)); });
    return () => { live = false; };
  }, [revision]);

  const active = teacher ? contacts?.find(c => c.studentId === params.get("student")) : contacts?.[0];
  if (!contacts) return <div className="msg-empty" role={error ? "alert" : undefined}>{error || "Загружаем диалоги…"}
    {error && <button type="button" className="msg-link" onClick={refreshChat}>Обновить</button>}</div>;
  return <>
    {error && <div role="alert" className="msg-error">{error} <button onClick={refreshChat}>Повторить</button></div>}
    <div className={"msg-shell " + (teacher ? "staff" : "student") + (active ? " selected" : "") + (!teacher && !sidebarOpen ? " sidebar-hidden" : "")}>
      {teacher && <Inbox contacts={contacts} selected={active?.studentId}
        select={student => navigate({ student })} settings={() => configure(true)} />}
      {active ? <Thread key={[active.studentId, active.accountId, active.teacherId].join("-")}
        contact={active} teacher={teacher} close={() => navigate({})} paused={settings}
        showProfile={teacher && params.get("profile") === "1"}
        onSidebarChange={setSidebarOpen}
        profile={open => navigate(open ? { student: active.studentId, profile: "1" } : { student: active.studentId }, { replace: true })} />
        : <div className="msg-empty">
          <MessagesSquare size={40} strokeWidth={1.5} />
          {teacher ? <><strong>{params.has("student") ? "Диалог недоступен" : "Выберите студента"}</strong>
            <p>Откройте переписку или найдите студента, чтобы написать первым.</p></> :
            <><strong>Чат с преподавателем пока недоступен</strong>
              <p>Проверьте привязку аккаунта и учебную группу в профиле.</p>
              <Link className="msg-link" to="/participant/profile">Открыть профиль</Link></>}
        </div>}
    </div>
    {teacher && <Modal open={settings} title="Настройки сообщений" onClose={() => configure(false)}>
      <Settings />
    </Modal>}
  </>;
}
