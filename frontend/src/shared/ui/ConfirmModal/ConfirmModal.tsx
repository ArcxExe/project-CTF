import type { ReactNode } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

const variantConfig = {
  danger: {
    iconWrap: "bg-danger/15 text-danger",
    Icon: AlertTriangle,
    buttonVariant: "danger" as const,
    buttonClassName: "",
  },
  warning: {
    iconWrap: "bg-warning/15 text-warning",
    Icon: AlertTriangle,
    buttonVariant: "primary" as const,
    buttonClassName: "bg-warning text-primary-foreground hover:opacity-90",
  },
  primary: {
    iconWrap: "bg-primary/15 text-primary",
    Icon: Info,
    buttonVariant: "primary" as const,
    buttonClassName: "",
  },
};

export const ConfirmModal = ({
  isOpen,
  title,
  description,
  confirmLabel = "Подтвердить",
  cancelLabel = "Отмена",
  variant = "danger",
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) => {
  const { iconWrap, Icon, buttonVariant, buttonClassName } = variantConfig[variant];

  const handleCancel = () => {
    if (!isLoading) {
      onCancel();
    }
  };

  const handleConfirm = () => {
    if (!isLoading) {
      void onConfirm();
    }
  };

  return (
    <Modal
      open={isOpen}
      title={title}
      onClose={handleCancel}
      size="md"
      closeDisabled={isLoading}
    >
      <div className="space-y-5">
        {description !== undefined && description !== null && (
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm",
                iconWrap,
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 text-sm leading-relaxed text-muted-foreground">
              {description}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end sm:gap-2.5">
          <Button
            type="button"
            variant="secondary"
            disabled={isLoading}
            onClick={handleCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={buttonVariant}
            disabled={isLoading}
            aria-busy={isLoading || undefined}
            className={buttonClassName}
            onClick={handleConfirm}
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
};
