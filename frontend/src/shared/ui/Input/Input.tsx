import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/shared/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = ({ label, error, className, id, "aria-describedby": ariaDescribedBy, ...props }: InputProps) => {
  const generatedId = useId();
  const errorId = `${id ?? generatedId}-error`;
  const describedBy = error
    ? [ariaDescribedBy, errorId].filter(Boolean).join(" ")
    : ariaDescribedBy;

  return (
    <label className="ui-field">
      {label && <span className="ui-field__label">{label}</span>}
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn("ui-input", error && "ui-input--error", className)}
        {...props}
      />
      {error && (
        <span id={errorId} role="alert" className="ui-field__error">
          {error}
        </span>
      )}
    </label>
  );
};
