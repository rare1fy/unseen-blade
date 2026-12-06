// act-37 (用户：「台词已经出了最新版了，用breeze生成一下配音」): the voiced lines (Breeze TTS 2, GameProtos/voice/gen_unseen.py →
// src/assets/voice/<who>/<section>_<index>.mp3). A line is found by who said it and its exact text (the pools keep only the text), so
// the script stays as it is; a line with no clip is simply silent. Clips are decoded the first time they are needed.
import SCRIPT from '../present/act/scriptData.json';
import { audio } from './audio';
import { recordSetpieceAudio } from './cues';
import { dh } from '../debug/dh';

const FILES = import.meta.glob('../assets/voice/*/*.mp3', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const BY_TEXT = new Map<string, string>();
for (const [sec, rows] of Object.entries(SCRIPT as Record<string, Array<{ who: string; text: string }>>)) rows.forEach((r, i) => {
  const dir = r.who === 'sentry2' ? 'sentry' : r.who;
  const url = FILES[`../assets/voice/${dir}/${sec}_${i}.mp3`]; if (url) BY_TEXT.set(r.who + '|' + r.text, url);
});
/** act-132 / act-147 / act-218: Breeze TTS 2 voice lines for hideout newcomers, blacksmith (冯铁臂), zone builds, and interactive prologue branches */
const EXTRA_VOICES: Array<[string, string, string]> = [
  // Hideout: Lu Zhao & Huan Yue
  ['luzhao', 'hideout_1', '文家三十柄刀散落五地，每夺回一柄，北台刀廊便多一分锋芒。'],
  ['luzhao', 'garden_built', '药畦整好了。前路风声，我替你盯着。'],
  ['huanyue', 'hideout_0', '石阶上喝一口山泉酿，倒比洛阳城里的酒痛快。刀换了手，就去西边大试剑坪先劈两下听听响。'],
  ['huanyue', 'hideout_1', '快刀重势、重刀破阵、断刃听声——哪一柄顺手，全看你自己。'],
  ['huanyue', 'rack_built', '刀架立好了。换了新刀，来找我试锋。'],
  // Hideout: Feng Tiebi (冯铁臂 — terse gruff blacksmith, act-218)
  ['fengtiebi', 'forge_built', '炉烧旺了。残铁拿来，我替你淬刀。'],
  ['fengtiebi', 'npc_0', '刀拿来。'],
  ['fengtiebi', 'npc_1', '火正旺，要锻什么。'],
  ['fengtiebi', 'npc_2', '缺口崩得不轻。'],
  ['fengtiebi', 'npc_3', '残铁够了就放砧上。'],
  ['fengtiebi', 'death_0', '刀崩了口子，放着，我重淬。'],
  ['fengtiebi', 'death_1', '手还抖，先歇着，刀我来磨。'],
  ['fengtiebi', 'death_2', '十枚新柳叶镖，收好。'],
  ['fengtiebi', 'death_3', '命硬，这就够了。'],
  // Hideout: North gate lock
  ['jiangjin', 'north_locked', '官军铁链封死了北道。先去南边讨债。'],
  // Prologue interactive choice branch replies (act-218 / act-246)
  ['jiangjin', 'pro_amb_warn', '不想死就滚开。我只找崔玄。'],
  ['sentry2', 'pro_amb_cold_r', '嘴硬！兄弟们上，宰了再搜！'],
  ['sentry2', 'pro_amb_warn_r', '姓崔的？装什么鬼，剁了再说！'],
  ['jiangjin', 'pro_cx_ask', '那夜在寒山坞下手的，还有谁？'],
  ['cuixuan', 'pro_cx_reply', '能活过这三招，我再慢慢告诉你。'],
  ['cuixuan', 'pro_cx_blood_r', '口气不小。让我见识见识你的刀。'],
  ['jiangjin', 'pro_wake_drink', '……这碗汤，连同救命的账，我一并记着。'],
  ['duwu', 'pro_wake_refuse_name', '刘兄弟……这是城外破瓦窑，俺不图害你，你先将就养着。'],
  ['duwu', 'pro_wake_drink_ask', '兄弟肯喝就行！那个……不知恩公怎么称呼？'],
  ['duwu', 'pro_wake_drink_name', '刘兄弟，外头风雪大，这是城外破瓦窑，你先将就养着。'],
  ['sunao', 'pro_wake_who_sunao', '城外破庙那个黄巾渠帅石雷，腰里别着把跟你一样的缺环亮钢刀，逢人便炫耀。'],
  // Slow-burn hideout tiers & Du Wu bond choices (act-246)
  ['duwu', 'meal_offer_t0_0', '刘兄弟，窑里刚拢上火，挑样干粮垫垫肚子再出门吧。'],
  ['duwu', 'meal_offer_t0_1', '外头乱得很，挑一样揣怀里，俺不敢多问，保命要紧。'],
  ['duwu', 't0_drink', '刘兄弟，热汤还留着半锅，要出门前尽管盛。'],
  ['duwu', 't0_refuse', '刘兄弟放心，俺离远点烤火，绝不乱碰你的刀。'],
  ['duwu', 'bond1_mend', '刘兄弟，昨夜见你袄子叫黄巾刀劈开了口子，俺趁你睡着拿粗麻线缝上了。针脚丑，可夜里挡风。'],
  ['duwu', 'bond1_warm_r', '嘿，那……往后俺叫你一声白哥，成不成？衣裳再破了扔灶边俺接着缝！'],
  ['jiangjin', 'bond1_cold', '下次别趁我睡着动我东西。'],
  ['duwu', 'bond1_cold_r', '是、是，俺错了！……可你一个人在外头拼命，俺叫你声白哥，总得替你缝口破袄不是？'],
  ['jiangjin', 'bond2_care', '你天天赶夜路，先给自己裁。'],
  ['duwu', 'bond2_care_r', '哈哈，白哥倒先惦记起俺来了！放心，一丈布够咱俩一人一件！'],
  ['sunao', 't0_debt', '药钱都记在窑壁上了。活着带沸血药引回来抵账，别死在外头。'],
  ['sunao', 't0_drank', '肯喝那傻小子的汤，倒算还留着半口活人烟火气。'],
  // Feng Tiebi arrival + forge/tier lines (act-246 / act-255 tightened)
  ['jiangjin', 'arr_feng_0', '……三轻两重。谁教你这么敲铁的。'],
  ['fengtiebi', 'arr_feng_1', '寒山坞旧炉号。缺环刀出世，我循声来的。'],
  ['fengtiebi', 'arr_feng_2', '阎虎剁了我右腕。你爹没淬完的刀，果然在你手里。'],
  ['jiangjin', 'arr_feng_blade', '……你是冯师叔。'],
  ['fengtiebi', 'arr_feng_blade_r', '少废话。你爹的刀崩了口，看着刺眼。'],
  ['jiangjin', 'arr_feng_guard', '死人堆里爬出来的，不信嘴。'],
  ['fengtiebi', 'arr_feng_guard_r', '像你爹。刀淬废了，拿我这命抵。'],
  ['fengtiebi', 'arr_feng_3', '火场抢出的旧匣子，归你。炉子，我来点。'],
  ['fengtiebi', 'up_0', '按稳刀脊，看火。'],
  ['fengtiebi', 'up_1', '残铁入炉，别眨眼。'],
  ['fengtiebi', 'poor_0', '铁不够，下趟多带点。'],
  ['fengtiebi', 't2_0', '夺回来的文家刀，我都擦过油了。师兄泉下能瞑目。'],
  ['fengtiebi', 't2_1', '这把乌沉越淬越像当年寒山坞的火色。别折在半路。'],
  // Han Yue arrival + tier lines (act-246 / act-255 tightened)
  ['huanyue', 'arr_hy_0', '石雷是你一刀封喉的？可惜，晚了一步。'],
  ['jiangjin', 'arr_hy_1', '找石雷的，还是找我的。'],
  ['huanyue', 'arr_hy_2', '沛国韩越。本想试石雷那把快刀，叫你抢了先。'],
  ['jiangjin', 'arr_hy_warn', '这破窑不留闲人。滚，或者出剑。'],
  ['huanyue', 'arr_hy_warn_r', '哈！够狠！刚杀完人，我不趁人之危。'],
  ['jiangjin', 'arr_hy_ask', '崔玄花了多少钱，买你来探路？'],
  ['huanyue', 'arr_hy_ask_r', '呸，我的剑不卖官狗，只认快刀。'],
  ['huanyue', 'arr_hy_3', '刀架我捎来了。别死在杂碎手里，你的刀归我试！'],
  ['huanyue', 't0_0', '破庙那一刀我可记着，你不准死在杂碎手里。'],
  ['huanyue', 't0_1', '等你身上的伤养利索了，再来接我三剑。'],
  ['huanyue', 't2_0', '步子虚成这样？接着，多出来的金创药。'],
  // Lu Zhao arrival + tier lines (act-246 / act-255 tightened)
  ['jiangjin', 'arr_lz_0', '止步。东桥暗渠外人寻不到，你是谁。'],
  ['luzhao', 'arr_lz_1', '洛阳卢昭。火烧洛阳那夜，借你的乱逃出来的。'],
  ['luzhao', 'arr_lz_2', '追兵搜得紧，借你破窑藏身。我不白住。'],
  ['jiangjin', 'arr_lz_deal', '说。拿什么换活路。'],
  ['luzhao', 'arr_lz_deal_r', '药草我打理，仇家行踪我来查。你只管杀人。'],
  ['jiangjin', 'arr_lz_doubt', '世家嘴里，没一句实话。'],
  ['luzhao', 'arr_lz_doubt_r', '看透了世家，才只信真敢杀人的刀。各取所需。'],
  ['jiangjin', 'arr_lz_3', '你查人，我杀。敢耍花样，先斩你。'],
  ['luzhao', 't0_0', '我要借你的刀铺路，你自然不能死得太早。'],
  ['luzhao', 't0_1', '东边药畦我已按水势整好，各取所需罢了。'],
  ['luzhao', 't2_0', '名册上又添了新动静。门阀的账，迟早都要算清。'],
  // act-252 / act-255 Field newcomer encounter cutscenes
  ['fengtiebi', 'arr_feng_3_field', '火场抢出的旧匣子，归你。破窑冷炉，我去点。'],
  ['jiangjin', 'arr_hy_warn_field', '挡路的，滚，或者出剑。'],
  ['huanyue', 'arr_hy_3_field', '破窑等你。别死在杂碎手里，你的刀归我试！'],
  ['jiangjin', 'arr_lz_0_field', '止步。囚车里出来的，你是谁。'],
  ['luzhao', 'arr_lz_1_field', '洛阳卢昭。借你的乱，砸开了铁锁。'],
  ['luzhao', 'arr_lz_2_field', '城门封了，借你嵩山破窑避避风头。我不白住。'],
  // Temple ascent setpiece boss shouts (石雷 / chulei)
  ['chulei', 'sp_temple_cangtian', '苍天已死'],
  ['chulei', 'sp_temple_huangtian', '黄天当立'],
];
for (const [who, lid, text] of EXTRA_VOICES) {
  const dir = who === 'sentry2' ? 'sentry' : who;
  const url = FILES[`../assets/voice/${dir}/${lid}.mp3`];
  if (url) BY_TEXT.set(who + '|' + text, url);
}
let lastEventVoiceAt = 0;
/** act-132: Play mid-trial voiced callout (with 1.4s anti-overlap cooldown) */
export function sayEventVoice(who: string, lid: string) {
  const now = performance.now();
  if (now - lastEventVoiceAt < 1400) return;
  const url = FILES[`../assets/voice/${who}/${lid}.mp3`];
  if (url) { lastEventVoiceAt = now; void audio.voiceLine(url); }
}
/** Play a scripted boss setpiece shout immediately (zero anti-overlap cooldown block, logged to setpieceAudioLog). */
export function saySetpieceVoice(who: string, lid: string, gain = 1.0) {
  const url = FILES[`../assets/voice/${who}/${lid}.mp3`];
  recordSetpieceAudio({ kind: 'voice', id: `${who}/${lid}`, sample: `vo_${lid}`, gain });
  if (url) void audio.voiceLine(url);
}
let packsWarmed = false;
/** act-140 / act-201: silently pre-download WeChat voice subpackages ONE BY ONE in background so phones never hit a 3-subpackage memory/IO spike! */
export function warmVoicePacks() {
  // On WeChat / mini-games (`GameGlobal`), DO NOT mount all audio1..audioN voice subpackages upfront:
  // mounting 25+ MB of voice archives into WeChat iOS HighPerformance+ process RAM contributes to Jetsam memory warnings;
  // glue.js's fetch() already loads the exact single subpackage on demand when a line plays.
  if (typeof GameGlobal !== 'undefined') return;
  if (packsWarmed) return;
  const fn = (globalThis as unknown as { __ubPreloadSubpack?: (name: string) => Promise<unknown> }).__ubPreloadSubpack;
  if (!fn) return;
  packsWarmed = true;
  const packs = new Set<string>();
  for (const url of Object.values(FILES)) {
    if (typeof url === 'string' && !url.startsWith('data:') && !url.startsWith('/') && !url.startsWith('http')) {
      const top = url.split('/')[0];
      if (/^audio\d+$/.test(top)) packs.add(top);
    }
  }
  const sorted = [...packs].sort((a, b) => (+(/\d+$/.exec(a)?.[0] ?? 99)) - (+(/\d+$/.exec(b)?.[0] ?? 99)));
  void (async () => {
    for (const p of sorted) {
      try { await fn(p); } catch { /* retry on demand */ }
      await new Promise(r => setTimeout(r, 220));
    }
  })();
}
/** act-140 / act-201: pre-decode upcoming dialogue lines into AudioBuffers (capped to 2 on mini-game / mobile to keep PCM memory lean) */
export function warmLines(lines: ReadonlyArray<{ who: string; text: string }>, limit = 4) {
  warmVoicePacks();
  const isMini = typeof GameGlobal !== 'undefined';
  const cap = isMini ? Math.min(1, limit) : Math.min(4, limit);
  let n = 0;
  for (const l of lines) {
    const url = BY_TEXT.get(l.who + '|' + l.text);
    if (url) {
      audio.warmVoice(url);
      if (++n >= cap) break;
    }
  }
}
/** act-140: pre-decode a specific voice file (e.g. hurt_breath or combat callout) */
export function warmVoiceFile(relPath: string) {
  warmVoicePacks();
  const url = FILES[`../assets/voice/${relPath}`];
  if (url) audio.warmVoice(url);
}
/** say this line if there is a clip for it (stops the line before) */
export function sayLine(who: string, text: string) { const url = BY_TEXT.get(who + '|' + text); if (url) void audio.voiceLine(url); else audio.stopVoice(); }
/** act-128: traveling merchant shop barks (Breeze TTS 2) */
const MERCHANT_LINES: Record<'greet' | 'buy', Array<[string, string]>> = {
  greet: [
    ['greet_0', '客官留步！乱世行商，货真价实，瞧瞧趁手的物件。'],
    ['greet_1', '刀客慢走！荒年难得开张，铜钱换命，童叟无欺。'],
  ],
  buy: [
    ['buy_0', '好眼光！拿稳了！'],
    ['buy_1', '多谢惠顾，前路当心！'],
  ],
};
export function sayMerchant(kind: 'greet' | 'buy'): string {
  const list = MERCHANT_LINES[kind];
  const [id, text] = list[Math.floor(Math.random() * list.length)];
  const url = FILES[`../assets/voice/merchant/${id}.mp3`];
  if (url) void audio.voiceLine(url);
  return text;
}
/** act-128: Liu Bai's wounded ragged breathing loop during prologue Boss defeat */
export function setHurtBreath(on: boolean) {
  if (!on) { audio.stopVoiceLoop(0.5); return; }
  const url = FILES['../assets/voice/jiangjin/hurt_breath.mp3'];
  if (url) void audio.startVoiceLoop(url, 0.58);
}
export function hasVoiceAsset(relPath: string) { return !!FILES[`../assets/voice/${relPath}`]; }
export const voicedLines = () => BY_TEXT.size;
dh.add({ voiced: () => BY_TEXT.size, voicing: () => audio.voicing, /** act-50 checks: the audio engine */ audioDbg: () => audio });
