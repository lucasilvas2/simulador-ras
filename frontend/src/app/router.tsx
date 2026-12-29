import { createBrowserRouter, Link } from 'react-router-dom';
import { PresetsPage } from '../features/configuration/pages/PresetsPage';
import { WelcomePage } from '../features/configuration/pages/WelcomePage';
import { WizardPage } from '../features/configuration/pages/WizardPage';
import { LiveRunPage } from '../features/live-run/pages/LiveRunPage';
import { MethodologyPage } from '../features/methodology/pages/MethodologyPage';
import { Card } from '../shared/ui/Card';
import { PageShell } from '../shared/ui/PageShell';

function RoutePlaceholder({ title }: { title: string }) {
  return (
    <PageShell>
      <Card className="space-y-3">
        <h1 className="text-lg font-semibold text-text-primary">{title}</h1>
        <p className="text-sm text-text-secondary">
          Esta tela será implementada nas próximas etapas do plano.
        </p>
        <Link
          to="/"
          className="inline-block text-sm font-medium text-brand-primary hover:underline"
        >
          ← Voltar ao início
        </Link>
      </Card>
    </PageShell>
  );
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <WelcomePage />,
  },
  {
    path: '/metodologia',
    element: <MethodologyPage />,
  },
  {
    path: '/cenarios',
    element: <PresetsPage />,
  },
  {
    path: '/configurar',
    element: <WizardPage />,
  },
  {
    path: '/runs/:runId',
    element: <LiveRunPage />,
  },
  {
    path: '/runs/:runId/relatorio',
    element: <RoutePlaceholder title="Relatório Individual" />,
  },
  {
    path: '/comparar',
    element: <RoutePlaceholder title="Comparação de Execuções" />,
  },
]);
