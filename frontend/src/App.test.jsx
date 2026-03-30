import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'; // Add afterEach
import { MemoryRouter } from 'react-router-dom';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    // vi.stubGlobal replaces the fetch function without using the 'global' keyword
    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      })
    ));
  });

  afterEach(() => {
    // This cleans up the fake fetch after the test is done
    vi.unstubAllGlobals();
  });

  it('renders the main layout containers', async () => {
    const { container } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );

    const spacer = container.querySelector('#spacer');
    expect(spacer).toBeInTheDocument();
  });
});