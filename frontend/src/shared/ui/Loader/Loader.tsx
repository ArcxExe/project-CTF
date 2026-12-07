export interface LoaderProps {
  label?: string;
}

export const Loader = ({ label = "Загрузка..." }: LoaderProps) => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-[180px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
  >
    <div
      aria-hidden="true"
      className="h-7 w-7 animate-spin rounded-full border-[3px] border-border border-t-primary"
    />
    <span>{label}</span>
  </div>
);
