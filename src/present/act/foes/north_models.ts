// 北出官道（第二入口）14 个全新原创 3.5cm 细体素角色模型（严禁复用南门旧首领/旧小怪）：
//   一、2 位新增北道主线三国名将：
//     - gen_huatuo（神医 · 华佗）：青布巾、银白长须、素青医袍、竹药篓、白玉药葫芦
//     - gen_zhangliao（雁门 · 张辽）：亮银双翎战盔、红缨、黑短须、亮银鎏金札甲、猩红大氅、月牙钩镰长戟
//   二、8 种全新北道敌兵：
//     - nr_jailer（捉夫押差）、nr_lasso（官驿套索手）
//     - nr_potter（毒鼎试药夫 · 背发光绿毒罐）、nr_blowdart（毒雾吹箭手）
//     - nr_baipi（百辟刀卫 · 亮钢环首长刀）、nr_halberd（虎贲重戟手）
//     - nr_chess_w（玄台白棋卫）、nr_chess_b（玄台黑棋卫）
//   三、4 位全新原创北道首领（严格对照各自全新立绘）：
//     - nr1_boss（镇驿百夫长 · 厉锋）：铁兜鍪赤红马尾长缨 + 焦褐边军披风 + 捉夫令背旗 + 钩镰铁戟
//     - nr2_boss（毒雾药主 · 殷毒）：黑漆垂条竹笠 + 乌纱半面巾 + 墨绿毒袍 + 发光翡翠毒葫芦与淬毒蛇杖
//     - nr3_boss（虎贲校尉 · 铁镇）：虎贲金冠盔 + 双肩铸铜虎头肩吞 + 深蓝鎏金披风 + 虎头巨盾 + 百辟斩马刀
//     - nr4_boss（监军太尉 · 谢渊）：玉梁高朝冠 + 银发白长须 + 玄紫鎏金蟒袍 + 黑白棋令剑与玄铁折扇
import { type V } from '../../bestiary/kit';
import { finishHands, longRobe } from './generalDetail';
import { herbBasket, jar, northPerson, northTroop, rainHat } from './northDetail';
import { fine, skel, B, cbox2, SIDES, MX, def, HAIR, EYE, MOUTH, sculptHead, layeredBelt, armBracer, sculptLimb, sculptPauldron, sculptBootLegs, sculptSkirtHalves, sculptDrapedCape, type HeadStyle } from './fine_kit';

const SK = 0xdfaa7c, SK_D = 0xb47e54, PALE = 0xd2d6c8, PALE_D = 0xa2a898;
const IRON = 0x464a56, IRON_L = 0x707686, IRON_D = 0x262932, STEEL = 0xdbe2ee;
const GOLD = 0xe2b242, GOLD_D = 0xa87c24, GOLD_L = 0xf8d878;
const RED = 0xb82424, RED_D = 0x761414, RED_L = 0xde3c36;
const VENOM = 0x2ec862, VENOM_L = 0x70f896, VENOM_D = 0x165e2e;
const WOOD = 0x6c4828, WOOD_D = 0x442c18;
const WH = 0xeaeef5, WH_D = 0xb8c0ce, OBS = 0x201e28, OBS_L = 0x383446;

function stdSkel(v: V, shX = 11, wx = 11) {
  skel(v, {
    hip: 22, spine: 24, chest: 30, neck: 38, head: 40, jaw: [41, 4], hat: 53, cape: [36, -6],
    sh: [shX, 36, 0], fore: 28, hand: 21, weapon: [-wx, 18, 2], offhand: [wx, 18, 2], leg: 5, knee: 12,
  });
}

function addCloak(v: V, w: number, col: number, colD: number, trim: number, len = 24) {
  v.bone('clA1', 'cape', 0, 36, -6.5).bone('clA2', 'clA1', 0, 22, -7.5);
  const y0 = Math.max(5, 36 - len);
  sculptDrapedCape(v, {
    partTop: 'clA1', partBot: 'clA2', yTop: 36, yMid: 21, yBot: y0,
    wTop: Math.max(6, w - 1), wBot: w + 1, zBack: -7,
    col, colD, trim,
  });
}

