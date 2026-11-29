// High-precision (~36×36×30) volumetric 3D voxel sculptures for the Icon & 3D Showcase Lab.
// Built on the game's real `customIcon3D` (`VoxChar` + `voxToon` shader) so lighting, rim, AO, and emissive bloom
// are 100% identical to in-game 3D UI props.
import { customIcon3D, Model3D } from '../present/ui3d/models3d';
import type { Set3 } from '../present/ui3d/models3dArt';

export interface LabItemMeta {
  id: string;
  cat: 'boon' | 'move' | 'relic';
  catLabel: string;
  name: string;
  schoolOrSub: string;
  tier: 0 | 1 | 2;
  slotBtn?: 'attack' | 'dash' | 'jump' | 'special';
  effect: string;
  statLabel?: string;
  statVal?: string;
}

export const LAB_ITEMS: LabItemMeta[] = [
  {
    id: 'bleed', cat: 'boon', catLabel: '流派秘传', name: '见红', schoolOrSub: '血刃', tier: 1, slotBtn: 'attack',
    effect: '刀伤一直淌血，挨刀越多流得越快', statLabel: '每层每秒失血', statVal: '2点 · 最多5层',
  },
  {
    id: 'rift', cat: 'boon', catLabel: '流派秘传', name: '裂地', schoolOrSub: '凌空', tier: 2, slotBtn: 'jump',
    effect: '劈山裂开地面，把沿路的人掀起来', statLabel: '裂缝长 / 伤害', statVal: '6.5米 / 18点',
  },
  {
    id: 'decoy', cat: 'boon', catLabel: '流派秘传', name: '留影', schoolOrSub: '影镖', tier: 1, slotBtn: 'dash',
    effect: '起步留下残影，引周围的人去砍', statLabel: '残影持续', statVal: '2.2秒',
  },
  {
    id: 'chase', cat: 'move', catLabel: '遗卷刀谱', name: '追影', schoolOrSub: '新派生', tier: 1, slotBtn: 'special',
    effect: '柳叶镖钉中敌人，踏步追身一记重斩', statLabel: '突进距离', statVal: '6.0米',
  },
  {
    id: 'launch', cat: 'move', catLabel: '遗卷刀谱', name: '挑云', schoolOrSub: '新派生', tier: 1, slotBtn: 'attack',
    effect: '一刀挑人上半空，跟着跃起追斩', statLabel: '挑空伤害', statVal: '150% · 浮空易伤',
  },
  {
    id: 'dbl', cat: 'move', catLabel: '遗卷刀谱', name: '二段跳', schoolOrSub: '新派生', tier: 0, slotBtn: 'jump',
    effect: '半空翻身踏气，再往上蹿一截', statLabel: '二段腾空', statVal: '+1.8米',
  },
  {
    id: 'medBowl', cat: 'relic', catLabel: '孙婆婆·心法', name: '沸血筋骨', schoolOrSub: '悟性 1', tier: 1,
    effect: '运药活血，气血上限常驻提升', statLabel: '气血上限', statVal: '+12 → +24',
  },
  {
    id: 'cauldron', cat: 'relic', catLabel: '孙婆婆·心法', name: '周天归元', schoolOrSub: '中宫唤醒', tier: 2,
    effect: '同启 3 张心法自动点亮，全伤常驻加成', statLabel: '全伤害加成', statVal: '+10% → +15%',
  },
  {
    id: 'anvil', cat: 'relic', catLabel: '冯铁臂·铁炉', name: '百炼刀身', schoolOrSub: '铁炉锻造', tier: 2,
    effect: '古窑重锤百炼，斩击增伤与暴击并进', statLabel: '斩击增伤', statVal: '+10% → +15%',
  },
];

const box = (set: Set3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | null, g = 0) => {
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  for (let x = xa; x <= xb; x++) {
    for (let y = ya; y <= yb; y++) {
      for (let z = za; z <= zb; z++) set(x, y, z, c, g);
    }
  }
};

const discXZ = (set: Set3, y: number, rOut: number, rIn: number, c: number | null, g = 0, ox = 0, oz = 0) => {
  const ro2 = rOut * rOut + 0.35;
  const ri2 = rIn > 0 ? rIn * rIn - 0.25 : -1;
  const R = Math.ceil(rOut);
  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      const d2 = x * x + z * z;
      if (d2 <= ro2 && d2 > ri2) set(ox + x, y, oz + z, c, g);
    }
  }
};

