// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/ui/App';

describe('v2 Grid Sim App', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return {
        save: vi.fn(),
        restore: vi.fn(),
        scale: vi.fn(),
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        fillText: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        arc: vi.fn(),
        translate: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        setTransform: vi.fn(),
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        font: '12px monospace',
        textAlign: 'center',
        textBaseline: 'middle',
        globalAlpha: 1,
      } as unknown as CanvasRenderingContext2D;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders StatusBar metrics and mounts the Canvas2D grid viewport', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Power Rank/i)).toBeTruthy();
    });
    expect(screen.getByText(/Stamina/i)).toBeTruthy();
    expect(screen.getByText(/eff%/i)).toBeTruthy();
    expect(screen.getByText(/^Age/i)).toBeTruthy();

    const canvas = document.querySelector('canvas');
    expect(canvas).toBeTruthy();
  });

  it('supports End Turn, Forage, and switching HUD drawers without crashing', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /End Turn/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Forage/i }));
    fireEvent.click(screen.getByRole('button', { name: /End Turn/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Skills$/i }));
    expect(screen.getByText(/Long March/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Bag$/i }));
    expect(screen.getByText(/Spirit Stones/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Camp$/i }));
    expect(screen.getByText(/Rest at Camp/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Chronicle$/i }));
    expect(screen.getByText(/Export \/ Import/i)).toBeTruthy();
  });
});