interface SoldierCfg {
  coat: number; coatD: number; trim: number; trou: number; sash: number;
  skin?: number; hair?: number; armor?: boolean; robe?: boolean; elite?: boolean; headStyle?: HeadStyle;
  hem?: number; width?: number; silk?: number;
}
function baseHuman(v: V, o: SoldierCfg, bespokeRobe = false) {
  const sk = o.skin ?? SK, skD = o.skin === PALE ? PALE_D : SK_D, hr = o.hair ?? HAIR;
  stdSkel(v, 11, 11);
  // Liu-Bai-spec contoured cuffed boots, chamfered thighs & flared skirt/tassets with ball-and-socket hip overlap
  sculptBootLegs(v, {
    x0: 2, x1: 7, z0: -3, z1: 3, knee: 12, hip: 22, toe: 5,
    trou: o.trou, boot: o.armor ? IRON_D : 0x28242c, bootD: 0x161418, bootL: o.armor ? IRON_L : 0x3f3842,
    greave: o.armor ? IRON : undefined, greaveTrim: o.armor ? o.trim : 0x3f3842,
  });
  if (!o.robe) {
    sculptSkirtHalves(v, {
      hip: 22, yBot: 15, xOutTop: 8, xOutBot: 9, z0: -4, z1: 4,
      base: o.armor ? IRON : o.coat, dark: o.armor ? IRON_D : o.coatD, trim: o.trim, hipOverlap: true,
    });
  }
  if (o.robe) {
    v.bone('robe1', 'hips', 0, 20, 0).bone('robe2', 'robe1', 0, 10, 0);
    if (bespokeRobe) return headAndHands(v, o, sk, skD, hr);
    longRobe(v, o.hem ?? 4, o.width ?? 11, o.coat, o.coatD, o.silk ?? o.coat, o.trim);
  }
  cbox2(v, 'hips', -8, 20, -5, 7, 21, 5, o.armor ? IRON_D : o.coatD, 2);
  layeredBelt(v, 'hips', -8, 7, 22, -5, 5, {
    sash: o.sash,
    strap: o.elite ? GOLD : o.coatD,
    buckle: o.trim,
    buckleHole: 0x18161c,
    tailX: 2,
    tailY0: 15,
    tailC: o.sash,
  });
  cbox2(v, 'spine', -7, 24, -5, 6, 29, 5, o.armor ? IRON : o.coat, 2);
  cbox2(v, 'chest', -9, 30, -6, 8, 36, 5, o.armor ? IRON : o.coat, 2);
  cbox2(v, 'chest', -7, 37, -5, 6, 37, 4, o.armor ? IRON_L : o.coat, 2);
  if (o.armor) {
    B(v, 'chest', -7, 32, 5, 6, 32, 5, o.elite ? GOLD : IRON_L);
    B(v, 'chest', -7, 35, 5, 6, 35, 5, o.elite ? GOLD : IRON_L);
    B(v, 'chest', -3, 36, 5, 2, 37, 5, o.sash);
  } else {
    B(v, 'chest', -3, 35, 5, 1, 37, 5, WH);
    B(v, 'chest', -1, 36, 5, 0, 37, 5, sk);
    B(v, 'chest', -4, 34, 5, -3, 37, 5, o.trim);
    B(v, 'chest', 1, 30, 5, 3, 37, 5, o.trim);
    B(v, 'spine', 1, 24, 5, 2, 29, 5, o.trim);
  }
  B(v, 'neck', -2, 38, -2, 1, 40, 2, sk).box(-2, 38, -2, 1, 38, 2, skD);
  for (const [L, s] of SIDES) {
    const [ua, ub] = MX(s, 9, 14), [fa, fb] = MX(s, 10, 13);
    sculptLimb(v, 'arm' + L, ua, 30, -3, ub, 37, 3, o.armor ? IRON : o.coat, {
      colL: o.elite ? GOLD : o.trim, colD: o.armor ? IRON_D : o.coatD, taperSide: s,
    });
    if (o.armor) {
      sculptPauldron(v, 'arm' + L, s, 9, 15, 32, 38, -3, 3, {
        base: IRON, dark: IRON_D, light: o.elite ? GOLD : IRON_L, trim: o.trim,
      });
    }
    sculptLimb(v, 'fore' + L, fa, 21, -2, fb, 29, 2, o.armor ? IRON : o.coat, { r: 1 });
    armBracer(v, 'fore' + L, fa, fb, 21, 25, -2, 2, o.armor ? IRON_D : o.coatD, o.armor ? IRON_L : o.sash, o.trim);
  }
  headAndHands(v, o, sk, skD, hr);
}

function headAndHands(v: V, o: SoldierCfg, sk: number, skD: number, hr: number) {
  finishHands(v, sk, skD, o.trim, o.coatD);
  sculptHead(v, { y0: 40, y1: 51, w: 6, F: 5, zBack: -6, skin: sk, skinD: skD, style: o.headStyle ?? (o.robe ? 'scholar' : 'heroic'), earY: 44 });
  v.paint(q => (q.y >= 44 && (q.z <= -3 || ((q.x <= -5 || q.x >= 4) && q.z <= 1)) && q.c === sk ? hr : null), 'head');
  v.part('head')
    .symBox(1, 45, 5, 3, 45, 5, WH).symBox(2, 45, 5, 3, 45, 5, EYE)
    .symBox(1, 47, 5, 4, 47, 5, hr)
    .box(-1, 43, 6, 0, 44, 6, sk).box(-1, 41, 5, 0, 41, 5, MOUTH);
}