/** Helper: sculpted 3D diagonal ring-pommel sabre (`环首刀`) with spine, bright edge, guard, red-wrapped grip & hollow bronze ring. */
function sabreDiag3D(set: Set3, ox: number, oy: number, oz: number, dirX: 1 | -1 = 1, len = 18) {
  for (let i = 0; i < len; i++) {
    const x = ox + i * dirX;
    const y = oy + i;
    // Steel spine + bright cutting edge + bevel thickness
    box(set, x - dirX, y, oz - 1, x, y + 1, oz + 1, 0x8d99a8);
    box(set, x, y - 1, oz, x + dirX, y, oz + 1, 0xeef6ff, 0.28);
    if (i >= len - 3) set(x + dirX, y + 1, oz, 0xffffff, 0.45);
  }
  // Forged bronze-gold crossguard
  for (let k = -3; k <= 3; k++) {
    box(set, ox - dirX + k * dirX, oy - 1 - k, oz - 2, ox + k * dirX, oy - k, oz + 2, Math.abs(k) >= 2 ? 0xf0c868 : 0xb88438, 0.2);
  }
  // Cord-wrapped crimson grip
  for (let g = 1; g <= 5; g++) {
    const gx = ox - g * dirX, gy = oy - g;
    box(set, gx, gy, oz - 1, gx + dirX, gy + 1, oz + 1, g % 2 === 0 ? 0x6e1818 : 0xc8322c);
  }
  // Hollow bronze ring pommel (`环首`) + trailing crimson tassel
  const rx = ox - 7 * dirX, ry = oy - 7;
  box(set, rx - dirX, ry - 1, oz - 1, rx + dirX, ry + 1, oz + 1, 0xe4b858, 0.25);
  box(set, rx, ry, oz - 1, rx, ry, oz + 1, null);
  box(set, rx - 2 * dirX, ry - 3, oz, rx - dirX, ry - 2, oz + 1, 0xe03c34, 0.35);
  box(set, rx - 3 * dirX, ry - 5, oz, rx - 2 * dirX, ry - 4, oz, 0xb82220);
}

/** Helper: sculpted 3D martial boot (`快靴`) with thick layered sole, ankle wrap, and upturned toe. */
function boot3D(set: Set3, ox: number, oy: number, oz: number) {
  // Layered white-linen & dark-leather sole
  box(set, ox - 6, oy, oz - 3, ox + 6, oy, oz + 3, 0xe6dcc8);
  box(set, ox - 6, oy + 1, oz - 3, ox + 7, oy + 1, oz + 3, 0x262028);
  // Foot vamp + upturned martial toe
  box(set, ox - 6, oy + 2, oz - 3, ox + 5, oy + 4, oz + 3, 0x384258);
  box(set, ox + 5, oy + 2, oz - 2, ox + 7, oy + 4, oz + 2, 0x4c5a76);
  box(set, ox + 7, oy + 3, oz - 1, ox + 8, oy + 5, oz + 1, 0x66789a);
  // Boot shaft + crimson/linen leg bindings
  box(set, ox - 6, oy + 5, oz - 3, ox - 1, oy + 12, oz + 3, 0x2e3648);
  box(set, ox - 6, oy + 7, oz - 3, ox - 1, oy + 8, oz + 3, 0xc83832);
  box(set, ox - 6, oy + 10, oz - 3, ox - 1, oy + 10, oz + 3, 0xdcd2be);
  box(set, ox - 6, oy + 12, oz - 3, ox, oy + 13, oz + 3, 0x52607c);
}

