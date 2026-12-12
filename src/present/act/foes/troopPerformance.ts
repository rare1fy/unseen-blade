// 出招时钟、脚底解算与各兵种的握持仍由原动作负责。这里在准备和收势时补身体表演。
// 仅列正式战斗兵。黑棋卫的 _b 是本名，不能用删尾缀的方式推导模型。
import { mov, rot } from '../../actors/rig';
import type { BattleActor } from '../../bestiary/battle';

type Style = 'cut' | 'reap' | 'press' | 'braced' | 'staff' | 'carrier' | 'string' |
  'skirmish' | 'creep' | 'sentry' | 'rope' | 'throw' | 'dart' | 'rite' | 'hound' | 'rider';

interface Troop {
  style: Style;
  elite: boolean;
  // 每步长度与抬脚倍率，支撑期降低的重心（米）。
  stride: number;
  lift: number;
  sink: number;
  lean: number;
  turn: number;
}
const troops = new Map<string, Troop>();
function pair(id: string, style: Style, stride: number, lift: number, sink: number, lean: number, turn: number,
  variant: 'elite' | 'alternate' | 'single' = 'elite') {
  troops.set(id, { style, elite: false, stride, lift, sink, lean, turn });
  if (variant === 'elite') {
    // 精英压低重心，行进稍从容、脚下更收敛。动作时长始终由 Action 决定。
    troops.set(id + '_e', { style, elite: true, stride: stride * 1.045, lift: lift * .93,
      sink: sink + .012, lean: lean + .022, turn: turn * 1.15 });
  } else if (variant === 'alternate') {
    troops.set(id + '_b', { style, elite: false, stride: stride * .96, lift: lift * 1.06,
      sink, lean: lean + .025, turn: -turn * .74 });
  }
}

// 黄巾。流民缩肩碎步，力士沉肩厚步，镰手一侧探身。
pair('hj_blade', 'cut', 1, 1.05, .018, .095, -.16);
pair('hj_brute', 'press', .88, 1.28, .046, .135, -.065);
pair('hj_mob', 'skirmish', .78, 1.23, .025, .176, .11, 'alternate');
pair('hj_archer', 'string', .89, .91, .013, .044, .29);
pair('hj_taoist', 'rite', 1.03, .85, .002, -.038, -.095);
pair('hj_sickle', 'reap', .91, 1.16, .042, .17, -.25, 'single');
pair('hj_jar', 'throw', .86, .81, .022, -.035, .19, 'single');
pair('hj_hound', 'hound', 1, 1, 0, 0, 0);

// 洛阳。戟兵长步，盾卒短进，骑兵的蹄序由 ly_poses 单独解算。
pair('ly_halberd', 'staff', 1.03, .98, .024, .073, -.19);
pair('ly_shield', 'braced', .81, .89, .045, .121, .22);
pair('ly_xbow', 'sentry', .87, .84, .023, .075, .16);
pair('ly_torch', 'throw', .92, 1.1, .012, .035, -.18);
pair('ly_looter', 'skirmish', .82, 1.17, .035, .215, -.18, 'alternate');
pair('ly_rider', 'rider', 1, 1, 0, 0, 0);

// 下邳。影刃猫腰，枷铁狱吏偏重，溃兵迎风护脸。
pair('xp_assassin', 'creep', 1.04, .76, .079, .248, -.25);
pair('xp_needle', 'dart', .89, .82, .025, .104, .14);
pair('xp_frost', 'rite', .94, .9, .004, .024, .135);
pair('xp_diver', 'creep', .84, .87, .067, .194, .12);
pair('xp_chain', 'rope', .88, 1.22, .036, .084, -.215);
pair('xp_conscript', 'skirmish', .76, .93, .028, .178, -.165, 'alternate');