// ================================================================== 1. 三国名将：华佗 & 张辽
export function previousHuaTuo(): V { return buildHuaTuo(true); }
function buildHuaTuo(previous = false): V {
  const v = fine();
  const SAGE = 0x4b745d, SAGE_D = 0x325040, CREAM = 0xe4dec8, CYAN = 0x8cc2c6, CYAN_D = 0x5c8f94;
  baseHuman(v, { coat: SAGE, coatD: SAGE_D, trim: CREAM, trou: SAGE_D, sash: WOOD, hair: 0xdce2e8, robe: true, hem: 5, width: 10, silk: CREAM, headStyle: 'elder' }, !previous);
  if (!previous) return northPerson(v, 'huatuo');
  // 银白仙风长须
  B(v, 'head', -3, 36, 4, 2, 42, 6, 0xe4eaf0).box(-2, 33, 5, 1, 35, 6, 0xc2ccd6);
  // 青布医巾（对照 huatuo.png）
  cbox2(v, 'hat', -7, 48, -7, 6, 54, 6, CYAN, 2);
  cbox2(v, 'hat', -4, 55, -5, 4, 58, 3, CYAN, 1);
  B(v, 'hat', -6, 49, 5, 5, 50, 6, CYAN_D);
  B(v, 'hat', 4, 43, -7, 6, 51, -5, CYAN_D);
  // 背后竹药篓 + 肩带青囊
  herbBasket(v);
  // 左手白玉药葫芦
  B(v, 'offhand', 10, 16, 1, 13, 20, 4, CREAM).box(11, 21, 2, 12, 23, 3, CREAM).box(11, 24, 2, 12, 24, 3, WOOD);
  return northPerson(v, 'huatuo', true);
}

function buildZhangLiao(): V {
  const v = fine();
  const SIL = 0xc8d2e2, SIL_L = 0xeaf0f8, SIL_D = 0x768298;
  baseHuman(v, { coat: SIL, coatD: SIL_D, trim: GOLD, trou: 0x262834, sash: RED, armor: true, elite: true });
  // 亮银胸甲金边与肩甲
  cbox2(v, 'chest', -9, 30, -6, 8, 37, 6, SIL, 2);
  B(v, 'chest', -7, 32, 6, 6, 32, 6, GOLD); B(v, 'chest', -7, 35, 6, 6, 35, 6, GOLD);
  // 黑短须
  B(v, 'head', -3, 39, 5, 2, 41, 6, HAIR);
  // 亮银双翎战盔 + 红缨（对照 zhangliao.png）
  cbox2(v, 'hat', -7, 48, -7, 6, 55, 6, SIL, 2);
  cbox2(v, 'hat', -5, 56, -5, 4, 57, 4, SIL_L, 1);
  B(v, 'hat', -6, 48, 6, 5, 50, 6, GOLD);
  // 两侧银金飞翼耳翅
  B(v, 'hat', -8, 49, -1, -7, 58, 3, GOLD).box(-8, 52, -1, -7, 56, 2, SIL_L);
  B(v, 'hat', 6, 49, -1, 7, 58, 3, GOLD).box(6, 52, -1, 7, 56, 2, SIL_L);
  B(v, 'hat', -2, 57, -5, 1, 63, -1, RED_L).box(-2, 53, -8, 1, 59, -5, RED);
  addCloak(v, 9, RED, RED_D, GOLD, 27);
  // 月牙钩镰长戟
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -22, wx, wy + 1, 34, WOOD_D);
  B(v, 'weapon', wx, wy, 35, wx, wy + 1, 48, STEEL);
  B(v, 'weapon', wx - 4, wy, 33, wx + 4, wy + 1, 38, SIL_L).box(wx - 5, wy, 35, wx - 4, wy + 1, 41, STEEL).box(wx + 4, wy, 35, wx + 5, wy + 1, 41, STEEL);
  return northPerson(v, 'zhangliao');
}

// ================================================================== 2. 四位全新原创北道首领
function buildLiFeng(): V {
  // 镇驿百夫长 · 厉锋（对照 lifeng.png：铁兜鍪赤缨 + 鼻梁伤疤 + 玄铁札甲 + 焦褐边军披风 + 捉夫令背旗 + 钩镰长戟）
  const v = fine();
  const OCHRE = 0x624a26, OCHRE_D = 0x423018;
  baseHuman(v, { coat: IRON, coatD: IRON_D, trim: RED, trou: IRON_D, sash: RED_D, armor: true, elite: true });
  // 铁兜鍪护颊 + 硕大赤红马尾长缨
  cbox2(v, 'hat', -7, 48, -7, 6, 55, 6, IRON, 2);
  cbox2(v, 'hat', -5, 56, -5, 4, 57, 4, IRON_L, 1);
  B(v, 'hat', -7, 42, -2, -6, 48, 3, IRON_D).box(5, 42, -2, 6, 48, 3, IRON_D);
  B(v, 'hat', -6, 48, 6, 5, 49, 6, IRON_L);
  v.bone('lfP1', 'hat', 0, 58, -2).bone('lfP2', 'lfP1', 0, 50, -8);
  B(v, 'lfP1', -2, 58, -6, 1, 64, 0, RED_L).box(-2, 51, -9, 1, 59, -5, RED);
  B(v, 'lfP2', -2, 41, -10, 1, 51, -7, RED_D);
  // 焦褐边军残破披风 + 背后捉夫令小旗
  addCloak(v, 10, OCHRE, OCHRE_D, RED_D, 26);
  B(v, 'chest', 5, 36, -8, 6, 62, -7, WOOD_D).box(7, 48, -8, 15, 60, -7, RED).box(7, 59, -8, 15, 60, -7, GOLD);
  // 钩镰铁戟
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -24, wx, wy + 1, 36, WOOD);
  B(v, 'weapon', wx, wy, 36, wx, wy + 1, 50, IRON_L);
  B(v, 'weapon', wx - 5, wy, 37, wx - 1, wy + 1, 41, IRON_L).box(wx - 5, wy, 33, wx - 4, wy + 1, 37, STEEL);
  B(v, 'weapon', wx + 1, wy, 34, wx + 4, wy + 1, 37, IRON_L);
  return northPerson(v, 'lifeng');
}

