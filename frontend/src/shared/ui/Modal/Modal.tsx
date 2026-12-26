import { useEffect, useId, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/Button/Button";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  size?: "md" | "lg" | "xl";
  children?: ReactNode;
  isDirty?: boolean;
  dirtyConfirmTitle?: string;
  dirtyConfirmDescription?: string;
  closeDisabled?: boolean;
}

const sizeClasses: Record<NonNullable<ModalProps["size"]>, string> = {
  md: "sm:max-w-[560px]",
  lg: "sm:max-w-[840px]",
  xl: "sm:max-w-[1120px]",
};

export const Modal = ({
  open,
  title,
  onClose,
  children,
  size = "md",
  isDirty = false,
  dirtyConfirmTitle = "Несохранённые изменения",
  dirtyConfirmDescription = "Есть несохранённые изменения. Закрыть без сохранения?",
  closeDisabled = false,
}: ModalProps) => {
  const [showDirtyConfirm, setShowDirtyConfirm] = useState(false);
  const dirtyTitleId = useId();
  const dirtyDescriptionId = useId();

  useEffect(() => {
    if (!open || !isDirty) {
      setShowDirtyConfirm(false);
    }
  }, [open, isDirty]);

  const requestClose = () => {
    if (closeDisabled) {
      return;
    }
    if (isDirty) {
      setShowDirtyConfirm(true);
      return;
    }
    onClose();
  };

  const confirmDiscardAndClose = () => {
    setShowDirtyConfirm(false);
    onClose();
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          requestClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (closeDisabled) {
              event.preventDefault();
              return;
            }
            if (showDirtyConfirm) {
              event.preventDefault();
              setShowDirtyConfirm(false);
              return;
            }
            if (isDirty) {
              event.preventDefault();
              setShowDirtyConfirm(true);
            }
          }}
          onPointerDownOutside={(event) => {
            if (closeDisabled) {
              event.preventDefault();
              return;
            }
            if (showDirtyConfirm) {
              event.preventDefault();
              return;
            }
            if (isDirty) {
              event.preventDefault();
              setShowDirtyConfirm(true);
            }
          }}
          onInteractOutside={(event) => {
            if (closeDisabled || showDirtyConfirm || isDirty) {
              event.preventDefault();
            }
          }}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border border-border bg-surface text-foreground shadow-soft focus:outline-none sm:w-[calc(100vw-32px)]",
            sizeClasses[size],
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
            <Dialog.Title className="text-base font-semibold leading-snug text-foreground sm:text-lg">
              {title}
            </Dialog.Title>
            <button
              type="button"
              aria-label="Закрыть"
              disabled={closeDisabled}
              onClick={requestClose}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-55 sm:h-9 sm:w-9"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>

          {showDirtyConfirm && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={dirtyTitleId}
              aria-describedby={dirtyDescriptionId}
              className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
            >
              <div className="w-full max-w-[420px] rounded-md border border-border bg-surface p-5 text-foreground shadow-soft">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-warning/15 text-warning">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 id={dirtyTitleId} className="text-base font-semibold text-foreground">
                      {dirtyConfirmTitle}
                    </h3>
                    <p
                      id={dirtyDescriptionId}
                      className="mt-1.5 text-sm leading-relaxed text-muted-foreground"
                    >
                      {dirtyConfirmDescription}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowDirtyConfirm(false)}
                  >
                    Остаться
                  </Button>
                  <Button type="button" variant="danger" onClick={confirmDiscardAndClose}>
                    Закрыть без сохранения
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
