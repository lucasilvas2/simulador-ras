import { useId, type InputHTMLAttributes } from 'react';
import { cn } from './cn';

export interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  suffix?: string;
}

export function InputField({
  label,
  error,
  hint,
  suffix,
  id,
  className,
  ...props
}: InputFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="text-sm font-medium text-text-primary"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={cn(
            'h-10 w-full rounded-lg border bg-bg-surface px-3 text-sm text-text-primary',
            'placeholder:text-text-muted transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary',
            'disabled:cursor-not-allowed disabled:bg-bg-subtle disabled:opacity-60',
            suffix && 'pr-16',
            error ? 'border-status-critical-fg focus:ring-status-critical-fg' : 'border-border-strong',
            className
          )}
          {...props}
        />
        {suffix && (
          <span
            aria-hidden={true}
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-xs text-text-muted"
          >
            {suffix}
          </span>
        )}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-status-critical-fg">
          {error}
        </p>
      )}
    </div>
  );
}
