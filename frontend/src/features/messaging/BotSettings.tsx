import { useEffect, useRef, useState } from "react";
import { errorText, request } from "./model";

type Proxy = { type: string; ip: string; port: number; serverName: string; authenticated: boolean };
type Server = { managed: boolean; status?: {
  username: string;
  usernamePinned?: boolean;
  direct?: boolean;
  proxy?: Proxy | null;
  platformUrl?: string;
  connected: boolean;
  paused: boolean;
  warning?: string;
  error?: string;
} };

export function BotSettings() {
  const insecure = typeof window !== "undefined" && window.isSecureContext === false;
  const [state, setState] = useState<Server>();
  const [mode, setMode] = useState<"proxy" | "direct">("proxy");
  const [type, setType] = useState("https");
  const [platformUrl, setPlatformUrl] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const [message, notify] = useState("");
  const [error, fail] = useState("");
  const status = state?.status;
  const proxy = status?.proxy;
  const hasTransport = Boolean(proxy || status?.direct);
  const canSuggestOrigin = typeof window !== "undefined" && window.location?.protocol === "https:";

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function update(action?: string, data?: object) {
    if (insecure || busyRef.current) return;
    busyRef.current = true;
    setBusy(true); fail(""); notify("");
    try {
      const next = await request<Server>("/telegram/server", action ? { action, ...data } : undefined, action ? "PUT" : "GET");
      if (!mountedRef.current) return;
      setState(next);
      if (next.status?.error) { fail(next.status.error); return; }
      setType(next.status?.proxy?.type ?? "https");
      setMode(next.status?.direct ? "direct" : "proxy");
      setPlatformUrl(next.status?.platformUrl ?? "");
      setEditing(false);
      setConfirmDisconnect(false);
      if (action) {
        notify(
          action === "test" ? "Проверка пройдена"
            : action === "proxy" ? "Прокси проверен и сохранён"
            : action === "direct" ? "Прямое подключение проверено и включено"
            : action === "platform" ? "Адрес платформы сохранён"
            : action === "connect" ? "Бот подключён"
            : "Изменения сохранены",
        );
      }
    } catch (e) {
      if (mountedRef.current) fail(errorText(e));
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }
  useEffect(() => { if (!insecure) void update(); }, [insecure]);
  if (insecure) return <p>Для ввода паролей откройте платформу по HTTPS.</p>;
  if (state && !state.managed) return <p>Серверный бот выключен. Для запуска укажите CHAT_SERVER_BOT=true в настройках сервера.</p>;

  return <div className="msg-controls">
    <h3>1. Подключение к Telegram</h3>
    {hasTransport && !editing ? (
      status?.direct ? <div className="msg-stat">
        <strong>Прямое подключение (без прокси)</strong>
        <p>Бот обращается к api.telegram.org напрямую.</p>
        <div className="msg-actions">
          <button type="button" className="msg-link" disabled={busy} onClick={() => { setMode("proxy"); setEditing(true); }}>Настроить прокси</button>
          <button type="button" className="msg-link" disabled={busy} onClick={() => update("test")}>Проверить связь</button>
        </div>
      </div> : proxy && <div className="msg-stat">
        <strong>{proxy.type.toUpperCase()} · {proxy.ip}:{proxy.port}</strong>
        <p>{proxy.authenticated ? "С авторизацией" : "Без авторизации"}</p>
        <div className="msg-actions">
          <button type="button" className="msg-link" disabled={busy} onClick={() => { setMode("proxy"); setEditing(true); }}>Сменить прокси</button>
          <button type="button" className="msg-link" disabled={busy} onClick={() => update("direct")}>Перейти на прямое подключение</button>
          <button type="button" className="msg-link" disabled={busy} onClick={() => update("test")}>Проверить связь</button>
        </div>
      </div>
    ) : status && <>
      <div className="msg-tabs">
        <button type="button" aria-pressed={mode === "proxy"} disabled={busy} onClick={() => { setMode("proxy"); fail(""); }}>Через прокси</button>
        <button type="button" aria-pressed={mode === "direct"} disabled={busy} onClick={() => { setMode("direct"); fail(""); }}>Прямое подключение</button>
      </div>
      {mode === "proxy" ? <form className="msg-controls" autoComplete="off" onSubmit={e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const password = e.currentTarget.elements.namedItem("password") as HTMLInputElement;
        password.value = "";
        void update("proxy", { type, ip: String(data.get("ip")).trim(), port: Number(data.get("port")),
          login: data.get("login"), password: data.get("password"), serverName: String(data.get("serverName") ?? "").trim() });
      }}>
        <div className="msg-grid">
          <label>Тип прокси<select value={type} onChange={e => setType(e.target.value)}>
            <option value="https">HTTPS</option><option value="http">HTTP</option><option value="socks5">SOCKS5</option>
          </select></label>
          <label>Порт<input type="number" name="port" required min="1" max="65535" defaultValue={proxy?.port} /></label>
        </div>
        <label>Публичный IPv4-адрес<input name="ip" required maxLength={15} defaultValue={proxy?.ip} placeholder="Адрес от провайдера" /></label>
        {type === "https" && <label>Имя из сертификата прокси<input name="serverName" placeholder="Если сертификат выдан на домен"
          defaultValue={proxy?.serverName} /></label>}
        <div className="msg-grid">
          <label>Логин<input name="login" maxLength={255} autoComplete="off" /></label>
          <label>Пароль<input name="password" type="password" maxLength={255} autoComplete="new-password" /></label>
        </div>
        <p>Если авторизация по IP, оставьте логин и пароль пустыми. При смене прокси укажите новые данные. Старое подключение сохранится до успешной проверки.</p>
        {type !== "https" && <p>Пароль прокси может передаваться без шифрования. По возможности используйте HTTPS-прокси.</p>}
        <button type="submit" className="msg-primary" disabled={busy}>Проверить и сохранить прокси</button>
        {hasTransport && <button className="msg-link" type="button" disabled={busy} onClick={() => {
          setEditing(false); setType(proxy?.type ?? "https"); setMode(status.direct ? "direct" : "proxy"); fail("");
        }}>Отмена</button>}
      </form> : <div className="msg-controls">
        <p>Используйте этот режим, если сервер имеет прямой доступ к api.telegram.org. При ошибке прокси бот никогда не переключается на прямое подключение автоматически.</p>
        <div className="msg-actions">
          <button type="button" className="msg-primary" disabled={busy} onClick={() => void update("direct")}>
            Проверить и включить прямое подключение
          </button>
          {hasTransport && <button className="msg-link" type="button" disabled={busy} onClick={() => {
            setEditing(false); setMode(status.direct ? "direct" : "proxy"); fail("");
          }}>Отмена</button>}
        </div>
      </div>}
    </>}
    <h3>2. Бот {status?.username && "@" + status.username}</h3>
    {!hasTransport ? <p>Сначала выберите прямое подключение или настройте прокси.</p> : !editing && <>
      {!status?.username && !status?.usernamePinned && <p>Имя бота определится автоматически по токену из BotFather.</p>}
      {status?.connected && <div className="msg-actions">
        <strong>{status.paused ? "Приостановлен" : "Подключён"}</strong>
        <button type="button" className="msg-link" disabled={busy} onClick={() => update(status.paused ? "resume" : "pause")}>
          {status.paused ? "Возобновить" : "Приостановить"}</button>
      </div>}
      <form className="msg-controls" autoComplete="off" onSubmit={e => {
        e.preventDefault();
        const token = e.currentTarget.elements.namedItem("token") as HTMLInputElement;
        void update("connect", { token: token.value });
        token.value = "";
      }}>
        <label>{status?.connected ? "Новый токен Bot API" : "Токен Bot API из BotFather"}
          <input type="password" autoComplete="new-password" name="token" required maxLength={150} /></label>
        <button type="submit" className="msg-primary" disabled={busy}>{status?.connected ? "Обновить токен и запустить" : "Подключить бота"}</button>
      </form>
      {status?.connected && (confirmDisconnect ? <div className="msg-stat" role="alertdialog" aria-label="Подтверждение удаления токена">
        <p>Остановить бота и удалить сохранённый токен? Личные привязки сохранятся.</p>
        <div className="msg-actions">
          <button type="button" className="msg-link" disabled={busy} onClick={() => setConfirmDisconnect(false)}>Отмена</button>
          <button type="button" className="msg-primary msg-delete" disabled={busy} onClick={() => void update("disconnect")}>Подтвердить удаление</button>
        </div>
      </div> : <button type="button" className="msg-link" disabled={busy} onClick={() => setConfirmDisconnect(true)}>Удалить токен</button>)}
      {status?.connected && <p>Для личных уведомлений откройте вкладку «Мой Telegram».</p>}
    </>}
    {status && <>
      <h3>3. Ссылки в уведомлениях</h3>
      <form className="msg-controls" onSubmit={e => {
        e.preventDefault();
        void update("platform", { platformUrl: platformUrl.trim() });
      }}>
        <label>Адрес платформы (HTTPS)
          <input type="url" name="platformUrl" maxLength={255} value={platformUrl} disabled={busy}
            placeholder="https://ctf.example.edu" onChange={e => setPlatformUrl(e.target.value)} />
        </label>
        <p>Нужен для кнопок «Открыть диалог» и «Профиль» в Telegram. Оставьте пустым, чтобы отправлять уведомления без кнопок сайта.</p>
        <div className="msg-actions">
          {canSuggestOrigin && !platformUrl.trim() && <button type="button" className="msg-link" disabled={busy}
            onClick={() => setPlatformUrl(window.location.origin)}>Подставить текущий адрес</button>}
          <button type="submit" className="msg-primary" disabled={busy}>Сохранить адрес</button>
        </div>
      </form>
    </>}
    {status?.warning && <p role="alert">{status.warning}</p>}
    {busy && <p role="status">Проверяем соединение…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error} <button type="button" className="msg-link" onClick={() => update()}>Обновить</button></p>}
  </div>;
}
