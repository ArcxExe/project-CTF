import { useEffect, useMemo, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Award,
  BarChart3,
  Bell,
  Bot,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Dices,
  ExternalLink,
  Flag,
  FolderOpen,
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  TrendingUp,
  Trophy,
  User,
  Users,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  ARCH_EASTER_COMMAND_ITEM,
  type CommandItem,
} from "@/features/command-palette/model/commandPaletteTypes";
import {
  CommandPalette,
  CommandPaletteTrigger,
} from "@/features/command-palette/ui/CommandPalette";
import { Revision, useChatUpdates } from "@/features/messaging/updates";
import { useDodepAccess } from "@/features/lottery/model/useDodepAccess";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { SeasonalBrandIcon } from "@/features/seasonal/ui/SeasonalBrandIcon";
import { SeasonalToggle } from "@/features/seasonal/ui/SeasonalToggle";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
import { useWrappedStatus } from "@/features/wrapped/model/useWrappedStatus";
import { authApi } from "@/shared/api/services/auth";
import { cn } from "@/shared/lib/cn";
import { Breadcrumbs, BreadcrumbsProvider } from "@/shared/ui/Breadcrumbs/Breadcrumbs";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import "./AppLayout.css";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  newWindow?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const PLATFORM_BRAND = "CTF Платформа";

const adminGroups: NavGroup[] = [
  {
    title: "Обзор",
    items: [
      { to: "/admin/dashboard", label: "Панель управления", icon: LayoutDashboard },
      { to: "/admin/audit", label: "Журнал аудита", icon: History },
      { to: "/admin/progress", label: "Прогресс", icon: TrendingUp },
    ],
  },
  {
    title: "Учебный процесс",
    items: [
      { to: "/admin/students", label: "Студенты", icon: Users },
      { to: "/admin/messages", label: "Сообщения", icon: MessageSquare },
      { to: "/admin/attendance", label: "Посещаемость", icon: CalendarCheck },
      { to: "/admin/groups", label: "Группы", icon: UsersRound },
      { to: "/admin/streams", label: "Потоки", icon: Layers },
    ],
  },
  {
    title: "Соревнования и контент",
    items: [
      { to: "/admin/competitions", label: "Соревнования", icon: Trophy },
      { to: "/admin/tests", label: "Тесты", icon: ClipboardList },
      { to: "/admin/tasks", label: "Задания", icon: Flag },
      { to: "/admin/materials", label: "Материалы", icon: FolderOpen },
    ],
  },
  {
    title: "Оценки и аналитика",
    items: [
      { to: "/admin/rating", label: "Ведомость / Рейтинг", icon: Award },
      { to: "/admin/grading-scales", label: "Шкала оценок", icon: SlidersHorizontal },
      { to: "/admin/promo-codes", label: "Промокоды", icon: Ticket },
      { to: "/admin/lottery", label: "Додеп / Лотерея", icon: Dices },
      { to: "/admin/analytics", label: "Аналитика", icon: BarChart3 },
      { to: "/admin/wrapped", label: "Итоги семестра", icon: Sparkles },
    ],
  },
  {
    title: "Настройки",
    items: [
      { to: "/admin/settings/telegram", label: "Telegram-бот", icon: Send },
      { to: "/admin/settings/chat-policy", label: "Права на переписку", icon: Shield },
      { to: "/admin/ai-support", label: "ИИ-поддержка", icon: Bot },
    ],
  },
];

const participantGroups = (showDodep: boolean, showWrapped: boolean): NavGroup[] => [
  {
    title: "Обзор",
    items: [
      { to: "/participant/dashboard", label: "Главная", icon: LayoutDashboard },
      ...(showWrapped ? [{ to: "/participant/wrapped", label: "Итоги семестра", icon: Sparkles }] : []),
      { to: "/participant/profile", label: "Профиль", icon: User },
      { to: "/participant/notifications", label: "Уведомления", icon: Bell },
    ],
  },
  {
    title: "Учёба и практика",
    items: [
      { to: "/participant/competition", label: "Соревнование", icon: Trophy },
      { to: "/participant/ctf", label: "CTF-задачи", icon: Flag },
      { to: "/participant/test", label: "Тесты", icon: ClipboardCheck },
      { to: "/participant/rating", label: "Ведомость и ЛР", icon: Award },
      { to: "/participant/materials", label: "Материалы", icon: FolderOpen },
      { to: "/participant/promo-code", label: "Промокоды", icon: Ticket },
      ...(showDodep ? [{ to: "/participant/lottery", label: "Додеп", icon: Dices, newWindow: true }] : []),
    ],
  },
  {
    title: "Общение и помощь",
    items: [
      { to: "/participant/messages", label: "Чат с преподавателем", icon: MessageSquare },
      { to: "/participant/support", label: "ИИ-помощник", icon: Bot },
    ],
  },
];

