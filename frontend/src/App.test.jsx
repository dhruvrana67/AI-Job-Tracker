import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import App from './App';

describe('App Component', () => {
  it('renders the main layout containers', () => {
    const { container } = render(<App />);
    // This checks if the 'spacer' section you added is actually in the HTML
    const spacer = container.querySelector('#spacer');
    expect(spacer).toBeInTheDocument();
  });
});