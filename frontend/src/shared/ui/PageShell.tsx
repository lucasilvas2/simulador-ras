import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Waves, BookOpen } from 'lucide-react';
import { cn } from './cn';

export interface PageShellProps {
  children: ReactNode;
  className?: string;
}

export function AppHeader() {
  return (
    <header className="border-b border-border-default bg-bg-surface">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-text-primary hover:opacity-90"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-subtle text-brand-primary">
            <Waves className="h-5 w-5" aria-hidden={true} />
          </span>
          <div className="flex flex-col">
            <span className="text-sm font-semibold leading-tight">
              Simulador RAS
            </span>
            <span className="text-xs text-text-muted">
              Digital Twin · Tilápia
            </span>
          </div>
        </Link>

        <nav aria-label="Navegação principal" className="flex items-center gap-4">
          <Link
            to="/metodologia"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-subtle hover:text-text-primary"
          >
            <BookOpen className="h-4 w-4 text-brand-primary" aria-hidden={true} />
            <span>Metodologia &amp; Arquitetura</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function PortfolioFooter() {
  return (
    <footer className="border-t border-border-default bg-bg-surface py-6">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs text-text-muted sm:flex-row sm:px-6 lg:px-8">
        <p>
          Simulador RAS — Ambiente Educacional e de Portfólio em Aquicultura de
          Recirculação
        </p>
        <p>Base técnica: Embrapa, FAO e CMFRI</p>
      </div>
    </footer>
  );
}

export function PageShell({ children, className }: PageShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-bg-canvas text-text-primary">
      <AppHeader />
      <main
        className={cn(
          'mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8',
          className
        )}
      >
        {children}
      </main>
      <PortfolioFooter />
    </div>
  );
}