const SCULPT_A: Record<string, (set: Set3) => void> = {
  // 1. 见红 (Bleed): Crimson Blood-Jade Seal + Curved 3D Lamellar Armor Chestplate Slashed Open + 3D Hanging Blood Drops
  bleed: set => {
    // Beveled dark blood-jade octagonal backing seal (z = -7..-4)
    for (let y = -15; y <= 15; y++) {
      const ay = Math.abs(y);
      const hw = ay <= 7 ? 15 : Math.max(5, 22 - ay);
      box(set, -hw, y, -7, hw, y, -5, 0x2c090e);
      if (hw > 2) box(set, -hw + 2, y, -5, hw - 2, y, -4, 0x160508);
      box(set, -hw, y, -4, -hw + 1, y, -3, 0xb8222c, 0.3);
      box(set, hw - 1, y, -4, hw, y, -3, 0x7c141c);
    }
    // Curved 3D Iron Lamellar Armor Chestplate (curves forward in Z around x=0!)
    for (let row = 0; row < 4; row++) {
      const y0 = -8 + row * 5;
      for (let col = -2; col <= 2; col++) {
        const x0 = col * 4 - 1;
        const zCurve = 3 - Math.abs(col); // center plates protrude to z = +3!
        box(set, x0, y0, -3, x0 + 2, y0 + 3, zCurve, 0x484e5e);
        box(set, x0, y0 + 3, zCurve, x0 + 2, y0 + 3, zCurve, 0x8c96ab);
        // Crimson silk lacing between armor scales
        set(x0 + 1, y0 + 1, zCurve, 0xa82828);
      }
    }
    // Bronze shoulder/collar trim at top of chestplate
    box(set, -8, 11, -2, -3, 12, 2, 0xd8a650);
    box(set, 3, 11, -2, 8, 12, 2, 0xd8a650);

    // Deep diagonal blade gash carved straight through the front armor + glowing wound core!
    for (let k = -8; k <= 8; k++) {
      const gx = k, gy = Math.round(k * 0.85) + 2;
      box(set, gx - 1, gy - 1, 0, gx + 1, gy + 1, 5, null);
      box(set, gx - 1, gy - 1, -1, gx + 1, gy, 1, 0xe62832, 0.85);
      set(gx, gy, 2, 0xff8278, 0.95);
    }

    // 3 plump 3D teardrop blood droplets hanging & falling in front (z = +3..+6)!
    for (const [bx, by, bz] of [[-5, -6, 4], [1, -10, 5], [6, -4, 4]] as const) {
      set(bx, by + 3, bz, 0xff6e68, 0.9);
      box(set, bx - 1, by, bz - 1, bx + 1, by + 2, bz + 1, 0xd81e28, 0.82);
      box(set, bx - 1, by - 1, bz, bx, by, bz + 1, 0xff9890, 0.95);
    }
  },

  // 2. 裂地 (Rift): Full 3D Split Basalt Canyon Block Erupting with Molten Gold-Amber Magma & Floating Boulders
  rift: set => {
    // Left & Right 3D jagged basalt cliff halves separated by a glowing central magma canyon!
    for (let x = -14; x <= 14; x++) {
      for (let z = -11; z <= 11; z++) {
        if (Math.abs(x) + Math.abs(z) * 0.45 > 16.5) continue;
        const crackCenter = Math.round(Math.sin(z * 0.35) * 2.0);
        const distCrack = Math.abs(x - crackCenter);
        if (distCrack <= 2) {
          // Molten canyon floor!
          box(set, x, -11, z, x, -8, z, 0x5c220c);
          set(x, -7, z, distCrack === 0 ? 0xfff6b0 : 0xff7e24, 0.98);
          if (distCrack === 0 && (z + 12) % 3 === 0) {
            // Erupting magma spires along the fissure!
            const spireH = 4 + (Math.abs(z) % 5) * 2;
            box(set, x, -6, z, x, spireH, z, 0xffae34, 0.92);
            set(x, spireH + 1, z, 0xffffff, 1.0);
          }
        } else {
          // Stepped 3D stone cliff mass tilting outward!
          const topY = -2 - Math.floor(Math.abs(x) * 0.22) - Math.floor(Math.abs(z) * 0.15);
          box(set, x, -11, z, x, topY - 1, z, 0x323642);
          set(x, topY, z, distCrack === 3 ? 0xff9438 : 0x565c6e, distCrack === 3 ? 0.65 : 0);
        }
      }
    }
    // 4 floating 3D shattered stone & jade-wind chunks blown upward into the air!
    for (const [cx, cy, cz, sz] of [[-7, 6, 2, 2], [7, 8, -1, 2], [-4, 12, -2, 1], [4, 13, 3, 1]] as const) {
      box(set, cx - sz, cy - sz, cz - sz, cx + sz, cy + sz, cz + sz, 0x484e5e);
      box(set, cx - sz, cy - sz, cz - sz, cx + sz, cy - sz, cz + sz, 0xffa638, 0.75);
    }
    // Emerald-jade gale shockwave arcs flanking the eruption
    for (const sx of [-1, 1]) {
      box(set, sx * 9, 1, -1, sx * 11, 7, 1, 0x44e090, 0.82);
      box(set, sx * 10, 6, 0, sx * 12, 10, 1, 0xa8ffce, 0.92);
    }
  },

  // 3. 留影 (Decoy): Full 3D Conical-Hatted Blindfolded Phantom Bladesman Bust + Offset Shadow Echo
  decoy: set => {
    // Trailing background shadow-clone echo (offset behind & left at z = -8..-4)
    for (let r = 2; r <= 10; r += 2) {
      discXZ(set, 9 - Math.floor(r * 0.35), r, Math.max(0, r - 2.2), 0x442878, 0.45, -4, -5);
    }
    box(set, -9, -10, -7, 1, 3, -4, 0x361e64, 0.38);

    // Main foreground 3D Phantom Bladesman Bust (centered around z = +2)
    // 1) Crossed indigo-violet martial robe torso & shoulders
    box(set, -9, -12, -2, 9, -3, 5, 0x261c4a);
    box(set, -7, -11, 5, 7, -4, 6, 0x483282, 0.35);
    // Glowing cyan robe lapels (`交领`)
    for (let k = 0; k < 6; k++) {
      box(set, -4 + k, -9 + k, 6, -3 + k, -8 + k, 6, 0x74e8ff, 0.85);
      box(set, 3 - k, -9 + k, 6, 4 - k, -8 + k, 6, 0x9c72ff, 0.65);
    }
    // 2) 3D Head + Glowing Cyan/Violet Blindfold + Flowing Back Ribbons
    box(set, -4, -2, -1, 4, 5, 6, 0x8698c4);
    box(set, -5, 1, -1, 5, 3, 7, 0x58e4ff, 0.95); // glowing blindfold!
    // Flowing blindfold tails streaming behind right shoulder
    box(set, 5, -1, -3, 8, 2, -1, 0x58e4ff, 0.8);
    box(set, 7, -6, -4, 10, 0, -2, 0x9c72ff, 0.72);
    // 3) Full 360° Conical Bamboo Hat (`斗笠`) sculpted with concentric rings!
    discXZ(set, 5, 13.5, 9.5, 0x6848b8, 0.55, 0, 2);
    discXZ(set, 6, 11.0, 6.5, 0x8462d8, 0.65, 0, 2);
    discXZ(set, 7, 7.5, 3.5, 0x9e82ee, 0.72, 0, 2);
    discXZ(set, 8, 4.2, 0, 0x62e8ff, 0.9, 0, 2);
    discXZ(set, 9, 1.8, 0, 0xffffff, 1.0, 0, 2);
  },

  // 4. 追影 (Chase): 3D Ring-Pommel Sabre Lunging Behind a 3D Willow-Leaf Dart Through Slipstream Rings
  chase: set => {
    // Leading 3D Willow-Leaf Dart at top-right (x=6..14, y=6..14, z=+3)
    for (let i = 0; i < 8; i++) {
      const w = i >= 2 && i <= 5 ? 1 : 0;
      box(set, 6 + i - w, 6 + i, 2, 6 + i + 1, 6 + i + 1 + w, 4, i >= 5 ? 0xffffff : 0xc8daec, i >= 5 ? 0.7 : 0.25);
    }
    box(set, 4, 4, 2, 5, 5, 4, 0xe0b050);
    box(set, 1, 2, 2, 3, 4, 3, 0xe63638, 0.5);

    // Following Full 3D Ring-Pommel Sabre lunging from bottom-left!
    sabreDiag3D(set, -8, -8, 0, 1, 15);

    // 3D Cyan-Violet Slipstream Wind Streaks & Vortex Ring in 3D space
    for (const [x0, y0, z0, len] of [[-13, -1, -3, 12], [-9, -12, 3, 13], [-4, 5, -2, 9]] as const) {
      for (let k = 0; k < len; k++) {
        set(x0 + k, y0 + Math.floor(k * 0.75), z0, k > len - 4 ? 0xb8f8ff : 0x4ad8ff, 0.85);
      }
    }
  },

  // 5. 挑云 (Launch): Upward-Sweeping 3D Ring-Pommel Sabre + Volumetric White-Jade Rising Crescent Wave
  launch: set => {
    sabreDiag3D(set, -7, -7, 1, 1, 16);
    // Volumetric 3D Rising Crescent Cloud-Blade Wave curving up the right & top!
    for (let a = -10; a <= 13; a++) {
      const t = a / 11;
      const cx = Math.round(9 - t * t * 9);
      const cy = a;
      const thick = Math.max(1, 3 - Math.floor(Math.abs(t) * 2));
      box(set, cx - thick, cy, -3, cx, cy + 1, 0, 0x48b896, 0.55);
      box(set, cx, cy, -2, cx + thick, cy + 1, 2, 0xa8ffdc, 0.88);
      if (Math.abs(a) <= 6) set(cx + thick + 1, cy, 0, 0xffffff, 0.96);
    }
    // Base upward cloud swirl
    discXZ(set, -12, 8.5, 5.5, 0x5cd8b4, 0.65, 1, 0);
  },

  // 6. 二段跳 (Double Jump): Twin Layered 3D Martial Boots Stepping Off Two Horizontal 3D Wind-Ripple Rings
  dbl: set => {
    // Lower boot + lower 3D air-ripple ring (z = -3)
    discXZ(set, -12, 9.5, 6.8, 0x4ec8b8, 0.65, -4, -2);
    boot3D(set, -5, -10, -2);

    // Upper boot vaulting higher + bright upper 3D air-ripple ring (z = +3)!
    discXZ(set, 0, 10.5, 7.5, 0xa4ffea, 0.90, 4, 2);
    discXZ(set, 0, 7.2, 5.8, 0xffffff, 0.95, 4, 2);
    boot3D(set, 4, 2, 2);
  },

  // 7. 沸血筋骨 (MedBowl): True 360° Lathe-Sculpted Hollow Terracotta Bowl + Herbal Soup + Red Goji + 3D Steam
  medBowl: set => {
    // Foot ring (y = -11..-10)
    discXZ(set, -11, 6.5, 4.0, 0x5c3219, 0);
    discXZ(set, -10, 7.0, 0, 0x6e3c1e, 0);
    // Rounded terracotta bowl walls (y = -9..+2, hollow interior!)
    const radii = [8.5, 10.0, 11.2, 12.2, 13.0, 13.5, 13.8, 14.0, 14.0, 14.2, 14.6, 15.0];
    radii.forEach((r, idx) => {
      const y = -9 + idx;
      const col = idx >= 10 ? 0xd4925c : idx === 8 ? 0x542c16 : 0x9e5c34; // decorative dark band near rim + glazed lip!
      discXZ(set, y, r, idx <= 1 ? 0 : r - 2.3, col, 0);
    });
    // Rich simmering dark-crimson herbal decoction surface inside bowl (y = 0..+1)
    discXZ(set, 0, 11.8, 0, 0x5a1214, 0);
    discXZ(set, 1, 11.6, 0, 0x8e1c1e, 0.35);
    // Floating bright crimson goji berries & green medicinal herb leaves on soup surface!
    for (const [gx, gz] of [[-4, 3], [3, 4], [5, -3], [-2, -5]] as const) {
      box(set, gx - 1, 2, gz - 1, gx + 1, 2, gz + 1, 0xff3b30, 0.82);
    }
    for (const [hx, hz] of [[0, 0], [-6, -1], [2, -2]] as const) {
      box(set, hx - 1, 2, hz, hx + 1, 2, hz + 1, 0x56d878, 0.55);
    }
    // 3 curling 3D white medicinal steam wisps rising in 3D space (y = +4..+15)!
    for (const [sx, sz, h] of [[-4, 1, 13], [1, -1, 16], [5, 2, 11]] as const) {
      for (let y = 4; y <= h; y++) {
        const waveX = sx + Math.round(Math.sin(y * 0.55 + sx) * 1.4);
        box(set, waveX, y, sz, waveX + 1, y, sz + 1, 0xeef4fa, 0.55);
      }
    }
  },

  // 8. 周天归元 (Cauldron): True 360° 3-Legged Ancient Bronze Tripod Ding (`三足双耳青铜药鼎`) + Emerald-Gold Elixir Fire
  cauldron: set => {
    // 3 sturdy bronze cabriole legs spaced 120° apart in X-Z!
    for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      for (let ly = -14; ly <= -6; ly++) {
        const rad = 7.8 + (ly < -11 ? 0.8 : 0);
        const lx = Math.round(Math.cos(ang) * rad);
        const lz = Math.round(Math.sin(ang) * rad);
        box(set, lx - 1, ly, lz - 1, lx + 1, ly, lz + 1, ly === -14 ? 0xe0b454 : 0x7c5828);
      }
    }
    // Round bronze cauldron belly (y = -7..+3, hollow inside!)
    const bellyR = [8.5, 10.5, 11.8, 12.4, 12.6, 12.6, 12.2, 11.5, 11.0, 12.2, 12.8];
    bellyR.forEach((r, idx) => {
      const y = -7 + idx;
      const isGoldBand = idx === 4 || idx >= 9;
      discXZ(set, y, r, idx <= 1 ? 0 : r - 2.3, isGoldBand ? 0xe6bc5a : 0x9c7238, isGoldBand ? 0.25 : 0);
    });
    // Twin upright hollow bronze loop ears (`双立耳`) on Left & Right of rim (y = +4..+8)
    for (const sx of [-1, 1]) {
      const ex = sx * 12;
      box(set, ex - 1, 4, -3, ex + 1, 8, -2, 0xe6bc5a, 0.25);
      box(set, ex - 1, 4, 2, ex + 1, 8, 3, 0xe6bc5a, 0.25);
      box(set, ex - 1, 8, -3, ex + 1, 9, 3, 0xf6d478, 0.35);
    }
    // Glowing emerald-jade elixir pool + billowing 3D jade-gold alchemy fire!
    discXZ(set, 2, 9.2, 0, 0x248c5c, 0.65);
    discXZ(set, 3, 8.5, 0, 0x62f4aa, 0.90);
    for (let y = 4; y <= 14; y++) {
      const r = Math.max(1.2, (15 - y) * 0.52);
      const ox = Math.round(Math.sin(y * 0.6) * 1.2);
      discXZ(set, y, r, 0, y >= 11 ? 0xffe888 : y >= 8 ? 0x8effc2 : 0x3ad88a, 0.92, ox, 0);
    }
  },

  // 9. 百炼刀身 (Anvil): Round Timber Stump + Iron Hoop + Heavy Horned Blacksmith Anvil + Glowing Red-Hot Sabre Blank & Sparks
  anvil: set => {
    // Round timber stump (`木墩`, y = -14..-6) with dark bark, warm wood top, and forged iron hoop band!
    for (let y = -14; y <= -6; y++) {
      const isHoop = y === -9 || y === -8;
      discXZ(set, y, isHoop ? 10.6 : 10.2, 0, isHoop ? 0x3e424e : 0x684428, 0);
    }
    discXZ(set, -6, 9.4, 0, 0x9c6e44, 0);

    // Forged dark-iron blacksmith anvil base, waist, wide working face & tapered 3D horn!
    box(set, -8, -5, -6, 7, -4, 6, 0x2c303a);
    box(set, -5, -3, -4, 4, -1, 4, 0x383d4a);
    box(set, -9, 0, -5, 6, 3, 5, 0x4e5566);
    box(set, -9, 4, -5, 6, 4, 5, 0x7c869a); // polished steel top face
    // Tapered 3D anvil horn (`牛角`) jutting out to +X (x = 7..15)
    for (let hx = 7; hx <= 15; hx++) {
      const hr = Math.max(1, Math.round((16 - hx) * 0.45));
      box(set, hx, 1, -hr, hx, 3 + (hx < 12 ? 1 : 0), hr, hx < 11 ? 0x5c6478 : 0x8690a4);
    }
    // Square hardy hole on left heel
    box(set, -7, 4, -1, -6, 4, 1, 0x1c1e26);

    // White-hot / molten-orange forged sabre blank lying diagonally across the anvil face!
    for (let i = -8; i <= 9; i++) {
      const bx = i, bz = Math.round(i * 0.22);
      box(set, bx, 5, bz - 1, bx + 1, 5, bz + 1, Math.abs(i) < 4 ? 0xfff4a8 : 0xff7824, 0.96);
    }
    // Blacksmith hammer resting at front + 4 floating 3D forge sparks!
    for (const [sx, sy, sz] of [[-3, 9, 2], [2, 11, -1], [6, 8, 3], [-6, 12, -2]] as const) {
      set(sx, sy, sz, 0xffe478, 1.0);
    }
  },
};

export function buildOptionAVoxel(id: string): Model3D {
  const fn = SCULPT_A[id] ?? SCULPT_A.medBowl;
  return customIcon3D(`labA:${id}`, fn);
}
