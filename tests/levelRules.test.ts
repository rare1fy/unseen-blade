import { describe, it, expect } from 'vitest';
import { ROOM_MAPS } from '../src/present/asm/roomMaps';
import { checkR5, checkR6, checkR7, checkLevelRules } from '../src/present/asm/levelRules';

// Legacy maps known to violate each rule before overhaul.
// Shrink-only allowlists: new maps must pass; fixed maps must be removed immediately.
const LEGACY_R5 = new Set<string>([
  'crossroads',
  'courtyards',
  'threshing',
  'hj_market',
  'pro_bridge',
  'hj_broken_bridge',
  'palace_road',
  'fallen_hall',
  'bronze_street',
  'ly_bridge',
  'ly_kiln',
  'ly_altar',
  'ly_gatehouse',
  'ly_canal',
  'xp_rampart',
  'islands',
  'xp_ferry',
  'xp_sluice',
  'xp_barbican',
  'xp_zigzag',
  'xp_dockyard',
  'xp_bellwall',
  'wl_chains',
  'wl_jetty',
  'wl_barracks',
  'wl_ring',
  'wl_fireship',
  'wl_drydock',
  'wl_drumcamp',
  'yard_4',
  'cx_study',
  'cx_alley',
  'cx_bamboo',
  'cx_lotus',
  'cx_archive',
  'cx_pavilion',
  'cx_vault_wing',
  'nr1_post_road',
  'nr1_stockade',
  'nr3_iron_gate',
  'nr3_arsenal',
  'nr4_chess_court',
]);

const LEGACY_R6 = new Set<string>([
  'crossroads',
  'xp_dockyard',
  'wl_ring',
  'cx_garden',
  'cx_lotus',
  'cx_archive',
]);

const LEGACY_R7 = new Set<string>([
  'courtyards',
  'pro_bridge',
  'ly_gatehouse',
  'xp_dockyard',
  'wl_ring',
  'nr1_stockade',
  'nr4_chess_court',
]);

const nonBossMaps = ROOM_MAPS.filter(m => m.kind !== 'boss');

describe('levelRules (R5 / R6 / R7)', () => {
  it('R5 camera occlusion: no unlisted violations and no stale legacy entries', () => {
    const failing = nonBossMaps.filter(m => !checkR5(m.rows).pass).map(m => m.id);
    console.log(`[levelRules] R5 violations: ${failing.length}/${nonBossMaps.length}`);
    const unexpected = failing.filter(id => !LEGACY_R5.has(id));
    const stale = [...LEGACY_R5].filter(id => !failing.includes(id));
    expect(unexpected, `Unexpected R5 violations: ${unexpected.join(', ')}`).toEqual([]);
    expect(stale, `Fixed maps still in LEGACY_R5 (remove them): ${stale.join(', ')}`).toEqual([]);
  });

  it('R6 water/ditch edge connection: no unlisted violations and no stale legacy entries', () => {
    const failing = nonBossMaps.filter(m => !checkR6(m.rows, m.pit).pass).map(m => m.id);
    console.log(`[levelRules] R6 violations: ${failing.length}/${nonBossMaps.length}`);
    const unexpected = failing.filter(id => !LEGACY_R6.has(id));
    const stale = [...LEGACY_R6].filter(id => !failing.includes(id));
    expect(unexpected, `Unexpected R6 violations: ${unexpected.join(', ')}`).toEqual([]);
    expect(stale, `Fixed maps still in LEGACY_R6 (remove them): ${stale.join(', ')}`).toEqual([]);
  });

  it('R7 non-mirrored covers: no unlisted violations and no stale legacy entries', () => {
    const failing = nonBossMaps.filter(m => !checkR7(m.rows).pass).map(m => m.id);
    console.log(`[levelRules] R7 violations: ${failing.length}/${nonBossMaps.length}`);
    const unexpected = failing.filter(id => !LEGACY_R7.has(id));
    const stale = [...LEGACY_R7].filter(id => !failing.includes(id));
    expect(unexpected, `Unexpected R7 violations: ${unexpected.join(', ')}`).toEqual([]);
    expect(stale, `Fixed maps still in LEGACY_R7 (remove them): ${stale.join(', ')}`).toEqual([]);
  });

  it('pure rule helpers handle synthetic edge cases accurately', () => {
    // R5: interior wall with walkable south fails; wall running to south edge passes
    expect(checkR5(['.....', '..#..', '.....']).pass).toBe(false);
    expect(checkR5(['.....', '..#..', '..#..']).pass).toBe(true);
    // R6: interior water pond fails; water touching border passes; molten & grain interior pass
    expect(checkR6(['.....', '.~~~.', '.....'], 'water').pass).toBe(false);
    expect(checkR6(['.....', '~~~~.', '.....'], 'water').pass).toBe(true);
    expect(checkR6(['.....', '.~~~.', '.....'], 'molten').pass).toBe(true);
    expect(checkR6(['.....', '.~~~.', '.....'], 'grain').pass).toBe(true);
    // R7: >=4 mirrored covers fail; <4 or asymmetric pass
    expect(checkR7(['.o.o.', '.j.j.']).pass).toBe(false);
    expect(checkR7(['.o...', '..j..', '...o.', '.t...']).pass).toBe(true);
    expect(checkR7(['.o.o.']).pass).toBe(true);
    // Combined report
    const rep = checkLevelRules({ rows: ['.....', '~~~~.', '.o..j', '..t..', '...o.'], pit: 'ditch' });
    expect(rep.pass).toBe(true);
  });
});
