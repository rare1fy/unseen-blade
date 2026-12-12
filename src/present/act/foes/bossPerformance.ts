import { rot, type Action } from '../../actors/rig';
import { attackBeats } from './foe_motion';
import type { BattleActor } from '../../bestiary/battle';

// Inclination at a walk, leading shoulder, depth of each footfall and how much
// of a hit buckles the torso. The gait solver owns the pelvis and both legs.
type Bearing = { lean: number; turn: number; weight: number; give: number };
const bearing: Record<string, Bearing> = {
  hj_boss:       { lean: .14, turn:  .10, weight: 1.05, give: .38 },
  ly_boss:       { lean: .15, turn: -.09, weight: 1.18, give: .54 },
  xp_boss:       { lean: .08, turn: -.14, weight: .28,  give: .91 },
  wl_boss:       { lean: .11, turn:  .13, weight: .53,  give: 1.12 },
  cx_boss:       { lean:-.04, turn: -.11, weight: .24,  give: .66 },
  nr1_boss:      { lean: .09, turn: -.08, weight: .77,  give: .73 },
  nr2_boss:      { lean: .16, turn: -.16, weight: .32,  give: 1.04 },
  nr3_boss:      { lean: .10, turn:  .04, weight: 1.20, give: .19 },
  nr4_boss:      { lean:-.05, turn:  .14, weight: .19,  give: .58 },
  // The six guardians retain the id of an elite. Check group before lookup.
  hj_brute_e:    { lean: .18, turn: -.11, weight: 1.13, give: .67 },
  ly_halberd_e:  { lean: .04, turn: -.14, weight: .83,  give: .51 },
  ly_rider_e:    { lean: .07, turn: -.03, weight: .88,  give: .72 },
  xp_assassin_e: { lean: .21, turn:  .15, weight: .35,  give: .96 },
  wl_shield_e:   { lean: .12, turn:  .17, weight: .93,  give: .28 },
  cx_guard_e:    { lean: .01, turn: -.10, weight: .61,  give: .41 },
  gen_lubu:      { lean:-.05, turn: -.15, weight: .98,  give: .25 },
  gen_zhaoyun:   { lean: .04, turn: -.18, weight: .44,  give: .55 },
  gen_xiahoudun: { lean: .12, turn:  .14, weight: .89,  give: .42 },
  gen_luxun:     { lean:-.03, turn:  .09, weight: .29,  give: .62 },
  gen_huatuo:    { lean: .18, turn:  .12, weight: .49,  give: 1.05 },
  gen_zhangliao: { lean:-.02, turn: -.12, weight: .86,  give: .32 },
};

function ease(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
}
function beat(t: number, start: number, apex: number, end: number) {
  return t < apex ? ease((t - start) / (apex - start)) : ease((end - t) / (end - apex));
}

function travel(a: BattleActor, p: Bearing) {
  const b = a.bones, id = a.def.id, horse = id === 'ly_rider_e';
  // Non-foe generals use the simple run in BattleActor. Ride the horse's
  // actual pitch instead of imposing an unrelated biped rhythm on the rider.
  const run = a.runBlend;
  const m = horse ? ease(Math.max(run, (a.moveSpeed ?? 0) / 3.8))
    : a.foe ? ease(a.gaitSpeed / .95) : ease(Math.max(run, a.walkK));
  const t = a.t;
  if (m > 0) {
    const phase = a.foe ? a.stridePhase * Math.PI * 2 : t * 11;
    const side = horse ? 0 : a.foe ? Math.cos(phase) : Math.sin(phase);
    const down = horse ? (b.horse?.rotation.x ?? 0) * 10 : Math.cos(phase * 2 - .52);
    const dip = p.weight * .043 * down * m, swing = p.turn * .45 * side * m;
    rot(b.spine, p.lean * m + dip, p.turn * m, -.026 * p.weight * side * m);
    rot(b.chest, -.28 * dip, swing, -.24 * p.turn * m);
    rot(b.neck, -.76 * p.lean * m - .42 * dip, -.85 * p.turn * m - swing);
    rot(b.head, -.025 * p.weight * m * (horse ? down : Math.sin(phase * 2)));
    if (id === 'hj_boss') rot(b.jaw, .032 * m - .75 * dip);
    if (id === 'gen_lubu') rot(b.head, -.052 * m);
    if (id === 'xp_assassin_e') rot(b.armL, .28 * m, 0, .15 * m);
    if (id === 'wl_shield_e') rot(b.foreL, -.18 * m);
  }
  if (m >= 1 || a.act) return;
  // The northern encounters update a standing actor throughout the two-shot.
  // Keep the gaze on the visitor between gestures. Hua Tuo's right hand is
  // already occupied by principalIdle, so the basket side carries the weight.
  const still = 1 - m;
  if (id === 'gen_huatuo') {
    const q = t % 8.6, listen = beat(q, .1, .92, 2.35) * still;
    rot(b.neck, .074 * listen, .062 * listen, -.008 * listen);
    rot(b.foreL, -.11 * listen);
    rot(b.jaw, .038 * beat(q, .52, 1.13, 2.46) * still);
  } else if (id === 'gen_zhangliao') {
    const q = t % 6.8, nod = beat(q, .54, 1.05, 1.96) * still;
    const scan = beat(q, 3.52, 4.41, 6.63) * still;
    rot(b.chest, (-.062 + .014 * Math.sin(1.8 * t)) * still, -.14 * still);
    rot(b.neck, .11 * nod, .14 * still + .14 * scan);
    rot(b.head, -.03 * still + .042 * nod, -.035 * scan);
    rot(b.armL, .095 * still, .084 * still, .105 * still);
    rot(b.foreL, -.26 * still - .18 * nod);
  }
}