export function previousYinDu(): V { return buildYinDu(true); }
function buildYinDu(previous = false): V {
  // 毒雾药主 · 殷毒（对照 yindu.png：黑漆垂条宽竹笠 + 乌纱半面巾 + 墨绿黑毒袍 + 药囊 + 翡翠毒葫芦 + 淬毒蛇杖）
  const v = fine();
  const JADE = 0x264b36, JADE_D = 0x162e20, MASK = 0x242632, TEAL = 0x2d5852;
  baseHuman(v, { coat: JADE, coatD: JADE_D, trim: 0x141816, trou: 0x141816, sash: 0x141816, skin: PALE, robe: true, hem: 4, silk: JADE_D }, !previous);
  if (previous) {
    // 乌纱半面防毒巾罩住下半张脸
    B(v, 'head', -6, 40, 2, 5, 44, 6, MASK);
    // 胸前斜挂青铜毒药囊
    for (let i = 0; i < 4; i++) B(v, 'chest', -5 + i * 3, 30 + i * 2, 5, -3 + i * 3, 32 + i * 2, 7, 0x8a5a32);
    // 宽檐黑漆竹编药师笠 + 四周垂挂墨青布条
    rainHat(v, true);
  } else northPerson(v, 'yindu');
  // 玉葫芦低垂到袖口以下。下腹、束绳、上腹分段收放，强光限在玉面朝光的一侧。
  for (const [y,r,c,glow] of [
    [12,1,0x205c40,0],[13,2,0x207047,0],[14,3,0x218c59,.12],
    [15,3,0x21a962,.18],[16,3,0x28b96b,.22],[17,2,0x52d886,.25],
    [18,1,0xc9934d,0],[19,2,0x268a55,.12],[20,2,0x37b871,.2],
    [21,1,0x98d8a0,.12],[22,1,0x644124,0],[23,1,0xbd8946,0],
  ]) cbox2(v,'offhand',13-r,y,4-r,13+r,y,4+r,c,r===3?2:1,glow);
  B(v,'offhand',12,16,7,13,16,7,VENOM_L,.48).box(13,15,7,13,15,7,VENOM,.32);
  B(v,'offhand',14,18,4,16,18,4,0xa87946).box(16,16,4,16,17,4,0x7d3528);
  if (previous) {
    // 腰间铜扣与衣襟的药囊呼应，垂下的双绦随上段衣摆运动。
    B(v,'hips',-6,22,5,5,23,6,0x523e32).box(-2,21,6,1,24,7,0xc18e54).box(-1,22,7,0,23,7,TEAL);
    B(v,'robe1',-5,14,5,-4,20,6,0x31594e).box(-5,13,5,-4,14,6,0x98703e);
    B(v,'robe1',-3,17,5,-2,20,6,0x634237).box(-3,16,5,-2,17,6,0xc79253);
  }
  // 右手淬毒青铜蛇杖（杖头亮绿毒晶）
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -18, wx, wy + 1, 34, 0x2b362e);
  // 顶端一颗分面翡翠，保留原轮廓高度与亮绿中心。
  for (const [z,r,c] of [[34,1,0x80592f],[35,2,0xcf9e53],[36,1,VENOM_D],[37,2,0x1d8959],
    [38,2,0x2eb66b],[39,2,0x3bd887],[40,1,0x7edde7],[41,0,0x97ffbd]]) {
    for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
      if(Math.abs(i)+Math.abs(j)>r+1)continue;
      const lit=z>36 && i===0 && Math.abs(j)===r;
      v.part('weapon').set(wx+i,wy+1+j,z,lit?VENOM_L:c,lit?.6:z>36?.16:0);
    }
  }
  return previous ? northPerson(v, 'yindu', true) : v;
}

