import { useEffect, useRef, useState } from "react";
import { ExternalLink, Send, UserRound } from "lucide-react";
import { errorText, request, type Telegram } from "./model";
import { useAuthStore } from "@/features/auth/model/authStore";
import { WritingSettings } from "./WritingSettings";
import { BotSettings } from "./BotSettings";
import { ClearHistory } from "./ClearHistory";
import { refreshChat } from "./updates";

export function parseTelegramBotUsername(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.hostname !== "t.me") return null;
    const name = parsed.pathname.replace(/^\/+/, "");
    return /^[a-z0-9_]{2,29}bot$/i.test(name) ? name : null;
  } catch {
    return null;
  }
}

export function Settings({
  initialTab,
  visibleTabs,
}: {
  initialTab?: string;
  visibleTabs?: string[];
} = {}) {
  const admin = useAuthStore(s => s.currentUser?.backendRole === "ADMIN");
  const allTabs = ["Мой Telegram", "Моё имя", "Кто может писать", ...(admin ? ["Бот и прокси", "Очистка истории"] : [])];
  const tabs = visibleTabs ? allTabs.filter(name => visibleTabs.includes(name)) : allTabs;
  const fallbackTab = tabs[0] ?? "Мой Telegram";
  const resolvedInitialTab = initialTab && tabs.includes(initialTab) ? initialTab : fallbackTab;
  const [tab, change] = useState(resolvedInitialTab);
  const activeTab = tabs.includes(tab) ? tab : resolvedInitialTab;
  return <div className="msg-controls">
    {tabs.length > 1 && (
      <div className="msg-tabs">
        {tabs.map(name =>
          <button type="button" key={name} aria-pressed={activeTab === name} onClick={() => change(name)}>{name}</button>)}
      </div>
    )}
    {activeTab === "Моё имя" ? <ChatName /> :
      activeTab === "Кто может писать" ? <WritingSettings /> :
      admin && activeTab === "Очистка истории" ? <ClearHistory /> :
      admin && activeTab === "Бот и прокси" ? <BotSettings /> : <PersonalTelegram admin={admin} />}
  </div>;
}

type NameSettings = { username: string; displayName: string | null };