function brace(a: BattleActor, p: Bearing, act: Action) {
  const b = a.bones, k = act.k, force = Math.min(1.4, Math.max(.12, Number(act.data.power) || 1));
  const side = Math.sin(Number(act.data.fromAngle) || 0);
  const snap = force * beat(k, 0, .15, .52);
  const catchUp = force * beat(k, .09, .36 + .14 * p.give, .88);
  const rise = force * beat(k, .45, .74, 1);
  const brace = (1.22 - p.give) * catchUp;
  // Directional recoil is already in poseFoeHurt. Stout figures lean back
  // into it early. The lighter ones have to collect their shoulders first.
  rot(b.spine, .12 * brace - .048 * rise, p.turn * (snap - .55 * catchUp), .066 * p.give * side * snap);
  rot(b.chest, -.066 * p.give * snap + .086 * catchUp, -p.turn * catchUp);
  rot(b.neck, .084 * p.give * catchUp - .095 * rise, -.14 * side * catchUp);
  switch (a.def.id) {
    case 'hj_boss':
      rot(b.head, .11 * catchUp - .07 * rise); rot(b.jaw, .14 * catchUp - .045 * rise); break;
    case 'gen_lubu':
      rot(b.head, .06 * snap - .14 * rise, .19 * snap - .10 * catchUp, -.08 * snap); break;
    case 'nr3_boss': case 'wl_shield_e':
      rot(b.shL, -.18 * brace, .08 * brace); rot(b.foreL, -.23 * brace); break;
    case 'gen_xiahoudun': case 'xp_assassin_e':
      rot(b.head, -.05 * rise, -.14 * snap + .10 * rise); rot(b.armL, .20 * catchUp); break;
    case 'gen_huatuo': case 'wl_boss': case 'nr2_boss':
      rot(b.armL, -.24 * catchUp, -.18 * catchUp); rot(b.foreL, -.39 * catchUp); break;
    default:
      rot(b.shL, -.10 * brace, 0, .12 * p.give * catchUp);
  }
}

const actions = new Set([
  'attack', 'cast', 'roar', 'salute', 'talk', 'mend', 'sweep', 'bash',
  'hjThunder', 'hjThrust', 'hjSweep', 'axeSweep', 'axeChop', 'axeThrow', 'kick', 'ram',
  'catchAxe', 'sow', 'snip', 'needleFan', 'burst', 'lob', 'whirl', 'cutAfter',
  'thrust', 'sweepHalberd', 'paw', 'charge', 'rein', 'backstab', 'backstab2',
]);

