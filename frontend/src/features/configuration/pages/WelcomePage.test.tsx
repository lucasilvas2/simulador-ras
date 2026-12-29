import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WelcomePage } from './WelcomePage';

function renderWelcomePage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('WelcomePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders both scenario paths (/cenarios and /configurar) and the contextual bridge to /metodologia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWelcomePage();

    expect(
      screen.getByRole('heading', { level: 1 })
    ).toBeInTheDocument();

    const presetsLink = screen.getByRole('link', { name: /cenário pronto/i });
    expect(presetsLink).toHaveAttribute('href', '/cenarios');

    const customLink = screen.getByRole('link', { name: /cenário personalizado/i });
    expect(customLink).toHaveAttribute('href', '/configurar');

    const methodologyLinks = screen.getAllByRole('link', { name: /metodologia/i });
    expect(methodologyLinks.some((link) => link.getAttribute('href') === '/metodologia')).toBe(true);
  });
});
