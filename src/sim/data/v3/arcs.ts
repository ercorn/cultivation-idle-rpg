import type { EventArcDef } from '../../v3/arcs';

/**
 * Eight originalized emergent story archetypes anchored to the Macro World Atlas.
 * Arcs progress offline whether or not the player intervenes.
 */
export const ARCS_V3: Readonly<Record<string, EventArcDef>> = {
  sect_entrance_trial: {
    id: 'sect_entrance_trial',
    name: 'Cloudspire Entrance Trial',
    timeoutHours: 72,
    stages: [
      {
        label: 'Gathering of Aspirants',
        advanceAfterHours: 12,
        choices: [
          { id: 'demonstrate_qi', label: 'Demonstrate Meridian Control', comprehensionDelta: 8, spiritStonesDelta: 5, instabilityDelta: 0, completeArc: false },
          { id: 'withdraw', label: 'Observe from Afar', comprehensionDelta: 4, spiritStonesDelta: 0, instabilityDelta: -2, completeArc: true },
        ],
      },
      {
        label: 'Stone Stair Endurance',
        advanceAfterHours: 24,
        choices: [
          { id: 'push_peak', label: 'Force the Summit', comprehensionDelta: 15, spiritStonesDelta: 12, instabilityDelta: 6, completeArc: true },
          { id: 'steady_pace', label: 'Keep Steady Breath', comprehensionDelta: 10, spiritStonesDelta: 8, instabilityDelta: 0, completeArc: true },
        ],
      },
    ],
  },
  secret_realm_opening: {
    id: 'secret_realm_opening',
    name: 'Sunken Vault Opening',
    timeoutHours: 96,
    stages: [
      {
        label: 'Barrier Thinning',
        advanceAfterHours: 18,
        choices: [
          { id: 'scout_perimeter', label: 'Map Rune Fractures', comprehensionDelta: 10, spiritStonesDelta: 0, instabilityDelta: 0, completeArc: false },
          { id: 'sell_leads', label: 'Trade Coordinates', comprehensionDelta: 0, spiritStonesDelta: 18, instabilityDelta: 0, completeArc: true },
        ],
      },
      {
        label: 'Inner Sanctum Scramble',
        advanceAfterHours: 36,
        choices: [
          { id: 'claim_relic', label: 'Claim Core Relic', comprehensionDelta: 18, spiritStonesDelta: 20, instabilityDelta: 8, completeArc: true },
        ],
      },
    ],
  },
  bloodline_hunt: {
    id: 'bloodline_hunt',
    name: 'Crimson Lineage Hunt',
    timeoutHours: 84,
    stages: [
      {
        label: 'Scent Trails Emerge',
        advanceAfterHours: 16,
        choices: [
          { id: 'track_pack', label: 'Track the Prey', comprehensionDelta: 6, spiritStonesDelta: 10, instabilityDelta: 2, completeArc: false },
          { id: 'avoid_hunt', label: 'Yield the Ground', comprehensionDelta: 2, spiritStonesDelta: 0, instabilityDelta: -2, completeArc: true },
        ],
      },
      {
        label: 'Bloodline Cornered',
        advanceAfterHours: 24,
        choices: [
          { id: 'extract_essence', label: 'Extract Essence Vial', comprehensionDelta: 12, spiritStonesDelta: 15, instabilityDelta: 5, completeArc: true },
        ],
      },
    ],
  },
  arcane_paradigm_debate: {
    id: 'arcane_paradigm_debate',
    name: 'Axiom Citadel Debate',
    timeoutHours: 60,
    stages: [
      {
        label: 'Thesis Presentation',
        advanceAfterHours: 12,
        choices: [
          { id: 'challenge_axiom', label: 'Challenge Core Axiom', comprehensionDelta: 14, spiritStonesDelta: 4, instabilityDelta: 5, completeArc: false },
          { id: 'record_notes', label: 'Transcribe Proofs', comprehensionDelta: 8, spiritStonesDelta: 0, instabilityDelta: 0, completeArc: true },
        ],
      },
      {
        label: 'Peer Reckoning',
        advanceAfterHours: 20,
        choices: [
          { id: 'publish_model', label: 'Publish Refined Model', comprehensionDelta: 16, spiritStonesDelta: 10, instabilityDelta: 2, completeArc: true },
        ],
      },
    ],
  },
  eldritch_outbreak: {
    id: 'eldritch_outbreak',
    name: 'Foghaven Whisper Outbreak',
    timeoutHours: 72,
    stages: [
      {
        label: 'Lanterns Dimming',
        advanceAfterHours: 12,
        choices: [
          { id: 'seal_ward', label: 'Reinforce Street Wards', comprehensionDelta: 8, spiritStonesDelta: 10, instabilityDelta: 4, completeArc: false },
          { id: 'flee_port', label: 'Depart Before Dusk', comprehensionDelta: 0, spiritStonesDelta: 0, instabilityDelta: -4, completeArc: true },
        ],
      },
      {
        label: 'Tide of Mirrors',
        advanceAfterHours: 24,
        choices: [
          { id: 'anchor_bell', label: 'Ring the Anchor Bell', comprehensionDelta: 14, spiritStonesDelta: 16, instabilityDelta: 10, completeArc: true },
        ],
      },
    ],
  },
  ruin_auction: {
    id: 'ruin_auction',
    name: 'Twilight Exchange Auction',
    timeoutHours: 48,
    stages: [
      {
        label: 'Catalog Preview',
        advanceAfterHours: 12,
        choices: [
          { id: 'appraise_lots', label: 'Appraise Ancient Lots', comprehensionDelta: 7, spiritStonesDelta: 6, instabilityDelta: 0, completeArc: false },
        ],
      },
      {
        label: 'Final Hammer',
        advanceAfterHours: 18,
        choices: [
          { id: 'liquidate_finds', label: 'Sell Surplus Herbs', comprehensionDelta: 0, spiritStonesDelta: 22, instabilityDelta: 0, completeArc: true },
        ],
      },
    ],
  },
  border_war: {
    id: 'border_war',
    name: 'Twin-Bank Border Clash',
    timeoutHours: 120,
    stages: [
      {
        label: 'Skirmishes at the Ford',
        advanceAfterHours: 24,
        choices: [
          { id: 'deliver_supplies', label: 'Escort Supply Carts', comprehensionDelta: 5, spiritStonesDelta: 14, instabilityDelta: 0, completeArc: false },
          { id: 'broker_truce', label: 'Deliver Truce Seal', comprehensionDelta: 12, spiritStonesDelta: 8, instabilityDelta: -2, completeArc: true },
        ],
      },
      {
        label: 'Decisive Volley',
        advanceAfterHours: 36,
        choices: [
          { id: 'hold_bridge', label: 'Hold the Northern Span', comprehensionDelta: 14, spiritStonesDelta: 24, instabilityDelta: 4, completeArc: true },
        ],
      },
    ],
  },
  heavenly_tribulation_storm: {
    id: 'heavenly_tribulation_storm',
    name: 'Horizon Thunder Squall',
    timeoutHours: 48,
    stages: [
      {
        label: 'Pressure Drops',
        advanceAfterHours: 8,
        choices: [
          { id: 'temper_under_sky', label: 'Temper in Outer Rain', comprehensionDelta: 10, spiritStonesDelta: 0, instabilityDelta: 6, completeArc: false },
          { id: 'shelter_array', label: 'Shelter Beneath Array', comprehensionDelta: 4, spiritStonesDelta: 0, instabilityDelta: -3, completeArc: true },
        ],
      },
      {
        label: 'Eye of the Squall',
        advanceAfterHours: 16,
        choices: [
          { id: 'harvest_spark', label: 'Bottle a Lingering Arc', comprehensionDelta: 16, spiritStonesDelta: 12, instabilityDelta: 8, completeArc: true },
        ],
      },
    ],
  },
};