// 乌林与许都。同样的轻兵，水卒探肩、僮奴回臂。门客起身收下颌。
pair('wl_spear', 'staff', .93, 1.12, .023, .148, .13, 'alternate');
pair('wl_chain', 'rope', .96, 1.06, .025, .155, .22);
pair('wl_oil', 'throw', .83, .92, .018, -.064, .245);
pair('wl_xbow', 'sentry', .92, .91, .016, .035, -.14);
pair('wl_diver', 'creep', .87, .99, .066, .213, -.15);
pair('wl_shield', 'braced', .85, 1.12, .036, .103, .18);
pair('cx_club', 'skirmish', .86, 1.27, .017, .113, .2, 'alternate');
pair('cx_sword', 'cut', 1.035, .87, .019, -.026, -.27);
pair('cx_shade', 'creep', 1.02, .76, .058, .195, .26);
pair('cx_guard', 'braced', .9, 1.15, .033, .062, .125);
pair('cx_zhu', 'rite', 1, .92, .002, -.042, .16);

// 北道八兵。白棋卫以速度压上，黑棋卫沉腰压阵。
pair('nr_jailer', 'staff', .98, 1.07, .038, .146, -.25);
pair('nr_lasso', 'rope', .88, .96, .03, .123, .295);
pair('nr_potter', 'carrier', .79, .88, .043, .145, -.135);
pair('nr_blowdart', 'dart', .92, .75, .049, .186, .22);
pair('nr_baipi', 'cut', .97, .89, .026, .053, -.227);
pair('nr_halberd', 'press', .86, 1.21, .052, .132, -.123);
pair('nr_chess_w', 'creep', 1.04, .88, .059, .148, -.31);
pair('nr_chess_b', 'press', .83, 1.29, .057, .068, .072);

export function troopStep(id: string) { return troops.get(id); }

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const pulse = (x: number, peak: number) => smooth(x / peak) * smooth((1 - x) / (1 - peak));
const TAU = Math.PI * 2;

// 止步时屈膝，大小腿的水平分量相抵。走起来交给 FoeGait 的落脚解算。
function settleKnees(a: BattleActor, depth: number) {
  const b = a.bones;
  if (depth < .0001 || !b.footL || !b.footR) return;
  const thigh = -b.shinL.rest!.p.y, calf = -b.footL.rest!.p.y;
  const reach = thigh + calf - depth;
  if (reach <= Math.abs(thigh - calf)) return;
  const bend = Math.acos(Math.min(1, (thigh * thigh + reach * reach - calf * calf) / (2 * thigh * reach)));
  const ankle = Math.asin(Math.min(1, thigh * Math.sin(bend) / calf));
  mov(b.hips, 0, -depth);
  rot(b.legL, -bend); rot(b.shinL, bend + ankle); rot(b.footL, -ankle);
  rot(b.legR, -bend); rot(b.shinR, bend + ankle); rot(b.footR, -ankle);
}

