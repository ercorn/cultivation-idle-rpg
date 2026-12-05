// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { App } from '../../src/ui/App';
import * as idbStorage from '../../src/storage/indexedDb';

describe('Ink-Wash PWA UI', () => {
  beforeEach(async () => {
    cleanup();
    await idbStorage.clearSaveDbForTest();
  });

  it('renders HeaderStrip stats and switches cleanly across all 5 tabs', async () => {
    render(<App />);

    expect(await screen.findByText(/Mortal Vessel/i)).toBeTruthy();
    expect(screen.getByText('Qi')).toBeTruthy();
    expect(screen.getByText('Comprehension')).toBeTruthy();
    expect(screen.getByText('Stability')).toBeTruthy();
    expect(screen.getByText(/Age:/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Body & Blood/i })[0]!);
    expect(screen.getByText(/Undying Skin/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Alchemy & Gear/i })[0]!);
    expect(screen.getByText(/Concoct Jade Marrow Pill/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Dao & Log/i })[0]!);
    expect(screen.getByText(/Wheel of Samsara/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Cultivate/i })[0]!);
    expect(screen.getByRole('heading', { name: /Breakthrough & Dao Gate/i })).toBeTruthy();
  });

  it('starts a Secret Realm expedition and steps into a node', async () => {
    render(<App />);
    await screen.findByText(/Mortal Vessel/i);

    fireEvent.click(screen.getAllByRole('button', { name: /Explore/i })[0]!);
    const startBtn = screen.getByRole('button', { name: /Enter Whispering Mist Valley/i });
    fireEvent.click(startBtn);

    // Layer 0 always has a Mist-Fang Wolf / Jade Scale Viper BeastLair at n0_0
    const nodeButtons = screen.getAllByRole('button', { name: /Step:/i });
    expect(nodeButtons.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(nodeButtons[0]!);
    // Combat arena opens with Basic Strike button
    expect(screen.getByRole('button', { name: /Basic Strike/i })).toBeTruthy();
  });

  it('recovers gracefully to default state if IndexedDB load rejects', async () => {
    const spy = vi
      .spyOn(idbStorage, 'loadStateTransactional')
      .mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    render(<App />);
    expect(await screen.findByText(/Mortal Vessel/i)).toBeTruthy();
    // Ensure interactive button works even after IDB rejection
    fireEvent.click(screen.getByRole('button', { name: /Study Laws/i }));
    spy.mockRestore();
  });
});
