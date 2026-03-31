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
import { render, waitFor, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    localStorage.setItem('token', 'fake-test-token');
    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      })
    ));
  });

  afterEach(() => {
    localStorage.removeItem('token');
    vi.unstubAllGlobals();
  });

  it('renders the main layout containers', async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      const heading = screen.getByText(/Dashboard \/ Job Board/i);
      expect(heading).toBeInTheDocument();
    });
  });
});
