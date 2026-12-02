import { useState, type FormEvent } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { ThemeToggle } from "@/features/theme/ui/ThemeToggle";
import { useAuthStore } from "@/features/auth/model/authStore";
import { authApi } from "@/shared/api/services/auth";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import "./AppLayout.css";

interface LayoutLink {
  to: string;
  label: string;
}

const adminLinks: LayoutLink[] = [
  { to: "/admin/dashboard", label: "Dashboard" },
  { to: "/admin/progress", label: "Прогресс" },
  { to: "/admin/students", label: "Студенты" },
  { to: "/admin/attendance", label: "Посещаемость" },
  { to: "/admin/groups", label: "Группы" },
  { to: "/admin/streams", label: "Потоки" },
  { to: "/admin/competitions", label: "Соревнования" },
  { to: "/admin/tests", label: "Тесты" },
  { to: "/admin/tasks", label: "Задания" },
  { to: "/admin/rating", label: "Ведомость / Рейтинг" },
  { to: "/admin/labs", label: "Лабораторные" },
  { to: "/admin/grading-scales", label: "Шкала оценок" },
  { to: "/admin/promo-codes", label: "Промокоды" },
  { to: "/admin/analytics", label: "Аналитика" },
];

const participantLinks: LayoutLink[] = [
  { to: "/participant/profile", label: "Профиль" },
  { to: "/participant/competition", label: "Соревнование" },
  { to: "/participant/test", label: "Тест" },
  { to: "/participant/ctf", label: "CTF" },
  { to: "/participant/rating", label: "Рейтинг" },
  { to: "/participant/labs", label: "Лабораторные" },
  { to: "/participant/promo-code", label: "Промокод" },
];

interface RoleLayoutProps {
  links: LayoutLink[];
  navTitle: string;
  roleLabel: string;
}

const RoleLayout = ({ links, navTitle, roleLabel }: RoleLayoutProps) => {
  const { currentUser, logout } = useAuthStore();
  const { push } = useToastStore();
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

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
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="app-brand">
          <strong>CTF Platform</strong>
          <span>{roleLabel}</span>
        </div>

        <nav className="app-nav">
          <span className="app-nav__caption">{navTitle}</span>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `app-nav__link ${isActive ? "is-active" : ""}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div>
            <div className="muted">Текущий пользователь</div>
            <strong>{currentUser?.fullName ?? "Гость"}</strong>
          </div>

          <div className="app-topbar__actions">
            <ThemeToggle />
            {currentUser && (
              <Button variant="secondary" onClick={() => setIsPasswordModalOpen(true)}>
                Сменить пароль
              </Button>
            )}
            <Button variant="secondary" onClick={logout}>
              Выйти
            </Button>
          </div>
        </header>

        <main className="app-content">
          <Outlet />
        </main>
      </div>

      <Modal
        open={isPasswordModalOpen}
        title="Смена пароля"
        onClose={handleClosePasswordModal}
      >
        <form className="page-stack" onSubmit={handlePasswordSubmit}>
          <Input
            label="Текущий пароль"
            type="password"
            maxLength={72}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
          <Input
            label="Новый пароль"
            type="password"
            placeholder="От 8 до 72 символов"
            maxLength={72}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
          <Input
            label="Подтвердите новый пароль"
            type="password"
            maxLength={72}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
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
    </div>
  );
};

export const AdminLayout = () => (
  <RoleLayout links={adminLinks} navTitle="Администрирование" roleLabel="Admin workspace" />
);

export const ParticipantLayout = () => (
  <RoleLayout links={participantLinks} navTitle="Участник" roleLabel="Participant workspace" />
);
