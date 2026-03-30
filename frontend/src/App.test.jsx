import { render, waitFor, screen } from '@testing-library/react'; 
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
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );

    // This waits for the fetch to resolve and checks for the actual heading
    await waitFor(() => {
      const heading = screen.getByText(/Dashboard \/ Job Board/i);
      expect(heading).toBeInTheDocument();
    });
  });
import { render } from "@testing-library/react";
import App from "./App";

test("renders the main layout containers", () => {
  render(<App />);
});