// All samples are absolute. Skipping a pose on lower LOD must not change the
// attack, add time to its recovery, or carry a previous hit into a new action.
export function poseBossPerformance(a: BattleActor, _dt: number): void {
  if (a.dead || a.def.previousLook || a.def.group !== '首领') return;
  const id = a.def.id, p = bearing[id], act = a.act;
  if (!p) return;
  if (!act || act.name === 'ramRun' || act.name === 'stalk' || act.name === 'flee') return travel(a, p);
  if (act.name === 'hurt') return brace(a, p, act);
  if (!actions.has(act.name) || !(act.k > 0 && act.k < 1)) return;

  const b = a.bones, k = act.k, at = Math.max(.04, Math.min(.96, act.at));
  const pre = k / at, post = (k - at) / (1 - at);
  const lead = beat(pre, 0, .46, .97);
  const load = beat(pre, .10, .75 - .16 * p.weight, 1);
  const drive = ease((pre - .68) / .32) * (1 - ease(post / .43));
  const settle = beat(post, 0, .15 + .16 * p.weight, .87);
  const lift = beat(post, .31, .70, 1);
  const move = act.data.atk ?? act.name;
  const direction = move === 'reverseSweep' || move === 'backstab2' ? -1 : 1;
  const speaking = act.name === 'talk' || act.name === 'salute' || act.name === 'roar';
  if (speaking) {
    rot(b.chest, .043 * lead - .032 * lift, p.turn * .6 * load);
    rot(b.neck, (.035 + .067 * p.give) * drive - .05 * lift, -p.turn * .54 * lead);
    rot(b.head, .047 * settle, p.turn * .42 * settle);
    return;
  }

  // Leave the original contact pose intact around release. The general
  // trails are sampled before this layer, so leave their full arc untouched.
  const gap = (k - at) * act.dur;
  const clear = move === 'flurry' ? 0 : id.startsWith('gen_')
    ? ease((Math.abs(k - at) - .28) / .12) : ease((Math.abs(gap) - .07) / .12);
  const coil = load * clear, follow = settle * clear;
  const twist = direction * p.turn * (coil - .72 * follow + .28 * lift * clear);
  rot(b.spine, .064 * p.weight * coil + .048 * follow, twist);
  rot(b.chest, -.042 * coil + .06 * p.weight * follow - .048 * lift * clear, .34 * twist);
  rot(b.neck, (-.035 - .04 * p.weight) * lead + .038 * lift, -1.06 * twist + .28 * p.turn * lead);
  switch (id) {
    case 'hj_boss': { // 石雷 · 低肩吃重，须尾跟在下颌之后
      const heavy = move === 'hjThunder' ? 1.32 : move === 'hjThrust' ? .75 : 1;
      rot(b.spine, .073 * heavy * coil, 0, -.048 * coil + .035 * follow);
      rot(b.head, heavy * (.085 * load + .094 * drive - .08 * lift), -.07 * lead);
      rot(b.jaw, heavy * (.043 * load + .115 * settle - .034 * lift));
      break;
    }
    case 'ly_boss': // 阎虎 · 迎面压低眉骨，停下后偏肩找回平衡
      rot(b.chest, .052 * coil, 0, .083 * (follow - coil));
      rot(b.neck, .14 * load - .09 * settle, move === 'axeSweep' ? .12 * drive : 0);
      rot(b.head, -.076 * drive + .072 * settle, -.085 * lift);
      break;
    case 'xp_boss': // 封寒 · 视线先偏、袖口骤合
      rot(b.head, .086 * lead, -.17 * lead + .08 * drive, -.10 * load);
      rot(b.foreL, -.25 * load - .12 * settle, .21 * drive);
      rot(b.handL, -.17 * drive + .11 * lift, 0, -.14 * settle);
      break;
    case 'wl_boss': // 周默 · 护胸、缩颈后小心探头
      rot(b.neck, .13 * load - .12 * drive + .072 * lift, -.16 * settle);
      rot(b.armL, -.18 * coil, -.17 * coil, .14 * follow);
      rot(b.foreL, -.28 * coil - .17 * follow);
      break;
    case 'cx_boss': // 崔玄 · 昂颏，左袖晚半拍落下
      rot(b.head, -.105 * load + .078 * drive, .13 * lead - .06 * lift);
      rot(b.shL, -.078 * lead, .13 * settle);
      rot(b.foreL, -.17 * settle - .065 * lift);
      break;
    case 'nr1_boss': // 厉锋 · 探身、急收肘
      rot(b.chest, move === 'slam' ? .12 * follow : -.048 * coil, .084 * follow);
      rot(b.head, .093 * load - .088 * drive, -.08 * settle);
      rot(b.armL, -.25 * lead + .31 * settle, 0, .11 * drive);
      rot(b.foreL, -.24 * settle);
      break;
    case 'nr2_boss': // 殷毒 · 侧身藏袖，从笠檐下斜看
      rot(b.spine, .085 * coil, -.065 * coil, .053 * coil);
      rot(b.head, -.075 * load, .19 * lead - .102 * settle, .067 * drive);
      if (act.name === 'cast') {
        // Add to BActor's broad two-arm raise on that exact clock. Bring
        // the gourd down to the ribs, then draw it across the belly.
        const { load: up, hit } = attackBeats(act, true);
        rot(b.spine, .095 * coil, -.23 * coil + .13 * follow);
        rot(b.neck, -.055 * coil, .21 * coil - .10 * follow);
        rot(b.armL, 1.91 * up + .66 * hit, -.44 * up - .25 * settle, -.12 * up - .14 * hit);
        rot(b.foreL, -.69 * up - .86 * hit - .33 * settle, -.17 * settle);
        rot(b.shR, 0, -.32 * coil, -.18 * coil);
        rot(b.armR, .92 * up - .48 * beat(pre, .80, .92, 1) + .34 * follow, -.22 * coil, -.14 * coil);
        rot(b.foreR, .53 * up, .18 * follow);
      } else {
        rot(b.armL, -.19 * load, -.26 * load, .29 * drive);
        rot(b.foreL, -.38 * load - .13 * settle);
      }
      break;
    case 'nr3_boss': // 铁镇 · 双肩收紧，头脸稳住
      rot(b.head, .113 * load + .085 * drive - .056 * lift);
      rot(b.shL, -.15 * load + .082 * settle, -.074 * load);
      rot(b.foreL, -.24 * lead - .13 * drive - .06 * lift);
      break;
    case 'nr4_boss': // 谢渊 · 目光落定后再落子
      rot(b.head, .14 * lead + .056 * drive - .084 * lift, -.12 * load);
      if (act.name === 'cast') {
        // One wrist above the brow, the other elbow tucked close. Let
        // the high wrist finish its downward stroke after the chest stops.
        const { load: up, hit } = attackBeats(act, true);
        rot(b.armR, 1.31 * up - .60 * beat(pre, .80, .92, 1) + .42 * follow, .25 * coil, .21 * coil);
        rot(b.foreR, .52 * up + .22 * follow);
        rot(b.chest, -.058 * coil, .13 * coil);
        rot(b.armL, .19 * up + .24 * hit, .18 * up, .22 * up - .20 * hit);
        rot(b.foreL, -.06 * up - .27 * hit - .35 * lift, -.19 * settle);
      } else {
        rot(b.armL, -.23 * load, .19 * load, .13 * settle);
        rot(b.foreL, -.32 * load - .13 * drive);
      }
      rot(b.handL, -.21 * load + .31 * drive - .11 * lift, 0, .093 * settle);
      break;
    case 'hj_brute_e': // 屠刚
      rot(b.chest, .096 * follow, 0, .12 * coil - .072 * follow);
      rot(b.head, -.11 * load + .18 * drive - .07 * lift);
      rot(b.jaw, .12 * settle);
      break;
    case 'ly_halberd_e': // 樊稠
      rot(b.chest, -.068 * coil, -.08 * coil + .12 * follow);
      rot(b.neck, .083 * drive, .12 * lead - .13 * settle);
      break;
    case 'ly_rider_e': // 魏续 · 骑者稳头，原骑乘层独占马与鞍
      rot(b.spine, (move === 'paw' ? -.108 : .14) * coil - .064 * follow);
      rot(b.neck, -.11 * load + .086 * drive - .055 * lift, .093 * settle);
      break;
    case 'xp_assassin_e': // 墨鸦 · 连段左右反向
      rot(b.chest, .12 * coil, 0, direction * (.12 * coil - .11 * follow));
      rot(b.head, .082 * lead - .103 * drive, direction * (.19 * load - .09 * settle));
      break;
    case 'wl_shield_e': // 蔡中
      rot(b.armL, -.19 * load, -.14 * lead, .097 * settle);
      rot(b.foreL, -.13 * drive - .11 * settle);
      rot(b.neck, .093 * load - .073 * lift, -.16 * drive);
      break;
    case 'cx_guard_e': // 司空校尉
      rot(b.head, .045 * load - .093 * lift, .15 * lead - .08 * drive);
      rot(b.shL, .094 * load - .13 * settle, 0, -.078 * lead);
      break;
    case 'gen_lubu': { // 吕布 · 昂首，落地先压颏再复起
      const landing = move === 'slam' ? 1 : .44;
      rot(b.head, -.105 * lead + landing * (.087 * drive + .075 * settle) - .12 * lift,
        direction * (move === 'whirl' ? .22 : .088) * (lead - settle));
      rot(b.jaw, .073 * drive + .047 * settle);
      break;
    }
    case 'gen_zhaoyun':
      rot(b.neck, .063 * load - .075 * drive + .039 * settle, .16 * lead - .083 * lift);
      rot(b.head, -.048 * lift, 0, -.047 * load + .05 * settle);
      break;
    case 'gen_xiahoudun':
      rot(b.head, .12 * load - .086 * lift, -.19 * lead + .08 * drive, -.063 * settle);
      rot(b.jaw, .088 * settle);
      break;
    case 'gen_luxun':
      rot(b.head, -.075 * lead + .12 * drive, .11 * load - .059 * lift);
      rot(b.foreL, -.17 * lead + .11 * settle);
      rot(b.handL, -.20 * load + .14 * drive - .053 * lift);
      break;
    case 'gen_huatuo':
      rot(b.neck, .16 * lead - .075 * lift, -.09 * settle);
      rot(b.foreL, -.27 * load + .14 * drive);
      rot(b.jaw, .062 * settle);
      break;
    case 'gen_zhangliao':
      rot(b.head, -.069 * load + .086 * drive - .09 * lift, .11 * lead);
      rot(b.shL, -.094 * lead, 0, .11 * drive);
      rot(b.foreL, -.18 * settle);
      break;
  }
}