const EXTRA_SECTION_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: "/participant/notifications", title: "Уведомления" },
  { prefix: "/participant/poker", title: "Покер" },
  { prefix: "/admin/poker", title: "Покер" },
  { prefix: "/participant/drop", title: "CTF-дроп" },
  { prefix: "/admin/drop", title: "CTF-дроп" },
  { prefix: "/participant/roulette", title: "Рулетка" },
  { prefix: "/admin/roulette", title: "Рулетка" },
  { prefix: "/participant/competitions/", title: "Соревнование" },
  { prefix: "/participant/tasks/", title: "CTF" },
];

function resolveActiveSectionTitle(
  pathname: string,
  groups: NavGroup[],
  fallbackTitle: string,
): string {
  for (const group of groups) {
    for (const item of group.items) {
      if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
        return item.label;
      }
    }
  }
  const extra = EXTRA_SECTION_TITLES.find((entry) => pathname.startsWith(entry.prefix));
  if (extra) {
    return extra.title;
  }
  if (pathname === "/admin" || pathname === "/admin/") {
    return "Панель управления";
  }
  if (pathname === "/participant" || pathname === "/participant/") {
    return "Главная";
  }
  return fallbackTitle;
}

const BrandHeader = ({ roleLabel }: { roleLabel: string }) => (
  <div className="flex min-w-0 items-center gap-2.5">
    <SeasonalBrandIcon />
    <div className="min-w-0">
      <div className="truncate text-sm font-bold leading-tight text-foreground">
        {PLATFORM_BRAND}
      </div>
      <div className="truncate text-xs text-muted-foreground">{roleLabel}</div>
    </div>
  </div>
);

const NavGroups = ({
  groups,
  unread,
  onNavigate,
}: {
  groups: NavGroup[];
  unread: number;
  onNavigate?: () => void;
}) => (
  <div className="space-y-5">
    {groups.map((group) => (
      <div key={group.title} className="space-y-1.5">
        <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {group.title}
        </div>
        <div className="space-y-1">
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                target={item.newWindow ? "_blank" : undefined}
                rel={item.newWindow ? "noopener" : undefined}
                title={item.newWindow ? "Открыть в новой вкладке" : undefined}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-[40px] items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-muted font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-primary" : "text-muted-foreground",
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                    {item.to.endsWith("/messages") && unread > 0 && (
                      <span className="ml-auto min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs leading-5 text-white"
                            aria-label={`Непрочитанных сообщений: ${unread}`}>{unread}</span>
                    )}
                    {item.newWindow && <ExternalLink className="ml-auto h-3.5 w-3.5" aria-hidden="true" />}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </div>
    ))}
  </div>
);

interface UserDropdownMenuProps {
  fullName: string;
  email?: string;
  hasUser: boolean;
  onOpenPasswordModal: () => void;
  onLogout: () => void;
}

