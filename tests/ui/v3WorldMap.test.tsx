// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DISCOVERY_FLAGS } from '../../src/sim/v2/discovery';
import { createInitialWorldState } from '../../src/sim/v2/state';
import { spawnEventArc } from '../../src/sim/v3/arcs';
import { Drawers } from '../../src/ui/components/Drawers';

describe('v3 Slice 4 Task 4: WorldMapModal overlays & Drawers polish', () => {
  it('opens and closes World Map when MAP_ACQUIRED is unlocked and omits remote NPC buttons in Chronicle', () => {
    const onAction = vi.fn();
    let world = createInitialWorldState(12345);
    world = spawnEventArc(world, 'sect_entrance_trial', 120, 120);
    world = {
      ...world,
      discoveryFlags: {
        [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
        [DISCOVERY_FLAGS.QI_SENSED]: 0,
        [DISCOVERY_FLAGS.MAP_ACQUIRED]: 0,
        [DISCOVERY_FLAGS.NPC_NETWORK_KNOWN]: 0,
      },
    };

    render(
      <Drawers
        world={world}
        onAction={onAction}
        onReplaceWorld={vi.fn()}
        onResetWorld={vi.fn()}
      />,
    );

    // Remote trade button is no longer exposed in Chronicle; interactions require proximity in InspectorPane
    expect(screen.queryByRole('button', { name: 'trade' })).toBeNull();
    expect(screen.getByText(/Notable Figures/i)).toBeTruthy();

    // Open World Map from Skills tab and close with Escape
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    fireEvent.click(screen.getByRole('button', { name: 'World Map' }));
    expect(screen.getByText(/Super-Continent Atlas/i)).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText(/Super-Continent Atlas/i)).toBeNull();
  });
});
