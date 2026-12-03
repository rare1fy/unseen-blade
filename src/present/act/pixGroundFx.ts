// act-246: Pure 3D voxel / crisp pixel-art ground-fissure, upturned flagstone, chunky dust-plume,
// restrained lightning, and snapped-arrow VFX primitives.
// Design pillar: solid lit voxels (`glow: false`) carry 85%+ of the silhouette & material weight
// (obsidian cracks, slate stone lips, earth-ash dust blocks, bouncing rubble); glowing accents stay
// razor-thin and restrained (`bright <= 1.75`) so combat reads crisp & badass with ZERO light pollution.
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { after } from '../engine/clock';
import { addBlock } from '../fx/blocks';

const DUST_COLS = [0xb6a892, 0x998c78, 0x7c7162, 0xcbc0aa];
const STONE_COLS = [0x4c505c, 0x666a76, 0x383b46, 0x7a766c];

/** Chunky stepped 3D voxel dust clouds (replaces blurry circular smoke on heavy blows & ground cracks). */
export function voxDustPlume(
  at: THREE.Vector3,
  count = 10,
  o: { r?: number; spd?: number; up?: number; size?: number; life?: number; dir?: THREE.Vector3; cols?: number[] } = {},
) {
  const r = o.r ?? 0.55;
  const spd = o.spd ?? 2.4;
  const up = o.up ?? 1.4;
  const baseSz = o.size ?? 0.24;
  const life = o.life ?? 0.62;
  const cols = o.cols ?? DUST_COLS;
  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
    const rad = r * (0.25 + Math.random() * 0.75);
    const p = V3(at.x + Math.cos(a) * rad, Math.max(0.08, at.y + 0.08 + Math.random() * 0.16), at.z + Math.sin(a) * rad);
    const vx = Math.cos(a) * spd * (0.55 + Math.random() * 0.65) + (o.dir ? o.dir.x * spd * 0.55 : 0);
    const vz = Math.sin(a) * spd * (0.55 + Math.random() * 0.65) + (o.dir ? o.dir.z * spd * 0.55 : 0);
    const vy = up * (0.45 + Math.random() * 0.85);
    const sz = baseSz * (0.72 + Math.random() * 0.68);
    addBlock(p, {
      size: [sz, sz * (0.72 + Math.random() * 0.35), sz],
      v: V3(vx, vy, vz),
      col: cols[i % cols.length],
      glow: false,
      life: life * (0.72 + Math.random() * 0.45),
      grow: 0.08,
      shrink: 0.48,
      drag: 3.6,
      grav: -0.35, // gently rises like billowing dust
      spin: 2.2,
    });
  }
}

/** Flying & bouncing angular stone debris cubes (solid lit, zero glow). */
export function voxRubbleBurst(
  at: THREE.Vector3,
  count = 10,
  o: { r?: number; spd?: number; up?: number; size?: number; life?: number; dir?: THREE.Vector3; cols?: number[] } = {},
) {
  const r = o.r ?? 0.45;
  const spd = o.spd ?? 3.8;
  const up = o.up ?? 4.8;
  const baseSz = o.size ?? 0.14;
  const life = o.life ?? 0.78;
  const cols = o.cols ?? STONE_COLS;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.random() * r;
    const p = V3(at.x + Math.cos(a) * rad, Math.max(0.08, at.y + 0.12), at.z + Math.sin(a) * rad);
    const out = V3(Math.cos(a), 0, Math.sin(a));
    if (o.dir) out.addScaledVector(o.dir, 0.45).normalize();
    const s = baseSz * (0.65 + Math.random() * 0.85);
    addBlock(p, {
      size: [s * (0.8 + Math.random() * 0.6), s * (0.55 + Math.random() * 0.6), s * (0.8 + Math.random() * 0.6)],
      v: V3(out.x * spd * (0.5 + Math.random() * 0.8), up * (0.65 + Math.random() * 0.7), out.z * spd * (0.5 + Math.random() * 0.8)),
      col: cols[i % cols.length],
      glow: false,
      life: life * (0.75 + Math.random() * 0.45),
      grow: 0.03,
      shrink: 0.30,
      drag: 0.65,
      grav: 16.5,
      floor: Math.max(0, at.y),
      spin: 9.5,
      debris: true,
    });
  }
}

