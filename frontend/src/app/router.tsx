import { createBrowserRouter } from 'react-router-dom';
import { PresetsPage } from '../features/configuration/pages/PresetsPage';
import { WelcomePage } from '../features/configuration/pages/WelcomePage';
import { WizardPage } from '../features/configuration/pages/WizardPage';
import { LiveRunPage } from '../features/live-run/pages/LiveRunPage';
import { MethodologyPage } from '../features/methodology/pages/MethodologyPage';
import { ComparePage } from '../features/results/pages/ComparePage';
import { HistoryPage } from '../features/results/pages/HistoryPage';
import { ReportPage } from '../features/results/pages/ReportPage';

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
    element: <ReportPage />,
  },
  {
    path: '/comparar',
    element: <ComparePage />,
  },
  {
    path: '/historico',
    element: <HistoryPage />,
  },
]);
