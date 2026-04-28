// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, waitFor, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import App from './App';

function makeToken(overrides = {}) {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: 'tester@example.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...overrides,
    })
  );

  return `${header}.${payload}.signature`;
}

describe('App Component', () => {
  beforeEach(() => {
    localStorage.setItem('token', makeToken());
    
    vi.stubGlobal('fetch', vi.fn(() => 
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([])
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
        <ThemeProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      const heading = screen.getByText(/Job Dashboard/i);
      expect(heading).toBeInTheDocument();
    });
  });

  it('redirects to login when the stored token is expired', async () => {
    localStorage.setItem(
      'token',
      makeToken({ exp: Math.floor(Date.now() / 1000) - 60 })
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <ThemeProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Welcome back/i)).toBeInTheDocument();
    });

    expect(localStorage.getItem('token')).toBeNull();
  });
});
