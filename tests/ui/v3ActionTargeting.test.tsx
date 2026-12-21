// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createInitialWorldState } from '../../src/sim/v2/state';
import { ActionBar } from '../../src/ui/components/ActionBar';
import { InspectorPane } from '../../src/ui/components/InspectorPane';
import { StatusBar } from '../../src/ui/components/StatusBar';
import { GridCanvas } from '../../src/ui/canvas/GridCanvas';
import { getNotableNpcBoardCoord } from '../../src/sim/v3/npcs';

describe('v3 Slice 5 Task 2: canvas tap-to-target v3 abilities', () => {
  it('arms v3 ability from ActionBar and dispatches CAST_V3_ABILITY on canvas click', () => {
    const world = createInitialWorldState(1234);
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

    fireEvent.click(screen.getByRole('button', { name: /Meridian Sword Arc/i }));
    expect(onArmAbility).toHaveBeenCalledWith('v3:meridian_sword_arc');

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
  });

  it('renders InspectorPane NPC controls and plane-gated StatusBar region banner', () => {
    const world = createInitialWorldState(555);
    const onAction = vi.fn();
    const npc0Coord = getNotableNpcBoardCoord(world.notableNpcs[0]!, 0);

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
