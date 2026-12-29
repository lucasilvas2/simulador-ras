import type { HTMLAttributes } from 'react';
import { cn } from './cn';

export type CardVariant = 'default' | 'subtle' | 'highlight';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-bg-surface border border-border-default shadow-xs',
  subtle: 'bg-bg-subtle border border-border-default',
  highlight: 'bg-brand-subtle border border-brand-primary/30 shadow-xs',
};

export function Card({ variant = 'default', className, ...props }: CardProps) {
  return (
    <div
      className={cn('rounded-xl p-5', VARIANT_CLASSES[variant], className)}
      {...props}
    />
  );
}
