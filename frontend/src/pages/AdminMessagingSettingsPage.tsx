import { useAuthStore } from "@/features/auth/model/authStore";
import { Settings } from "@/features/messaging/Settings";
import { Card } from "@/shared/ui/Card/Card";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import "@/features/messaging/messages.css";

export const AdminTelegramSettingsPage = () => {
  const isAdmin = useAuthStore((s) => s.currentUser?.backendRole === "ADMIN");
  const visibleTabs = [...(isAdmin ? ["Бот и прокси"] : []), "Мой Telegram"];
  const initialTab = isAdmin ? "Бот и прокси" : "Мой Telegram";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Настройки Telegram-бота"
        subtitle="Подключение бота, прокси и привязка личного Telegram-чата для уведомлений и ответов."
      />
      <Card>
        <Settings initialTab={initialTab} visibleTabs={visibleTabs} />
      </Card>
    </div>
  );
};

export const AdminChatPolicySettingsPage = () => {
  const isAdmin = useAuthStore((s) => s.currentUser?.backendRole === "ADMIN");
  const visibleTabs = ["Кто может писать", "Моё имя", ...(isAdmin ? ["Очистка истории"] : [])];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Права на переписку"
        subtitle="Управление ограничениями на отправку сообщений, отображаемым именем и историей переписки."
      />
      <Card>
        <Settings initialTab="Кто может писать" visibleTabs={visibleTabs} />
      </Card>
    </div>
  );
};