const UserDropdownMenu = ({
  fullName,
  email,
  hasUser,
  onOpenPasswordModal,
  onLogout,
}: UserDropdownMenuProps) => (
  <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild>
      <button
        type="button"
        aria-label="Меню пользователя"
        className="inline-flex h-10 max-w-[180px] items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="hidden truncate sm:inline">{fullName}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={6}
        className="z-50 min-w-[220px] rounded-md border border-border bg-surface p-1.5 text-foreground shadow-soft"
      >
        <DropdownMenu.Label className="px-2.5 py-2">
          <div className="truncate text-sm font-semibold text-foreground">{fullName}</div>
          {email && <div className="truncate text-xs text-muted-foreground">{email}</div>}
        </DropdownMenu.Label>
        <DropdownMenu.Separator className="my-1 h-px bg-border" />
        {hasUser && (
          <DropdownMenu.Item
            onSelect={onOpenPasswordModal}
            className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-foreground outline-none transition-colors hover:bg-surface-hover focus:bg-surface-hover"
          >
            <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Сменить пароль</span>
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Item
          onSelect={onLogout}
          className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-danger outline-none transition-colors hover:bg-surface-hover focus:bg-surface-hover"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Выйти</span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
);

interface RoleLayoutProps {
  role: "admin" | "participant";
  groups: NavGroup[];
  navTitle: string;
  roleLabel: string;
  showNotifications?: boolean;
}

const buildCommandPages = (groups: NavGroup[], role: "admin" | "participant"): CommandItem[] => {
  const items: CommandItem[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      items.push({
        id: `page:${item.to}`,
        category: "page",
        title: item.label,
        sectionLabel: group.title,
        to: item.to,
        newWindow: item.newWindow,
      });
    }
  }
  if (role === "participant" && !items.some((item) => item.to === "/participant/notifications")) {
    items.push({
      id: "page:/participant/notifications",
      category: "page",
      title: "Уведомления",
      sectionLabel: "Участник",
      to: "/participant/notifications",
    });
  }
  items.push(ARCH_EASTER_COMMAND_ITEM);
  return items;
};

const RoleLayout = ({
  role,
  groups,
  navTitle,
  roleLabel,
  showNotifications = false,
}: RoleLayoutProps) => {
  const { currentUser, logout } = useAuthStore();
  const { revision, unread } = useChatUpdates(currentUser?.id);
  const { push } = useToastStore();
  const location = useLocation();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [location.pathname]);

  const activeSectionTitle = useMemo(
    () => resolveActiveSectionTitle(location.pathname, groups, PLATFORM_BRAND),
    [groups, location.pathname],
  );

  const commandPages = useMemo(() => buildCommandPages(groups, role), [groups, role]);
  const commandScope = useMemo(
    () => (currentUser?.id ? { userId: currentUser.id, role } : null),
    [currentUser?.id, role],
  );

  useEffect(() => {
    document.title =
      activeSectionTitle && activeSectionTitle !== PLATFORM_BRAND
        ? `${activeSectionTitle} — ${PLATFORM_BRAND}`
        : PLATFORM_BRAND;
  }, [activeSectionTitle]);

  const displayName = currentUser?.fullName ?? "Гость";

  const resetPasswordForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleClosePasswordModal = () => {
    setIsPasswordModalOpen(false);
    resetPasswordForm();
  };

  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8 || newPassword.length > 72) {
      push({ title: "Новый пароль должен быть длиной от 8 до 72 символов", variant: "error" });
      return;
    }
    if (newPassword !== confirmPassword) {
      push({ title: "Новый пароль и подтверждение не совпадают", variant: "error" });
      return;
    }

    setIsChangingPassword(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      push({ title: "Пароль успешно изменён", variant: "success" });
      handleClosePasswordModal();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось изменить пароль",
        variant: "error",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-foreground lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-border lg:bg-surface">
        <div className="shrink-0 space-y-3 border-b border-border px-4 py-4">
          <BrandHeader roleLabel={roleLabel} />
          <CommandPaletteTrigger onClick={() => setIsCommandPaletteOpen(true)} />
        </div>

        <nav aria-label={navTitle} className="app-nav-scroll flex-1 overflow-y-auto px-3 py-4">
          <NavGroups groups={groups} unread={unread} />
        </nav>

        <div className="shrink-0 space-y-2.5 border-t border-border p-3">
          <div className="flex items-center gap-1.5">
            <ThemeToggle className="min-w-0 flex-1" />
            <SeasonalToggle variant="full" />
          </div>

          <div className="rounded-sm border border-border bg-muted px-3 py-2.5">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Текущий пользователь
            </div>
            <div className="mt-0.5 truncate text-sm font-semibold text-foreground">
              {displayName}
            </div>
            {currentUser?.email && (
              <div className="truncate text-xs text-muted-foreground">{currentUser.email}</div>
            )}
          </div>

          <div className="grid gap-1.5">
            {currentUser && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidth
                className="justify-start"
                onClick={() => setIsPasswordModalOpen(true)}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Сменить пароль</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              fullWidth
              className="justify-start text-danger"
              onClick={logout}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Выйти</span>
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header
          className={cn(
            "sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 sm:px-4",
            showNotifications ? "lg:px-8" : "lg:hidden",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Открыть меню навигации"
              onClick={() => setIsMobileNavOpen(true)}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight text-foreground">
                {activeSectionTitle}
              </div>
              <div className="truncate text-[11px] leading-tight text-muted-foreground lg:hidden">
                {PLATFORM_BRAND}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <CommandPaletteTrigger
              variant="icon"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="lg:hidden"
            />
            {showNotifications && <NotificationBell />}
            <div className="flex items-center gap-1.5 lg:hidden">
              <ThemeToggle variant="cycle" />
              <SeasonalToggle variant="icon" />
              <UserDropdownMenu
                fullName={displayName}
                email={currentUser?.email}
                hasUser={Boolean(currentUser)}
                onOpenPasswordModal={() => setIsPasswordModalOpen(true)}
                onLogout={logout}
              />
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          <BreadcrumbsProvider>
            <Breadcrumbs />
            <Revision.Provider value={revision}><Outlet /></Revision.Provider>
          </BreadcrumbsProvider>
        </main>
      </div>

      <Dialog.Root open={isMobileNavOpen} onOpenChange={setIsMobileNavOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-border bg-surface text-foreground shadow-soft focus:outline-none lg:hidden"
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
              <BrandHeader roleLabel={roleLabel} />
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Закрыть меню навигации"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Title className="sr-only">{navTitle}</Dialog.Title>

            <nav
              aria-label="Мобильная навигация"
              className="app-nav-scroll flex-1 overflow-y-auto px-3 py-4"
            >
              <NavGroups groups={groups} unread={unread} onNavigate={() => setIsMobileNavOpen(false)} />
            </nav>

            <div className="shrink-0 border-t border-border p-3">
              <div className="flex items-center gap-1.5">
                <ThemeToggle className="min-w-0 flex-1" />
                <SeasonalToggle variant="full" />
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Modal
        open={isPasswordModalOpen}
        title="Смена пароля"
        onClose={handleClosePasswordModal}
        isDirty={Boolean(currentPassword || newPassword || confirmPassword)}
      >
        <form className="grid gap-4" onSubmit={handlePasswordSubmit}>
          <Input
            label="Текущий пароль"
            type="password"
            autoComplete="current-password"
            maxLength={72}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
          <Input
            label="Новый пароль"
            type="password"
            autoComplete="new-password"
            placeholder="От 8 до 72 символов"
            maxLength={72}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
          <Input
            label="Подтвердите новый пароль"
            type="password"
            autoComplete="new-password"
            maxLength={72}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end sm:gap-3">
            <Button type="button" variant="secondary" onClick={handleClosePasswordModal}>
              Отмена
            </Button>
            <Button
              type="submit"
              disabled={isChangingPassword || !currentPassword || !newPassword || !confirmPassword}
            >
              {isChangingPassword ? "Сохраняем..." : "Сохранить пароль"}
            </Button>
          </div>
        </form>
      </Modal>
      <CommandPalette
        open={isCommandPaletteOpen}
        onOpenChange={setIsCommandPaletteOpen}
        pages={commandPages}
        scope={commandScope}
      />
    </div>
  );
};

export const AdminLayout = () => (
  <RoleLayout
    role="admin"
    groups={adminGroups}
    navTitle="Администрирование"
    roleLabel="Панель администратора"
  />
);

export const ParticipantLayout = () => {
  const { status } = useDodepAccess();
  const { status: wrappedStatus } = useWrappedStatus(true);
  const groups = participantGroups(status === "open", wrappedStatus?.available === true);
  return (
    <RoleLayout
      role="participant"
      groups={groups}
      navTitle="Участник"
      roleLabel="Кабинет участника"
      showNotifications
    />
  );
};