// 附加层只在起势和回身生效。触点前后留空，保留已调好的双手接触、发射点和转身方向。
function ready(a: BattleActor, p: Troop, weight: number, load: number, recover: number, walk: number) {
  const b = a.bones, t = a.t;
  const phase = a.stridePhase * TAU;
  const step = Math.sin(phase) * walk;
  const footfall = Math.cos(phase * 2) * walk;
  const still = weight * (1 - walk);
  const discipline = p.elite ? .58 : 1;
  const breath = Math.sin(t * (p.elite ? 1.96 : 2.42)) * still;
  const coil = load * (p.elite ? 1.17 : 1);
  const ease = recover * discipline;
  const brace = weight * (1 - walk * .28);
  const twist = p.turn * (brace + .88 * coil - .6 * ease);
  const lean = p.lean * weight + .015 * breath + .046 * footfall;
  // Keep the bent knees through the edges of the action, release before contact.
  settleKnees(a, p.sink * still * still);
  rot(b.spine, lean * .68, twist * .36, -.024 * step * discipline);
  rot(b.chest, lean * .32, twist * .64 - .057 * step, -.05 * p.turn * brace);
  rot(b.neck, -.76 * lean, -.84 * twist + .036 * step, .018 * step);
  rot(b.head, (p.elite ? .077 : .014) * weight - .038 * ease);

  switch (p.style) {
    case 'skirmish': {
      const glance = pulse((Math.sin(t * .91) + .84) * 1.4, .52) * still;
      rot(b.chest, .125 * coil + .135 * ease, .08 * step);
      rot(b.neck, -.074 * coil, .19 * glance * Math.sin(t * 1.8));
      rot(b.armL, -.26 * brace - .21 * coil, 0, .21 * brace);
      rot(b.foreL, -.51 * brace - .33 * ease);
      break;
    }
    case 'cut':
    case 'reap': {
      const hook = p.style === 'reap' ? 1 : 0;
      rot(b.chest, -.078 * coil + .14 * ease, -.09 * coil + .105 * ease);
      rot(b.armL, -.18 * brace + .09 * step - .26 * coil, .11 * brace, (.12 + .18 * hook) * brace);
      rot(b.foreL, -(.54 - .24 * hook) * brace - .21 * ease);
      rot(b.armR, .14 * hook * still, 0, -.094 * brace);
      break;
    }
    case 'braced':
      rot(b.spine, .097 * coil + .055 * ease, 0, .065 * brace);
      rot(b.chest, .025 * footfall, .18 * coil - .11 * ease);
      rot(b.neck, -.08 * coil, -.11 * coil, -.069 * brace);
      break;
    case 'press':
      rot(b.spine, -.137 * coil + .191 * ease + .033 * footfall);
      rot(b.chest, -.052 * coil, -.125 * coil, -.069 * ease);
      rot(b.neck, .087 * coil - .115 * ease);
      rot(b.armL, -.13 * still, 0, .096 * still);
      rot(b.foreL, -.31 * still);
      break;
    case 'staff':
      rot(b.spine, .062 * coil + .083 * ease, -.15 * coil + .09 * ease);
      rot(b.neck, -.043 * coil, .126 * coil);
      break;
    case 'rope':
      rot(b.spine, -.112 * coil + .103 * ease, .19 * coil - .137 * ease);
      rot(b.chest, 0, .08 * coil, .13 * brace + .115 * coil);
      rot(b.neck, 0, -.18 * coil, -.14 * brace);
      rot(b.armL, -.28 * brace, 0, .2 * brace);
      rot(b.foreL, -.41 * brace);
      break;
    case 'carrier':
    case 'throw':
      rot(b.spine, -.15 * coil + .185 * ease, .12 * coil - .21 * ease);
      rot(b.chest, .04 * step, 0, -.109 * brace - .103 * coil);
      rot(b.neck, .065 * coil, -.09 * coil, .087 * brace);
      rot(b.armL, -.37 * brace, .1 * brace, .132 * brace);
      rot(b.foreL, -.29 * brace);
      break;
    case 'string':
    case 'sentry':
    case 'dart':
      rot(b.spine, -.068 * coil + .075 * ease, .08 * coil);
      rot(b.neck, .085 * coil, -.09 * coil, -.131 * coil);
      rot(b.chest, 0, 0, (p.style === 'dart' ? -.12 : .062) * brace);
      break;
    case 'creep':
      rot(b.spine, .108 * coil + .134 * ease, .12 * coil);
      rot(b.armL, .21 * brace + .15 * coil, 0, .186 * brace);
      rot(b.neck, -.093 * coil, -.067 * coil);
      break;
    case 'rite':
      rot(b.spine, -.086 * coil + .077 * ease);
      rot(b.chest, -.047 * coil, .145 * coil - .113 * ease);
      rot(b.head, .062 * coil + .015 * breath, -.102 * coil);
      rot(b.armL, -.17 * brace, 0, .155 * brace);
      rot(b.foreL, -.23 * brace);
      break;
  }
}

function recoil(a: BattleActor, p: Troop) {
  const b = a.bones, k = a.act!.k;
  const weight = p.elite ? .66 : 1;
  // 已有击退姿势给出局部受力方向，头和空侧肩在躯干回正时再缓一拍。
  const side = Math.max(-1, Math.min(1, a.off.x * 5));
  const guard = pulse(k, .49) * weight;
  const breathe = pulse((k - .35) / .65, .61) * weight;
  if (p.style === 'hound') {
    rot(b.tail, -.46 * guard); rot(b.tail2, -.33 * guard, side * .23);
    rot(b.neck, .19 * breathe, -.13 * side);
  } else if (p.style === 'rider') {
    rot(b.horseNeck, -.17 * guard, .17 * side);
    rot(b.horseHead, .135 * breathe, -.12 * side);
  } else {
    const heavy = p.style === 'press' || p.style === 'braced';
    rot(b.spine, (heavy ? .067 : .146) * breathe, .07 * side * guard);
    rot(b.neck, -.085 * breathe, -.1 * side * guard);
    rot(b.chest, 0, 0, -.09 * guard * side);
    rot(b.foreL, -.25 * guard * (1 - side));
    rot(b.foreR, -.18 * guard * (1 + side));
  }
}

