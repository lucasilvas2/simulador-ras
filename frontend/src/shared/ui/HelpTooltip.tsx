import * as Tooltip from '@radix-ui/react-tooltip';
import { HelpCircle } from 'lucide-react';
import { cn } from './cn';

export interface HelpTooltipProps {
  text: string;
  label?: string;
  className?: string;
}

export function HelpTooltip({
  text,
  label = 'Ajuda sobre este parâmetro',
  className,
}: HelpTooltipProps) {
  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={label}
            className={cn(
              'inline-flex h-5 w-5 items-center justify-center rounded-full',
              'text-text-muted hover:bg-bg-subtle hover:text-brand-primary',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary',
              className
            )}
          >
            <HelpCircle className="h-4 w-4" aria-hidden={true} />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-lg border border-border-default bg-text-primary px-3 py-2 text-xs leading-relaxed text-bg-surface shadow-md"
          >
            {text}
            <Tooltip.Arrow className="fill-text-primary" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
