import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('renders accessible text label alongside icon for CRITICAL state', () => {
    render(<StatusBadge status="CRITICAL" />);
    expect(screen.getByText('Crítico')).toBeInTheDocument();
  });
});
