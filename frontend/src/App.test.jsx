import { render, waitFor } from '@testing-library/react'; // 1. Add waitFor here
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

    // 2. Use waitFor to give the fetch time to resolve and the UI to update
    await waitFor(() => {
      const spacer = container.querySelector('#spacer');
      expect(spacer).toBeInTheDocument();
    });
  });
});