import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { RoleGuard } from "@/features/auth/ui/RoleGuard";
import { LoginPage } from "@/pages/LoginPage";
import { Revision, useChatUpdates } from "./updates";
import { useAuthStore } from "@/features/auth/model/authStore";
import * as api from "@/shared/api/client";
import { defaultFilters, filterContacts, type Contact } from "./model";
import MessagesPage from "./MessagesPage";

const base: Contact = {
  studentId: "one", accountId: "student", teacherId: "teacher", fullName: "Иван Петров",
  studentCode: "2025", groupId: "g", groupName: "ИВТ-24", flowName: "ИТ", studyYear: 2, pairNumber: 1,
  teacherName: "Преподаватель", conversationId: "c", unread: 2, pinned: false, waiting: true,
  preview: "Тест", sentAt: "2026-01-05T12:00:00Z", fromTeacher: false,
};
const other = { ...base, studentId: "two", conversationId: "d", groupId: "b", unread: 0, pinned: true,
  waiting: false, fullName: "Анна Колесова", studyYear: 3 };
const history = { messages: [{ id: 1, body: "Добрый день", sentAt: base.sentAt, fromTeacher: false }],
  selfRead: 0, peerRead: 0, older: false, newer: false };

function mount(teacher = true) {
  useAuthStore.setState({ currentUser: {
    id: teacher ? "teacher" : "student", role: teacher ? "admin" : "participant", fullName: "Тест", email: "", isBlocked: false,
  } });
  const call = vi.spyOn(api, "apiRequest").mockImplementation(async path =>
    path === "/api/messages" ? (teacher ? [other, base] : [base]) : path.includes("history") ? history : undefined);
  render(<MemoryRouter><MessagesPage /></MemoryRouter>);
  return call;
}

afterEach(() => { vi.restoreAllMocks(); useAuthStore.setState({ currentUser: null, isAuthenticated: false, isSessionHydrated: false }); });

