import type { PropsWithChildren } from "react";
import { cn } from "@/shared/lib/cn";

export interface BadgeProps extends PropsWithChildren {
  tone?: "neutral" | "success" | "danger" | "info" | "warning";
  className?: string;
  title?: string;
}

const toneClasses: Record<NonNullable<BadgeProps["tone"]>, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  success: "bg-emerald-500/[0.12] text-success border-emerald-500/25",
  danger: "bg-red-500/[0.12] text-danger border-red-500/25",
  info: "bg-blue-500/[0.12] text-primary border-blue-500/25",
  warning: "bg-amber-500/[0.14] text-warning border-amber-500/30",
};

export const Badge = ({ children, tone = "neutral", className, title }: BadgeProps) => (
  <span
    title={title}
    className={cn(
      "inline-flex min-h-[26px] items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
      toneClasses[tone],
      className,
    )}
  >
    {children}
  </span>
);
