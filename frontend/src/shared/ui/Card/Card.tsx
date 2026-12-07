import type { PropsWithChildren } from "react";
import { cn } from "@/shared/lib/cn";

export interface CardProps extends PropsWithChildren {
  className?: string;
}

export const Card = ({ children, className }: CardProps) => (
  <section
    className={cn(
      "min-w-0 max-w-full rounded-md border border-border bg-surface p-4 shadow-soft sm:p-5",
      className,
    )}
  >
    {children}
  </section>
);
