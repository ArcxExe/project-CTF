import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/cn";

export interface PortalDropdownTriggerProps {
  ref: RefObject<HTMLButtonElement>;
  isOpen: boolean;
  toggle: () => void;
}

export interface PortalDropdownProps {
  trigger: (props: PortalDropdownTriggerProps) => ReactNode;
  align?: "left" | "right";
  minWidth?: number;
  ariaLabel?: string;
  children: (close: () => void) => ReactNode;
}

interface MenuCoords {
  top: number;
  left: number;
}

const VIEWPORT_MARGIN = 8;
const MENU_OFFSET = 6;

export const PortalDropdown = ({
  trigger,
  align = "right",
  minWidth = 190,
  ariaLabel,
  children,
}: PortalDropdownProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setIsOpen(false);
    setCoords(null);
  }, []);

  const toggle = useCallback(() => {
    setIsOpen((prev) => {
      if (prev) {
        setCoords(null);
      }
      return !prev;
    });
  }, []);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let left = align === "right" ? triggerRect.right - menuRect.width : triggerRect.left;
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportW - menuRect.width - VIEWPORT_MARGIN);
    left = Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft);

    const spaceBelow = viewportH - triggerRect.bottom;
    const spaceAbove = triggerRect.top;
    const shouldFlipUp =
      triggerRect.bottom + MENU_OFFSET + menuRect.height > viewportH - VIEWPORT_MARGIN &&
      spaceAbove > spaceBelow;

    const top = shouldFlipUp
      ? Math.max(VIEWPORT_MARGIN, triggerRect.top - MENU_OFFSET - menuRect.height)
      : Math.min(
          Math.max(VIEWPORT_MARGIN, triggerRect.bottom + MENU_OFFSET),
          Math.max(VIEWPORT_MARGIN, viewportH - menuRect.height - VIEWPORT_MARGIN),
        );

    setCoords({ top, left });
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      close();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      triggerRef.current?.focus();
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      close();
    };

    const handleResize = () => {
      close();
    };

    document.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen, close]);

  return (
    <>
      {trigger({ ref: triggerRef, isOpen, toggle })}
      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              top: coords?.top ?? 0,
              left: coords?.left ?? 0,
              minWidth,
              zIndex: 60,
              visibility: coords ? "visible" : "hidden",
            }}
            className="rounded-xl border border-border bg-[var(--popover-bg)] p-1.5 text-foreground shadow-[var(--popover-shadow)]"
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
};

export interface PortalMenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  danger?: boolean;
  active?: boolean;
}

export const PortalMenuItem = ({
  danger = false,
  active = false,
  disabled = false,
  className,
  children,
  ...props
}: PortalMenuItemProps) => (
  <button
    type="button"
    role="menuitem"
    disabled={disabled}
    className={cn(
      "flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium outline-none transition-colors",
      disabled
        ? "cursor-not-allowed opacity-55"
        : danger
          ? "cursor-pointer text-danger hover:bg-danger/10 focus-visible:bg-danger/10"
          : active
            ? "cursor-pointer bg-surface-hover text-foreground hover:bg-surface-hover focus-visible:bg-surface-hover"
            : "cursor-pointer text-foreground hover:bg-surface-hover focus-visible:bg-surface-hover",
      className,
    )}
    {...props}
  >
    {children}
  </button>
);

export const PortalMenuSeparator = () => (
  <div role="separator" className="my-1 h-px bg-border" />
);
