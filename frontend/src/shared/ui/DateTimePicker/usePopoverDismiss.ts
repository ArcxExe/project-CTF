import { useEffect, type RefObject } from "react";

interface UsePopoverDismissOptions {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export function usePopoverDismiss({
  open,
  containerRef,
  triggerRef,
  onClose,
}: UsePopoverDismissOptions): void {
  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current && !containerRef.current.contains(target)) {
        onClose();
      }
    };

    // Listen on window in capture phase so Escape closes only the popover
    // before Radix Dialog's document-capture listener sees it.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      triggerRef.current?.focus();
    };

    document.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("keydown", handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [open, containerRef, triggerRef, onClose]);
}
