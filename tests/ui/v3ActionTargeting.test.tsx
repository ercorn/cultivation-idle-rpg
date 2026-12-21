// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DISCOVERY_FLAGS } from '../../src/sim/v2/discovery';
import { createInitialWorldState } from '../../src/sim/v2/state';
import { ActionBar } from '../../src/ui/components/ActionBar';
import { Drawers } from '../../src/ui/components/Drawers';
import { InspectorPane } from '../../src/ui/components/InspectorPane';
import { StatusBar } from '../../src/ui/components/StatusBar';
import { GridCanvas } from '../../src/ui/canvas/GridCanvas';
import { getNotableNpcBoardCoord } from '../../src/sim/v3/npcs';

describe('v3 Slice 5 Task 2: canvas tap-to-target v3 abilities', () => {
  it('arms v3 ability from veteran Skills drawer and dispatches CAST_V3_ABILITY on canvas click', () => {
    const base = createInitialWorldState(1234);
    const world = {
      ...base,
      cultivator: {
        ...base.cultivator,
        activePaths: ['orthodox_qi'],
      },
      discoveryFlags: {
        [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
        [DISCOVERY_FLAGS.QI_SENSED]: 0,
        [DISCOVERY_FLAGS.PATH_AWAKENED]: 0,
      },
    };
    const onArmAbility = vi.fn();
    const onAction = vi.fn();
    const onClear = vi.fn();

    const { rerender } = render(
      <ActionBar
        world={world}
        armedAbilityId={null}
        onArmAbility={onArmAbility}
        onAction={onAction}
      />,
    );

    // Learned v2 ability can be armed in ActionBar once PATH_AWAKENED
    expect(screen.getByRole('button', { name: /Stop \/ Wait/i })).toBeTruthy();
    // Hardcoded [v3] buttons are removed from ActionBar
    expect(screen.queryByText(/\[v3\]/)).toBeNull();

    // Armed v3 ability dispatches CAST_V3_ABILITY on canvas click
    rerender(
      <GridCanvas
        world={world}
        selectedTile={null}
        armedAbilityId="v3:meridian_sword_arc"
        onSelectTile={vi.fn()}
        onClearArmedAbility={onClear}
        onAction={onAction}
      />,
    );

    const canvas = document.querySelector('canvas')!;
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 17 * 36, height: 13 * 36, right: 17 * 36, bottom: 13 * 36, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    fireEvent.click(canvas, { clientX: 8 * 36 + 18, clientY: 6 * 36 + 18 });

    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'CAST_V3_ABILITY',
        abilityId: 'meridian_sword_arc',
      }),
    );
    expect(onClear).toHaveBeenCalled();

    // Drawers exposes active-path abilities without the dev "All (N)" filter
    rerender(
      <Drawers world={world} onAction={onAction} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(screen.queryByText(/All \(/)).toBeNull();
    expect(screen.getByRole('button', { name: /Meridian Sword Arc/i })).toBeTruthy();
  });

  it('renders proximity-gated InspectorPane NPC controls and plane/map-gated StatusBar region banner', () => {
    const base = createInitialWorldState(555);
    const npc0Coord = getNotableNpcBoardCoord(base.notableNpcs[0]!, 0);
    const world = {
      ...base,
      entities: {
        ...base.entities,
        slots: base.entities.slots.map((slot, idx) =>
          idx === 0 && slot ? { ...slot, wx: npc0Coord.wx, wy: npc0Coord.wy } : slot,
        ),
      },
      discoveryFlags: {
        [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
        [DISCOVERY_FLAGS.MAP_ACQUIRED]: 0,
        [DISCOVERY_FLAGS.APPRAISAL_SENSE]: 0,
        [DISCOVERY_FLAGS.NPC_NETWORK_KNOWN]: 0,
      },
    };
    const onAction = vi.fn();

    const { rerender } = render(
      <>
        <StatusBar world={world} />
        <InspectorPane world={world} selectedTile={npc0Coord} onAction={onAction} />
      </>,
    );

    expect(screen.getByText(/m\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'trade' }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'INTERACT_NPC',
      npcId: world.notableNpcs[0]!.id,
      interactionKind: 'trade',
    });

    // Plane > 0 hides Mortal Super-Continent banner
    rerender(<StatusBar world={{ ...world, currentPlane: 1 }} />);
    expect(screen.queryByText(/m\)/)).toBeNull();
  });
});
