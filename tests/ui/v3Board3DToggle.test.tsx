// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/ui/App';

describe('v3 Track E: code-split 2.5D / 3D board toggle', () => {
  it('switches cleanly to 3D (WebGL fallback safe in jsdom) and back to 2.5D', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '3D' }));

    await waitFor(() => {
      expect(screen.getByText(/WebGL 3D view is unavailable/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Switch back to 2.5D' }));
    expect(screen.queryByText(/WebGL 3D view is unavailable/i)).toBeNull();
  });
});
