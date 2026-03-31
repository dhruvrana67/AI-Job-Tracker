// @vitest-environment jsdom
import { render, waitFor, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    // 1. Mock localStorage BEFORE trying to use it
    vi.stubGlobal('localStorage', {
      setItem: vi.fn(),
      getItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn()
    });
  }); // <-- Added missing closing tags here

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