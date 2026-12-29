import { useId, type SelectHTMLAttributes } from 'react';
import { cn } from './cn';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  options?: SelectOption[];
}

export function SelectField({
  label,
  error,
  options,
  id,
  className,
  children,
  ...props
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={selectId}
        className="text-sm font-medium text-text-primary"
      >
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          'h-10 w-full rounded-lg border bg-bg-surface px-3 text-sm text-text-primary',
          'transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary',
          'disabled:cursor-not-allowed disabled:bg-bg-subtle disabled:opacity-60',
          error ? 'border-status-critical-fg focus:ring-status-critical-fg' : 'border-border-strong',
          className
        )}
        {...props}
      >
        {options
          ? options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-status-critical-fg">
          {error}
        </p>
      )}
    </div>
  );
}