export interface CrackStepOpts {
  /** Accent core seam color (null = pure dark fissure with no inner glow) */
  seamCol?: number | null;
  seamBright?: number;
  width?: number;
  life?: number;
  /** Spawn upturned jagged flagstone spikes along crack flanks */
  spikes?: boolean;
  /** Spawn branching side-fissures */
  branch?: boolean;
  /** Dust intensity multiplier (0..1.5) */
  dust?: number;
}

/** Paint a single stepped pixel-fissure segment at `p` along `dir` (called progressively along a ground rip). */
export function voxCrackStep(
  p: THREE.Vector3,
  dir: THREE.Vector3,
  yaw: number,
  stepLen: number,
  index: number,
  o: CrackStepOpts = {},
) {
  const side = V3(dir.z, 0, -dir.x);
  const w = o.width ?? 0.34;
  const life = o.life ?? 2.0;
  const dust = o.dust ?? 1;
  const floorY = Math.max(0, p.y);
  // Crisp stepped pixel zig-zag offset (quantized to 0.14m steps)
  const zig = (index % 4 === 1 ? 1 : index % 4 === 3 ? -1 : 0) * 0.16;
  const cp = p.clone().addScaledVector(side, zig).setY(floorY);

  // 1. Deep obsidian stepped fissure core (solid, unlit dark chasm on the floor)
  addBlock(cp.clone().setY(floorY + 0.025), {
    size: [w * (0.88 + (index % 2) * 0.24), 0.055, stepLen * 1.08],
    col: 0x0e0f15,
    glow: false,
    life,
    grow: 0.04,
    shrink: 0.55,
    rot: yaw + ((index % 3) - 1) * 0.14,
  });

  // 2. Cracked slate lip ledges on both sides of the chasm
  for (const s of [-1, 1]) {
    const lipP = cp.clone().addScaledVector(side, s * (w * 0.62 + 0.06)).setY(floorY + 0.045);
    addBlock(lipP, {
      size: [0.16 + ((index + (s > 0 ? 1 : 0)) % 2) * 0.08, 0.09, stepLen * 0.88],
      col: (index + (s > 0 ? 1 : 0)) % 2 === 0 ? 0x484b56 : 0x323540,
      glow: false,
      life: life * 0.92,
      grow: 0.04,
      shrink: 0.45,
      rot: yaw + s * 0.18,
    });
  }

  // 3. Optional razor-thin restrained inner seam (calibrated to normal-attack luminosity baseline)
  if (o.seamCol != null) {
    addBlock(cp.clone().setY(floorY + 0.052), {
      size: [Math.max(0.07, w * 0.24), 0.04, stepLen * 0.96],
      col: o.seamCol,
      glow: true,
      bright: o.seamBright ?? 1.24,
      life: life * 0.62,
      grow: 0.03,
      shrink: 0.42,
      rot: yaw,
    });
  }

  // 4. Upturned jagged flagstone shards erupting from alternating edges (`rise: true`)
  if (o.spikes !== false && index % 2 === 1) {
    const s = index % 4 === 1 ? 1 : -1;
    const hSpike = 0.18 + (index % 3) * 0.08;
    const spPos = cp.clone().addScaledVector(side, s * (w * 0.72 + 0.12)).setY(floorY + hSpike * 0.42);
    addBlock(spPos, {
      size: [0.28, hSpike, 0.30],
      col: index % 3 === 0 ? 0x706c64 : 0x4c505c,
      glow: false,
      rise: true,
      life: life * 0.78,
      grow: 0.07,
      shrink: 0.36,
      rot: yaw + s * 0.42,
    });
  }

  // 5. Branching pixel sub-fissure shooting off at 45° every few steps
  if (o.branch && index > 1 && index % 3 === 0) {
    const s = index % 6 === 0 ? 1 : -1;
    const bAng = yaw + s * 0.78;
    const bDir = V3(Math.sin(bAng), 0, Math.cos(bAng));
    for (let bi = 1; bi <= 2; bi++) {
      const bp = cp.clone().addScaledVector(bDir, bi * 0.38).setY(floorY + 0.022);
      addBlock(bp, {
        size: [0.16 - bi * 0.03, 0.045, 0.42],
        col: 0x12141c,
        glow: false,
        life: life * 0.85,
        grow: 0.04,
        shrink: 0.45,
        rot: bAng,
      });
    }
  }

  // 6. Flying stone chips + rolling chunky voxel dust plume
  if (dust > 0) {
    if (index % 2 === 0) {
      voxRubbleBurst(cp, Math.max(2, Math.round(2 * dust)), {
        r: w * 0.7,
        spd: 2.2,
        up: 4.2,
        size: 0.13,
        life: 0.65,
        dir: side.clone().multiplyScalar(index % 4 === 0 ? 1 : -1),
      });
    }
    if (index % 2 === 1) {
      voxDustPlume(cp, Math.max(2, Math.round(3 * dust)), {
        r: w * 0.85,
        spd: 1.5,
        up: 1.25,
        size: 0.22,
        life: 0.54,
        dir: dir.clone().multiplyScalar(0.35),
      });
    }
  }
}