function buildTieZhen(): V {
  // 虎贲校尉 · 铁镇（对照 tiezhen.png：宽肩魁梧虎贲金冠盔 + 双肩铸铜虎头肩吞 + 黑金重铠 + 深蓝披风 + 虎头巨盾 + 百辟斩马巨刀）
  const v = fine();
  const NAVY = 0x1c2c56, NAVY_D = 0x121c38, BRZ = 0x9e6c2c;
  baseHuman(v, { coat: IRON_D, coatD: 0x181a22, trim: GOLD, trou: NAVY_D, sash: GOLD_D, hair: 0x989ca6, armor: true, elite: true });
  // 魁梧黑金胸甲 + 深蓝巾结
  cbox2(v, 'chest', -10, 30, -7, 9, 37, 6, IRON_D, 2);
  B(v, 'chest', -8, 31, 6, 7, 31, 6, GOLD); B(v, 'chest', -8, 34, 6, 7, 34, 6, GOLD);
  B(v, 'chest', -4, 35, 6, 3, 37, 7, NAVY);
  // 双肩硕大铸铜虎头弧形肩吞（刘白级弧面分层肩甲，告别大方块！）
  for (const [L, s] of SIDES) {
    sculptPauldron(v, 'arm' + L, s, 10, 17, 32, 39, -4, 4, {
      base: BRZ, dark: 0x5c3c18, light: GOLD, trim: GOLD_L, lace: GOLD,
    });
  }
  // 银灰短髯 + 虎贲金冠盔（双虎耳冠）
  B(v, 'head', -4, 38, 4, 3, 42, 6, 0xa8aeb8);
  cbox2(v, 'hat', -7, 48, -7, 6, 56, 6, BRZ, 2);
  B(v, 'hat', -6, 48, 6, 5, 51, 6, GOLD);
  B(v, 'hat', -7, 56, 0, -4, 60, 3, GOLD_L).box(3, 56, 0, 6, 60, 3, GOLD_L); // 虎耳
  B(v, 'hat', -1, 57, -1, 0, 61, 0, GOLD_L);
  addCloak(v, 11, NAVY, NAVY_D, GOLD, 28);
  // 左手黑金虎头重盾
  B(v, 'offhand', 12, 14, -3, 15, 32, 9, IRON_D).box(15, 16, -2, 16, 30, 8, GOLD).box(16, 20, 1, 17, 26, 5, BRZ);
  // 右手寒山百辟斩马巨刀
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -10, wx, wy + 1, 2, IRON_D).box(wx - 2, wy, 2, wx + 2, wy + 2, 4, GOLD);
  B(v, 'weapon', wx, wy, 4, wx + 1, wy + 3, 38, STEEL).box(wx, wy, 36, wx + 1, wy + 2, 43, WH);
  return northPerson(v, 'tiezhen');
}

function buildXieYuan(): V {
  // 监军太尉 · 谢渊（对照 xieyuan.png：65岁白发银须 + 高耸玉梁朝冠 + 玄紫鎏金蟒袍 + 玄铁棋剑）
  const v = fine();
  const PURP = 0x2c1d42, PURP_D = 0x1a1128, JADE_L = 0x9cd6be;
  baseHuman(v, { coat: OBS, coatD: PURP_D, trim: 0x907452, trou: OBS, sash: GOLD_D, skin: 0xdcc4a8, hair: 0xe2e6ec, robe: true, hem: 3, width: 12, silk: PURP, headStyle: 'elder' });
  // 玄紫内袍 + 鎏金云龙披肩带 + 白色内领
  B(v, 'chest', -7, 30, 5, 6, 37, 6, PURP);
  B(v, 'chest', -5, 30, 6, -3, 37, 6, GOLD).box(2, 30, 6, 4, 37, 6, GOLD);
  B(v, 'chest', -2, 35, 5, 1, 37, 6, WH);
  // 银白长须（胸前垂髯）
  B(v, 'head', -3, 34, 4, 2, 42, 6, 0xe4eaf2).box(-2, 31, 5, 1, 34, 6, 0xc2ccd8);
  // 高耸玉梁朝冠 + 翡翠横簪与冠玉（对照 xieyuan.png）
  cbox2(v, 'hat', -6, 49, -6, 5, 61, 5, OBS, 2);
  B(v, 'hat', -6, 49, -6, 5, 52, 6, GOLD);
  for (const bx of [-4, -1, 2, 4]) B(v, 'hat', bx, 53, -6, bx, 61, 6, GOLD_D);
  B(v, 'hat', -1, 51, 6, 0, 56, 7, JADE_L); // 正中碧玉
  B(v, 'hat', -9, 55, 0, 8, 56, 1, JADE_L); // 玉横簪
  addCloak(v, 10, PURP, PURP_D, GOLD, 28);
  // 右手玄铁太尉棋令长剑（剑身流转金白寒锋）
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -8, wx, wy + 1, 1, OBS).box(wx - 2, wy - 1, 1, wx + 2, wy + 2, 3, GOLD);
  B(v, 'weapon', wx, wy, 3, wx, wy + 2, 36, OBS_L).box(wx, wy + 1, 5, wx, wy + 1, 38, GOLD_L);
  // 左手捏一枚玄黑棋子（微亮金边）
  B(v, 'offhand', 11, 18, 2, 13, 20, 4, OBS, 0.4);
  return northPerson(v, 'xieyuan');
}

