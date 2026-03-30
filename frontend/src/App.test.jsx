import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom'; // 1. Add this import
import App from './App';

describe('App Component', () => {
  it('renders the main layout containers', () => {
    // 2. Wrap <App /> inside MemoryRouter here
    const { container } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );
    
    // This checks if the 'spacer' section you added is actually in the HTML
    const spacer = container.querySelector('#spacer');
    expect(spacer).toBeInTheDocument();
  });
});