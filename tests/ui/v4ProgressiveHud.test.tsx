// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISCOVERY_FLAGS, unlockFlag } from '../../src/sim/v2/discovery';
import { createV4InitialWorldState } from '../../src/sim/v2/state';
import { App } from '../../src/ui/App';
import { ActionBar } from '../../src/ui/components/ActionBar';
import { Drawers } from '../../src/ui/components/Drawers';
import { InspectorPane } from '../../src/ui/components/InspectorPane';
import { SettingsModal } from '../../src/ui/components/SettingsModal';
import { StatusBar } from '../../src/ui/components/StatusBar';
import { TerrainId } from '../../src/sim/data/v2/surfaces';
import { CHUNK_SIZE, chunkKey, worldToChunk } from '../../src/sim/world/chunk';
import { getNotableNpcBoardCoord } from '../../src/sim/v3/npcs';

describe('v4 Slice A Task 6: Progressive Discovery Beat 1 HUD & SettingsModal', () => {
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

  it('renders a clean Beat 1 Pure Mortal HUD with zero spoilers in App', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Forage/i })).toBeTruthy();
    });

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/\bQi\b/);
    expect(bodyText).not.toMatch(/Power Rank/i);
    expect(bodyText).not.toMatch(/\bP0\b/);
    expect(bodyText).not.toMatch(/\bP1\b/);
    expect(bodyText).not.toContain('[v3]');
    expect(bodyText).not.toMatch(/Comp\s*\/\s*Inst/i);
    expect(bodyText).not.toContain('CIRPG2:');
    expect(bodyText).not.toMatch(/End Turn/i);

    expect(screen.getByRole('button', { name: /Forage/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Observe/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Bag$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Chronicle$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Stop \/ Wait/i })).toBeTruthy();

    // No Skills, Camp, or World Map on Beat 1
    expect(screen.queryByRole('button', { name: /^Skills$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Camp$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /World Map/i })).toBeNull();
  });

  it('uses diegetic status on Beat 1 and dynamically reveals Qi after QI_SENSED', () => {
    const mortal = createV4InitialWorldState(1001);
    const { rerender } = render(<StatusBar world={mortal} />);

    const mortalText = document.body.textContent ?? '';
    expect(mortalText).toContain('16y');
    expect(mortalText).not.toMatch(/\/.*y\b/);
    expect(mortalText).not.toMatch(/\bQi\b/);
    expect(mortalText).not.toMatch(/eff%/i);
    expect(mortalText).not.toMatch(/Power Rank/i);
    expect(mortalText).not.toMatch(/Comp\s*\/\s*Inst/i);
    expect(mortalText).not.toMatch(/Turn\s*\d+/i);
    expect(mortalText).not.toMatch(/°C/);

    const awakened = unlockFlag(mortal, DISCOVERY_FLAGS.QI_SENSED, 'You sense a faint current.');
    rerender(<StatusBar world={awakened} />);
    expect(screen.getByText(/^Qi$/)).toBeTruthy();
    expect(screen.getByText(/Initiate/i)).toBeTruthy();
  });

  it('hides Set Camp and [v3] abilities on Beat 1 ActionBar and reveals Set Camp with CAMP_LEARNED', () => {
    const mortal = createV4InitialWorldState(2002);
    const { rerender } = render(
      <ActionBar
        world={mortal}
        armedAbilityId={null}
        onArmAbility={vi.fn()}
        onAction={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /Set Camp/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /End Turn/i })).toBeNull();
    expect(screen.queryByText(/\[v3\]/)).toBeNull();
    expect(screen.queryByText(/Move:/)).toBeNull();
    expect(screen.getByRole('button', { name: /Forage/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Observe/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Rest/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Stop \/ Wait/i })).toBeTruthy();

    const camped = unlockFlag(mortal, DISCOVERY_FLAGS.CAMP_LEARNED, 'You pitch a shelter.');
    rerender(
      <ActionBar
        world={camped}
        armedAbilityId={null}
        onArmAbility={vi.fn()}
        onAction={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Set Camp/i })).toBeTruthy();
  });

  it('uses mundane terrain names in InspectorPane and gates NPC buttons to Chebyshev dist <= 1', () => {
    const mortal = createV4InitialWorldState(3003);
    const player = mortal.entities.slots[0]!;
    const pos = worldToChunk(player.wx, player.wy);
    const ch = mortal.chunks.get(chunkKey(pos.cx, pos.cy, mortal.currentPlane))!;
    ch.terrain[pos.ly * CHUNK_SIZE + pos.lx] = TerrainId.SpiritVein;

    const { rerender } = render(
      <InspectorPane world={mortal} selectedTile={{ wx: player.wx, wy: player.wy }} onAction={vi.fn()} />,
    );

    const text = document.body.textContent ?? '';
    expect(text).toContain('Humming Stone');
    expect(text).not.toContain('Spirit Vein');
    expect(text).not.toMatch(/Elev:/i);
    expect(text).not.toMatch(/\bQi\b/);
    expect(text).not.toContain(`(${player.wx}, ${player.wy})`);

    // Far NPC should not show interaction buttons
    const npc = mortal.notableNpcs[0]!;
    const npcCoord = getNotableNpcBoardCoord(npc, mortal.currentPlane);
    rerender(<InspectorPane world={mortal} selectedTile={npcCoord} onAction={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'greet' })).toBeNull();
  });

  it('gates Bag Spirit Stones, Skills tab, and remote Chronicle NPC actions behind discovery flags', () => {
    const mortal = createV4InitialWorldState(4004);
    const { rerender } = render(
      <Drawers
        world={mortal}
        onAction={vi.fn()}
        onReplaceWorld={vi.fn()}
        onResetWorld={vi.fn()}
      />,
    );

    // Beat 1: no remote greet/trade buttons in Chronicle, no CIRPG2 export in Chronicle
    expect(screen.queryByRole('button', { name: 'greet' })).toBeNull();
    expect(screen.queryByText(/CIRPG2:/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Bag$/i }));
    expect(screen.queryByText(/Spirit Stones/i)).toBeNull();

    const qiWorld = unlockFlag(mortal, DISCOVERY_FLAGS.QI_SENSED, 'Sensed Qi');
    rerender(
      <Drawers
        world={qiWorld}
        onAction={vi.fn()}
        onReplaceWorld={vi.fn()}
        onResetWorld={vi.fn()}
      />,
    );
    expect(screen.getByText(/Spirit Stones/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Skills$/i })).toBeTruthy();
  });

  it('opens SettingsModal with dialog accessibility, export/import, audio, reduced motion, and Escape close', () => {
    const world = createV4InitialWorldState(5005);
    const onClose = vi.fn();
    const onToggleReducedMotion = vi.fn();
    const onChangeSpeed = vi.fn();

    render(
      <SettingsModal
        world={world}
        reducedMotion={false}
        speedMultiplier={1}
        onToggleReducedMotion={onToggleReducedMotion}
        onChangeSpeed={onChangeSpeed}
        onReplaceWorld={vi.fn()}
        onResetWorld={vi.fn()}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText(/Export \/ Import \(CIRPG2:\)/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Reset World/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: /Reduced Motion/i }));
    expect(onToggleReducedMotion).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: '2×' }));
    expect(onChangeSpeed).toHaveBeenCalledWith(2);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
