import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  size?: "md" | "lg" | "xl";
  children?: ReactNode;
}

const sizeClasses: Record<NonNullable<ModalProps["size"]>, string> = {
  md: "sm:max-w-[560px]",
  lg: "sm:max-w-[840px]",
  xl: "sm:max-w-[1120px]",
};

export const Modal = ({ open, title, onClose, children, size = "md" }: ModalProps) => (
  <Dialog.Root
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen) {
        onClose();
      }
    }}
  >
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px]" />
      <Dialog.Content
        aria-describedby={undefined}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border border-border bg-surface text-foreground shadow-soft focus:outline-none sm:w-[calc(100vw-32px)]",
          sizeClasses[size],
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
          <Dialog.Title className="text-base font-semibold leading-snug text-foreground sm:text-lg">
            {title}
          </Dialog.Title>
          <Dialog.Close asChild>
            <button
              type="button"
              aria-label="Закрыть"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-9"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </Dialog.Close>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);
