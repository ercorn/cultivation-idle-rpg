// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createInitialWorldState } from '../../src/sim/v2/state';
import { spawnEventArc } from '../../src/sim/v3/arcs';
import { Drawers } from '../../src/ui/components/Drawers';

describe('v3 Slice 4 Task 4: WorldMapModal overlays & Drawers polish', () => {
  it('supports interacting with Notable Figures (including trade) and opening/closing World Map', () => {
    const onAction = vi.fn();
    let world = createInitialWorldState(12345);
    world = spawnEventArc(world, 'sect_entrance_trial', 120, 120);

    render(
      <Drawers
        world={world}
        onAction={onAction}
        onReplaceWorld={vi.fn()}
        onResetWorld={vi.fn()}
      />,
    );

    // Trade button exists on Chronicle tab's Notable Figures panel
    const tradeBtns = screen.getAllByRole('button', { name: 'trade' });
    expect(tradeBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(tradeBtns[0]!);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'INTERACT_NPC', interactionKind: 'trade' }),
    );

    // Open World Map from Skills tab and close with Escape
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    fireEvent.click(screen.getByRole('button', { name: 'World Map' }));
    expect(screen.getByText(/Super-Continent Atlas/i)).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText(/Super-Continent Atlas/i)).toBeNull();
  });
});
