import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

describe('App Component', () => {
  it('renders the main layout containers', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );
    const heading = screen.getByText(/Dashboard \/ Job Board/i);
    expect(heading).toBeInTheDocument();
  });
});
