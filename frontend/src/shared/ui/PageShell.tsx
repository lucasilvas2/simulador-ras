import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from './cn';

export interface PageShellProps {
  children: ReactNode;
  className?: string;
  wide?: boolean;
}

export function AppHeader({ wide }: { wide?: boolean }) {
  return (
    <header
      className={cn(
        'mx-auto w-full px-4 sm:px-6',
        wide ? 'max-w-[1680px] pt-3' : 'max-w-[1118px] pt-6'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-default bg-bg-surface px-5 py-2.5">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-brand-primary transition-opacity hover:opacity-85"
        >
          <img
            src="/logo-tanque-circular.svg"
            alt=""
            aria-hidden="true"
            className="h-7 w-7 shrink-0"
          />
          <span>Tanque Circular</span>
        </Link>

        <div className="flex items-center gap-4">
          <span className="hidden text-xs text-text-secondary md:inline">
            Simulador RAS · Cultivo Intensivo de Tilápia
          </span>
          <nav aria-label="Navegação principal">
            <Link
              to="/metodologia"
              className="inline-flex h-8 items-center rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-primary transition-colors hover:bg-bg-canvas"
            >
              Metodologia &amp; Arquitetura
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function PortfolioFooter() {
  return (
    <footer className="mx-auto w-full max-w-[1118px] px-4 py-5 sm:px-6">
      <div className="flex flex-col items-center justify-between gap-2 text-xs text-text-muted sm:flex-row">
        <p>Criado por Lucas Silva · Projeto de Portfólio</p>
        <p>Base técnica: Embrapa · FAO · CMFRI</p>
      </div>
    </footer>
  );
}

export function PageShell({ children, className, wide }: PageShellProps) {
  return (
    <div
      className={cn(
        'flex min-h-screen flex-col bg-bg-canvas text-text-primary',
        wide && 'lg:h-screen lg:overflow-hidden'
      )}
    >
      <AppHeader wide={wide} />
      <main
        className={cn(
          'mx-auto min-h-0 w-full flex-1 px-4 py-6 sm:px-6',
          wide ? 'max-w-[1680px]' : 'max-w-[1118px]',
          className
        )}
      >
        {children}
      </main>
      {!wide && <PortfolioFooter />}
    </div>
  );
}