// ================================================================== 3. 八种全新北道敌兵
function buildNrJailer(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: 0x3b444e, coatD: 0x262c34, trim: elite ? GOLD : RED, trou: 0x262426, sash: RED_D, armor: elite, elite });
  // 皂帽公差冠
  cbox2(v, 'hat', -7, 49, -7, 6, 54, 6, 0x1c1e24, 2); B(v, 'hat', -7, 49, 5, 6, 50, 6, RED);
  // 长柄铁叉（拘束捉夫）
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -18, wx, wy + 1, 30, WOOD);
  B(v, 'weapon', wx - 4, wy, 30, wx + 4, wy + 1, 32, IRON_L);
  B(v, 'weapon', wx - 4, wy, 32, wx - 4, wy + 1, 41, STEEL).box(wx + 4, wy, 32, wx + 4, wy + 1, 41, STEEL).box(wx, wy, 32, wx, wy + 1, 39, IRON_L);
  return northTroop(v, 'jailer', elite);
}

function buildNrLasso(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: 0x6e5434, coatD: 0x4c3822, trim: elite ? GOLD : 0xc49c56, trou: 0x342a22, sash: RED, elite });
  // 塞北毡帽
  cbox2(v, 'hat', -8, 49, -8, 7, 52, 7, 0x56422c, 2); cbox2(v, 'hat', -5, 53, -5, 4, 56, 4, 0x765c3e, 1);
  // 套索铁钩
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -4, wx, wy + 1, 18, 0xb89458).box(wx - 2, wy, 18, wx + 2, wy + 2, 23, IRON_L);
  return northTroop(v, 'lasso', elite);
}

function buildNrPotter(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: 0x2c4234, coatD: 0x1c2c22, trim: elite ? GOLD : VENOM, trou: 0x1c221e, sash: 0x202624, skin: PALE, elite });
  // 防毒布巾 + 毒帽
  B(v, 'head', -6, 40, 2, 5, 44, 6, 0x242a2c);
  cbox2(v, 'hat', -7, 49, -7, 6, 54, 6, 0x203428, 2);
  // 背后硕大发光青铜毒药罐（极其醒目：一看就知道死了会爆毒雾！）
  jar(v, elite);
  // 短药杵
  B(v, 'weapon', -11, 18, -2, -10, 20, 18, IRON).box(-12, 17, 16, -9, 21, 21, VENOM, 0.8);
  return northTroop(v, 'potter', elite);
}

function buildNrBlowdart(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: 0x1e322c, coatD: 0x14221e, trim: elite ? GOLD : VENOM, trou: 0x141818, sash: 0x264438, skin: PALE, elite });
  B(v, 'head', -6, 40, 2, 5, 44, 6, 0x1c2026);
  // 窄檐黑竹笠
  rainHat(v, false, elite);
  // 长竹毒吹管（管口泛绿光）
  B(v, 'weapon', -11, 18, 0, -11, 19, 34, 0x4e6638).box(-11, 18, 33, -11, 19, 36, VENOM_L, 1);
  return northTroop(v, 'blowdart', elite);
}

function buildNrBaipi(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: IRON_D, coatD: 0x181a22, trim: GOLD, trou: 0x22242c, sash: RED, armor: true, elite });
  // 虎贲武冠
  cbox2(v, 'hat', -7, 49, -7, 6, 55, 6, IRON, 2); B(v, 'hat', -2, 56, -3, 1, 60, 2, GOLD);
  // 亮钢寒山百辟环首刀（长亮银锋！）
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -8, wx, wy + 1, 2, GOLD_D).box(wx, wy, 2, wx, wy + 2, 34, STEEL).box(wx, wy + 1, 8, wx, wy + 1, 35, WH);
  return northTroop(v, 'baipi', elite);
}

function buildNrHalberd(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: 0x262834, coatD: 0x181a24, trim: elite ? GOLD_L : GOLD, trou: 0x1e2028, sash: GOLD_D, armor: true, elite });
  // 重铁兜鍪护颈
  cbox2(v, 'hat', -7, 48, -7, 6, 56, 6, IRON_D, 2); B(v, 'hat', -6, 48, 6, 5, 50, 6, GOLD);
  // 青铜重长戟
  const wx = -11, wy = 18;
  B(v, 'weapon', wx, wy, -22, wx, wy + 1, 35, IRON_D).box(wx - 4, wy, 33, wx + 3, wy + 2, 42, GOLD).box(wx, wy, 42, wx, wy + 2, 50, STEEL);
  return northTroop(v, 'halberd', elite);
}

function buildNrChessW(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: WH, coatD: WH_D, trim: elite ? GOLD : 0x7ea0c8, trou: WH_D, sash: GOLD, robe: true, elite, hem: 6, width: 10, silk: 0x849ebe });
  // 素白玉冠
  cbox2(v, 'hat', -6, 49, -6, 5, 58, 5, WH, 2); B(v, 'hat', -6, 50, 5, 5, 51, 6, GOLD);
  // 白玉仪剑
  B(v, 'weapon', -11, 18, -6, -11, 19, 1, GOLD).box(-11, 18, 2, -11, 20, 34, WH, 0.35);
  return northTroop(v, 'chess_w', elite);
}

