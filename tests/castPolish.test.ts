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
    const brokenStickers: string[] = [];
    const misalignedStickers: string[] = [];
    const RAW_MOUTH_HEX = new Set([0x4a2a1c, 0x4e2a1c, 0x5a2a20, 0xf2ece0]);

    const isSkinLike = (hex: number): boolean => {
      const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
      const warm = r >= 135 && g >= 82 && b >= 52 && (r - g) >= 12 && (r - b) >= 20 && !(r > 180 && g > 150 && b < 95 && (g - b) > 70);
      const pale = r >= 110 && g >= 120 && b >= 110 && r <= 235 && g <= 240 && b <= 235 && Math.abs(r - g) <= 28 && Math.abs(g - b) <= 28;
      return warm || pale;
    };

    for (const d of humans) {
      // Sample raw original eye plane BEFORE prepareActorFaceModel wipes voxel eyes
      const raw = d.build();
      const rawEyeHits: Array<{ y: number; z: number }> = [];
      for (const c of raw.cells.values()) {
        if (c.part !== 'head' || c.z < 3 || c.x < 1 || c.x > 4) continue;
        const m = raw.get(-1 - c.x, c.y, c.z);
        if (!m || m.part !== 'head' || m.c !== c.c) continue;
        if (raw.get(c.x, c.y, c.z + 1)) continue;
        const r = (c.c >> 16) & 255, g = (c.c >> 8) & 255, b = c.c & 255;
        const isDarkEye = r <= 24 && g <= 20 && b <= 20;
        const isPaleEye = c.c === 0xd8c890 || c.c === 0xe4eef4;
        if (!isDarkEye && !isPaleEye) continue;
        let adjSkin = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nb = raw.get(c.x + dx, c.y + dy, c.z);
          if (nb && nb.part === 'head') {
            const nr = (nb.c >> 16) & 255, ng = (nb.c >> 8) & 255, nb2 = nb.c & 255;
            if (nr > 110 && ng > 75 && nb2 > 50) { adjSkin = true; break; }
          }
        }
        if (adjSkin) rawEyeHits.push({ y: c.y, z: c.z });
      }

      const vc = d.build();
      const spec = prepareActorFaceModel(vc, d.id);
      if (!spec) {
        if (!d.id.startsWith('nr_chess_b')) brokenStickers.push(`${d.id}:noSpec`);
        continue;
      }
      const headCells = [...vc.cells.values()].filter(c => c.part === 'head');
      if (!headCells.length) continue;

      // Ground-truth face alignment invariants:
      // 1) Sticker zFace-1 MUST match the model's true eye plane (never hijacked onto helmet crests!)
      // 2) Placed sticker eyes MUST land within ±1.6 voxels of original voxel eyes (never floating onto bald scalps!)
      // 3) ZERO leftover 3D MOUTH blocks on 'jaw' (prevents double-mouths on bearded characters!)
      const scale = spec.resScale ?? 2;
      if (!spec.blindfolded && rawEyeHits.length) {
        const byZ = new Map<number, number[]>();
        for (const h of rawEyeHits) {
          let arr = byZ.get(h.z);
          if (!arr) { arr = []; byZ.set(h.z, arr); }
          arr.push(h.y);
        }
        let rawZ = -1, bestYs: number[] = [];
        for (const [z, ys] of byZ) if (ys.length > bestYs.length || (ys.length === bestYs.length && z > rawZ)) { rawZ = z; bestYs = ys; }
        const rawEyeMid = (Math.min(...bestYs) + Math.max(...bestYs) + 1) / 2;
        const placedEyeY = spec.y1 - (spec.eyeY + 2.5) / scale;
        const eyeRowY = Math.round(placedEyeY);
        let eyeRowW = 0;
        for (let x = spec.x0; x < spec.x1; x++) {
          const cell = vc.get(x, eyeRowY, spec.zFace - 1);
          if (cell && cell.part === 'head' && vc.get(x, eyeRowY, spec.zFace)?.part !== 'head') eyeRowW++;
        }
        if (spec.zFace - 1 !== rawZ || Math.abs(placedEyeY - rawEyeMid) > 1.75 || eyeRowW < 6) {
          misalignedStickers.push(`${d.id}:zSkin=${spec.zFace - 1}(rawZ=${rawZ}),eyeY=${placedEyeY.toFixed(1)}(raw=${rawEyeMid.toFixed(1)}),eyeRowW=${eyeRowW}`);
        }
      }
      for (const c of vc.cells.values()) {
        if (c.part === 'jaw' && RAW_MOUTH_HEX.has(c.c)) {
          misalignedStickers.push(`${d.id}:doubleMouthOnJaw(${c.x},${c.y},${c.z})`);
          break;
        }
      }

      const yMin = Math.min(...headCells.map(c => c.y));
      // Measure actual front face plane width (at the face plane z = spec.zFace - 1, excluding hoods/helm cheek-plates/hair curtains)
      const faceZ = spec.zFace - 1;
      const frontCells = headCells.filter(c => c.z === faceZ);
      const midW = new Set(frontCells.filter(c => c.y >= yMin + 3 && c.y <= yMin + 6).map(c => c.x)).size;
      const craniumW = new Set(headCells.filter(c => c.y >= yMin + 5 && c.y <= yMin + 8 && c.z >= 0).map(c => c.x)).size;
      const chinW = new Set(headCells.filter(c => c.y === yMin && c.z >= 0).map(c => c.x)).size;
      const maxAllowed = /^(hj_boss|hj_brute|ly_boss|xp_chain|killer_big)/.test(d.id) ? 14 : 12;
      if (midW > maxAllowed && !d.id.endsWith('_classic') && !d.id.startsWith('killer_')) {
        wideFaces.push(`${d.id}:midW=${midW}>${maxAllowed}(faceZ=${faceZ},yMin=${yMin},spec=${spec.zFace})`);
      }
      if (spec.zFace < 5) {
        zeroQuad.push(`${d.id}:badZFace=${spec.zFace}`);
      }
      const hasChinWrap = /^(killer_|nr_chess_b|nr_potter|nr_blowdart|nr2_boss|wl_oil|xp_conscript_b)/.test(d.id);
      if (chinW >= craniumW && craniumW > 0 && !hasChinWrap && !d.id.endsWith('_classic')) {
        untapered.push(`${d.id}:chinW=${chinW},craniumW=${craniumW}`);
      }

      // Exhaustive zero-defect sticker face audit across every exposed skin voxel
      let quads = 0;
      let nonSkinExposed = 0;
      let glowExposed = 0;
      let jawOnSkinZ = 0;
      let noseRemaining = 0;
      for (let x = spec.x0; x < spec.x1; x++) {
        for (let y = spec.y0; y < spec.y1; y++) {
          const front = vc.get(x, y, spec.zFace);
          const cell = vc.get(x, y, faceZ);
          if (cell && cell.part === 'jaw') jawOnSkinZ++;
          if (front && front.part === 'head' && x >= -1 && x <= 0 && y >= spec.y0 && y <= spec.y1 - 2 && isSkinLike(front.c)) {
            noseRemaining++;
          }
          if (!cell || cell.part !== 'head') continue;
          if (front && front.part === 'head') continue;
          quads++;
          if (cell.g > 0) glowExposed++;
          if (cell.c !== spec.skin && cell.c !== spec.skinShade) {
            const isIntentionalHair =
              (d.id === 'xp_boss' && y >= 51 && (x === -1 || x === 0)) ||
              (d.id === 'gen_luxun' && y >= 47 && (x === -4 || x === 2)) ||
              (d.id === 'npc_luzhao' && ((y >= 48 && (x === -4 || x === 3)) || (y >= 49 && (x <= -3 || x >= 2))));
            if (!isIntentionalHair) nonSkinExposed++;
          }
        }
      }
      let blockedEyes = 0;
      if (!spec.blindfolded) {
        const eyeYWorld = spec.y1 - 1 - Math.floor(spec.eyeY / (spec.resScale ?? 2));
        for (let x = spec.x0 + 1; x < spec.x1 - 1; x++) {
          for (let y = Math.max(spec.y0, eyeYWorld - 1); y <= Math.min(spec.y1 - 1, eyeYWorld + 1); y++) {
            const f = vc.get(x, y, spec.zFace);
            if (f && (f.part === 'head' || f.part === 'jaw')) blockedEyes++;
          }
        }
      }
      const minQuads = (spec.blindfolded || spec.maskedLower) ? 16 : 24;
      if (quads < minQuads) zeroQuad.push(`${d.id}:quads=${quads}<${minQuads}(zFace=${spec.zFace},y=${spec.y0}..${spec.y1})`);
      if (nonSkinExposed > 0 || glowExposed > 0 || jawOnSkinZ > 0 || noseRemaining > 0 || blockedEyes > 0) {
        brokenStickers.push(`${d.id}:nonSkin=${nonSkinExposed},glow=${glowExposed},jawZ=${jawOnSkinZ},nose=${noseRemaining},blkEye=${blockedEyes}`);
      }
    }

    expect(wideFaces).toEqual([]);
    expect(untapered).toEqual([]);
    expect(zeroQuad).toEqual([]);
    expect(brokenStickers).toEqual([]);
    expect(misalignedStickers).toEqual([]);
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
    for (const id of [
      ...Object.keys(DEMO_MAP),
      ...BOSS_IDS,
      'hj_blade', 'ly_halberd', 'xp_frost', 'xp_assassin', 'xp_assassin_e', 'xp_needle', 'xp_needle_e',
      'wl_spear', 'wl_spear_b', 'wl_oil', 'wl_oil_e', 'wl_diver', 'wl_diver_e',
      'cx_club', 'cx_guard', 'nr_potter', 'nr_blowdart', 'wen_smith', 'wen_elder', 'wen_guard',
    ]) {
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
