import type { ComponentType } from 'react';
import { AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react';
import type { RasStatus } from '../domain/rasThresholds';
import { cn } from './cn';

export interface StatusBadgeProps {
  status: RasStatus;
  label?: string;
  className?: string;
}

interface StatusVisualConfig {
  defaultLabel: string;
  classes: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const STATUS_CONFIG: Record<RasStatus, StatusVisualConfig> = {
  STABLE: {
    defaultLabel: 'Estável',
    classes: 'bg-status-stable-bg text-status-stable-fg border-status-stable-fg/20',
    Icon: CheckCircle2,
  },
  WARNING: {
    defaultLabel: 'Atenção',
    classes: 'bg-status-warning-bg text-status-warning-fg border-status-warning-fg/20',
    Icon: AlertTriangle,
  },
  CRITICAL: {
    defaultLabel: 'Crítico',
    classes: 'bg-status-critical-bg text-status-critical-fg border-status-critical-fg/20',
    Icon: OctagonAlert,
  },
};

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status];
  const { Icon } = config;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        config.classes,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>{label ?? config.defaultLabel}</span>
    </span>
  );
}