describe("Переписка", () => {
  it.each(["ADMIN", "INSTRUCTOR"] as const)("lets %s preview, save and reset a personal chat name", async role => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", backendRole: role, fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(api,"apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/display-name") return {
        username: "teacher", displayName: options?.body ? JSON.parse(String(options.body)).displayName || null : null,
      };
      return { configured: false };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(screen.getByText("Моё имя"));
    const field = await screen.findByLabelText("Имя в чате");
    expect(field).toHaveAttribute("maxlength","64");
    expect(screen.getByText("Сохранить имя")).toBeDisabled();
    fireEvent.change(field, { target: { value: "  Иван  Сергеевич  " } });
    expect(screen.getByText("Иван Сергеевич")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Сохранить имя"));
    await screen.findByText("Имя сохранено");
    expect(call).toHaveBeenCalledWith("/api/messages/display-name", {
      method: "PUT", body: JSON.stringify({ displayName: "Иван Сергеевич" }),
    });
    fireEvent.click(screen.getByText("Вернуть логин"));
    await screen.findByText("В чате снова отображается логин");
    expect(field).toHaveValue("");
    expect(screen.getByText("teacher")).toBeInTheDocument();
  });

  it("updates existing signatures without replacing the open student conversation or losing a draft", async () => {
    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api,"apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path.endsWith("after=1")) return { ...history, messages: [], authors: { two: "Анна П." } };
      return { ...history, messages: [{ ...history.messages[0], fromTeacher: true,
        authorId: "two", authorName: "instructor", broadcast: true }] };
    });
    const page = (n: number) => <MemoryRouter><Revision.Provider value={n}><MessagesPage /></Revision.Provider></MemoryRouter>;
    const view = render(page(0));
    await screen.findByText(/instructor · Рассылка/);
    fireEvent.change(screen.getByLabelText("Сообщение"), { target: { value: "Черновик" } });
    view.rerender(page(1));
    await screen.findByText(/Анна П. · Рассылка/);
    expect(screen.queryByText(/instructor · Рассылка/)).toBeNull();
    expect(screen.getByLabelText("Сообщение")).toHaveValue("Черновик");
  });

  it("previews and clears only the chosen student after confirmation", async () => {
    const call = mount();
    fireEvent.click(await screen.findByText("Иван Петров"));
    await screen.findByText("Добрый день");
    const target = { scope: "STUDENT", conversationId: "c" };
    call.mockResolvedValueOnce({ students: 1, messages: 4, through: 8 });
    fireEvent.click(screen.getByTitle("Очистить историю студента"));
    await screen.findByText("Сообщений к удалению — 4");
    expect(call).toHaveBeenLastCalledWith("/api/messages/history/preview-clear", {
      method: "POST", body: JSON.stringify(target),
    });
    fireEvent.click(screen.getByText("Отмена"));
    expect(call.mock.calls.some(([path]) => path.endsWith("/clear"))).toBe(false);
    call.mockResolvedValueOnce({ students: 1, messages: 4, through: 8 });
    fireEvent.click(screen.getByTitle("Очистить историю студента"));
    fireEvent.click(await screen.findByText("Удалить переписку"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("/api/messages/history/clear", {
      method: "POST", body: JSON.stringify({ target, through: 8, messages: 4, confirmation: "" }),
    });
  });

  it("requires ADMIN and typing the confirmation before clearing all groups", async () => {
    useAuthStore.setState({ currentUser: {
      id: "admin", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [other, base];
      if (path === "/api/messages/telegram") return { configured: false };
      if (path === "/api/messages/history/preview-clear") return { students: 2, messages: 14, through: 25 };
      return undefined;
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(screen.getByText("Очистка истории"));
    const button = await screen.findByText("Удалить все переписки");
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/введите УДАЛИТЬ/), { target: { value: "УДАЛИТЬ" } });
    fireEvent.click(button);
    await screen.findByText(/Удалено сообщений/);
    expect(call).toHaveBeenCalledWith("/api/messages/history/clear", {
      method: "POST", body: JSON.stringify({ target: { scope: "ALL" }, through: 25, messages: 14, confirmation: "УДАЛИТЬ" }),
    });
  });

  it("hides global history clearing from instructors", async () => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", backendRole: "INSTRUCTOR", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path =>
      path === "/api/messages" ? [base] : { configured: false });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    expect(screen.queryByText("Очистка истории")).toBeNull();
  });

  it("works in non-secure HTTP contexts when crypto.randomUUID is unavailable", async () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        getRandomValues: (arr: Uint8Array) => originalCrypto.getRandomValues(arr),
      },
    });
    try {
      const call = mount();
      fireEvent.click(await screen.findByText("Рассылка"));
      fireEvent.change(screen.getByLabelText("Текст рассылки"), { target: { value: "Объявление по HTTP" } });
      fireEvent.click(screen.getByText("Проверить · 2"));
      call.mockResolvedValueOnce({ delivered: 2 });
      fireEvent.click(screen.getByText("Отправить · 2"));
      await screen.findByText("Рассылка отправлена");
      const sent = call.mock.calls.find(([path]) => path.endsWith("/broadcasts"));
      const parsed = JSON.parse(String(sent?.[1]?.body));
      expect(parsed.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      Object.defineProperty(globalThis, "crypto", { configurable: true, value: originalCrypto });
    }
  });

  it("handles Thread pagination without redundant after-fetches and jumps to latest on send", async () => {
    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path.endsWith("/history")) return {
        messages: [{ id: 10, body: "Старое", sentAt: base.sentAt, fromTeacher: true }],
        selfRead: 0, peerRead: 0, older: true, newer: true, firstId: 1,
      };
      if (path.includes("before=10")) return {
        messages: [{ id: 5, body: "Ещё старше", sentAt: base.sentAt, fromTeacher: true }],
        selfRead: 0, peerRead: 0, older: false, newer: true, firstId: 1,
      };
      if (path.includes("before=9007199254740991")) return {
        messages: [{ id: 200, body: "Моё новое сообщение", sentAt: base.sentAt, fromTeacher: false }],
        selfRead: 0, peerRead: 0, older: true, newer: false, firstId: 1,
      };
      return undefined;
    });
    const page = (n: number) => <MemoryRouter><Revision.Provider value={n}><MessagesPage /></Revision.Provider></MemoryRouter>;
    const view = render(page(0));
    await screen.findByText("Старое");

    // Background revision when newer===true must not auto-load ?after=
    view.rerender(page(1));
    await new Promise(r => setTimeout(r, 20));
    expect(call.mock.calls.some(([p]) => p.includes("after="))).toBe(false);

    // Clicking earlier loads older page without triggering ?after=
    fireEvent.click(screen.getByText("Загрузить предыдущие"));
    await screen.findByText("Ещё старше");
    await new Promise(r => setTimeout(r, 20));
    expect(call.mock.calls.some(([p]) => p.includes("after="))).toBe(false);

    // Sending while newer===true triggers jump to latest page
    fireEvent.change(screen.getByLabelText("Сообщение"), { target: { value: "Моё новое сообщение" } });
    fireEvent.click(screen.getByTitle("Отправить"));
    await waitFor(() => expect(call).toHaveBeenCalledWith("/api/messages/c/send",
      { method: "POST", body: JSON.stringify({ body: "Моё новое сообщение" }) }));
    view.rerender(page(2));
    await screen.findByText("Моё новое сообщение");
    expect(call.mock.calls.some(([p]) => p.includes("before=9007199254740991"))).toBe(true);
  });

  it("renders a safe error instead of crashing on a malformed Telegram link URL", async () => {
    useAuthStore.setState({ currentUser: {
      id: "admin", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/telegram/link") return { url: "not-a-valid-url" };
      return { configured: true, linked: false, enabled: true, includeProfile: true, includeText: true };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(await screen.findByText("Подключить Telegram"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Некорректная ссылка бота/);
  });

  it("switches polling interval to 10s when SSE onFallback fires", async () => {
    vi.useFakeTimers();
    const disconnect = vi.fn();
    vi.spyOn(api.authTokenStorage, "get").mockReturnValue("session");
    vi.stubGlobal("EventSource", class {});
    const stream = vi.spyOn(api, "connectSseStream").mockReturnValue(disconnect);
    const call = vi.spyOn(api, "apiRequest").mockResolvedValue(0);
    function Counter() {
      const { unread } = useChatUpdates("teacher");
      return <span>{unread}</span>;
    }
    try {
      const view = render(<Counter />);
      expect(call).toHaveBeenCalledTimes(1);
      act(() => stream.mock.calls[0][1]?.onFallback?.());
      await act(async () => { vi.advanceTimersByTime(10000); });
      expect(call).toHaveBeenCalledTimes(2);
      view.unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("drops cached messages after a staff clear and keeps new messages in a student tab", async () => {
    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => path === "/api/messages" ? [base] :
      path.endsWith("after=1") ? { ...history, firstId: 2, messages: [{ ...history.messages[0], id: 2, body: "Новое" }] } : history);
    const page = (n: number) => <MemoryRouter><Revision.Provider value={n}><MessagesPage /></Revision.Provider></MemoryRouter>;
    const view = render(page(0));
    await screen.findByText("Добрый день");
    expect(screen.queryByTitle("Очистить историю студента")).toBeNull();
    view.rerender(page(1));
    await screen.findByText("Новое");
    expect(screen.queryByText("Добрый день")).toBeNull();
  });

  it("keeps history readable and removes the student composer when writing is disabled", async () => {
    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path =>
      path === "/api/messages" ? [{ ...base, studentCanWrite: false }] : history);
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    expect(await screen.findByText("Добрый день")).toBeInTheDocument();
    expect(screen.getByText(/доступна для чтения/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Сообщение")).toBeNull();
    expect(screen.queryByTitle("Отправить")).toBeNull();
  });

  it("lets instructors restrict writing but hides the server credentials tab", async () => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", backendRole: "INSTRUCTOR", fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(api,"apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/writing") return {
        allowed: true, groups: [{ id: "g", name: "ИВТ", allowed: true }],
        students: [{ id: "one", groupId: "g", fullName: "Иван", allowed: true }],
      };
      return { configured: false };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    expect(screen.queryByText("Бот и прокси")).toBeNull();
    fireEvent.click(screen.getByText("Кто может писать"));
    fireEvent.change(await screen.findByLabelText("Группа"), { target: { value: "g" } });
    fireEvent.click(screen.getByLabelText("Разрешить группе писать"));
    await screen.findByText("Изменения сохранены");
    expect(call).toHaveBeenCalledWith("/api/messages/writing", {
      method: "PUT", body: JSON.stringify({ scope: "GROUP", id: "g", allowed: false }),
    });
  });

  it("refreshes the selected group's writing switch after a colleague changes it", async () => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", backendRole: "INSTRUCTOR", fullName: "Тест", email: "", isBlocked: false,
    } });
    let allowed = true;
    vi.spyOn(api,"apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/writing") return {
        allowed: true, groups: [{ id: "g", name: "ИВТ", allowed }], students: [],
      };
      return { configured: false };
    });
    const page = (n: number) => <MemoryRouter><Revision.Provider value={n}><MessagesPage /></Revision.Provider></MemoryRouter>;
    const view = render(page(0));
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(screen.getByText("Кто может писать"));
    fireEvent.change(await screen.findByLabelText("Группа"), { target: { value: "g" } });
    expect(screen.getByLabelText("Разрешить группе писать")).toBeChecked();
    allowed = false;
    view.rerender(page(1));
    await waitFor(() => expect(screen.getByLabelText("Разрешить группе писать")).not.toBeChecked());
    expect(screen.getByLabelText("Группа")).toHaveValue("g");
  });

  it("requires a verified proxy before the admin can enter a token", async () => {
    useAuthStore.setState({ currentUser: {
      id: "admin", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(api,"apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/telegram/server") return { managed: true, status: {
        username: "test_bot", connected: false,
        proxy: options?.method === "PUT" ? { type: "socks5", ip: "1.1.1.1", port: 1080, authenticated: true } : null,
      } };
      return { configured: false };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(screen.getByText("Бот и прокси"));
    const select = await screen.findByLabelText("Тип прокси");
    expect(screen.queryByLabelText("Токен Bot API из BotFather")).toBeNull();
    fireEvent.change(select, { target: { value: "socks5" } });
    for (const [label,value] of [["Публичный IPv4-адрес","1.1.1.1"],["Порт","1080"],["Логин","demo"],["Пароль","secret"]]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByText("Проверить и сохранить прокси"));
    expect(await screen.findByLabelText("Токен Bot API из BotFather")).toHaveAttribute("type","password");
    expect(screen.getByText("Сменить прокси")).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith("/api/messages/telegram/server", {
      method: "PUT", body: JSON.stringify({ action: "proxy", type: "socks5", ip: "1.1.1.1", port: 1080,
        login: "demo", password: "secret", serverName: "" }),
    });
  });

  it("supports zero-config direct connection, auto-discovered bot username and platform URL in admin panel", async () => {
    useAuthStore.setState({ currentUser: {
      id: "admin", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    let status = {
      username: "", usernamePinned: false, direct: false, proxy: null, platformUrl: "", connected: false, paused: false,
    };
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async (path, options) => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/telegram/server") {
        if (options?.method === "PUT") {
          const payload = JSON.parse(String(options.body));
          if (payload.action === "direct") status = { ...status, direct: true, proxy: null };
          if (payload.action === "connect") status = { ...status, connected: true, username: "auto_bot" };
          if (payload.action === "platform") status = { ...status, platformUrl: payload.platformUrl };
        }
        return { managed: true, status };
      }
      return { configured: false };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(screen.getByText("Бот и прокси"));
    fireEvent.click(await screen.findByRole("button", { name: "Прямое подключение" }));
    fireEvent.click(screen.getByRole("button", { name: "Проверить и включить прямое подключение" }));
    expect(await screen.findByText(/Имя бота определится автоматически/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Токен Bot API из BotFather"), { target: { value: "123456:" + "a".repeat(35) } });
    fireEvent.click(screen.getByRole("button", { name: "Подключить бота" }));
    expect(await screen.findByText(/2\. Бот @auto_bot/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Адрес платформы (HTTPS)"), { target: { value: "https://ctf.example.edu" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить адрес" }));
    await screen.findByText("Адрес платформы сохранён");
    expect(call).toHaveBeenCalledWith("/api/messages/telegram/server", {
      method: "PUT", body: JSON.stringify({ action: "platform", platformUrl: "https://ctf.example.edu" }),
    });
  });

  it("lets admin connect their personal Telegram chat without managing groups", async () => {
    useAuthStore.setState({ currentUser: {
      id: "admin", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    let linked = false;
    const call = vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      if (path === "/api/messages/telegram/link") return { url: "https://t.me/demo_bot?start=example" };
      if (path === "/api/messages/telegram/confirm") linked = true;
      return { configured: true, linked, enabled: true, includeProfile: true, includeText: true };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    fireEvent.click(await screen.findByTitle("Настройки чата и Telegram"));
    fireEvent.click(await screen.findByText("Подключить Telegram"));
    expect(await screen.findByRole("link", { name: /@demo_bot/ })).toHaveAttribute("href", "https://t.me/demo_bot?start=example");
    expect(screen.queryByText("Курс и преподаватель группы")).toBeNull();
    expect(call.mock.calls.some(([path]) => path.includes("/routing"))).toBe(false);
    const input = screen.getByLabelText("Номер чата из сообщения бота");
    const button = screen.getByText("Подключить мой чат");
    expect(button).toBeDisabled();
    fireEvent.change(input, { target: { value: " 123456789 " } });
    fireEvent.click(button);
    expect(await screen.findByText("Отвязать Telegram")).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith("/api/messages/telegram/confirm", { method: "POST", body: '{"chatId":123456789}' });
  });

  it("refreshes unread totals over SSE outside the chat and releases the stream", async () => {
    const disconnect = vi.fn();
    vi.spyOn(api.authTokenStorage, "get").mockReturnValue("session");
    vi.stubGlobal("EventSource", class {});
    const stream = vi.spyOn(api, "connectSseStream").mockReturnValue(disconnect);
    const call = vi.spyOn(api, "apiRequest").mockResolvedValueOnce(1).mockResolvedValueOnce(3);
    function Counter() {
      const { unread } = useChatUpdates("teacher");
      return <span>{unread}</span>;
    }
    try {
      const view = render(<Counter />);
      expect(await screen.findByText("1")).toBeInTheDocument();
      expect(stream.mock.calls[0][0]).toBe("/api/messages/events");
      act(() => stream.mock.calls[0][1]?.events?.refresh(new MessageEvent("refresh")));
      expect(await screen.findByText("3")).toBeInTheDocument();
      expect(call).toHaveBeenCalledTimes(2);
      view.unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps the Telegram destination across sign-in", async () => {
    useAuthStore.setState({ isSessionHydrated: true });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => path === "/api/messages" ? [base] : history);
    render(<MemoryRouter initialEntries={["/admin/messages?student=one"]}>
      <Routes>
        <Route path="/admin/messages" element={<RoleGuard allowedRoles={["admin"]}><MessagesPage /></RoleGuard>} />
        <Route path="/login" element={<LoginPage />} />
      </Routes>
    </MemoryRouter>);
    await screen.findByRole("button", { name: /Войти/ });
    act(() => useAuthStore.setState({ isAuthenticated: true, currentUser: {
      id: "teacher", role: "admin", fullName: "Тест", email: "", isBlocked: false,
    } }));
    expect(await screen.findByText("Добрый день")).toBeInTheDocument();
  });
  it("puts unread above pinned, sorts by time, and combines search, course and groups", () => {
    const latest = { ...base, studentId: "three", sentAt: "2026-01-06T12:00:00Z", groupId: "c" };
    expect(filterContacts([other, base, latest], defaultFilters)).toEqual([latest, base, other]);
    expect(filterContacts([base, other, latest], { ...defaultFilters, year: "2", groups: ["g", "b"],
      search: "пет 2025", answer: "waiting", start: "2026-01-04", end: "2026-01-05" })).toEqual([base]);
    expect(filterContacts([base, other], { ...defaultFilters, tab: "pinned" })).toEqual([other]);
  });

  it("does not mark an unopened conversation as read and sends only to the selected student", async () => {
    const call = mount();
    expect(await screen.findByLabelText("Непрочитанных: 2")).toBeInTheDocument();
    expect(call).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Иван Петров"));
    expect(await screen.findByText("Добрый день")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Сообщение"), { target: { value: "Только Ивану" } });
    fireEvent.click(screen.getByTitle("Отправить"));
    await waitFor(() => expect(call).toHaveBeenCalledWith("/api/messages/c/send",
      { method: "POST", body: JSON.stringify({ body: "Только Ивану" }) }));
  });

  it("identifies the other teacher in a shared inbox instead of attributing their answer to me", async () => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockResolvedValue([
      { ...base, fromTeacher: true, preview: "От коллеги", previewAuthor: "instructor" },
      { ...other, fromTeacher: true, preview: "Мой ответ", ownPreview: true },
    ]);
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    expect(await screen.findByText("instructor: От коллеги")).toBeInTheDocument();
    expect(screen.getByText("Вы: Мой ответ")).toBeInTheDocument();
  });

  it("limits a broadcast to the search results when selecting matches", async () => {
    const call = mount();
    fireEvent.click(await screen.findByText("Рассылка"));
    fireEvent.click(screen.getByText("Получатели · 2 из 2"));
    fireEvent.change(screen.getByLabelText("Найти в списке"), { target: { value: "Петров" } });
    fireEvent.click(screen.getByText(/Выбрать .*найденных/));
    fireEvent.change(screen.getByLabelText("Текст рассылки"), { target: { value: "Только Ивану" } });
    fireEvent.click(screen.getByText("Проверить · 1"));
    call.mockResolvedValueOnce({ delivered: 1 });
    fireEvent.click(screen.getByText("Отправить · 1"));
    await screen.findByText("Рассылка отправлена");
    const sent = call.mock.calls.find(([path]) => path.endsWith("/broadcasts"));
    expect(JSON.parse(String(sent?.[1]?.body)).recipients).toEqual([expect.objectContaining({ studentId: "one" })]);
  });

  it("uses the filtered audience and sends only after reviewing the recipients", async () => {
    const call = mount();
    fireEvent.click(await screen.findByRole("button", { name: /Непрочитанные/ }));
    fireEvent.click(screen.getByText("Рассылка"));
    expect(screen.getByLabelText("Кому отправить")).toHaveValue("visible");
    expect(screen.getByText("Проверить · 1")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Текст рассылки"), { target: { value: " Завтра зачёт " } });
    fireEvent.click(screen.getByText("Проверить · 1"));
    expect(screen.getByText("Завтра зачёт")).toBeInTheDocument();
    expect(call.mock.calls.some(([path]) => path.endsWith("/broadcasts"))).toBe(false);
    call.mockResolvedValueOnce({ delivered: 1 });
    fireEvent.click(screen.getByText("Отправить · 1"));
    expect(await screen.findByText("Рассылка отправлена")).toBeInTheDocument();
    const sent = call.mock.calls.find(([path]) => path.endsWith("/broadcasts"));
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({
      id: expect.any(String), body: "Завтра зачёт",
      recipients: [{ studentId: "one", accountId: "student", groupId: "g", studyYear: 2, flowName: "ИТ", pairNumber: 1 }],
    });
  });

  it("selects several groups, excludes individuals and preserves the draft on edit", async () => {
    mount();
    fireEvent.click(await screen.findByText("Рассылка"));
    const scope = screen.getByLabelText("Кому отправить");
    expect(scope).toHaveValue("all");
    expect(screen.getAllByText("2 курс · ИВТ-24 · Пара 1").length).toBeGreaterThan(0);
    expect(screen.getByRole("group", { name: "Пары" })).toHaveTextContent("ИВТ-24 · Пара 1");
    fireEvent.change(scope, { target: { value: "groups" } });
    expect(screen.getByText("Проверить · 0")).toBeDisabled();
    screen.getAllByLabelText("ИВТ-24").forEach(input => fireEvent.click(input));
    fireEvent.click(screen.getByText("Получатели · 2 из 2"));
    fireEvent.click(screen.getByRole("checkbox", { name: /Колесова/ }));
    fireEvent.change(screen.getByLabelText("Текст рассылки"), { target: { value: "Тест" } });
    fireEvent.click(screen.getByText("Проверить · 1"));
    fireEvent.click(screen.getByText("Изменить"));
    expect(screen.getByLabelText("Текст рассылки")).toHaveValue("Тест");
    expect(screen.getByText("Проверить · 1")).toBeEnabled();
  });

  it("opens one student thread without a directory or Telegram settings", async () => {
    mount(false);
    expect(await screen.findByText("Добрый день")).toBeInTheDocument();
    expect(screen.queryByLabelText("Поиск студентов")).toBeNull();
    expect(screen.queryByTitle("Настройки чата и Telegram")).toBeNull();
    expect(screen.queryByText("Рассылка")).toBeNull();
    expect(screen.getByLabelText("Отправлено")).toBeInTheDocument();
  });

  it("shows the protect_content notice below the thread header", async () => {
    mount(false);
    expect(await screen.findByText("Добрый день")).toBeInTheDocument();
    expect(screen.getByText("Сообщения защищены от пересылки в Telegram")).toBeInTheDocument();
  });

  it("auto-grows composer textarea from rows=1 up to 120px and resets when cleared", async () => {
    mount(false);
    await screen.findByText("Добрый день");
    const textarea = screen.getByLabelText("Сообщение") as HTMLTextAreaElement;
    expect(textarea).toHaveAttribute("rows", "1");

    let currentScrollHeight = 72;
    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      get: () => currentScrollHeight,
    });

    fireEvent.change(textarea, { target: { value: "Первая строка\nВторая строка\nТретья строка" } });
    expect(textarea.style.height).toBe("72px");

    currentScrollHeight = 220;
    fireEvent.change(textarea, { target: { value: "Много\n".repeat(10) } });
    expect(textarea.style.height).toBe("120px");

    currentScrollHeight = 36;
    fireEvent.change(textarea, { target: { value: "" } });
    expect(textarea.style.height).toBe("36px");
  });

  it("shows floating jump-to-bottom button when scrolled up and scrolls to bottom on click", async () => {
    mount(false);
    await screen.findByText("Добрый день");
    const timeline = screen.getByLabelText("История переписки");

    Object.defineProperty(timeline, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(timeline, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(timeline, "scrollTop", { configurable: true, writable: true, value: 200 });

    const scrollTo = vi.fn();
    timeline.scrollTo = scrollTo;

    expect(screen.queryByRole("button", { name: "Вниз к новым" })).toBeNull();

    fireEvent.scroll(timeline);
    const jumpButton = await screen.findByRole("button", { name: "Вниз к новым" });
    fireEvent.click(jumpButton);
    expect(scrollTo).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });

    timeline.scrollTop = 600;
    fireEvent.scroll(timeline);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Вниз к новым" })).toBeNull());
  });

  it("renders Markdown inside chat bubbles and strips Markdown syntax in inbox previews", async () => {
    useAuthStore.setState({ currentUser: {
      id: "teacher", role: "admin", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") {
        return [{ ...base, preview: "**Важный** `код` [ссылка](https://example.com)" }];
      }
      return {
        messages: [{
          id: 1,
          body: "**Важный** текст и `print(1)` и [документация](https://example.com)",
          sentAt: base.sentAt,
          fromTeacher: false,
        }],
        selfRead: 0, peerRead: 0, older: false, newer: false,
      };
    });
    render(<MemoryRouter><MessagesPage /></MemoryRouter>);

    expect(await screen.findByText("Важный код ссылка")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Иван Петров"));

    const bold = await screen.findByText("Важный");
    expect(bold.tagName).toBe("STRONG");
    const code = screen.getByText("print(1)");
    expect(code.tagName).toBe("CODE");
    const link = screen.getByRole("link", { name: "документация" });
    expect(link).toHaveAttribute("href", "https://example.com");
  });

  it("shows photo thumbnail before sending, renders received image without duplicate filename, and opens lightbox modal", async () => {
    const createUrl = vi.fn(() => "blob:mock-photo");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["img-bytes"], { type: "image/png" }),
    } as Response);

    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      return {
        messages: [{
          id: 1,
          body: "screen.png",
          sentAt: base.sentAt,
          fromTeacher: true,
          attachments: [{ id: "att-img", fileName: "screen.png", contentType: "image/png", sizeBytes: 2048 }],
        }],
        selfRead: 0, peerRead: 0, older: false, newer: false,
      };
    });

    const { container } = render(<MemoryRouter><MessagesPage /></MemoryRouter>);

    const photo = await screen.findByRole("img", { name: "screen.png" });
    expect(photo).toHaveAttribute("src", "blob:mock-photo");
    expect(fetchMock).toHaveBeenCalled();

    // Opening photo preview modal
    fireEvent.click(screen.getByRole("button", { name: "Открыть фото screen.png" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector('img[alt="screen.png"]')).toHaveAttribute("src", "blob:mock-photo");
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Selecting an image in composer shows thumbnail before sending
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const selectedImage = new File(["png"], "draft-photo.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [selectedImage] } });

    expect(await screen.findByRole("img", { name: "draft-photo.png" })).toBeInTheDocument();
    expect(screen.getByText("draft-photo.png")).toBeInTheDocument();
  });

  it("accepts .md files with empty MIME type and renders .md and .pdf attachments in preview modal", async () => {
    const createUrl = vi.fn(() => "blob:mock-pdf");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("att-md")) {
        return {
          ok: true,
          blob: async () => new Blob(["# Заголовок MD\n\nТекст **жирный**"], { type: "text/markdown" }),
        } as Response;
      }
      return {
        ok: true,
        blob: async () => new Blob(["%PDF-1.4"], { type: "application/pdf" }),
      } as Response;
    });

    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      return {
        messages: [
          {
            id: 1,
            body: "notes.md",
            sentAt: base.sentAt,
            fromTeacher: true,
            attachments: [{ id: "att-md", fileName: "notes.md", contentType: "text/markdown", sizeBytes: 512 }],
          },
          {
            id: 2,
            body: "guide.pdf",
            sentAt: base.sentAt,
            fromTeacher: true,
            attachments: [{ id: "att-pdf", fileName: "guide.pdf", contentType: "application/pdf", sizeBytes: 4096 }],
          },
        ],
        selfRead: 0, peerRead: 0, older: false, newer: false,
      };
    });

    const { container } = render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    await screen.findAllByText("notes.md");

    // Accepts .md file when browser provides empty MIME type
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const mdFile = new File(["# Hello"], "report.md", { type: "" });
    fireEvent.change(fileInput, { target: { files: [mdFile] } });
    expect(await screen.findByText("report.md")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();

    // Preview Markdown file
    const viewButtons = screen.getAllByRole("button", { name: "Смотреть" });
    expect(viewButtons).toHaveLength(2);
    fireEvent.click(viewButtons[0]);
    const mdDialog = await screen.findByRole("dialog");
    await waitFor(() => expect(mdDialog).toHaveTextContent("Заголовок MD"));
    expect(mdDialog.querySelector("h1")?.textContent).toBe("Заголовок MD");
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Preview PDF file
    fireEvent.click(screen.getAllByRole("button", { name: "Смотреть" })[1]);
    expect(await screen.findByTitle("guide.pdf")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Открыть в новой вкладке" })).toHaveAttribute("href", "blob:mock-pdf");
  });

  it("toggles optional Markdown hint and supports expanded editor modal with preview and send", async () => {
    const call = mount(false);
    await screen.findByText("Добрый день");

    // Hint is hidden by default
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Подсказка по Markdown" }));
    expect(screen.getByRole("note")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Скрыть подсказку" }));
    expect(screen.queryByRole("note")).toBeNull();

    // Draft syncs with expanded editor modal
    const compactInput = screen.getByLabelText("Сообщение");
    fireEvent.change(compactInput, { target: { value: "Привет, **мир**" } });
    fireEvent.click(screen.getByRole("button", { name: "Открыть полный редактор" }));

    const expandedInput = await screen.findByLabelText("Полный редактор сообщения");
    expect(expandedInput).toHaveValue("Привет, **мир**");

    // Formatting button inserts markdown
    fireEvent.click(screen.getByRole("button", { name: "Жирный" }));
    expect((expandedInput as HTMLTextAreaElement).value).toContain("**текст**");

    // Switch to preview tab
    fireEvent.click(screen.getByRole("tab", { name: "Предпросмотр" }));
    expect(await screen.findByText("мир")).toBeInTheDocument();
    expect(screen.getByText("мир").tagName).toBe("STRONG");

    // Send from expanded editor modal and close modal
    const dialog = screen.getByRole("dialog");
    const sendBtn = Array.from(dialog.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Отправить"),
    )!;
    fireEvent.click(sendBtn);
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        "/api/messages/c/send",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("renders right files sidebar with filters, animated jump-to-message, toggle, and omits code button", async () => {
    const createUrl = vi.fn(() => "blob:mock-thumb");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["img"], { type: "image/png" }),
    } as Response);

    useAuthStore.setState({ currentUser: {
      id: "student", role: "participant", fullName: "Тест", email: "", isBlocked: false,
    } });
    vi.spyOn(api, "apiRequest").mockImplementation(async path => {
      if (path === "/api/messages") return [base];
      return {
        messages: [
          {
            id: 10,
            body: "guide.pdf",
            sentAt: base.sentAt,
            fromTeacher: true,
            attachments: [{ id: "att-1", fileName: "guide.pdf", contentType: "application/pdf", sizeBytes: 2048 }],
          },
          {
            id: 11,
            body: "screen.png",
            sentAt: base.sentAt,
            fromTeacher: false,
            attachments: [{ id: "att-2", fileName: "screen.png", contentType: "image/png", sizeBytes: 1024 }],
          },
        ],
        selfRead: 0, peerRead: 0, older: false, newer: false,
      };
    });

    const { container } = render(<MemoryRouter><MessagesPage /></MemoryRouter>);
    await screen.findByText("Файлы и медиа");

    // Composer has "Файл" and "Отправить" buttons and NO "Код" button
    expect(screen.getByRole("button", { name: "Прикрепить файл" })).toHaveTextContent("Файл");
    expect(screen.getByRole("button", { name: "Отправить" })).toHaveTextContent("Отправить");
    expect(screen.queryByRole("button", { name: /Код/i })).toBeNull();

    const sidebar = screen.getByRole("complementary", { name: "Файлы и информация" });
    expect(sidebar).toHaveTextContent("guide.pdf");
    expect(sidebar).toHaveTextContent("screen.png");

    // Filter tabs: Фото / Файлы / Все
    fireEvent.click(screen.getByRole("tab", { name: "Фото" }));
    expect(sidebar).toHaveTextContent("screen.png");
    expect(sidebar).not.toHaveTextContent("guide.pdf");

    fireEvent.click(screen.getByRole("tab", { name: "Файлы" }));
    expect(sidebar).toHaveTextContent("guide.pdf");
    expect(sidebar).not.toHaveTextContent("screen.png");

    fireEvent.click(screen.getByRole("tab", { name: "Все" }));
    expect(sidebar).toHaveTextContent("guide.pdf");
    expect(sidebar).toHaveTextContent("screen.png");

    // Jump to message with highlight animation
    const targetRow = container.querySelector("#msg-10") as HTMLElement;
    const scrollIntoView = vi.fn();
    targetRow.scrollIntoView = scrollIntoView;
    const jumpBtn = Array.from(sidebar.querySelectorAll(".msg-file-item")).find(
      (el) => el.textContent?.includes("guide.pdf"),
    ) as HTMLElement;
    fireEvent.click(jumpBtn);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    await waitFor(() => expect(targetRow.classList.contains("jump-highlight")).toBe(true));

    // Toggle sidebar visibility
    const toggleBtn = screen.getByRole("button", { name: "Файлы и информация" });
    fireEvent.click(toggleBtn);
    expect(sidebar).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".msg-shell.student")).toHaveClass("sidebar-hidden");
    fireEvent.click(toggleBtn);
    expect(sidebar).toHaveAttribute("aria-hidden", "false");
  });
});
