// Option C: Multi-layer 3D Voxel Relief Extruder (`VoxChar` + `voxToon`).
// Converts each 38×38 14-color Neo-Geo flat-pixel icon into a true 3D stepped voxel relief medallion
// with forged dark-iron backing, recessed ink outlines, pillowed mid-body volume, and protruding emissive highlights.
import { customIcon3D, Model3D } from '../present/ui3d/models3d';
import { CEL_RELIEF_GRID38 } from './celPixelData';

function isAccentGlow(id: string, r: number, g: number, b: number): number {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const sat = maxC - minC;
  // Bright white/gold/cyan/crimson/emerald highlights get subtle emissive glow & +1 Z pop!
  if (maxC >= 235 && sat <= 45) return 0.55; // crisp white blade gleam / steam / air ring
  if (id === 'bleed' && r >= 185 && r > g + 70) return 0.78; // dripping crimson blood
  if (id === 'rift' && r >= 210 && g >= 130 && b <= 110) return 0.90; // molten fissure gold
  if ((id === 'decoy' || id === 'chase') && b >= 200 && g >= 180 && r <= 120) return 0.85; // cyan phantom / speed streak
  if (id === 'cauldron' && ((g >= 175 && g > r + 25) || (r >= 220 && g >= 175 && b <= 110))) return 0.85; // elixir fire
  if (id === 'anvil' && r >= 215 && g >= 110 && b <= 90) return 0.92; // red-hot sabre blank & sparks
  return 0;
}

export function buildOptionCRelief(id: string): Model3D {
  const data = CEL_RELIEF_GRID38[id] ?? CEL_RELIEF_GRID38.medBowl;
  return customIcon3D(`labC:${id}`, set => {
    const N = data.size;
    const rows = data.rows;
    const pal = data.palette;

    // 2D Manhattan distance to nearest transparent pixel for natural stepped 3D relief dome
    const dist: number[][] = Array.from({ length: N }, () => Array(N).fill(0));
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (rows[y][x] === 0) { dist[y][x] = 0; continue; }
        const up = y > 0 ? dist[y - 1][x] : 0;
        const left = x > 0 ? dist[y][x - 1] : 0;
        dist[y][x] = Math.min(up, left) + 1;
      }
    }
    for (let y = N - 1; y >= 0; y--) {
      for (let x = N - 1; x >= 0; x--) {
        if (rows[y][x] === 0) continue;
        const dn = y + 1 < N ? dist[y + 1][x] : 0;
        const rt = x + 1 < N ? dist[y][x + 1] : 0;
        dist[y][x] = Math.min(dist[y][x], dn + 1, rt + 1);
      }
    }

    const half = Math.floor(N / 2);
    for (let gy = 0; gy < N; gy++) {
      for (let gx = 0; gx < N; gx++) {
        const pIdx = rows[gy][gx];
        if (pIdx === 0) continue;
        const hex = pal[pIdx - 1];
        const r = (hex >> 16) & 255;
        const g = (hex >> 8) & 255;
        const b = hex & 255;
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const d = dist[gy][gx];

        const vx = gx - half;
        const vy = half - gy;

        // Solid forged dark-iron / obsidian backing behind the relief plaque (z = -3..-2)
        if (d >= 2) {
          set(vx, vy, -3, 0x171822, 0);
          set(vx, vy, -2, 0x232534, 0);
        } else {
          set(vx, vy, -2, 0x12131c, 0);
        }

        if (lum < 26) {
          // Crisp dark ink outline recessed slightly behind colored fill so forms read cleanly at oblique angles!
          for (let z = -1; z <= 1; z++) set(vx, vy, z, 0x101018, 0);
        } else {
          const glow = isAccentGlow(id, r, g, b);
          const pillow = Math.min(2, Math.floor((d - 1) * 0.55));
          const zMax = 2 + pillow + (glow > 0.5 ? 1 : 0);
          for (let z = -1; z <= zMax; z++) {
            // Side wall slightly shaded, front cap full cel color
            const isFront = z === zMax;
            const col = isFront ? hex : (((r * 3 >> 2) << 16) | ((g * 3 >> 2) << 8) | (b * 3 >> 2));
            set(vx, vy, z, col, isFront ? glow : glow * 0.4);
          }
        }
      }
    }
  });
}