function buildNrChessB(elite = false): V {
  const v = fine();
  baseHuman(v, { coat: OBS, coatD: 0x121018, trim: elite ? GOLD_L : GOLD_D, trou: OBS, sash: GOLD, armor: true, elite });
  // 玄黑假面铁冠
  B(v, 'head', -6, 41, 4, 5, 49, 6, OBS).box(-3, 45, 6, -2, 46, 6, GOLD_L, 0.8).box(1, 45, 6, 2, 46, 6, GOLD_L, 0.8);
  cbox2(v, 'hat', -7, 49, -7, 6, 57, 6, OBS_L, 2); B(v, 'hat', -6, 50, 5, 5, 51, 6, GOLD);
  // 玄铁重断刃
  B(v, 'weapon', -11, 18, -8, -11, 20, 2, GOLD_D).box(-11, 18, 2, -10, 22, 34, OBS_L).box(-11, 21, 4, -10, 22, 34, GOLD);
  return northTroop(v, 'chess_b', elite);
}

// ================================================================== 4. 北一捉夫囚营 3.5cm 细体素民夫/囚犯（替代旧 6.5~8cm 粗方块假人）
function buildNrCaptive(variant: 0 | 1 | 2): V {
  const v = fine();
  const cfg = variant === 0
    ? { coat: 0x6b5d4c, coatD: 0x483d32, trim: 0x8a7962, trou: 0x3b332b, sash: 0x9c8256, skin: 0xc6946c }
    : variant === 1
      ? { coat: 0x4c5258, coatD: 0x32373c, trim: 0x6b7076, trou: 0x2c2928, sash: 0x866e46, skin: 0xb8845c }
      : { coat: 0x7c6852, coatD: 0x564636, trim: 0x9c8870, trou: 0x3c342e, sash: 0x765e3a, skin: 0xcda078 };
  baseHuman(v, { ...cfg, headStyle: 'heroic' });
  // 衣肩补丁块（细体素农村短褐补丁，显沧桑感）
  B(v, 'chest', variant === 1 ? -8 : 3, 31, 4, variant === 1 ? -4 : 7, 35, 5, cfg.coatD);
  // 双腕醒目锻铁手铐（贴合左右小臂下端）
  for (const [L, s] of SIDES) {
    const [fa, fb] = MX(s, 9, 14);
    cbox2(v, 'fore' + L, fa, 21, -3, fb, 23, 3, IRON, 1);
    B(v, 'fore' + L, fa, 22, 3, fb, 22, 3, IRON_L);
  }
  if (variant === 0) {
    // 0 号民夫：粗编破草笠 + 颈间铁项圈
    cbox2(v, 'hat', -12, 49, -12, 11, 50, 11, 0x9e824c, 3);
    cbox2(v, 'hat', -8, 51, -8, 7, 52, 7, 0xb89a60, 2);
    cbox2(v, 'hat', -4, 53, -4, 3, 54, 3, 0x866c3c, 1);
    cbox2(v, 'neck', -4, 38, -4, 3, 39, 4, IRON, 1);
    B(v, 'neck', -1, 38, 4, 0, 39, 5, IRON_L);
  } else if (variant === 1) {
    // 1 号民夫：褪色靛布包头幘 + 短胡茬 + 厚重汉代木枷（架于双肩之上，零共面穿模）
    cbox2(v, 'hat', -7, 48, -7, 6, 52, 6, 0x3e4c5c, 2);
    B(v, 'hat', -7, 49, 5, 6, 50, 6, 0x58687a);
    B(v, 'hat', 4, 43, -7, 6, 49, -5, 0x3e4c5c);
    B(v, 'head', -3, 40, 5, 2, 41, 6, 0x3a2e26); // 沧桑短胡茬
    // 颈间厚木枷（y=38..39 压在肩面 y=37 上方，中缝+双铁栓）
    B(v, 'chest', -11, 38, -5, 10, 39, 7, 0x7c5c38);
    B(v, 'chest', -11, 39, -5, 10, 39, 7, 0x98744c);
    B(v, 'chest', -11, 38, 0, 10, 39, 0, 0x4c3620); // 木枷对开合缝
    B(v, 'chest', -9, 38, 6, -7, 39, 7, IRON_L).box(6, 38, 6, 8, 39, 7, IRON_L);
  } else {
    // 2 号民夫：粗麻抹额束发髻 + 完整顶发 + 颈间铁项圈
    cbox2(v, 'hat', -7, 47, -7, 6, 49, 6, 0x9e9278, 2);
    cbox2(v, 'hat', -6, 50, -6, 5, 51, 5, HAIR, 2);
    cbox2(v, 'hat', -3, 52, -4, 2, 55, 1, HAIR, 1);
    B(v, 'hat', -3, 50, -6, 2, 52, -5, 0x9e9278);
    cbox2(v, 'neck', -4, 38, -4, 3, 39, 4, IRON, 1);
  }
  return v;
}