function hound(a: BattleActor, p: Troop) {
  const b = a.bones, action = a.act;
  if (action) {
    if (action.name !== 'attack') return;
    const load = pulse(action.k / Math.max(.001, action.at), .68);
    const land = pulse((action.k - action.at) / Math.max(.001, 1 - action.at), .38);
    rot(b.neck, .11 * load + .19 * land);
    rot(b.head, -.13 * load - .07 * land);
    rot(b.tail, -.38 * load + .31 * land);
    rot(b.tail2, -.19 * load + .19 * land, .15 * land);
    return;
  }
  const run = smooth(a.gaitSpeed / 3.6);
  const listen = smooth((Math.sin(a.t * 1.67) - .5) * 2) * (1 - run);
  rot(b.neck, (p.elite ? .14 : .07) + .17 * run - .25 * listen, -.16 * listen);
  rot(b.head, -.135 * run, 0, (p.elite ? -.064 : .135) * listen);
  rot(b.jaw, (.033 + .032 * Math.sin(a.t * 13)) * (1 + run));
  rot(b.tail, -.29 * run + (p.elite ? .22 : .09) * listen);
  rot(b.tail2, .12 * Math.sin(a.stridePhase * TAU - 1.4) * run);
}

const attackNames = new Set(['attack', 'cast', 'hjCut', 'hjBackhand', 'hjLob', 'hjReap', 'thrust',
  'sweepHalberd', 'cutAfter', 'bash', 'aimXbow', 'reload', 'lob', 'backstab', 'backstab2',
  'whirl', 'slamChain', 'sow', 'blow']);

/** 采样已有时钟，暂停和逐帧预览也不累积额外相位。 */
export function poseTroop(a: BattleActor, _dt: number): void {
  const p = troops.get(a.def.id);
  if (!p || !a.foe || a.dead || a.def.previousLook || a.def.group === '首领') return;
  const action = a.act;
  if (action?.name === 'hurt') return recoil(a, p);
  if (p.style === 'hound') return hound(a, p);
  if (p.style === 'rider') {
    if (action && action.name !== 'rein' && action.name !== 'paw' && action.name !== 'charge') return;
    const b = a.bones;
    const alert = !action ? smooth((Math.sin(a.t * 1.43) - .34) / .66) : 0;
    const rein = action?.name === 'rein' ? pulse(action.k, .32) : 0;
    const paw = action?.name === 'paw' ? pulse(action.k, .64) : 0;
    const charge = action?.name === 'charge' ? pulse(action.k, .43) : 0;
    rot(b.horseNeck, -.16 * paw + .09 * charge, .09 * alert);
    rot(b.horseHead, .12 * paw - .17 * rein, .11 * alert);
    rot(b.horseTail, .21 * charge + .12 * rein, -.32 * rein);
    rot(b.neck, (p.elite ? .07 : -.021) - .11 * charge + .087 * rein, -.12 * alert);
    return;
  }
  if (!action || action.name === 'stalk' || action.name === 'flee' || action.name === 'ramRun') {
    return ready(a, p, 1, 0, 0, smooth(a.gaitSpeed / .65));
  }
  if (!attackNames.has(action.name)) return;
  const pre = action.k / Math.max(.001, action.at);
  const post = (action.k - action.at) / Math.max(.001, 1 - action.at);
  const start = 1 - smooth(pre / .46), end = smooth((post - .67) / .33);
  const wind = pulse(pre / .75, p.elite ? .65 : .51);
  const settle = pulse((post - .37) / .63, p.elite ? .32 : .5);
  // 楼船和洛阳弩手装填时有固定的落地点，保持躯干和双臂解算，只让视线跟手再回正。
  if (p.style === 'sentry' && (action.name === 'cast' || action.name === 'reload')) {
    rot(a.bones.neck, .1 * wind - .055 * settle, -.065 * wind);
    return;
  }
  if (start + end + wind + settle > 0) ready(a, p, start + end, wind, settle, 0);
}
