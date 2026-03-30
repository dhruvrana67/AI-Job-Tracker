import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest'; // Add 'vi' and 'beforeEach'
import { MemoryRouter } from 'react-router-dom';
import App from './App';

describe('App Component', () => {
  beforeEach(() => {
    // This intercepts any fetch calls and returns a fake successful response
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]), // Return an empty list of jobs
      })
    );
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