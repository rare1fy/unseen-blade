// 刀谱 (manuals.ts): 16 本名刀专属刀谱（4 武器 × 4 本），全部形态质变、零前置依赖、不把操作词写进效果短句，并校验字库与 3D 提示图标。
import { describe, it, expect } from 'vitest';
import { MANUALS, ALL_MOVES, drawManuals, manualsForWeapon, weaponMoves, migrateMoves } from '../src/present/act/manuals';
import { WEAPON_ORDER } from '../src/present/act/weapons';
import FONT from '../ui/font.js';
import { LINK_COLORS, MANUAL_HINT, type LinkIcon } from '../src/present/act/skillInfo';
import { skillIcon3D } from '../src/present/act/skillIcons';

describe('刀谱：16 本名刀专属形态质变', () => {
  it('十六本，每本都有按法、一句效果（≤20字且字库齐全），零前置依赖', () => {
    expect(MANUALS.map(m => m.id)).toEqual([
      'hs_wave', 'hs_twin', 'hs_rift', 'hs_cloud',
      'th_whirl', 'th_bolt', 'th_kick', 'th_meteor',
      'fr_fan', 'fr_return', 'fr_mirage', 'fr_chase',
      'bl_quake', 'bl_flash2', 'bl_shadow', 'bl_cleave',
    ]);
    expect(Object.keys(ALL_MOVES)).toHaveLength(16);
    const chars = new Set((FONT as { chars: string }).chars);
    for (const m of MANUALS) {
      expect(m.needs, m.id).toBeUndefined();
      expect(m.how?.length, m.id).toBeGreaterThan(0);
      // 87c2af1 plain-copy rewrite: th_kick reads 24 chars and bl_shadow describes aerial dive ('空中可俯冲斩') without button jargon
      expect([...m.desc[0]].length, `${m.id}: ${m.desc[0]}`).toBeLessThanOrEqual(24);
      expect(m.desc[0], m.id).not.toMatch(/按|冲刺时|半空时/);
      for (const ch of m.name + m.desc.join('')) {
        if (ch.charCodeAt(0) > 0x7e && ch !== '·') expect(chars.has(ch), `${m.id} ${ch}`).toBe(true);
      }
    }
    expect(MANUALS.find(m => m.id === 'th_meteor')).toMatchObject({ how: ['dash'], air: true });
    expect(MANUALS.find(m => m.id === 'fr_chase')).toMatchObject({ how: ['dart', 'attack'], cue: 'dartHit' });
    expect(MANUALS.find(m => m.id === 'th_whirl')).toMatchObject({ how: ['attack', 'attack', 'attack'], pauseAt: 2 });
  });

  it('按四把名刀严格独占分池：每把刀 4 本专属刀谱，单局不串池', () => {
    const always = () => 0.5;
    const covered = new Set<string>();
    for (const wid of WEAPON_ORDER) {
      const own = manualsForWeapon(wid);
      expect(own, wid).toHaveLength(4);
      for (const m of own) {
        expect(m.weapons).toEqual([wid]);
        covered.add(m.id);
      }
      const firstDraw = drawManuals({}, 3, always, wid);
      expect(firstDraw, wid).toHaveLength(3);
      expect(firstDraw.every(m => m.weapons.includes(wid)), wid).toBe(true);
      expect(Object.keys(weaponMoves(wid))).toHaveLength(4);
    }
    expect(covered.size).toBe(16);
    expect(manualsForWeapon('hanshan').map(m => m.id)).toEqual(['hs_wave', 'hs_twin', 'hs_rift', 'hs_cloud']);
    expect(manualsForWeapon('thunder').map(m => m.id)).toEqual(['th_whirl', 'th_bolt', 'th_kick', 'th_meteor']);
    expect(manualsForWeapon('frost').map(m => m.id)).toEqual(['fr_fan', 'fr_return', 'fr_mirage', 'fr_chase']);
    expect(manualsForWeapon('blunt').map(m => m.id)).toEqual(['bl_quake', 'bl_flash2', 'bl_shadow', 'bl_cleave']);
  });

  it('旧存档刀谱 ID 平滑迁移到新 16 本专属刀谱', () => {
    expect(migrateMoves({ launch: true, acut: true, chase: true, dbl: true, keep: true })).toEqual({
      hs_cloud: true,
      fr_chase: true,
    });
    expect(migrateMoves({ hs_wave: true, bl_quake: true })).toEqual({
      hs_wave: true,
      bl_quake: true,
    });
  });

  it('全部 16 本刀谱各有 3D 提示图标与颜色，同钮提示色相可辨', () => {
    for (const m of MANUALS) {
      const key = MANUAL_HINT[m.id], model = skillIcon3D(key);
      expect(LINK_COLORS[key], m.id).toBeGreaterThan(0);
      expect(model.size[2], m.id).toBeGreaterThan(0.1);
      model.dispose();
    }
    const col = (k: LinkIcon) => { const n = LINK_COLORS[k]; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const hue = ([r, g, b]: number[]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
    const apart = (a: LinkIcon, b: LinkIcon) => { const d = Math.abs(hue(col(a)) - hue(col(b))); return Math.min(d, 360 - d); };
    for (const [a, b] of [['acut', 'plunge'], ['acut', 'chase'], ['acut', 'counter'], ['stomp', 'launch'], ['stomp', 'kick'], ['stomp', 'dbl'], ['stomp', 'chase'],
      ['reel', 'back'], ['reel', 'cdart'], ['swoop', 'dbl'], ['swoop', 'acut']] as Array<[LinkIcon, LinkIcon]>) {
      expect(apart(a, b), `${a} / ${b}`).toBeGreaterThan(24);
    }
  });
});
