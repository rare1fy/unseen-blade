import { describe, it, expect } from 'vitest';
import { ROSTER } from '../src/present/bestiary/models';
import '../src/present/act/ninjaAct';
import '../src/present/act/hideout_people';
import '../src/present/act/hanshan_people';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/generals_models';
import '../src/present/act/foes/north_models';
import '../src/present/act/foes/generals_pose';
import '../src/present/act/foes/hj_poses';
import '../src/present/act/foes/ly_poses';
import '../src/present/act/foes/xp_poses';
import '../src/present/act/foes/r45_pose';
import { prepareActorFaceModel } from '../src/present/look/actorFace';
import { BattleActor } from '../src/present/bestiary/battle';

const BOSS_IDS = [
  'hj_boss', 'ly_boss', 'xp_boss', 'wl_boss', 'cx_boss',
  'nr1_boss', 'nr2_boss', 'nr3_boss', 'nr4_boss',
  'gen_zhaoyun', 'gen_lubu', 'gen_xiahoudun', 'gen_luxun',
  'gen_huatuo', 'gen_zhangliao',
] as const;

describe('all-cast Liu-Bai-spec sculpt & serious martial motion invariants', () => {
  it('every unseen-blade humanoid has a sculpted tapered non-pancake face and valid conformal 2D face coverage', () => {
    const isGameHuman = (id: string) =>
      /^(fine_|npc_|child_|wen_|killer_|gen_|hj_|ly_|xp_|wl_|cx_|nr)/.test(id) &&
      !id.includes('donkey') && !id.includes('hound');
    const humans = ROSTER.filter(d => d.kind === 'biped' && isGameHuman(d.id));
    expect(humans.length).toBeGreaterThanOrEqual(70);

    const zeroQuad: string[] = [];
    const wideFaces: string[] = [];
    const untapered: string[] = [];

    for (const d of humans) {
      const vc = d.build();
      const spec = prepareActorFaceModel(vc, d.id);
      const headCells = [...vc.cells.values()].filter(c => c.part === 'head');
      if (!headCells.length) continue;

      const yMin = Math.min(...headCells.map(c => c.y));
      // Measure actual front face plane width (at the face plane z = spec.zFace - 1, excluding hoods/helm cheek-plates/hair curtains)
      const faceZ = spec ? spec.zFace - 1 : Math.max(...headCells.map(c => c.z));
      const frontCells = headCells.filter(c => c.z === faceZ);
      const midW = new Set(frontCells.filter(c => c.y >= yMin + 3 && c.y <= yMin + 6).map(c => c.x)).size;
      const craniumW = new Set(headCells.filter(c => c.y >= yMin + 5 && c.y <= yMin + 8 && c.z >= 0).map(c => c.x)).size;
      const chinW = new Set(headCells.filter(c => c.y === yMin && c.z >= 0).map(c => c.x)).size;
      const maxAllowed = /^(hj_boss|hj_brute|ly_boss|xp_chain|killer_big)/.test(d.id) ? 14 : 12;
      if (midW > maxAllowed && !d.id.endsWith('_classic') && !d.id.startsWith('killer_')) {
        wideFaces.push(`${d.id}:midW=${midW}>${maxAllowed}(faceZ=${faceZ},yMin=${yMin},spec=${spec?.zFace})`);
      }
      if (spec && spec.zFace < 5) {
        zeroQuad.push(`${d.id}:badZFace=${spec.zFace}`);
      }
      const hasChinWrap = /^(killer_|nr_chess_b|nr_potter|nr_blowdart|nr2_boss|wl_oil|xp_conscript_b)/.test(d.id);
      if (chinW >= craniumW && craniumW > 0 && !hasChinWrap && !d.id.endsWith('_classic')) {
        untapered.push(`${d.id}:chinW=${chinW},craniumW=${craniumW}`);
      }

      if (spec) {
        let quads = 0;
        for (let x = spec.x0; x < spec.x1; x++) {
          for (let y = spec.y0; y < spec.y1; y++) {
            const cell = vc.get(x, y, spec.zFace - 1);
            if (!cell || cell.part !== 'head') continue;
            if (vc.get(x, y, spec.zFace)?.part === 'head') continue;
            quads++;
          }
        }
        const minQuads = (spec.blindfolded || spec.maskedLower) ? 6 : 24;
        if (quads < minQuads) zeroQuad.push(`${d.id}:quads=${quads}<${minQuads}(zFace=${spec.zFace},y=${spec.y0}..${spec.y1})`);
      }
    }

    expect(wideFaces).toEqual([]);
    expect(untapered).toEqual([]);
    expect(zeroQuad).toEqual([]);
  });

  it('face-demo preview pipeline produces full 2x sticker faces for all named bosses, generals, NPCs & soldiers', async () => {
    let prepareModelSchemeB: typeof prepareActorFaceModel;
    try {
      const demoSpecPath = '../src/face-demo/' + 'faces';
      const mod = await import(/* @vite-ignore */ demoSpecPath);
      prepareModelSchemeB = mod.prepareModelSchemeB as typeof prepareActorFaceModel;
    } catch {
      return; // face-demo is an optional untracked local preview tool
    }
    const DEMO_MAP: Record<string, string> = {
      fine_white: 'white', fine_hat: 'hat',
      npc_duwu: 'duwu', npc_sunao: 'sunao', npc_fengtiebi: 'fengtiebi',
      npc_luzhao: 'luzhao', npc_huanyue: 'huanyue', npc_merchant: 'merchant',
      child_wenjiao: 'child', wen_father: 'father',
      gen_zhaoyun: 'zhaoyun', gen_lubu: 'lubu', gen_xiahoudun: 'xiahoudun', gen_luxun: 'luxun',
      gen_huatuo: 'huatuo', gen_zhangliao: 'zhangliao',
    };
    const broken: string[] = [];
    for (const id of [...Object.keys(DEMO_MAP), ...BOSS_IDS, 'hj_blade', 'ly_halberd', 'xp_frost', 'wl_spear', 'cx_guard']) {
      const def = ROSTER.find(d => d.id === id);
      if (!def) continue;
      const vc = def.build();
      const demoId = DEMO_MAP[id] ?? id;
      const spec = prepareModelSchemeB(vc, demoId);
      if (!spec) { broken.push(`${id}:noSpec`); continue; }
      let quads = 0;
      for (let x = spec.x0; x < spec.x1; x++) {
        for (let y = spec.y0; y < spec.y1; y++) {
          const cell = vc.get(x, y, spec.zFace - 1);
          if (!cell || cell.part !== 'head') continue;
          if (vc.get(x, y, spec.zFace)?.part === 'head') continue;
          quads++;
        }
      }
      const minQuads = (spec.blindfolded || spec.maskedLower) ? 6 : 24;
      if (quads < minQuads) broken.push(`${id}->${demoId}:quads=${quads}<${minQuads}(zFace=${spec.zFace})`);
    }
    expect(broken).toEqual([]);
  });

  it('all bosses & generals have chamfered/tapered non-brick arm volumes (no solid rectangular box arms)', () => {
    const boxyArms: string[] = [];
    for (const id of BOSS_IDS) {
      const def = ROSTER.find(d => d.id === id)!;
      const vc = def.build();
      const armCells = [...vc.cells.values()].filter(c => c.part === 'armL');
      if (!armCells.length) continue;
      const xs = armCells.map(c => c.x), ys = armCells.map(c => c.y), zs = armCells.map(c => c.z);
      const bboxVol = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1) * (Math.max(...zs) - Math.min(...zs) + 1);
      const fillRatio = armCells.length / bboxVol;
      // A raw rectangular brick has fillRatio ~ 0.95-1.0; chamfered + shoulder-tapered limbs are cleanly <= 0.85
      if (fillRatio > 0.88) boxyArms.push(`${id}:armFill=${fillRatio.toFixed(2)}`);
    }
    expect(boxyArms).toEqual([]);
  });

  it('all bosses & generals maintain grounded serious idle and roar poses (no cute hip-wiggle, head-tilt, or levitation)', () => {
    for (const id of BOSS_IDS) {
      const a = new BattleActor(id);
      (a as unknown as { foe: boolean }).foe = true;
      const b = a.bones;
      // Sample 20 frames across a full 4-second idle breathing cycle
      for (let i = 0; i < 20; i++) {
        a.update(0.2);
        if (b.hips?.rest) {
          expect(Math.abs(b.hips.position.y - b.hips.rest.p.y), `${id} idle hips float`).toBeLessThan(0.008);
          expect(Math.abs(b.hips.rotation.z), `${id} idle hips roll`).toBeLessThan(0.015);
        }
        if (b.neck) expect(Math.abs(b.neck.rotation.z), `${id} idle neck cute tilt`).toBeLessThan(0.015);
        if (b.head) expect(Math.abs(b.head.rotation.z), `${id} idle head cute tilt`).toBeLessThan(0.015);
      }

      // Sample roar mid-peak: must stay grounded (no cartoon levitation)
      a.roar();
      for (let i = 0; i < 6; i++) {
        a.update(0.1);
        expect(a.off.y, `${id} roar levitation`).toBeLessThanOrEqual(0.01);
      }
      a.dispose();
    }
  });
});
