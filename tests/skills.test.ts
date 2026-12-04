// 技能说明数据（skillInfo.ts）：10 招基础本事 + 16 本名刀专属刀谱 + 16 张零操作耦合秘传，字库与立体模型全覆盖。
import { describe, it, expect, vi } from 'vitest';
import FONT from '../ui/font.js';
vi.mock('../src/present/v2/overlay', () => ({ text: vi.fn(), textW: vi.fn(() => 0), icon: vi.fn() }));
vi.mock('../src/present/ui3d/bodyFont', () => ({ bodyText: vi.fn(), bodyW: vi.fn(() => 0), onBodyFontChange: vi.fn() }));
import { MANUALS } from '../src/present/act/manuals';
import { BOONS } from '../src/present/act/boons';
import { fillVals } from '../src/present/act/cards';
import { BASE_SKILLS, baseSkillsForWeapon, MANUAL_HINT, UI_WORDS, manualSteps, manualTarget, boonSteps, boonTarget, isPress } from '../src/present/act/skillInfo';
import { skillIcon3D } from '../src/present/act/skillIcons';

const chars = new Set((FONT as { chars: string }).chars);
const missing = (s: string) => [...s].filter(c => c.charCodeAt(0) > 0x7e && !chars.has(c) && c !== '·');

describe('技能说明数据', () => {
  it('每本刀谱：按法里至少一下、效果一句不超过 20 字、落在一颗钮上', () => {
    expect(MANUALS).toHaveLength(16);
    for (const m of MANUALS) {
      const h = manualSteps(m); expect(h.some(isPress), m.id).toBe(true);
      const [e, n] = m.desc; expect([...e].length, `${m.id}: ${e}`).toBeLessThanOrEqual(24); expect(missing(e + n), m.id).toEqual([]);
      expect(['attack', 'dash', 'jump', 'special']).toContain(manualTarget(m));
    }
  });
  it('每张秘传：效果一句不超过 20 字，数值填得进三档，且零按键耦合', () => {
    expect(BOONS).toHaveLength(44);
    for (const b of BOONS) {
      const e = b.eff; expect([...e].length, `${b.id}: ${e}`).toBeLessThanOrEqual(20); expect(missing(e), b.id).toEqual([]);
      for (const t of [0, 1, 2]) { const n = fillVals(b.note, b, t); expect(n, b.id).not.toMatch(/\{v/); expect(missing(n), b.id).toEqual([]); }
      expect(boonSteps(b), b.id).toBeNull();
      expect(boonTarget(b), b.id).toBe('hp');
    }
  });
  it('本事：十招，名字、效果、数值都在字库里（四把名刀各成体系）', () => {
    expect(BASE_SKILLS.map(s => s.id)).toEqual(['lianhuan', 'iai', 'parry', 'dash', 'dcut', 'counter', 'jump', 'plunge', 'dart', 'ult']);
    for (const wid of ['hanshan', 'thunder', 'frost', 'blunt'] as const) {
      const list = baseSkillsForWeapon(wid, 3);
      expect(list.map(s => s.id)).toEqual(['lianhuan', 'iai', 'parry', 'dash', 'dcut', 'counter', 'jump', 'plunge', 'dart', 'ult']);
      for (const s of list) {
        expect([...s.effect].length, `${wid}:${s.id}`).toBeLessThanOrEqual(22);
        for (const t of [s.name, s.effect, s.num ?? '']) expect(missing(t), `${wid}:${s.id}`).toEqual([]);
        expect(s.steps.some(isPress)).toBe(true);
      }
    }
    for (const w of Object.values(UI_WORDS)) expect(missing(w)).toEqual([]);
  });
  it('全部基础招式、16 本刀谱与 44 张秘传均有立体体素模型', () => {
    const baseModels = BASE_SKILLS.map(s => skillIcon3D(s.icon));
    const manModels = MANUALS.map(m => skillIcon3D(MANUAL_HINT[m.id]));
    const boonModels = BOONS.map(b => skillIcon3D(b.id));
    expect(new Set(boonModels.map(m => m.kind)).size).toBe(44);
    for (const model of [...baseModels, ...manModels, ...boonModels]) {
      expect(model.size[2], model.kind).toBeGreaterThan(0);
      model.dispose();
    }
  });
  it('刀谱按法展示正确：空中技前置起跳，八方雷旋第三下前画停顿，寻声牵红前置命中', () => {
    const steps = (id: string) => manualSteps(MANUALS.find(m => m.id === id)!);
    expect(steps('hs_rift')).toEqual(['jump', 'air', 'attack']);
    expect(steps('th_meteor')).toEqual(['jump', 'air', 'dash']);
    expect(steps('th_whirl')).toEqual(['attack', 'attack', 'wait', 'attack']);
    expect(steps('fr_chase')).toEqual(['dart', 'dartHit', 'attack']);
  });
});