export interface CraterOpts {
  /** Number of radial jagged cracks (default 6) */
  rays?: number;
  /** Subtle inner energy tint along crack roots (null = pure dark stone) */
  seamCol?: number | null;
  seamBright?: number;
  /** Rim upturned rock spikes */
  spikes?: number;
  /** Dust wave blocks */
  dust?: number;
  /** Flying rubble cubes */
  rubble?: number;
  life?: number;
  /** Optional dust color override (e.g. cold frost mist or warm earth) */
  dustCols?: number[];
}

/** Radial pixel-voxel impact crater: sunken dark core + jagged radiating cracks + upturned rim slabs + billowing voxel dust. */
export function voxCrater(center: THREE.Vector3, radius: number, o: CraterOpts = {}) {
  const floorY = Math.max(0, center.y);
  const rays = o.rays ?? 6;
  const life = o.life ?? 1.85;
  const spikes = o.spikes ?? Math.max(6, Math.round(radius * 3));
  const dust = o.dust ?? Math.max(10, Math.round(radius * 5.5));
  const rubble = o.rubble ?? Math.max(8, Math.round(radius * 4.2));

  // 1. Central stepped dark-obsidian impact pit
  addBlock(V3(center.x, floorY + 0.025, center.z), {
    size: [radius * 0.56, 0.055, radius * 0.56],
    col: 0x0f1016,
    glow: false,
    life,
    grow: 0.04,
    shrink: 0.55,
    rot: Math.PI * 0.25,
  });
  addBlock(V3(center.x, floorY + 0.03, center.z), {
    size: [radius * 0.42, 0.06, radius * 0.42],
    col: 0x181a22,
    glow: false,
    life: life * 0.9,
    grow: 0.04,
    shrink: 0.5,
  });

  // 2. Radiating stepped pixel fissure arms (3 segments per arm, tapering outward)
  const baseAng = Math.random() * Math.PI * 2;
  const segs = Math.max(2, Math.min(4, Math.round(radius * 1.15)));
  for (let i = 0; i < rays; i++) {
    const ang = baseAng + (i / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
    const armLen = radius * (0.78 + Math.random() * 0.34);
    const step = armLen / segs;
    let curAng = ang;
    let curP = V3(center.x, floorY, center.z);
    for (let s = 0; s < segs; s++) {
      if (s > 0) curAng += (s % 2 === 0 ? 1 : -1) * (0.22 + Math.random() * 0.16);
      const dx = Math.sin(curAng), dz = Math.cos(curAng);
      const mid = V3(curP.x + dx * step * 0.5, floorY + 0.024, curP.z + dz * step * 0.5);
      const w = Math.max(0.09, (0.26 - s * 0.055) * Math.min(1.3, radius / 2.2));
      addBlock(mid, {
        size: [w, 0.05, step * 1.12],
        col: 0x101118,
        glow: false,
        life: life * (0.95 - s * 0.08),
        delay: s * 0.018,
        grow: 0.03,
        shrink: 0.48,
        rot: curAng,
      });
      if (o.seamCol != null && s < 2) {
        addBlock(V3(mid.x, floorY + 0.048, mid.z), {
          size: [w * 0.38, 0.035, step * 0.92],
          col: o.seamCol,
          glow: true,
          bright: o.seamBright ?? 1.24,
          life: life * 0.48,
          delay: s * 0.018,
          grow: 0.03,
          shrink: 0.38,
          rot: curAng,
        });
      }
      curP = V3(curP.x + dx * step, floorY, curP.z + dz * step);
    }
  }

  // 3. Ring of upturned angular stone slabs bursting from the crater rim
  for (let i = 0; i < spikes; i++) {
    const ang = (i / spikes) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const rr = radius * (0.48 + Math.random() * 0.34);
    const h = 0.22 + Math.random() * 0.26 * Math.min(1.4, radius / 2.2);
    const w = 0.18 + Math.random() * 0.14;
    addBlock(V3(center.x + Math.sin(ang) * rr, floorY + h * 0.42, center.z + Math.cos(ang) * rr), {
      size: [w, h, w * 1.15],
      col: STONE_COLS[i % STONE_COLS.length],
      glow: false,
      rise: true,
      life: life * (0.68 + Math.random() * 0.25),
      grow: 0.06,
      shrink: 0.35,
      rot: ang + 0.35,
    });
  }

  // 4. Expanding ground-hugging pixel dust wave + bouncing rock chips
  voxDustPlume(center, dust, {
    r: radius * 0.65,
    spd: 2.2 + radius * 0.65,
    up: 1.15 + radius * 0.22,
    size: 0.22 + Math.min(0.14, radius * 0.035),
    life: 0.64,
    cols: o.dustCols,
  });
  voxRubbleBurst(center, rubble, {
    r: radius * 0.55,
    spd: 3.4 + radius * 0.55,
    up: 4.5 + radius * 0.4,
    size: 0.14,
    life: 0.82,
  });
}

/** Crisp stair-stepped 3D voxel lightning strike with restrained brightness + scorched crater & ash smoke (zero neon whiteout). */
export function voxLightningBolt(
  at: THREE.Vector3,
  o: { height?: number; coreCol?: number; rimCol?: number; life?: number; radius?: number } = {},
) {
  const h = o.height ?? 9.2;
  const segs = Math.max(14, Math.round(h / 0.38));
  const coreCol = o.coreCol ?? 0xfff2b8;
  const rimCol = o.rimCol ?? 0xd8a03c;
  const life = o.life ?? 0.58;
  const side = V3(1, 0, 0.35).normalize();
  let jogX = 0;

  for (let seg = 0; seg < segs; seg++) {
    const y = at.y + 0.18 + seg * 0.38;
    if (seg > 0 && seg % 4 === 0) {
      const dir = ((seg / 4) % 2 === 0 ? 1 : -1) * (Math.random() < 0.7 ? 1 : -1);
      for (let j = 0; j < 2; j++) {
        jogX += dir * 0.30;
        addBlock(at.clone().addScaledVector(side, jogX).setY(y), {
          size: 0.30,
          col: coreCol,
          glow: true,
          bright: 1.50,
          life: life * 0.85,
          grow: 0.02,
          shrink: 0.28,
        });
      }
      // Crisp side fork branch at mid-height
      if (seg === 8 || seg === 16) {
        const fDir = -dir;
        for (let f = 1; f <= 3; f++) {
          addBlock(at.clone().addScaledVector(side, jogX + fDir * f * 0.34).setY(y - f * 0.24), {
            size: 0.20 - f * 0.03,
            col: rimCol,
            glow: true,
            bright: 1.28,
            life: life * 0.65,
            grow: 0.02,
            shrink: 0.25,
          });
        }
      }
    }
    const p = at.clone().addScaledVector(side, jogX).setY(y);
    addBlock(p, {
      size: seg < 3 ? 0.38 : 0.28,
      col: seg % 3 === 0 ? coreCol : rimCol,
      glow: true,
      bright: seg % 3 === 0 ? 1.54 : 1.28,
      life,
      grow: 0.02,
      shrink: 0.28,
    });
    // Dark storm-ink shadow voxel beside the bolt for razor-sharp pixel contrast!
    if (seg % 2 === 0) {
      addBlock(p.clone().addScaledVector(side, (seg % 4 === 0 ? -1 : 1) * 0.28), {
        size: 0.18,
        col: 0x222030,
        glow: false,
        life: life * 0.72,
        grow: 0.02,
        shrink: 0.32,
      });
    }
  }
  voxCrater(at, o.radius ?? 2.2, {
    rays: 5,
    seamCol: rimCol,
    seamBright: 1.26,
    spikes: 6,
    dust: 10,
    rubble: 9,
    life: 1.65,
    dustCols: [0x6e6870, 0x8a8278, 0x4c4854, 0xa89f90],
  });
}

/** Two spinning pixel halves of a cleanly severed arrow (for Bullet-Time Arrow Cut/Deflect QTE!). */
export function voxSnappedArrow(at: THREE.Vector3, dir: THREE.Vector3) {
  const fwd = dir.clone().setY(0).normalize();
  const side = V3(fwd.z, 0, -fwd.x);
  // Front iron-tipped half spins right-upward
  addBlock(at.clone().addScaledVector(fwd, 0.16), {
    size: [0.06, 0.06, 0.38],
    v: side.clone().multiplyScalar(2.6).add(V3(0, 3.2, 0)).addScaledVector(fwd, 1.4),
    col: 0xb8c2d0,
    glow: false,
    life: 0.72,
    grow: 0.02,
    shrink: 0.22,
    grav: 13,
    floor: 0,
    spin: 16,
  });
  // Rear wooden feathered half spins left-upward
  addBlock(at.clone().addScaledVector(fwd, -0.16), {
    size: [0.07, 0.06, 0.40],
    v: side.clone().multiplyScalar(-2.4).add(V3(0, 2.8, 0)).addScaledVector(fwd, -1.2),
    col: 0x8a6a44,
    glow: false,
    life: 0.72,
    grow: 0.02,
    shrink: 0.22,
    grav: 13,
    floor: 0,
    spin: 14,
  });
  // Tiny white fletching feather pixel cubes drifting gently
  for (let i = 0; i < 4; i++) {
    addBlock(at.clone(), {
      size: [0.07, 0.03, 0.10],
      v: V3((Math.random() - 0.5) * 2.2, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
      col: 0xeee6d6,
      glow: false,
      life: 0.85,
      grow: 0.02,
      shrink: 0.35,
      drag: 2.8,
      grav: 1.6,
      spin: 8,
    });
  }
}

/** Staggered shockwave rubble ripple helper (e.g. for delayed earth split or boss finisher). */
export function voxShockDustRing(center: THREE.Vector3, r0: number, r1: number, steps = 3, cols = DUST_COLS) {
  for (let s = 0; s < steps; s++) {
    const rr = r0 + ((r1 - r0) * s) / Math.max(1, steps - 1);
    after(s * 0.055, () => {
      const n = Math.max(8, Math.round(rr * 4.5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + s * 0.25;
        const p = V3(center.x + Math.sin(a) * rr, Math.max(0.08, center.y + 0.12), center.z + Math.cos(a) * rr);
        addBlock(p, {
          size: [0.24, 0.20, 0.24],
          v: V3(Math.sin(a) * 1.8, 1.0 + Math.random() * 0.7, Math.cos(a) * 1.8),
          col: cols[(i + s) % cols.length],
          glow: false,
          life: 0.48,
          grow: 0.06,
          shrink: 0.38,
          drag: 3.4,
          grav: -0.2,
        });
      }
    });
  }
}