def({ id: 'gen_huatuo',    name: '华佗',       group: '首领', role: '神医华佗',     line: '', kind: 'biped', attack: 'swing', tip: 28, scale: 1.04, build: () => buildHuaTuo() });
def({ id: 'gen_zhangliao', name: '张辽',       group: '首领', role: '雁门张文远',   line: '', kind: 'biped', attack: 'swing', tip: 48, scale: 1.12, build: buildZhangLiao });
def({ id: 'nr1_boss',      name: '厉锋',       group: '首领', role: '镇驿百夫长',   line: '', kind: 'biped', attack: 'swing', tip: 50, scale: 1.18, build: buildLiFeng });
def({ id: 'nr2_boss',      name: '殷毒',       group: '首领', role: '毒雾药主',     line: '', kind: 'biped', attack: 'swing', tip: 40, scale: 1.12, build: () => buildYinDu() });
def({ id: 'nr3_boss',      name: '铁镇',       group: '首领', role: '虎贲校尉',     line: '', kind: 'biped', attack: 'swing', tip: 42, scale: 1.22, build: buildTieZhen });
def({ id: 'nr4_boss',      name: '谢渊',       group: '首领', role: '监军太尉',     line: '', kind: 'biped', attack: 'swing', tip: 38, scale: 1.15, build: buildXieYuan });
def({ id: 'nr_captive_a',  name: '被俘民夫',   group: '普通', role: '民夫',         line: '', kind: 'biped', attack: 'swing', tip: 16, scale: 0.94, build: () => buildNrCaptive(0) });
def({ id: 'nr_captive_b',  name: '戴枷民夫',   group: '普通', role: '民夫',         line: '', kind: 'biped', attack: 'swing', tip: 16, scale: 0.96, build: () => buildNrCaptive(1) });
def({ id: 'nr_captive_c',  name: '流亡农夫',   group: '普通', role: '民夫',         line: '', kind: 'biped', attack: 'swing', tip: 16, scale: 0.92, build: () => buildNrCaptive(2) });
def({ id: 'nr_jailer',     name: '捉夫押差',   group: '普通', role: '铁叉押差',     line: '', kind: 'biped', attack: 'swing', tip: 40, build: () => buildNrJailer(false) });
def({ id: 'nr_jailer_e',   name: '押差头目',   group: '精英', role: '铁叉押差',     line: '', kind: 'biped', attack: 'swing', tip: 40, build: () => buildNrJailer(true) });
def({ id: 'nr_lasso',      name: '官驿套索手', group: '普通', role: '套索手',       line: '', kind: 'biped', attack: 'swing', tip: 24, build: () => buildNrLasso(false) });
def({ id: 'nr_lasso_e',    name: '悍索手',     group: '精英', role: '套索手',       line: '', kind: 'biped', attack: 'swing', tip: 24, build: () => buildNrLasso(true) });
def({ id: 'nr_potter',     name: '毒鼎试药夫', group: '普通', role: '试药夫',       line: '', kind: 'biped', attack: 'swing', tip: 22, build: () => buildNrPotter(false) });
def({ id: 'nr_potter_e',   name: '剧毒药夫',   group: '精英', role: '试药夫',       line: '', kind: 'biped', attack: 'swing', tip: 22, build: () => buildNrPotter(true) });
def({ id: 'nr_blowdart',   name: '毒雾吹箭手', group: '普通', role: '吹箭手',       line: '', kind: 'biped', attack: 'shoot', tip: 34, build: () => buildNrBlowdart(false) });
def({ id: 'nr_blowdart_e', name: '暗竹毒哨',   group: '精英', role: '吹箭手',       line: '', kind: 'biped', attack: 'shoot', tip: 34, build: () => buildNrBlowdart(true) });
def({ id: 'nr_baipi',      name: '百辟刀卫',   group: '普通', role: '百辟刀卫',     line: '', kind: 'biped', attack: 'swing', tip: 35, build: () => buildNrBaipi(false) });
def({ id: 'nr_baipi_e',    name: '百辟刀队长', group: '精英', role: '百辟刀卫',     line: '', kind: 'biped', attack: 'swing', tip: 35, build: () => buildNrBaipi(true) });
def({ id: 'nr_halberd',    name: '虎贲重戟手', group: '普通', role: '重戟手',       line: '', kind: 'biped', attack: 'swing', tip: 48, scale: 1.06, build: () => buildNrHalberd(false) });
def({ id: 'nr_halberd_e',  name: '虎贲督战',   group: '精英', role: '重戟手',       line: '', kind: 'biped', attack: 'swing', tip: 48, scale: 1.08, build: () => buildNrHalberd(true) });
def({ id: 'nr_chess_w',    name: '玄台白棋卫', group: '普通', role: '白棋卫',       line: '', kind: 'biped', attack: 'swing', tip: 34, build: () => buildNrChessW(false) });
def({ id: 'nr_chess_w_e',  name: '白棋护法',   group: '精英', role: '白棋卫',       line: '', kind: 'biped', attack: 'swing', tip: 34, build: () => buildNrChessW(true) });
def({ id: 'nr_chess_b',    name: '玄台黑棋卫', group: '普通', role: '黑棋卫',       line: '', kind: 'biped', attack: 'swing', tip: 34, scale: 1.06, build: () => buildNrChessB(false) });
def({ id: 'nr_chess_b_e',  name: '黑棋护法',   group: '精英', role: '黑棋卫',       line: '', kind: 'biped', attack: 'swing', tip: 34, scale: 1.08, build: () => buildNrChessB(true) });
