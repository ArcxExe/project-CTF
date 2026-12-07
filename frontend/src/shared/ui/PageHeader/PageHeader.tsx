import type { PropsWithChildren, ReactNode } from "react";

export interface PageHeaderProps extends PropsWithChildren {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export const PageHeader = ({ title, subtitle, actions }: PageHeaderProps) => (
  <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-4">
    <div className="min-w-[240px] flex-1">
      <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[28px] leading-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-[15px]">{subtitle}</p>
      )}
    </div>
    {actions && (
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
    )}
  </div>
);
