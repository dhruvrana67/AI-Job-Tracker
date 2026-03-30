import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react'; // Ensure waitFor is imported
import { MemoryRouter } from 'react-router-dom';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      })
    ));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the main layout containers', async () => {
    const { container } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );

    // waitFor keeps retrying the assertions inside until they pass or timeout
    await waitFor(() => {
      // Check for the text
      const heading = screen.getByText(/Dashboard \/ Job Board/i);
      expect(heading).toBeInTheDocument();

      // Check for the spacer ID
      const spacer = container.querySelector('#spacer');
      expect(spacer).toBeInTheDocument();
    });
  });
});