function ChatName() {
  const [profile, setProfile] = useState<NameSettings>();
  const [name, edit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [saved, setSaved] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function update(displayName?: string) {
    setBusy(true);
    fail("");
    setSaved(false);
    try {
      const next = displayName === undefined
        ? await request<NameSettings>("/display-name")
        : await request<NameSettings>("/display-name", { displayName }, "PUT");
      if (!mountedRef.current) return;
      setProfile(next);
      edit(next.displayName ?? "");
      if (displayName !== undefined) {
        setSaved(true);
        refreshChat();
      }
    } catch (e) {
      if (mountedRef.current) fail(errorText(e));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }
  useEffect(() => { void update(); }, []);
  const trimmed = name.trim().replace(/ +/g, " ");
  const canSave = !!trimmed && trimmed !== (profile?.displayName ?? profile?.username) && !busy;
  return <form className="msg-controls" onSubmit={e => {
    e.preventDefault();
    if (canSave) void update(trimmed);
  }}>
    <h3><UserRound size={18} aria-hidden="true" /> Моё имя в чате</h3>
    <p>Студенты и коллеги увидят это имя у всех ваших сообщений, включая прежние ответы, рассылки и ответы из Telegram. Логин для входа останется прежним.</p>
    {profile && <>
      <label>Имя в чате
        <input value={name} maxLength={64} disabled={busy} placeholder={profile.username}
          onChange={e => { edit(e.target.value); setSaved(false); fail(""); }} />
      </label>
      <div className="msg-stat">Подпись сообщения<strong>{trimmed || profile.username}</strong></div>
      <div className="msg-actions">
        {profile.displayName && <button type="button" className="msg-link" disabled={busy}
          onClick={() => update("")}>Вернуть логин</button>}
        <button type="submit" className="msg-primary" disabled={!canSave}>Сохранить имя</button>
      </div>
    </>}
    {busy && <p role="status">{profile ? "Сохраняем…" : "Загружаем имя…"}</p>}
    {saved && <p role="status">{profile?.displayName ? "Имя сохранено" : "В чате снова отображается логин"}</p>}
    {error && <p role="alert">{error} {!profile &&
      <button type="button" className="msg-link" onClick={() => update()}>Повторить</button>}</p>}
  </form>;
}

function PersonalTelegram({ admin }: { admin: boolean }) {
  const [state, set] = useState<Telegram>();
  const [url, link] = useState("");
  const [num, number] = useState("");
  const [expired, expire] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    if (!url) return;
    const timer = window.setTimeout(() => expire(true), 5 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [url]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function run(action?: () => Promise<void>) {
    fail("");
    wait(true);
    try {
      await action?.();
      const next = await request<Telegram>("/telegram");
      if (mountedRef.current) set(next);
    } catch (e) {
      if (mountedRef.current) fail(errorText(e));
    } finally {
      if (mountedRef.current) wait(false);
    }
  }
  useEffect(() => { void run(); }, []);
  const botName = url ? parseTelegramBotUsername(url) : null;
  return <div className="msg-controls">
    <h3><Send size={18} aria-hidden="true" /> Telegram</h3>
    <p>На сайте доступна переписка всех групп. В Telegram приходят сообщения только от групп, где вы назначены преподавателем.</p>
    {state && !state.configured && <p>Бот выключен или недоступен. {admin ?
      "Проверьте подключение во вкладке «Бот и прокси»." : "Обратитесь к администратору."}</p>}
    {state?.configured && !state.linked && <>
      <p>Чат на платформе работает без Telegram. Если подключить бота, он будет присылать вам ФИО, курс, группу и текст сообщения студента. Отвечать можно прямо в Telegram.</p>
      {url && !expired && <>
        {botName ? <>
          <ol className="msg-steps">
            <li>Откройте бота по ссылке ниже и нажмите «Старт» в Telegram.</li>
            <li>Бот пришлёт номер вашего чата. Скопируйте цифры из его ответа и вставьте сюда в течение 5 минут.</li>
          </ol>
          <a className="msg-link" href={url} target="_blank" rel="noreferrer">Открыть @{botName} <ExternalLink size={15} aria-hidden="true" /></a>
          <label>Номер чата из сообщения бота
            <input inputMode="numeric" autoComplete="off" placeholder="Только цифры" value={num}
              onChange={e => number(e.target.value.trim())} aria-describedby="msg-chat-help" />
          </label>
          <p id="msg-chat-help">Номер телефона, код входа в Telegram и токен BotFather здесь не нужны.</p>
          <button type="button" className="msg-primary" disabled={busy || !/^[1-9]\d{0,15}$/.test(num) || !Number.isSafeInteger(Number(num))}
            onClick={() => run(() => request("/telegram/confirm", { chatId: Number(num) }))}>Подключить мой чат</button>
        </> : <p role="alert">Некорректная ссылка бота. Обратитесь к администратору.</p>}
      </>}
      {expired && <p role="status">Срок действия ссылки истёк. Получите новую ссылку и снова нажмите «Старт» в Telegram.</p>}
      <button type="button" className={url && !expired ? "msg-link" : "msg-primary"} disabled={busy} onClick={() => run(async () => {
        const nextUrl = (await request<{url: string}>("/telegram/link", {})).url;
        if (!mountedRef.current) return;
        link(nextUrl);
        expire(false);
        number("");
      })}>{url ? "Получить новую ссылку" : "Подключить Telegram"}</button>
    </>}
    {state?.linked && <>
      <p>Личный чат привязан. Для ответа используйте «Ответить» на уведомлении. Для рассылки отправьте боту <strong>/broadcast</strong>.</p>
      {([["enabled", "Уведомления и ответы"], ["includeProfile", "Передавать ФИО, курс и группу"],
        ["includeText", "Передавать текст сообщения"]] as const).map(([key, label]) =>
        <label key={key}><input type="checkbox" checked={state[key]} disabled={busy}
          onChange={e => run(() => request("/telegram", {
            enabled: state.enabled,
            includeProfile: state.includeProfile,
            includeText: state.includeText,
            [key]: e.target.checked,
          }, "PUT"))} /> {label}</label>)}
      <button type="button" className="msg-link" disabled={busy} onClick={() => run(async () => {
        await request("/telegram", undefined, "DELETE");
        if (!mountedRef.current) return;
        link("");
        expire(false);
      })}>Отвязать Telegram</button>
    </>}
    {error && <p role="alert">{error} {!state &&
      <button type="button" className="msg-link" onClick={() => run()}>Повторить</button>}</p>}
  </div>;
}
