import { Modal } from "@/shared/ui/Modal/Modal";
import { NotificationPreferencesPanel } from "./NotificationPreferencesPanel";

interface NotificationSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function NotificationSettingsModal({ open, onClose }: NotificationSettingsModalProps) {
  return (
    <Modal open={open} title="Настройки уведомлений" onClose={onClose}>
      <NotificationPreferencesPanel compact />
    </Modal>
  );
}
