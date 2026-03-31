// @vitest-environment jsdom
import { render, waitFor, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    // Set the token using the jsdom environment's real localStorage
    localStorage.setItem('token', 'fake-test-token');
    
    // Mock the fetch request to prevent real network calls during testing
    vi.stubGlobal('fetch', vi.fn(() => 
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([])
      })
    ));
  });

  afterEach(() => {
    // Clean up the environment after the test runs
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