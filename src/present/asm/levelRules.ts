// Automated checks for level design rules R5 (camera occlusion), R6 (water/ditch edge connection),
// and R7 (non-mirrored cover placement). Pure functions — no Three.js or DOM dependencies.

export interface RuleMapInput {
  id?: string;
  rows: string[];
  pit?: string;
}

export interface R5Violation {
  col: number;
  row: number;
  blockerRow: number;
  blocker: string;
  southWalkRow: number;
}

export interface R6Violation {
  cells: Array<[number, number]>;
}

export interface R7Result {
  pass: boolean;
  total: number;
  mirrored: number;
  ratio: number;
}

export interface LevelRuleReport {
  r5: { pass: boolean; violations: R5Violation[] };
  r6: { pass: boolean; violations: R6Violation[] };
  r7: R7Result;
  pass: boolean;
}

const TALL_CHARS = new Set(['#', 'D', 'G', '?', 'X']);
const NON_WALK_CHARS = new Set(['#', 'D', 'G', '?', 'X', '~', '-', 'w', 'R']);
const PIT_CHARS = new Set(['~', '=', '-', ':', 'w', 'R', 'u', 'H']);
const COVER_CHARS = new Set(['o', '0', 'j', 't', '!']);
const FLOW_PITS = new Set(['water', 'ditch', 'flood']);

/** R5: No walkable cell may have a tall blocker (#, D, G, ?, X) 1-3 cells directly south
 *  when another walkable cell exists further south in the same column. */
export function checkR5(rows: string[]): { pass: boolean; violations: R5Violation[] } {
  const H = rows.length;
  const W = rows[0]?.length ?? 0;
  const violations: R5Violation[] = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (NON_WALK_CHARS.has(rows[r][c])) continue;
      for (let d = 1; d <= 3 && r + d < H; d++) {
        const blocker = rows[r + d][c];
        if (!TALL_CHARS.has(blocker)) continue;
        let southWalkRow = -1;
        for (let r2 = r + d + 1; r2 < H; r2++) {
          if (!NON_WALK_CHARS.has(rows[r2][c])) {
            southWalkRow = r2;
            break;
          }
        }
        if (southWalkRow >= 0) {
          violations.push({ col: c, row: r, blockerRow: r + d, blocker, southWalkRow });
          break;
        }
      }
    }
  }
  return { pass: violations.length === 0, violations };
}

/** R6: For water/ditch/flood pits (default water), every 4-connected pit component
 *  (~, =, -, :, w) must touch at least one cell on the map's outer border. */
export function checkR6(rows: string[], pit?: string): { pass: boolean; violations: R6Violation[] } {
  const pitKind = pit ?? 'water';
  if (!FLOW_PITS.has(pitKind)) return { pass: true, violations: [] };
  const H = rows.length;
  const W = rows[0]?.length ?? 0;
  const visited: boolean[][] = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  const violations: R6Violation[] = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (visited[r][c] || !PIT_CHARS.has(rows[r][c])) continue;
      const queue: Array<[number, number]> = [[c, r]];
      visited[r][c] = true;
      const cells: Array<[number, number]> = [];
      let touchesEdge = false;
      while (queue.length > 0) {
        const [cc, cr] = queue.pop()!;
        cells.push([cc, cr]);
        if (cr === 0 || cr === H - 1 || cc === 0 || cc === W - 1) touchesEdge = true;
        const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dc, dr] of dirs) {
          const nc = cc + dc, nr = cr + dr;
          if (nr >= 0 && nr < H && nc >= 0 && nc < W && !visited[nr][nc] && PIT_CHARS.has(rows[nr][nc])) {
            visited[nr][nc] = true;
            queue.push([nc, nr]);
          }
        }
      }
      if (!touchesEdge) violations.push({ cells });
    }
  }
  return { pass: violations.length === 0, violations };
}

/** R7: When a map has >= 4 cover/prop cells (o, 0, j, t, !), fewer than 80% may mirror onto
 *  another cover/prop cell across the vertical centerline. */
export function checkR7(rows: string[]): R7Result {
  const H = rows.length;
  const W = rows[0]?.length ?? 0;
  let total = 0;
  let mirrored = 0;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (!COVER_CHARS.has(rows[r][c])) continue;
      total++;
      if (COVER_CHARS.has(rows[r][W - 1 - c])) mirrored++;
    }
  }
  const ratio = total > 0 ? mirrored / total : 0;
  return { pass: total < 4 || ratio < 0.8, total, mirrored, ratio };
}

export function checkLevelRules(m: RuleMapInput): LevelRuleReport {
  const r5 = checkR5(m.rows);
  const r6 = checkR6(m.rows, m.pit);
  const r7 = checkR7(m.rows);
  return { r5, r6, r7, pass: r5.pass && r6.pass && r7.pass };
}
