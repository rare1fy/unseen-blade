import { SEE_HOLES } from '../look/voxkit';
import { setActorOcc, setPropOcc } from '../look/occlude';
import { CINE_LENS } from '../look/cineLens';
import { cineUiHeld, resetCineUi } from './cineUiHold';
import { batchActor } from '../engine/rigidBatch';
import { OPT } from '../engine/perfOpts';
import { ContactBatch } from '../engine/contactBatch';
import { finishBuild, loadInFrames, BUILD_STATS } from '../engine/buildSteps';
import { TILE_STATS } from '../engine/shadowTiles';
import { bladeWorking, bladeBusy, bladeTimes, runRoomBuild, withLoadingBlade } from '../scenes/loadingBlade';
import { format, language, msg, setLanguage, t as localize } from './i18n';
// 动作原型（docs: CLAUDE.md「动作原型」、docs/act/DESIGN.md）：哈迪斯式的一间间屋子。每间屋 = 一张拼装的日本场景（asm），战斗区就是屋子；
// 敌人分两波从边上出来；清场 → 三选一秘传 → 屋子边上的路口立起高札（写着下一间的地名和清完给什么）→ 自己走进路口 → 一丛竹子
// （或一根木柱）从镜头前扫过，换到下一间。三间屋，第三间是山贼头目。
// 打开游戏先到练武场（yard.ts：木人桩、召唤石板、换装木台），走进后面的「出发」路口开始一局；死了或打完回练武场。
// 砍飞的箭：方向在出刀朝向左右 75° 里随机、附近有敌人就偏过去；砍中那一下顿帧 + 闪光 + 短慢放（用户：「这种属于高光操作，应该要有顿帧」）。
import * as THREE from 'three';
import { V3, onUpdate, onRealUpdate, R, scene, camera, warm, frames, precompile } from '../engine/world';
import { hitstop, shake, slowmo, after, anim, clock, FX, waitReal, PAUSE } from '../engine/clock';
import { shot, CINE_PX } from '../director';
import { fxImpact, fxSparks, fxSmoke, fxRing, fxEmbers, fxFlare, fxGlow, fxChips, trailSeg } from '../fx/fx';
import { fxAfterimage, fxShock } from '../fx/skillFx';
import { addBlock, debrisContacts, release as releaseBlock, type Blk } from '../fx/blocks';
import { popPix, setPopsVisible, PIX_H } from '../v2/pix';
import { playDeath } from '../v2/death';
import { prepareFight, prepareFightModels } from './fightWarm';
import { UiLayer } from '../ui3d/layer';
import { HUD_FONT } from '../ui3d/pixfont';
import { Overlay } from '../v2/overlay';
import { SkinBanner, SKIN, SKINS, SKIN_NAME, setSkin, type SkinId } from './skin';
import { uiSafeInsets } from './uiScale';
import { showStage, prepareStageSteps, currentStage, followShadow, flashSky, tickSkyFlash, applyMood, type Stage, type PreparedStage, type Mood } from '../scenes/stage';
import { COPPER_Y } from '../asm/luoyang/molten';
import { PLAY, SZ, setStage, STAGE_BIG, stageNow } from '../scenes/props';
import { addLocales, REGISTRY, LOCALES } from '../asm/registry';
import { NINJA_LOCALES } from '../asm/ninja';
import { HANMO_LOCALES } from '../asm/hanmo';
import { HANSHAN_LOCALES } from '../asm/hanshan';
import { LUOYANG_LOCALES } from '../asm/luoyang';
import { XIAPI_LOCALES } from '../asm/xiapi';
import { NORTH_LOCALES } from '../asm/north';
import './hanshan_people';   // act-37: 寒山坞 cold open — 文皎 at eleven, the two torch-bearer looks, 杜五's cart (ROSTER)
import { assemble, mirrorLayout, stageLayout } from '../asm/assemble';
import { arenaPlan, bigStage, SOUTH_WALL_H, styleOf, wallHOf, type ArenaPlan } from '../asm/arena';
import { FloorGrid, FLOOR, OUT, PIT, PLAT_H, makeShape, pickShape, SHAPE_K, SHAPE_CN, type ShapeId, type PitKind } from '../asm/roomShape';
import { Solids, SLAM, slamSpeed, type Push } from './solids';
import { Breakables } from './breakables';
import { Blocks } from './blocks';
import { blocksDemo } from './blocksDemo';
import { Gates, GateGlow } from './gates';
import { UI_LOOK } from '../look/uiLook';
import { sayMerchant, setHurtBreath, warmLines, warmVoicePacks, warmVoiceFile } from '../../audio/voice';
import { ALL_MOVES, drawManuals, manualCard, manualsForWeapon, SCROLL_GLYPH } from './manuals';
import { Dialogue, type Line, type ChoiceOption, type TalkHooks, type SwipeDir } from './dialogue';
import { Stele } from './stele';
import { openLab, type FaceExpr } from './lab';
import { HAS_DOM, onMiniMemoryWarning, triggerMiniGC } from '../../platform';
import { screenTurned } from '../../platform/rotate';
import { openAnimPreview } from './animPreview';
import { openMovesPreview, type StageSetup } from './movesPreview';
import { IronHp, HP_FACE } from './ironUi';
import { ROSTER } from '../bestiary/models';
import { pruneModelTemplates, modelTemplateSteps } from '../bestiary/modelTemplate';
import { evictStagePack, readStagePack } from '../scenes/packedStage';
import { CODE_BUILD } from '../bestiary/voxEdit';
import { rackBlades, hideoutScene, hideoutSolids, buildDuwuMemorial, buildExtraBowl, buildFlatbreadProp, buildHeldBowl, buildLacquerBox, buildLaidBlades, buildNorthGateMesh, buildBrokenJarProp, buildTornSleeveProp, buildCartClueProp, buildChainShardMesh, buildRuinAnvilProp, buildPrisonCartProp, HIDEOUT, HIDEOUT_PEOPLE, type HideoutTime, type HideoutWeather } from './hideout';
import { clampWithDoors } from './doorClamp';
import { Timeline, type V, type CineShot, type CamKey } from './timeline';
import { resetWalk } from './heroWalk';
import { openingShots, bossIntroShots, generalIntroShots, steleStrikeShots, safeCam, fengFieldIntroShots, fengFieldExitShots, huanyueFieldIntroShots, huanyueFieldExitShots, luzhaoFieldIntroShots, luzhaoFieldExitShots, hideoutApproachShots, duwuMissingOpenShots, duwuMissingGateApproachShots, duwuMemorialOpenShots, type CineHost, type FieldNpcActor } from './cutscenes';
import { NPC_TALK, STELE_TALK, MEAL_TALK, UP_TALK, POOR_TALK, WAKE_DUWU, WAKE_SUNAO, CHULEI_BEFORE, CH_BEFORE, CH_AFTER, BOSS_AFTER, STRIKE_FLAG, bossesDown, struckOnStele, ENDING, ENDING_A_NO_DUWU, ENDING_C_NO_DUWU, ENDING_PICK, ENDING_DESC, DUWU_ROAD_1, DUWU_ROAD_2, DUWU_BONDS, DUWU_MISSING, DUWU_MISSING_CART, DUWU_MISSING_GATE_CUT, DUWU_MISSING_GATE_VOW, NORTH_CLUE_1, NORTH_CLUE_2, NORTH_GEN_3, NORTH_GEN_4, DUWU_DIE_NORTH, DUWU_DIE_NORTH_A, DUWU_DIE_NORTH_B, DUWU_DIE, NORTH_BEFORE, NORTH_AFTER, NORTH_ENDING, TRUE_ENDING, DUWU_MEMORIAL_INTRO, DEATH_SUNAO_AFTER_DUWU, GEN_BEFORE, GEN_AFTER, deathLine, PRO_CUIXUAN, PRO_FALL, PRO_DAWN, PRO_WAKE, PRO_CAPTIONS, PRO_AMBUSH, ARRIVAL_BY_ZONE, ARRIVAL_FIELD_BY_NPC, pickNpcLine, pickMealOffer } from './scripts';
import { fallShots, snowShots, dawnShots, snapDawn, loadShots, brazier, lantern, getUpPose, drapeOver, GETUP_STEP, Kneel, KNEEL_ARMS, CuiInspect, cuiKneelDefeatPose, bossKneelDefeatPose, bossDefiantPose, poseWallVault, heroHoldThroatPose, heroSitFirePose, heroHandOnHiltPose, heroPutHatPose, heroKneelBesidePose, duwuRecoilPose, poseFoeBladeBlock, npcWarmPose, duwuPoisonPose, duwuDieShots, endingWalkShots, type PrologueHost, type VaultPhase } from './prologue';
import { AllyGeneral, GENERAL_REGIONS, type AllyHost } from './foes/generals_ai';
import { coldOpenShots, coldCardShots, compoundColdOpenShots, compoundColdOpenModelDefs, BlindPOV } from './coldopen';
import { Barks } from './barks';
import { resolveBossRoomWaves, ROUT_BARKS } from './bossPool';
import { installR45 } from './regions/r45_hook';
import { revealFoe } from './foes/r45_ai';
import { measureFight, meterLabel, toggleMeter } from '../engine/frameMeter';
import { QUALITY, setQuality, type Tier, qualityLabel, cycleQuality, isTapMini } from '../look/quality';   // wp/regB: 第四关 · 锁江、第五关 · 许都雪 (their places, foes, bosses, __dh.region)
/** act-40 (用户：「现在开场太墨迹了，把那段timeline先搞成黑幕快速交代背景吧」): the cold open as black cards for now (false = the 寒山坞 cutscene) */
const COLD_AS_CARDS = true;
import { newGame, profile, save as saveProfile, seeOnce, hasSave, godModeDr, type Profile } from './profile';
import { loadRunSave, saveRunState, clearRunSave, runSaveLabel, type RunSave } from './runSave';
import {
  runMods, runReward, bank, META, MIRROR, level, nextCost, buy, hasAffordable,
  mirrorState, mirrorNextCost, canBuyMirror, hasMirrorAffordable, buyMirror, flipMirror,
  ARCANA, ensureArcana, arcanaRank, arcanaCap, arcanaNextCapCost, arcanaUsed, arcanaActiveCount,
  isArcanaActive, arcanaUpgradeCost, unlockArcana, toggleArcana, upgradeArcana, expandArcanaCap, hasArcanaActionable,
  firstAffordableHint,
  type RunMods,
} from './meta';
import { WEAPONS, WEAPON_ORDER, weaponDef, isWeaponUnlocked, weaponLevel, weaponNextCost, canForgeWeapon, hasAnyWeaponForgeable, forgeWeapon, equippedWeapon, equipWeapon, thirstWeapon, buildCourtyardWeaponRack, type WeaponId } from './weapons';
import { KEEPSAKES, KEEPSAKE_ORDER, KEEPSAKE_STARS, keepsakeDef, isKeepsakeUnlocked, unlockKeepsake, keepsakeRooms, keepsakeStar, starLabel, equippedKeepsake, equipKeepsake, advanceKeepsake, buildKeepsakeBoxModel, type KeepsakeId } from './keepsakes';
import {
  SEEDS, SEED_ORDER, PLOT_COSTS, GARDEN_WATER_HERB_COST, GARDEN_RARE_SEED_HERB_COST,
  ensureGarden, plotStatus, seedStepsFor, gardenAbundanceActive, isPlotUnlocked, canUnlockPlot, unlockPlot,
  plantSeed, harvestPlot, ripenPlotNow, waterPlotWithHerb, buyRareSeedWithHerb, advanceGardenRooms,
  totalSeeds, ripePlotIndices, hasPlantablePlot, rollSeedDrop, addSeed, buildGardenPlotMesh,
} from './garden';
import { HIDEOUT_ZONES, HIDEOUT_ZONE_ORDER, hideoutProgress, zoneMonumentLabels, isDuwuDead, isDuwuMissing, isDuwuAbsent, isNorthReady, recordStageProgress, buildZoneMonumentModel, type HideoutZoneId } from './hideoutProgress';
import { showRewardedAd, setAdSimHost, type AdPlacement } from '../../platform/ads';
import { isPremiumEdition, isSteamEdition, adsEnabled, realTimeGardenEnabled, PC_VIDEO, cycleFpsCap } from '../../platform/edition';
import {
  isSteamDesktop, steamCycleDisplayMode, steamInitDisplayMode, steamOnOverlay,
  steamOnBeforeQuit, steamQuitApp, steamSetRichPresence,
} from '../../platform/steam';
import { flushCloudSave } from '../../platform/cloudSave';
import { AdSimModal } from './adModal';
import {
  COLLECTORS, LANTERN_MILESTONES, ARCHIVE_PEOPLE, SANDBOX_BOSSES, GARDEN_SPEED_DAILY_MAX,
  ensureAds, isCollectorUnlocked, canBuyCollector, buyCollector, collectorUnlockedCount, isSandboxBossUnlocked,
  collectorProgress, recordAdWatched, nextLanternMilestone,
  gardenSpeedLeft, consumeGardenSpeed, activeUiSkin, activeBladeFx, activeOutfitId,
  activeHideoutMood, activeHideoutDecors, clearRunAdBuffs,
  type HideoutMoodId, type HideoutDecorId, type CollectorItem,
} from './collectors';
import { buildLanternStand, buildTrialStele, buildHideoutDecor } from './hideoutExtras';
import { sayLine } from '../../audio/voice';
import { GeneralEventRunner, GENERAL_EVENTS, type GeneralBlessingId, type GeneralEventMeta, type EventOutcome } from './generalEvents';
import { NPC_LINES, UP_LINES, POOR_LINES, HAUL, MEALS, MEAL_LINES, STELE_LINES } from './hideoutLines';
import { Leaves } from './leaves';
import type { BTarget, BEvent, BDamage } from './breakLogic';
import type { Solid } from './solids';
/** the floor's edge as a solid (the clamp's push): a slam surface */
const WALL_SOLID: Solid = { id: 0, kind: 'wall', shape: 'box', x: 0, z: 0, hx: 0, hz: 0, r: 0, maxY: 99, baseY: 0, on: true, slam: true };
/** 11-18 打出界: a reeling foe still moving faster than this (m/s) goes over a pit's edge (a light cut sends a man off at ≈ 3.3 m/s, a
 *  流民 at ≈ 5.5, the closing cut a man at ≈ 10; it slows by e⁻⁶ᵗ, so ≈ 0.4 m on from where the light cut finds it, ≈ 1.4 m for the
 *  closing cut); slower, the edge holds it. In the pit its middle → it falls (pitFalls) */
const PIT_SPEED = 1.2;
import { pickSpec } from '../asm/pick';
import { exitInfo, withExits, type ExitId, type ExitInfo } from '../asm/exits';
import { MAP_BY_ID, mapShape, mapStage, pickMap } from '../asm/roomMaps';
import { RoomPieces, WHEEL_HITS } from './puzzles';
import type { Layout, Spec, Report } from '../asm/types';
import { wipeTransit, WIPE } from '../scenes/transWipe';
import type { RouteOpt } from '../../core/v2/ronin/chapter';
import { cue, cueLog, setpieceAudioLog, type Cue } from '../../audio/cues';
import { CAM } from '../engine/gfx';
import { GRADE } from '../look/post';
import { camSouthLimit, southFloorEdge, CAM_SOUTH } from './camBounds';
import { setWaterWeather } from '../look/water';
import { blood } from './blood';
import { slashArc } from './slashArc';
import { voxCrater, voxCrackStep, voxDustPlume, voxLightningBolt, voxRubbleBurst, voxShockDustRing } from './pixGroundFx';
import { audio } from '../../audio/audio';
import type { Platform } from '../../platform/index';
import { dh } from '../../debug/dh';
import { Input } from './input';
import { ActHud } from './hud';
import { CardPick3D as CardPick, type CardBoon } from './cards3d';   // act-36 / act-143: the pick cards as iron boards
import { UiPlatePool, type MiniIcon, type TagSpec, type WorkbenchStatRow } from './uiPlate';
import { MoveDemo } from './moveDemo';
import { entryOfManual, entryOfBoon, entryOfBase, type AttachedBoon, type SkillEntry } from './skillFace';
import type { Section } from './skillList';
import { BASE_SKILLS, baseSkillsForWeapon, UI_WORDS, boonEffect, manualOf } from './skillInfo';
import type { Mark } from './hud';
import { MANUALS } from './manuals';
import { fillVals } from './cards';
import { Hero, QI_LINK, type HeroWorld } from './hero';
import { Tutorial, type LessonId } from './tutorial';
import { HeardOpening, heardOpeningOn, HEARD_AHEAD, HEARD_PROPS, setHeardOpening, HEARD_WALK_SPEED, HEARD_WALK_DIST, type Lure } from './heardOpening';
import { GiantHandSequence, GiantHandRig, giantHandOn, setGiantHand } from './giantHand';
import { MintSetpiece } from './mintSetpiece';
import { TempleSetpiece } from './templeSetpiece';
import type { SetpieceQteInputSnap, SetpieceQteMode } from './setpieceQte';
import { isLightningOwningGrade, getActiveLightning, AdvancingFireFront, BuoyantSparks, SmokePlumeField } from './elementFx';
import { BaimenSetpiece } from './baimenSetpiece';
import { FlagshipSetpiece } from './flagshipSetpiece';
import { flagshipLayout } from '../asm/wulin/wl_flagship_vista';
import { CxHallSetpiece } from './cxHallSetpiece';
import { KilnSetpiece } from './kilnSetpiece';
import { YardSetpiece } from './yardSetpiece';
import { cxHallLayout } from '../asm/cui/cx_hall_vista';
import { RewardFeed } from './rewardFeed';
import { Duel, type DuelHost } from './qte';
/** 11-17: the 刀谱 links the first few openings of which are slowed down to teach them (二段跳 is no link; 穿风斩 / 劈山 / 回锋斩 are known from the start) */
// (11-18: 断云, 牵红, 踏顶 too; 掠地 not — like 二段跳 it is on whenever she is in the air, so it would slow every jump)
const TEACH = ['hs_cloud', 'th_whirl', 'th_kick', 'th_meteor', 'fr_fan', 'fr_chase'];
const bladeHit = (kind: string) => isBladeHit(kind);
import { interruptFoe, POISE_BREAK_MUL, POISE_BREAK_DUR, setFoeState } from './enemy';
import { ROLE_AI } from './foes/roles';
import { unfade } from './foes/fade';
// 11-18: the later regions' foe models (bestiary ROSTER) — a glob, so a region's model file is picked up the moment it exists
import.meta.glob(['./foes/ly_models.ts', './foes/xp_models.ts'], { eager: true });
import './foes/ly_ai';
import './foes/xp_ai';
// (until a region's models are in: each of its foes stands in as the 黄巾 one of the nearest build — a missing model would throw)
{ const STAND: Record<string, string> = { ly_halberd: 'hj_blade', ly_rider: 'hj_brute', ly_shield: 'hj_brute', ly_xbow: 'hj_archer', ly_torch: 'hj_taoist', ly_looter: 'hj_mob', ly_boss: 'hj_boss',
    xp_assassin: 'hj_blade', xp_needle: 'hj_archer', xp_frost: 'hj_taoist', xp_diver: 'hj_mob', xp_chain: 'hj_brute', xp_conscript: 'hj_mob', xp_boss: 'hj_taoist' };
  for (const d of Object.values(EDEFS)) for (const m of [d.model, d.elite, ...(d.alt ?? [])]) if (m && !ROSTER.some(x => x.id === m)) { const base = ROSTER.find(x => x.id === (STAND[m.replace(/_(e|b)$/, '')] ?? 'hj_blade')); if (base) ROSTER.push({ ...base, id: m }); } }
import { inside, setTeleHighContrast } from './tele';
import { spawnFoe, updateFoe, damageFoe, type Foe, type FoeWorld, type EKind, Arrow } from './enemy';
import { EDEFS, isBoss, isRangedFoe, lowAttack, trimShadows, dropTeles, UNSTICK } from './enemy';   // wp/foes: the boss bar / banner / death and the bot's jump read these
import { BOONS, ARCH_INFO, archCounts, archTier, applyBoon, drawBoons, upgradeBoon, boonCount, upgradableBoons, freshBoons, BOON_CAP, returnCard, TIER_NAMES, newPerks, tierOf, hasBoon, v, v2, isBladeHit, type Archetype, type Perks, type Boon, type BoonPick } from './boons';
import { TUNE } from './tune';
import { installActTune, type TuneStoryNode } from './tunePanel';
import { BODY_FONT, BODY_FONT_NAME, setBodyFont, type BodyFont } from '../ui3d/bodyFont';
import { HEROES, RACK, motionOf, ULT_DEBUG } from './ninjaAct';
import { ULT_END, ultEndHold, ultEndLen, type UltBlade } from './ultEnd';
import { scenicBearingOf } from '../scenes/farHorizon';
import { Yard, makeSign, SPAWN_AT } from './yard';
import type { ModelDef } from '../bestiary/models';
import { dustBlocks, spawnClone, smokeBurst, cut as cloneCut } from '../kyoto/ninja_fx';
import { Dart, BladeWave } from './missiles';
import { RUN_ROOMS, firstRoom, regionFirstRoom, roomOf, roomInfo, doorsFrom, settleReward, kindOr, isBossKind, freshRewardBag, type BagRewardKind, type RoomPlan, type RoomType, type RunCtx } from './run';
import { REGIONS, NORTH_REGIONS, regionsFor } from './regions';
import { NORTH_BOSS_ORDER } from './regions/northFoes';
import type { RouteId } from './regionDef';
import { isBossRoom, afterBoss, roomsIn, roomsWorth, regionScale, regionBanner, shopPriceMul } from './flow';
import { chapterState, currentTargetChapter, firstClearBonus, isGauntletUnlocked, markChapterCleared, type ChapterState, type RunMode } from './chapters';
import { HIDEOUT_TRAILS, HideoutTrailAtmosphere, buildTrailStateMesh, hideoutTrailLockSolids, type HideoutTrail } from './hideoutTrails';
import { Stations, type Station, type ShopSpecial } from './stations';
import { Coins } from './coins';
import { runBoard } from './runBoard';
import { HitArcs } from './hitArc';
import { playOpening, OPENING_SPEC } from './opening';
import { wantOpening } from './openingFlag';
import { stopTitle, playTitle, titlePointer, titleBack, titleRunning, titleClubAnchor, titleDefinition, compoundTitleDefinition, applyTitleSnowMood } from './title';
import { GameClubBadge, type GameClubPlacement } from './gameClubBadge';
import { getGameClubState } from '../../platform/gameClub';
import { wantTitle } from './titleFlag';
import { PX, setPixel } from '../look/pixel';
import { craftLabel, cycleCraft } from '../look/craft';
import { VIBE, vibeSupport, iosMajor, RUMBLE } from '../../platform/index';
import { PauseMenu } from './pauseMenu';
import { padNav, padRumble, activePad, BIND, PAD, actKey, actPad, padName, isTouchPointer, isTouchLayout, uiModeLabel, cycleUiMode, setUiMode, detectInitialDevice, uiPrimaryBtnLabel, uiSubBtnLabel, uiConsoleFooter, syncPadCursor, type Device, type PadFamily } from './pad';
import { openingPadTap } from './opening';
import { BattleActor } from '../bestiary/battle';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldToUi } from '../ui3d/layer';
import { HIDEOUT_DONKEY } from './hideout_people';
import { CELL } from '../bestiary/kit';
import { Action } from '../actors/rig';

addLocales(NINJA_LOCALES); addLocales(HANMO_LOCALES); addLocales(HANSHAN_LOCALES); addLocales(LUOYANG_LOCALES); addLocales(XIAPI_LOCALES); addLocales(NORTH_LOCALES);   // (11-18: regions two and three; North Route 8 locales)

/** prices at the 行商 (copper coins) */
/** 11-28 balance overhaul: de-inflated shop prices paired with tighter per-region coin income & gentle 1.0→1.6× ramp */
const PRICES = { boon: 80, heal: 35, sharpen: 60, vigor: 65, satchel: 45 };
const SHOP_SPECIALS: ShopSpecial[] = ['vigor', 'satchel'];
/** act-253: Per-character fitting emotional BGM for the 3 newcomer field cutscenes & veteran hideout arrivals */
const FIELD_NEWCOMER_BGM = {
  fengtiebi: 'bgm_kiln',
  huanyue: 'bgm_coldopen',
  luzhao: 'bgm_calm',
} as const;
const uiLeaveFooter = () => uiConsoleFooter('simpleLeave');
const uiTabLeaveFooter = () => uiConsoleFooter('lantern');
/** a soft dark spot for under the feet: a radial fade drawn once, shared by every spot */
let SHADOW_TEX: THREE.Texture | null = null;
function contactMaterial() {
  if (!SHADOW_TEX && typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); SHADOW_TEX = new THREE.CanvasTexture(c);
  }
  return new THREE.MeshBasicMaterial({ color: 0x0a0608, map: SHADOW_TEX, transparent: true, opacity: 0.72, depthWrite: false });
}
function contactShadow() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), contactMaterial());
  m.renderOrder = 2; return m;
}
type Phase = 'intro' | 'fight' | 'pick' | 'doors' | 'leaving' | 'dead' | 'end' | 'yard' | 'opening' | 'cine' | 'talk' | 'title';
/** the costume the player last wore (kept in the browser; the first time: the 斗笠 swordsman) */
/** Default heroine look: conical bamboo hat (斗笠) with full white hair underneath (hat comes off while healing in kiln, back on when departing) */
const DEFAULT_HERO = 'fine_hat';
function savedHero(): ModelDef {
  let id = ''; try { id = localStorage.getItem('act.hero7') ?? ''; } catch { /* storage blocked */ }
  if (!__DEBUG_UI__) return HEROES.find(d => d.id === DEFAULT_HERO) ?? HEROES[0];   // (11-18: the packages wear the default — no costume switch there)
  const q = typeof location !== 'undefined' ? /[?&#]hero=([a-z_]+)/.exec(location.href)?.[1] : undefined;
  return HEROES.find(d => d.id === (q ?? id)) ?? HEROES.find(d => d.id === DEFAULT_HERO) ?? HEROES[0];
}

let SELF: ActShow | null = null;
/** act-20 upgrade card glyphs (12 × 12, axis-aligned): an anvil under a hammer; a needle by a gourd; an open gate (leave) */
const ANVIL = ['..######....', '..#oooo#....', '..######....', '....##......', '....##......', '............', '.##########.', '.#oooooooo#.', '..########..', '....####....', '...######...', '............'];
const SPROUT = ['............', '..###..###..', '.#ooo##ooo#.', '.##oo##oo##.', '...######...', '.....##.....', '.....##.....', '....####....', '..########..', '.#oooooooo#.', '..########..', '............'];
const NEEDLE = ['.........##.', '........#oo#', '.##.....#oo#', '.##......##.', '.##.....####', '.##....#oooo', '.##....#oooo', '.##....#oooo', '.##.....####', '.##.........', '.##.........', '............'];
/** 杜五's provisions: a flatbread on a plate, a square-holed coin (the purse), a wine jug (12 × 12, axis-aligned) */
const MEAL_GLYPH: Record<string, string[]> = {
  feast: ['............', '............', '...######...', '..#oooooo#..', '.#oo#oo#oo#.', '.#oooooooo#.', '.#oo#oo#oo#.', '..#oooooo#..', '...######...', '############', '.##########.', '............'],
  purse: ['...######...', '..#oooooo#..', '.#oooooooo#.', '#oooooooooo#', '#ooo####ooo#', '#ooo#..#ooo#', '#ooo#..#ooo#', '#ooo####ooo#', '#oooooooooo#', '.#oooooooo#.', '..#oooooo#..', '...######...'],
  wine: ['....####....', '.....##.....', '....#oo#....', '....#oo#....', '...#oooo#...', '..#oooooo#..', '.#oooooooo#.', '.#oo####oo#.', '.#oooooooo#.', '.#oooooooo#.', '..########..', '............'],
};
const LEAVE = ['############', '#..........#', '#.########.#', '#.#......#.#', '#.#......#.#', '#.#......#.#', '#.#....#.#.#', '#.#......#.#', '#.#......#.#', '#.#......#.#', '#.#......#.#', '###......###'];
/** act-29: a speech bubble (three dots), a small relief model for over a person's head — white since act-34 (用户：「对白气泡用白色，不要黄色，黄色看不懂」) */
function npcBubble() {
  const rows = ['.ooooooo.', 'ohhhhhhho', 'oh.r.r.do', 'oh.....do', 'odddddddo', '.oo.ooooo', '..od.....', '..o......'];
  const H = rows.length, W = rows[0].length, s = 1 / W, gs: THREE.BufferGeometry[] = [], col = new THREE.Color();
  const C: Record<string, number> = { o: 0xd6dade, h: 0xffffff, d: 0x8c9198, r: 0x22242a };
  rows.forEach((row, y) => { for (let x = 0; x < W; x++) { const ch = row[x], c = C[ch]; if (c == null) continue; const g = new THREE.BoxGeometry(s, s, s * (ch === 'r' ? 1.4 : 2)); g.translate((x - W / 2 + 0.5) * s, (H / 2 - y - 0.5) * s, 0); col.setHex(c); const n = g.attributes.position.count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); gs.push(g); } });
  const geo = mergeGeometries(gs); for (const g of gs) g.dispose();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.12 }));
}
/** 3D voxel pixel exclamation mark (!) floating above actionable hideout NPCs & 复仇碑 */
function npcExclaim() {
  const rows = ['.ooo.', 'ohgho', 'ohgho', 'ohgho', 'ohgho', '.ooo.', '.....', '.ooo.', 'ohgho', '.ooo.'];
  const H = rows.length, W = rows[0].length, s = 1 / H, gs: THREE.BufferGeometry[] = [], col = new THREE.Color();
  const C: Record<string, number> = { o: 0x261a10, h: 0xfff4c2, g: 0xffc84a };
  rows.forEach((row, y) => { for (let x = 0; x < W; x++) { const ch = row[x], c = C[ch]; if (c == null) continue; const g = new THREE.BoxGeometry(s, s, s * (ch === 'o' ? 1.5 : 2.2)); g.translate((x - W / 2 + 0.5) * s, (H / 2 - y - 0.5) * s, 0); col.setHex(c); const n = g.attributes.position.count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); gs.push(g); } });
  const geo = mergeGeometries(gs); for (const g of gs) g.dispose();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffd268, emissiveIntensity: 0.42 }));
}
/** act-34: what a room is built from (buildRoom reads these from the show; the prefetch passes a new game's first room) */
interface RoomIn { isYard: boolean; room: number; recent: Spec[]; locale: string; plan: RoomPlan | null; nextRooms: RoomPlan[]; viewSpec: Partial<Spec> | null; forceSpec: Partial<Spec> | null; noArena: boolean;
  /** 11-18 屋子形态: force this room's shape (__dh.shape / captures) and its seed; the last rooms' shapes (not again so soon) */
  shape?: ShapeId | null; shapes?: ShapeId[]; seed?: number | null;
  /** 11-18 定死的屋子: force this drawn room (asm/roomMaps.ts id); the drawn rooms used this run (not again while others are left) */
  map?: string | null; maps?: string[]; region?: number; route?: RouteId;
  /** 11-18: the region's defaults for the pick (season …: 下邳 is winter); the place's own lists still apply */ regionSpec?: Partial<Spec> | null;
  /** act-152: rotating hideout time & weather */ yardAtmo?: { time: HideoutTime; weather: HideoutWeather };
  /** optional pre-baked stage pack key (e.g. 'pro-village', 'pro-boss') */ pack?: string;
  /** act-223: keep south (camera-side) road open with no perimeter wall behind hero (used by opening snowy village walk-in) */ openFront?: boolean }
/** act-152: rotating mountain kiln moods across return visits (first visit stays warm dusk/clear) */
export const HIDEOUT_ATMOS: ReadonlyArray<{ time: HideoutTime; weather: HideoutWeather }> = [
  { time: 'dusk', weather: 'clear' },
  { time: 'dusk', weather: 'rain' },
  { time: 'night', weather: 'snow' },
  { time: 'day', weather: 'clear' },
  { time: 'night', weather: 'rain' },
  { time: 'dawn', weather: 'clear' },
];
/** a room's place, built (off the live scene) and ready to put up */
type UltFrameOpts = { foes: THREE.Vector3[]; rel: number; off?: number; dist?: number; lookY?: number; lead?: number; yawLock?: number; rels?: number[] };
interface Fixtures { props: Breakables; solids: Solids; gates: Gates; grid: FloorGrid | null; pieces: RoomPieces | null }
interface Room { fixtures?: Fixtures; spec: Spec; big: boolean; layout: Layout; arena: ArenaPlan | null; report: Report | null; prep: PreparedStage; k: { x: number; z: number } }
/** the prologue's first room (act-29) and its one way on */
/** act-44: where her hips lie on 孙媪's mat when she first wakes (the mat runs along z; her head toward the wall, a metre clear) */
const WAKE_MAT: [number, number] = [6.42, -6.2];   // (her neck on the headrest at the wall end, her heels short of the folded quilt)
const PRO_ROOM = { locale: 'hj_village', waves: [['hj_mob', 'hj_blade', 'hj_archer'], ['hj_blade', 'hj_mob', 'hj_archer']] as EKind[][],
  // act-169: deterministic canonical village architecture (axis street + village elder tree, mirror: false, fixed seed 107) — zero random building/gate shifts!
  spec: { layout: 'axis', mirror: false, landmark: 'huaishu', season: 'winter', weather: 'snow', time: 'night', seed: 107, noFarHorizon: true } as Partial<Spec> };
// act-218 / act-219: Prologue Room 2 (pro_bridge · 荒村断桥哨卡) — Fake Fork #1 (blood vs poise Boon) leads to the broken-bridge + Heavy Slam Plate courtyard!
const PRO_BRIDGE_WAVES: EKind[][] = [['hj_mob', 'hj_blade*', 'hj_archer']];
const PRO_BRIDGE_SPEC: Partial<Spec> = { layout: 'axis', mirror: false, landmark: null, season: 'winter', weather: 'snow', time: 'night', seed: 199, noFarHorizon: true };
const PRO_BRIDGE_A: RoomPlan = { type: 'fight', locale: 'hj_village', reward: { k: 'boon', arch: 'blood' }, waves: PRO_BRIDGE_WAVES };
const PRO_BRIDGE_B: RoomPlan = { type: 'fight', locale: 'hj_village', reward: { k: 'boon', arch: 'poise' }, waves: PRO_BRIDGE_WAVES };
// act-219: Prologue Room 3 (崔府外廊 · 15s quick guard skirmish) — Fake Fork #2 (凌空连招 vs 游身破势) pays off IMMEDIATELY upon clearing this room, then opens Door #3 to Cui Xuan!
const PRO_OUTER_WAVES: EKind[][] = [['cx_guard', 'hj_mob', 'hj_archer']];
const PRO_OUTER_SPEC: Partial<Spec> = { layout: 'axis', mirror: false, landmark: null, season: 'winter', weather: 'snow', time: 'night', seed: 205, noFarHorizon: true };
const PRO_OUTER_A: RoomPlan = { type: 'fight', locale: 'cx_court', reward: { k: 'manual' }, waves: PRO_OUTER_WAVES };
const PRO_OUTER_B: RoomPlan = { type: 'fight', locale: 'cx_court', reward: { k: 'manual' }, waves: PRO_OUTER_WAVES };
// Prologue Room 4 (崔府雪庭 · 崔玄): reached through Door #3 with 2 Boons + 1 3D Dojo Manual already in hand!
const PRO_BOSS: RoomPlan = { type: 'boss', locale: 'cx_court', reward: null, waves: [['cx_boss']] };
// act-169: deterministic canonical Cui Manor snowy forecourt architecture — west vault wall, north hall & lanterns stay 100% consistent!
const PRO_BOSS_SPEC: Partial<Spec> = { layout: 'axis', mirror: false, landmark: null, season: 'winter', weather: 'snow', time: 'night', seed: 209, noFarHorizon: true };
export const PRO_ROOM_IN: RoomIn = {
  isYard: false, room: 0, recent: [], locale: PRO_ROOM.locale,
  plan: { type: 'fight', locale: PRO_ROOM.locale, reward: null, waves: PRO_ROOM.waves },
  nextRooms: [PRO_BRIDGE_A, PRO_BRIDGE_B], viewSpec: null, forceSpec: { ...PRO_ROOM.spec }, noArena: false, pack: 'pro-village', openFront: true,
};
export const PRO_BRIDGE_IN: RoomIn = {
  isYard: false, room: 1, recent: [], locale: PRO_BRIDGE_A.locale,
  plan: PRO_BRIDGE_A, nextRooms: [PRO_OUTER_A, PRO_OUTER_B], viewSpec: null,
  forceSpec: { ...PRO_BRIDGE_SPEC }, noArena: false, map: 'pro_bridge', pack: 'pro-bridge',
};
export const PRO_OUTER_IN: RoomIn = {
  isYard: false, room: 2, recent: [], locale: PRO_OUTER_A.locale,
  plan: PRO_OUTER_A, nextRooms: [PRO_BOSS], viewSpec: null,
  forceSpec: { ...PRO_OUTER_SPEC }, noArena: false, pack: 'pro-outer',
};
export const PRO_BOSS_IN: RoomIn = {
  isYard: false, room: 3, recent: [], locale: PRO_BOSS.locale,
  plan: PRO_BOSS, nextRooms: [], viewSpec: null, forceSpec: { ...PRO_BOSS_SPEC }, noArena: false, pack: 'pro-boss',
};
/** 11-19 剧情改版: the five bosses in order (region 0 … 4), the meeting cutscene's name for each */
const BOSS_ORDER: EKind[] = ['hj_boss', 'ly_boss', 'xp_boss', 'wl_boss', 'cx_boss'];
/** act-37 the cold open's place: 寒山坞 on that snowy night (its own layout and light) */
const COLD_ROOM: RoomIn = { isYard: false, room: 0, recent: [], locale: 'hs_forge', plan: null, nextRooms: [], forceSpec: null, noArena: true,
  viewSpec: { locale: 'hs_forge', layout: 'hs_valley', mirror: false, landmark: null, season: 'winter', time: 'night', weather: 'snow', seed: 7, exits: [], noFarHorizon: true } };
/** pick the spec, lay out the floor and the arena, assemble and build the place — touching nothing live except the stage size
 *  (setStage, which the caller sets again) */
function prepRoom(o: RoomIn): Room { return finishBuild(prepRoomSteps(o)); }
function* prepRoomSteps(o: RoomIn, background = false): Generator<void | Promise<void>, Room> {
  const { def, ...room } = roomDefinition(o);
  const prep = yield* prepareStageSteps(def, { combat: true, background });
  if (!background || !room.arena) return { ...room, prep };
  const arena = room.arena, holder = new THREE.Group(), solids = new Solids();
  const grid = arena.shape ? new FloorGrid(arena.shape) : null;
  const props = new Breakables(holder, solids);
  if (grid) props.groundAt = (x, z) => grid.groundAt(x, z);
  let gates: Gates | undefined, pieces: RoomPieces | null = null, transferred = false;
  const discard = () => { pieces?.dispose(); gates?.dispose(); props.dispose(); prep.drop(); };
  try {
    yield* props.buildSteps(arena.props, arena.covers, true);
    yield;
    gates = new Gates(holder);
    yield* gates.buildSteps(arena);
    yield;
    if (grid && arena.shape?.fixed) {
      const roll = Math.floor(Math.random() * 1e9);
      pieces = new RoomPieces(holder, arena.shape, grid, arena.style, room.spec.seed, OPT.slicedRoom, roll);
      if (OPT.slicedRoom) yield* pieces.buildSteps(arena.style, room.spec.seed);
    }
    if (o.plan && OPT.slicedRoom) yield* prepareFightModels(o.plan.waves);
    transferred = true;
    return { ...room, fixtures: { props, gates, grid, solids, pieces }, prep: { ...prep, drop: discard } };
  } finally { if (!transferred) discard(); }
}
type AheadRoom = {
  plan: RoomPlan; region: number; room: number; next: RoomPlan[];
  steps: ReturnType<typeof prepRoomSteps>; size?: ReturnType<typeof stageNow>;
  ready?: Room; wait?: Promise<void>;
};
/** 11-19 (用户：「开场剧情一系列的还是很慢」): the prologue's next place, built a slice a frame while the one before plays —
 *  'boss' (崔府, during the snowy village), 'dawn' (the village at dawn, during 崔府), 'yard' (the kiln, during the dawn) */
type ProJob = Pick<AheadRoom, 'steps' | 'size' | 'ready' | 'wait'> & { tag: 'village' | 'boss' | 'dawn' | 'yard' };
function advanceAhead(job: Pick<AheadRoom, 'steps' | 'size' | 'ready' | 'wait'>, until = 0) {
  // Both builders and gameplay read the same stage dimensions. The hideout also overrides PLAY independently.
  const live = stageNow(), floor = { ...PLAY };
  try {
    if (job.size) setStage(job.size.big, job.size.k);
    do {
      const step = job.steps.next();
      if (step.done) { job.ready = step.value; break; }
      if (step.value) { job.wait = step.value.then(() => { job.wait = undefined; }); break; }
    } while (performance.now() < until);
  } finally {
    job.size = stageNow();
    setStage(live.big, live.k); Object.assign(PLAY, floor);
  }
}
function onward(room: number, visited: RoomType[], region: number, ctx?: RunCtx, route: RouteId = 'south', mode: RunMode = 'chapter') {
  const p = profile();
  const mustRest = route === 'north'
    ? ((region === 0 && !p.seen['north_clue_1'])
      || (region === 1 && !p.seen['north_clue_2'])
      || (region === 2 && !p.seen['north_gen_3'])
      || (region === 3 && !p.seen['north_gen_4']))
    : ((region === 0 && !isDuwuAbsent(p) && !p.seen['duwu_road_1']) || (region === 1 && !isDuwuAbsent(p) && !p.seen['duwu_road_2']));
  if (!isBossRoom(region, room, route)) return doorsFrom(room, visited, Math.random, region, ctx, mustRest, route);
  const next = afterBoss(region, route, mode);
  return next === 'won' ? [] : [regionFirstRoom(next, Math.random, route, mode)];
}
export function roomDefinition(o: RoomIn) {
  const { isYard } = o;
  const ya = o.yardAtmo ?? (() => {
    const mood = activeHideoutMood(profile());
    return { time: mood.time as HideoutTime, weather: mood.weather as HideoutWeather };
  })();
  const seed = o.seed ?? (Date.now() % 100000) + o.room * 977;
  const base = pickSpec(seed, Object.values(REGISTRY.locales), REGISTRY.layouts, o.recent, { season: o.regionSpec?.season ?? 'autumn', locale: o.locale });
  const spec: Spec = isYard ? { ...base, season: ya.weather === 'snow' ? 'winter' : 'autumn', time: ya.time, weather: ya.weather, exits: ['back'] }
    : { ...base, time: o.room === 0 ? 'dusk' : base.time, weather: o.plan?.type === 'boss' ? 'clear' : base.weather, exits: o.nextRooms.length > 1 ? ['left', 'right'] : o.nextRooms.length ? ['back'] : [] };
  if (o.viewSpec) Object.assign(spec, { exits: [] }, o.viewSpec);
  if (o.forceSpec) Object.assign(spec, o.forceSpec);   // act-29: the prologue's snowy night
  // act-19: the 黄巾 rooms stand on the 2x stage; the yard keeps the old one (wp/regB: and every place in asm/arena.ts ARENA_LOOK). 11-18 屋子形态 (用户：「场景再大些，形态多样一些」): a fight
  // room on a big stage takes one of its place's shapes (the boss's, the calm rooms, the prologue's and the cutscenes' stay square)
  const ptype = o.plan?.type ?? 'fight', calm = ptype === 'shop' || ptype === 'rest' || ptype === 'boon', isEvent = ptype === 'event';
  const roomKind = calm ? 'calm' : ptype === 'boss' ? 'boss' : 'fight';
  const region = o.region == null ? null : (o.route ? regionsFor(o.route)[o.region] : REGIONS[o.region]);
  const dm = !isYard && !isEvent && !o.noArena && !o.viewSpec && !o.shape
    ? (o.map ? MAP_BY_ID[o.map] ?? null : (region && !o.forceSpec ? pickMap(region, roomKind, o.maps ?? [], seed) : null))
    : null;
  if (dm) {
    const mb = pickSpec(dm.seed, Object.values(REGISTRY.locales), REGISTRY.layouts, [], { season: o.regionSpec?.season ?? 'autumn', locale: dm.locale });
    // Respect each fixed map's authored time/weather first; fall back to regional atmospheric roll only when unspecified
    const atmo = pickSpec(seed * 13 + dm.seed, Object.values(REGISTRY.locales), REGISTRY.layouts, o.recent, { season: mb.season, locale: dm.locale });
    Object.assign(spec, { ...mb, mirror: false, time: dm.time ?? atmo.time, weather: dm.weather ?? atmo.weather, seed: dm.seed });
    if (o.forceSpec) Object.assign(spec, o.forceSpec);
  }
  const loc = LOCALES[spec.locale], bigP = !isYard && bigStage(spec.locale);
  // act-169: lock architectural layout, mirror: false & deterministic building seed for non-drawn rooms so buildings & doorways
  // NEVER randomly jump/flip across runs — ONLY breakable props (propSeed passed to arenaPlan) randomize per run!
  if (!dm && !isYard && !o.viewSpec) {
    spec.mirror = false;
    if (!o.forceSpec?.layout && loc?.layouts?.length) spec.layout = loc.layouts[0];
    if (!o.forceSpec?.seed) {
      let ah = 2166136261;
      for (const ch of `${spec.locale}:${spec.layout}`) ah = Math.imul(ah ^ ch.charCodeAt(0), 16777619);
      spec.seed = (ah >>> 0) % 90000 + 1000;
    }
  }
  const shapeId: ShapeId = dm ? 'map' : !bigP || o.noArena || isEvent ? 'square' : o.shape ?? (o.viewSpec || o.forceSpec ? 'square' : pickShape(loc?.shapes, calm ? 'calm' : ptype === 'boss' ? 'boss' : 'fight', spec.seed, o.shapes ?? []));
  const big = bigP, k = dm ? mapStage(dm) : SHAPE_K[shapeId]; setStage(big, k);
  const lb = REGISTRY.layouts[spec.layout] ?? Object.values(LOCALES).flatMap(l => l.extraLayouts ?? []).find(l => l.id === spec.layout)!;
  const drawn = dm ? mapShape(dm) : undefined;
  const layout = withExits(spec.mirror ? mirrorLayout(stageLayout(lb)) : stageLayout(lb), spec.exits ?? [], drawn?.fixed);
  const pits = loc?.pits ?? ['water'], pitK = pits[Math.floor(((spec.seed * 2654435761) >>> 0) / 4294967296 * pits.length) % pits.length];
  const shape = drawn ?? (big && !o.noArena && shapeId !== 'square' ? makeShape(shapeId, spec.seed, { layout, pit: pitK }) : undefined);
  const propSeed = dm ? spec.seed : seed;
  const arena = big && !o.noArena ? arenaPlan(layout, (spec.exits ?? []) as ExitId[], propSeed, spec.locale, calm || isEvent ? 'calm' : ptype === 'boss' ? 'boss' : 'fight', shape) : null;
  if (arena && o.openFront) arena.openFront = true;
  spec.arena = arena ?? undefined;
  if (o.pack?.startsWith('pro-') || o.viewSpec?.locale === 'hs_forge') spec.noFarHorizon = true;
  if (isYard) return { spec, big, layout, arena, report: null, k, def: hideoutScene(ya) };
  const { def, report } = assemble(spec, REGISTRY);
  def.report = report;
  if (o.pack) def.pack = o.pack;
  else if (dm?.kind === roomKind && !o.forceSpec && !o.viewSpec) def.pack = `map-${dm.id}-${spec.season}-${spec.exits?.length ?? 0}`;
  return { spec, big, layout, arena, report, k, def };
}

/** 11-18 per blow: [hit-stop s (× TUNE.hitstop), camera push m, rumble (trauma × TUNE.shake), push-in share, hit sound] */
// (act-109 打击感收口重构: fxImpact no longer injects hidden per-target shake/hitstop — BEAT is the single source of truth, restoring
//  clear dynamic contrast from feather-light darts → crisp light cuts → heavy finisher / 破势 / 一闪)
const BEAT: Record<string, [number, number, number, number, Cue]> = {
  k1: [0.042, 0.15, 0.09, 0, 'hitLight'], k2: [0.044, 0.16, 0.095, 0, 'hitLight'], k3: [0.056, 0.2, 0.13, 0.015, 'hitLight'], k4: [0.032, 0.12, 0.065, 0, 'hitStab'],
  k5: [0.115, 0.32, 0.29, 0.075, 'hitHeavy'], heavy: [0.085, 0.24, 0.18, 0.04, 'hitHeavy'], dcut: [0.062, 0.2, 0.12, 0.02, 'hitHeavy'], launch: [0.072, 0.18, 0.15, 0.03, 'hitHeavy'],
  kick: [0.078, 0.24, 0.18, 0.025, 'hitKick'], plunge: [0.098, 0.18, 0.28, 0.06, 'hitHeavy'], rel: [0.04, 0.36, 0.34, 0.09, 'hitIai'], parry: [0.09, 0.28, 0.28, 0.065, 'hitHeavy'],
  arrow: [0.052, 0.12, 0.085, 0, 'hitLight'], wind: [0.028, 0.06, 0.03, 0, 'hitLight'], kunai: [0.014, 0.045, 0.018, 0, 'hitStab'],
  // 11-18 四本新刀谱: 断云's two quick cuts in the air, its third, its slam into the ground; 掠地; 踏顶; 牵红's yank
  acut: [0.034, 0.12, 0.06, 0, 'hitLight'], acutF: [0.065, 0.22, 0.14, 0.03, 'hitHeavy'], acutS: [0.105, 0.26, 0.28, 0.06, 'hitHeavy'],
  swoop: [0.072, 0.22, 0.15, 0.03, 'hitHeavy'], stomp: [0.065, 0.16, 0.18, 0.025, 'hitKick'], reel: [0.028, 0.1, 0.035, 0, 'hitStab'],
};
/** 11-18 whose voice a foe cries with (the audio picks the takes and the pitch): 0 a man, 1 a big man, 2 the chief, 3 a hound */
const voiceOf = (f: Foe) => isBoss(f) ? 2 : f.d.role === 'hound' ? 3 : f.d.role === 'brute' || f.elite ? 1 : 0;
/** 11-18 空间回响 per place: [tail s, how much] */
const ROOM_VERB: Record<string, [number, number]> = {
  hj_village: [0.6, 0.13], hj_field: [0.35, 0.07], hj_temple: [1.1, 0.2], hs_forge: [0.7, 0.14], yard: [0.9, 0.16],
  nr1_post: [0.45, 0.09], nr1_yard: [0.65, 0.13], nr2_mire: [0.95, 0.18], nr2_kiln: [1.15, 0.22],
  nr3_camp: [0.75, 0.15], nr3_forge: [0.95, 0.18], nr4_pass: [0.9, 0.17], nr4_board: [1.25, 0.22],
};
/** 11-18 不见刀's burst: how many quick cuts each foe takes after the sheathing click, the gap between them (s, real), each one's
 *  share of TUNE.ultDmg (the last cut takes what is left) */
const ULT_TICKS = 8, ULT_GAP = 0.065, ULT_TICK_SHARE = 0.06;
/** Chronological 33-node story director timeline for one-click sequential & targeted story review (debug UI only) */
const STORY_TIMELINE: TuneStoryNode[] = [
  // 序章 · 盲刀雪夜与古窑初醒
  { id: 'pro_ambush', act: '序章 · 盲刀雪夜与古窑初醒', label: '序章①·雪夜伏兵', title: '寒山雪夜 · 崔府暗哨拦路与三选一对峙拔刀', accent: 'gold' },
  { id: 'pro_cuixuan', act: '序章 · 盲刀雪夜与古窑初醒', label: '序章②·崔府听刀', title: '司空府正堂 · 面对灭门仇人崔玄的三选一对峙与听声接招', accent: 'gold' },
  { id: 'pro_wake', act: '序章 · 盲刀雪夜与古窑初醒', label: '序章③·古窑初醒', title: '破瓦窑草席 · 杜五热汤与孙媪验伤，开启慢热羁绊与讨债之路', accent: 'gold' },
  // 第一幕 · 南门初识、大世界同伴登场与杜五铺垫
  { id: 'arr_feng', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '入驻①·残村叩砧', title: '第一章黄巾残村 · 独臂旧匠冯铁臂残砧三轻两重敲铁认亲登场过场', accent: 'gold' },
  { id: 'bond_1', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '羁绊①·补破袄改口', title: '据点火塘 · 首战带血归窑后杜五补袄并试探改口称「白哥」' },
  { id: 'road_1', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '南1·热汤偶遇', title: '南门第一关歇脚 · 顺着血脚印送热汤与六百钱棉袄盼头' },
  { id: 'arr_hy', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '入驻②·破庙飞剑', title: '第一章破庙石雷战后 · 前羽林郎韩越越墙飞剑登场与扛架立约过场', accent: 'gold' },
  { id: 'bond_2', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '羁绊②·攒六百钱', title: '据点火塘 · 瓦罐攒到四百二十钱，盘算开春扯厚棉布' },
  { id: 'road_2', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '南2·洛阳胡饼', title: '南门第二关洛阳歇脚 · 刘白头一回收下杜五的胡饼' },
  { id: 'arr_lz', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '入驻③·洛阳破囚', title: '第二章洛阳焚街 · 卢昭破翻覆燃火西凉囚车步出与冷盟过场', accent: 'gold' },
  { id: 'bond_3', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '羁绊③·西门风声', title: '据点火塘 · 铁链门外官军往北药坞押送流民的风声' },
  { id: 'south_ch3_before', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '南3·白门楼封寒', title: '南门第三关首领战前 · 杜五不再在此仓促牺牲' },
  { id: 'bond_4', act: '第一幕 · 南门初识、据点来客与杜五铺垫', label: '羁绊④·北道换盐', title: '据点火塘 · 杜五说明早去北道换盐扯布并立焦炭箭号伏笔' },
  // 第二幕 · 事变与第二入口解封
  { id: 'gate_locked', act: '第二幕 · 事变与第二入口解封', label: '西门·铁链封关', title: '解封前状态 · 黑铁交叉锁链与官封木牌' },
  { id: 'duwu_missing', act: '第二幕 · 事变与第二入口解封', label: '灶冷空车(斩链)', title: '中盘事变 · 灰驴独拉空车归窑、车帮炭号与刘白斩链解封北道', accent: 'gold' },
  { id: 'gate_unlocked', act: '第二幕 · 事变与第二入口解封', label: '西门·北道已开', title: '解封后状态 · 断链引路灯与金色光幕，往西走直接进北一', accent: 'gold' },
  // 第三幕 · 北道寻踪与三国名将
  { id: 'clue_1', act: '第三幕 · 北道寻踪与三国名将', label: '北1名将·赵云寻踪', title: '北一荒驿歇脚 · 常山赵云救下发烧娃并道出杜五舍身拦兵去向', accent: 'gold' },
  { id: 'n1_before', act: '第三幕 · 北道寻踪与三国名将', label: '北1战前·厉锋', title: '北一捉夫囚营首领战前 · 原创首领镇驿百夫长厉锋' },
  { id: 'n1_after', act: '第三幕 · 北道寻踪与三国名将', label: '北1战后·指药坞', title: '北一首领战后 · 厉锋供出北谷毒雾药坞' },
  { id: 'clue_2', act: '第三幕 · 北道寻踪与三国名将', label: '北2名将·华佗辟毒', title: '北二毒雾界碑 · 神医华佗查验沾毒新棉袄袖口并赠青囊辟毒散', accent: 'gold' },
  // 第四幕 · 毒雾药坞高潮与遗灶
  { id: 'duwu_die_north', act: '第四幕 · 毒雾药坞高潮与遗灶', label: '北2诀别高潮·殷毒', title: '杜五真正高潮 · 碧绿毒雾丹炉台 + 原创首领殷毒 + 三段动态声景', accent: 'crimson' },
  { id: 'n2_after', act: '第四幕 · 毒雾药坞高潮与遗灶', label: '北2战后·指谢渊', title: '北二首领战后 · 殷毒临死供出铁甲军寨与监军太尉谢渊' },
  { id: 'memorial', act: '第四幕 · 毒雾药坞高潮与遗灶', label: '归窑·遗灶移交', title: '杜五死后首次归窑 · 孙婆婆挖出灶底老酒与白纸灯' },
  // 第五幕 · 军寨、函谷玄台与多结局
  { id: 'north_gen_3', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北3名将·张辽破营', title: '北三铁甲军寨歇脚 · 雁门张辽识破百辟刀黑幕并引开外营巡骑', accent: 'gold' },
  { id: 'n3_before', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北3战前·铁镇', title: '北三虎贲点将台首领战前 · 原创首领虎贲校尉铁镇' },
  { id: 'n3_after', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北3战后·揭黑幕', title: '北三首领战后 · 崔玄只是刀笔吏，幕后执棋者为谢渊' },
  { id: 'north_gen_4', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北4名将·夏侯守关', title: '北四函谷雪关歇脚 · 独眼夏侯惇守关断后助刘白孤身登玄台', accent: 'gold' },
  { id: 'n4_before', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北4战前·谢渊', title: '北四函谷玄台大棋盘首领战前 · 原创终局首领太尉谢渊' },
  { id: 'n4_after', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北4战后·谁在哭', title: '北四首领战后 · 熄不熄我看不见，但我听得见谁在哭' },
  { id: 'north_ending', act: '第五幕 · 军寨、函谷玄台与多结局', label: '北道结局·孤刃明', title: '单通北道结局 · 乱世未歇，孤刃已明' },
  { id: 'ending_a', act: '第五幕 · 军寨、函谷玄台与多结局', label: '南门结局A·孤雪', title: '南门孤雪结局（杜五已死变奏）' },
  { id: 'ending_c', act: '第五幕 · 军寨、函谷玄台与多结局', label: '南门结局C·温汤', title: '南门归窑结局（杜五已死变奏）' },
  { id: 'true_ending', act: '第五幕 · 军寨、函谷玄台与多结局', label: '真结局·孤刃照雪', title: '双线俱破真结局 · 摘布共饮热汤（长夜有火）', accent: 'gold' },
];

/** the camera springs' stiffness (rad/s): a push settles in ≈ 0.2 s */
const CAM_W = 18;
export class ActShow {
  L = new UiLayer(); ov = new Overlay(); inp = new Input(); hud: ActHud; cards: CardPick; banner: SkinBanner;
  stage: Stage | null = null; hero!: Hero; foes: Foe[] = []; arrows: Arrow[] = []; waves: BladeWave[] = []; darts: Dart[] = []; /** darts thrown so far (tests) */ dartsThrown = 0;
  room = 0; wave = 0; phase: Phase = 'intro'; perks: Perks = newPerks();
  /** act-17: this room's plan, the roads out of it, the kinds of room seen this run, the purse */
  private plan: RoomPlan | null = null; private nextRooms: RoomPlan[] = []; private visited: RoomType[] = []; coins = 0;
  /** 11-18 一局五关: which 关 the run is in (0 起; REGIONS) — room is the room within it; bosses = the region bosses killed this run;
   *  the TUNE values the run started with (each region scales the foes from these, flow.ts regionScale) */
  region = 0; private bosses = 0; private baseFoe = { hp: 1, dmg: 1, aggression: 0.85, calm: 1.3, attackers: 1 }; private regionIn = false;
  /** act-19: the floor's cover and props (collision), the breakable props, the room's walls / gates / cover plan */
  private lightningT = 6;
  /** act-202: backup oil-jar respawn timers (keyed by authored spot) & one-shot bell-gate proximity replay tracker */
  private oilRespawn = new Map<string, number>();
  private bellGateReplay = new WeakSet<object>();
  /** act-20 meta: what the hideout's upgrades give this run; the run's tally for the trip home */
  private mods: RunMods = { dmgMul: 1, critBonus: 0, dartBonus: 0, startCoins: 0, hpBonus: 0, deathDefy: 0, startIntent: 0, windupMul: 1, startManual: false, poiseHeal: 0, firstStrikeBonus: 0, styleBonus: 0, dashCdMul: 1, counterBonus: 0, markedDmgBonus: 0, poiseDmgMul: 1, rareOddsBonus: 0, interestRate: 0 };
  /** act-169: rewarded ad modal (F2P only), per-run revive & divination trackers, and hideout 3D extras */
  private adModal?: AdSimModal;
  private gameClub?: GameClubBadge;
  private usedRevive = false;
  private deadSeq = 0;
  private divineSchoolRun: Archetype | null = null;
  private lanternMesh: THREE.Group | null = null; private lanternTick: ((t: number) => void) | null = null;
  private decorMesh: THREE.Group | null = null; private decorTick: ((t: number) => void) | null = null;
  private trialSteleMesh: THREE.Group | null = null;
  private northGateMesh: THREE.Group | null = null;
  private northExitSign: THREE.Group | null = null;
  private northExitGlow: GateGlow | null = null;
  /** Active expedition route ('south' 南门讨债旧道 5 关 | 'north' 西翼北出官道 4 关) */
  route: RouteId = 'south';
  /** Active expedition mode ('chapter' 单章 7 间独立肉鸽 | 'gauntlet' 千里独行全线连战) */
  runMode: RunMode = 'chapter';
  /** Seamless Hideout branching trails runtime state (no separate portal room!) */
  private trailAtmo: HideoutTrailAtmosphere | null = null;
  private trailMeshes: THREE.Object3D[] = [];
  private trailGlows = new Map<string, { glow: GateGlow; state: ChapterState }>();
  private trailUnlocked = new Set<string>();
  private trailGustT = 1.2;
  private firstChapterClearBonus: { iron: number; herb: number } | null = null;
  private extraAnimT = 0;
  /** act-161 调试版战斗统计（__dh.fight()）: this run's damage by source, each boss's time (its body, its barrier phases), blows taken, health given
   *  back — the numbers the balance model could only guess at. Filled only under __DEBUG_UI__ (the desktop / Pages build) */
  private fightLog = { t0: 0, dmg: {} as Record<string, { n: number; sum: number }>, bosses: [] as Array<{ uid: number; kind: string; region: number; hp: number; t0: number; t1: number; gate: number }>, taken: { n: 0, sum: 0, byBoss: 0 }, healed: 0 };
  private tally(kind: string, d: number, f: Foe) {
    if (f.kind === 'dummy' || d <= 0) return;
    const e = (this.fightLog.dmg[kind] ??= { n: 0, sum: 0 }); e.n++; e.sum += d;
    if (isBoss(f) && !this.fightLog.bosses.some(b => b.uid === f.uid)) this.fightLog.bosses.push({ uid: f.uid, kind: f.kind, region: this.region, hp: f.maxHp, t0: clock.time, t1: 0, gate: 0 });
  }
  private fightReport() {
    const L = this.fightLog, total = Object.values(L.dmg).reduce((s, e) => s + e.sum, 0), r1 = (x: number) => Math.round(x * 10) / 10;
    return {
      seconds: r1(clock.time - L.t0), total,
      bySource: Object.entries(L.dmg).sort((a, b) => b[1].sum - a[1].sum).map(([kind, e]) => ({ kind, hits: e.n, dmg: e.sum, share: total ? r1(e.sum / total * 100) : 0 })),
      bosses: L.bosses.map(b => ({ kind: b.kind, region: b.region + 1, hp: b.hp, down: b.t1 > 0, bodySec: r1((b.t1 || clock.time) - b.t0 - b.gate), gateSec: r1(b.gate) })),
      taken: { ...L.taken }, healed: L.healed,
    };
  }
  /** act-118: live combo & move-variety tracker (变招连段奖励) */
  private comboHits = 0; private comboT = 0; private comboKinds: string[] = [];
  /** act-20 the hideout's people: where they stand, their bodies; the one in reach of a word */
  private npcs: Array<{ id: string; x: number; z: number; yaw: number; a: BattleActor; sh: THREE.Mesh }> = []; private npcNear: string | null = null;
  private stationNear: Station | null = null; private merchantNear = false; private roadDuwuNear = false; private shopOpening = false;
  private worldPlates!: UiPlatePool;
  /** Direct tap-to-interact state for clicking/tapping an NPC body or overhead interaction bubble (touch & desktop mouse). */
  private worldTap: { id: number; target: { kind: 'hideout'; id: string } | { kind: 'station'; id: string } | { kind: 'merchant' } | { kind: 'roadDuwu' }; x0: number; y0: number; touch: boolean } | null = null;
  private walkInteract: { target: { kind: 'hideout'; id: string } | { kind: 'station'; id: string } | { kind: 'merchant' } | { kind: 'roadDuwu' }; x: number; z: number; reach: number; t: number } | null = null;
  /** act-20 the stele of names in the hideout; talk is off while a scripted moment plays there */ private stele: Stele | null = null; private noTalk = false;
  private defy = 0; private wine = false; private eliteKills = 0; private bossKilled = false; private banked: { iron: number; herb: number } | null = null;
  /** act-131: boss-death minion rout state + per-run replacement boss pool tracker (no resurrecting slain story bosses!) */
  private bossDefeated = false; private poolBossRoom = false; private usedPoolBosses = new Set<string>();
  /** act-146: exact pending staggered-spawn counter & generation token so fast kills can never prematurely advance waves or skip a boss */
  private wavePending = 0; private waveGen = 0; private bossIntroActive = false;
  /** act-137: canonical story boss held kneeling on-field during first-kill slowmo & CH_AFTER confrontation until executed on cue */
  private kneelingBoss: { f: Foe; t: number; executed: boolean; region: number } | null = null;
  private fleeing: Array<{ a: BattleActor; pos: THREE.Vector3; dir: THREE.Vector3; t: number; dur: number }> = [];
  private clearFleeing() { for (const f of this.fleeing) f.a.dispose(); this.fleeing.length = 0; }
  /** a cutscene's place: the open land, no walls / gates / props */ private noArena = false;
  /** 11-18: the shallow water on this room's floor (下邳: the 水鬼 swim in it; LOCALES[…].pools) */ private pools: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
  private wetStepT = 0;
  /** act-34: a room built ahead of time (prepRoom), waiting to be put up; buildRoom uses it when it is the room asked for */
  private ahead: AheadRoom[] = [];
  private aheadTurn = 0;
  private pre: (Room & { locale: string; seed?: number | null }) | null = null;
  /** Steam PC title-screen async pre-warm of `compound-snow` Opening CG stage + actor templates so title-slash splits instantly */
  private preCompound: PreparedStage | null = null;
  private preCompoundJob: Promise<PreparedStage | null> | null = null;
  private preCompoundBudget = 5;
  private steamWarmGen = 0;
  private dropPreCompound() {
    this.steamWarmGen++;
    this.preCompoundJob = null;
    this.preCompound?.drop();
    this.preCompound = null;
  }
  // ------------------------------------------------------------ act-20: story — portrait dialogue, timeline cutscenes, puppets
  dialogue: Dialogue; timeline: Timeline; pause!: PauseMenu; private pauseHud: boolean | null = null; private padSkip = false; private puppets: Foe[] = []; private wasPhase: Phase = 'yard'; private justDied = false;
  /** act-218 三道门序章: 1 = 雪夜残村, 2 = 荒村断桥哨卡(假选路①秘传 + 跳闪断桥 + 镇石下劈), 3 = 崔府雪庭(假选路②刀谱 + 见切/拼刀/不见刀高光), 0 = off */
  prologue = 0; private forceSpec: Partial<Spec> | null = null; private proFightT = 0; private proFalling = false; private proPeople: BattleActor[] = [];
  private proFork1Arch: Archetype = 'blood'; private proFork2Idx = 0; private proUltDone = false; private proSecondWind = false;
  /** 11-19 剧情改版: the snowy village and the spot she stood ringed in — dawn is there (the ditch outside 崔府's back gate) */
  private proSpec0: Spec | null = null; private proAt0: { x: number; z: number } | null = null;
  private giantHand: GiantHandSequence | null = null;
  private giantHandModel: GiantHandRig | null = null;
  private giantHandCam: { base: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private mintSetpiece: MintSetpiece | null = null;
  private mintQteMode: SetpieceQteMode = null;
  private pendingMintPoiseBreak = false;
  private templeSetpiece: TempleSetpiece | null = null;
  private templeQteMode: SetpieceQteMode = null;
  private pendingTemplePoiseBreak = false;
  private setpieceSkipPtrId: number | null = null;
  private setpieceSkipKey = false;
  private padSetpieceSkip = false;
  private demoFireRig: { front: AdvancingFireFront; sparks: BuoyantSparks; smoke: SmokePlumeField; acc: number } | null = null;
  private baimenSetpiece: BaimenSetpiece | null = null;
  private flagshipSetpiece: FlagshipSetpiece | null = null;
  private cxHallSetpiece: CxHallSetpiece | null = null;
  private kilnSetpiece: KilnSetpiece | null = null;
  private kilnIntroBoss: BattleActor | null = null;
  private yardSetpiece: YardSetpiece | null = null;
  private yardIntroBoss: BattleActor | null = null;
  private cxIntroCui: BattleActor | null = null;
  private proAhead: ProJob | null = null;
  private dropPro() {
    const j = this.proAhead; this.proAhead = null;
    if (!j) return;
    if (j.ready) j.ready.prep.drop(); else j.steps.return(undefined as never);
  }
  /** which prologue place a build now asks for (the one proAhead may hold) */
  private proTag(isYard: boolean): ProJob['tag'] | null {
    return isYard ? 'yard'
      : this.prologue === 1 ? (!this.viewSpec ? 'village' : null)
      : this.prologue === 4 ? (this.viewSpec && this.noArena ? 'dawn' : this.viewSpec ? null : 'boss')
      : null;
  }
  /** the dawn's view of the snowy village (prologueFall builds the same) */
  private dawnView(): Partial<Spec> {
    const sp = this.proSpec0 ?? this.spec;
    return { locale: PRO_ROOM.locale, season: 'winter', time: 'dawn', weather: 'clear', layout: sp?.layout ?? 'axis', mirror: sp?.mirror ?? false, seed: sp?.seed ?? 5, exits: [], noFarHorizon: true };
  }
  private queuePro(tag: ProJob['tag']) {
    this.dropPro();
    if (!OPT.roomAhead) return;
    const base = { recent: this.recent.slice(), shapes: this.shapes.slice(), maps: this.maps.slice(), shape: this.forceShape, seed: this.forceSeed, map: this.forceMap, regionSpec: null };
    const want: RoomIn = tag === 'village'
      ? { ...base, ...this.prologueRoomIn(), region: undefined }
      : tag === 'boss'
      ? { ...base, ...PRO_BOSS_IN, room: this.room + 1, forceSpec: { ...PRO_BOSS_SPEC }, region: undefined }
      : tag === 'dawn'
      ? { ...base, isYard: false, room: this.room, locale: this.locale, plan: this.plan, nextRooms: [], viewSpec: this.dawnView() as Spec, forceSpec: null, noArena: true, region: undefined }
      : { ...base, recent: [], isYard: true, room: -1, locale: 'ninja_wilds', plan: null, nextRooms: [], viewSpec: null, forceSpec: null, noArena: false, region: this.region };
    this.proAhead = { tag, steps: prepRoomSteps(want, true) };
  }
  /** a slice of the prologue's next place each frame — more while a cutscene or a talk plays */
  private workPro() {
    const j = this.proAhead;
    if (!j || j.ready || j.wait || bladeBusy()) return;
    const ms = this.phase === 'cine' || this.phase === 'talk' || this.phase === 'doors' || this.phase === 'leaving' ? 4 : 2;
    try { advanceAhead(j, performance.now() + ms); }
    catch (error) { console.warn('[stage] prologue background build failed', error); this.dropPro(); }
  }
  /** 11-18: her pose from 石雷's blow until 杜五 lifts her onto the donkey — on one knee, bleeding (prologue.ts Kneel) */
  private proKneel = new Kneel();
  /** act-114: Cui Xuan's inspect/reach motion during pro_fall, Three Kingdoms ally/duel generals, ending scene puppet & per-frame talk hook */
  private cuiInspect = new CuiInspect();
  private allyGen: AllyGeneral | null = null;
  private duelGen: { f: Foe; region: number; t: number; parries: number; done: boolean } | null = null;
  private endCui: BattleActor | null = null;
  private talkTick: ((dt: number) => void) | null = null;
  private pendingDeathTalk = false;
  private forceGeneral: number | null = null;
  private proHost: PrologueHost = {
    hero: { get a() { return SELF!.hero.a; }, get pos() { return SELF!.hero.pos; } } as PrologueHost['hero'],
    kneel: this.proKneel,
    person: (id, x, z, yaw) => { const a = new BattleActor(id === 'duwu' ? HIDEOUT_PEOPLE.duwu : HIDEOUT_DONKEY); a.place(V3(x, 0, z), yaw); a.yaw = yaw; trimShadows(a.root, 4); this.proPeople.push(a); return a; },
    puppet: (kind, x, z, fx, fz) => this.cineHost.puppet(kind, x, z, fx, fz),
    hold: (p, r) => this.clamp(p, r),
  };
  private cineHost: CineHost = {
    hero: { get a() { return SELF!.hero.a; }, get pos() { return SELF!.hero.pos; } } as CineHost['hero'],
    puppet: (kind, x, z, fx, fz) => { const f = spawnFoe(kind, V3(x, 0, z), V3(fx, 0, fz)); f.st = 'move'; this.puppets.push(f); return f; },
    clearPuppets: () => { for (const f of this.puppets) f.a.dispose(); this.puppets = []; },
    hold: (p, r) => this.clamp(p, r),
  };
  /** portrait lines; the fight / the hideout wait (phase 'talk') and resume */
  async talk(lines: Line[], onLine?: (i: number, line: Line) => void, onChoice?: (opt: ChoiceOption, idx: number) => void, hooks?: TalkHooks) {
    if (!lines.length) return;
    const h0 = this.hero;
    if (h0) { h0.a.root.visible = true; h0.a.body.visible = true; }
    const was = this.phase === 'talk' ? this.wasPhase : this.phase; this.wasPhase = was; this.phase = 'talk'; this.hud.on = false; this.banner.hide(); this.barks?.clear(); this.hideHideoutLabels(); this.hideWorldPlates();
    this.syncHeroHat();
    await this.dialogue.play(lines, onLine, onChoice, hooks);
    // (act-50 用户：「对话过后马上会蓄力」: the cut button that turned the last page was still down — read as a hold, 藏锋. It counts
    //  again once let go; the stick is left alone; guard hero identity so a room change never restores a stale phase like 'leaving')
    if (this.hero === h0 && this.phase === 'talk') { this.phase = was; this.hud.on = true; }
    this.inp.latch(false);
  }
  /** a timeline cutscene; the HUD hides, gameplay waits (phase 'cine'); optional onEnd guarantees skip-safe end state */
  async cine(shots: Parameters<Timeline['play']>[0], onEnd?: (skipped: boolean) => void) {
    if (this.hero) { this.hero.a.root.visible = true; this.hero.a.body.visible = true; }
    const was = this.phase; this.phase = 'cine'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels(); this.hideWorldPlates();
    const skipped = await this.timeline.play(shots, onEnd);
    this.cineHost.clearPuppets(); this.inp.latch(false);   // (a long press skipped it — the same held button)
    shot('act', () => this.camPose(), { cut: true, speed: 8 });
    this.phase = was; this.hud.on = true; return skipped;
  }
  /** 开始游戏: seamless Opening CG inside the expanded Title Snow Burning Manor (4 wide/crane memory shots, zero close-ups) → smooth memory-to-normal awakening into Prologue Room 1 */
  async startNewGame(onReady?: () => void) {
    newGame();
    // a new game: 刘白 in her default look again, the white-haired one (the costume the browser remembered goes)
    { const d = HEROES.find(x => x.id === DEFAULT_HERO); if (d) { this.wearing = d; if (this.hud.flask instanceof IronHp) this.hud.flask.setFace(d.id); else HP_FACE.id = d.id; try { localStorage.setItem('act.hero7', d.id); } catch { /* storage blocked */ } } }
    let pov: BlindPOV | null = null;
    try {
      if (__WX__) {
        while (bladeBusy()) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      pov = await this.coldOpen(onReady);
      await this.startPrologue(pov);
    } catch (e) {
      GRADE.memory = 0; pov?.dispose();
      console.error('[act] startNewGame failed, falling back to hideout', e);
      try { await this.enterYard(); } catch (e2) { console.error('[act] hideout fallback failed', e2); }
      onReady?.();
    }
  }
  /** act-222 Opening CG: stages the expanded `compound-snow` Burning Hanshan Manor,
   *  plays 4 zero-close-up memory-rendered shots (burning manor → courtyard casualties → wide father/daughter → dark snow rings),
   *  and hands `pov` + `GRADE.memory = 1` smoothly into `startPrologue` for the memory-to-normal render awakening! */
  private async coldOpen(onReady?: () => void): Promise<BlindPOV | null> {
    stopTitle(); audio.setWeatherSound('none', 0.3);
    this.hud.on = false; this.blob.visible = false; this.ring.visible = false;
    for (const m of this.shadows) m.visible = false;
    this.hero?.a.dispose();
    this.musicHold = 'bgm_coldopen'; void audio.playMusic('bgm_coldopen', 0.65);
    for (const f of this.foes) f.a.dispose(); this.foes.length = 0;
    this.clearNpcs(); this.yard?.dispose(); this.yard = null;
    this.props?.dispose(); this.props = null; this.gates?.dispose(); this.gates = null;
    this.pieces?.dispose(); this.pieces = null; this.stations?.dispose(); this.stations = null;
    let st = currentStage();
    if (!st || st.def.pack !== 'compound-snow') {
      let prepared: PreparedStage | null = this.preCompound;
      this.preCompound = null;
      if (!prepared && this.preCompoundJob) {
        this.preCompoundBudget = 120;
        const job = this.preCompoundJob;
        this.preCompoundJob = null;
        try {
          const built = await job;
          if (this.preCompound && this.preCompound === built) this.preCompound = null;
          prepared = built;
        } catch {
          prepared = null;
        }
      }
      if (!prepared) {
        const def = compoundTitleDefinition();
        prepared = (__WX__ || isSteamEdition())
          ? await loadInFrames(prepareStageSteps(def, { background: true }), isSteamEdition() ? 120 : 36)
          : await Promise.resolve(runRoomBuild(prepareStageSteps(def)));
      }
      this.steamWarmGen++;
      st = prepared.attach();
    } else {
      this.dropPreCompound();
    }
    this.stage = st;
    applyTitleSnowMood(st);
    const pov = new BlindPOV(this.L);
    const co = compoundColdOpenShots({ root: st.root, pov });
    co.prepare();
    let skipped = false;
    try {
      const cineDone = this.cine(co.shots);
      onReady?.();
      // Silently build Prologue Room 1 (`pro-village`) in background while the 14.8s Opening CG plays!
      if (isSteamEdition()) this.queuePro('village');
      skipped = await cineDone;
    } finally {
      co.dispose();
    }
    if (skipped) {
      GRADE.memory = 0;
      pov.dispose();
      return null;
    }
    GRADE.memory = 1;
    pov.fill(0x000000, 1, true);
    await frames(2);
    return pov;
  }
  /** the prologue's first room as buildRoom will ask for it (so the title can build it ahead) */
  private prologueRoomIn(): RoomIn {
    // (12-05 the black walk: its props are one chosen arrangement — things standing either side of the lane from the second
    //  step on; the old way in keeps a fresh arrangement every time)
    return { ...PRO_ROOM_IN, forceSpec: { ...PRO_ROOM.spec }, seed: heardOpeningOn() ? this.forceSeed ?? HEARD_PROPS : this.forceSeed };
  }
  /** the prologue's first room: the snowy village at night, a few sentries; then the temple (leave() moves prologue to 2) */
  async startPrologue(pov?: BlindPOV | null, onReady?: () => void) {
    this.prologue = 1; this.proFalling = false; this.proFightT = 0; this.proUltDone = false; this.proSecondWind = false; this.proFork1Arch = 'blood'; this.proFork2Idx = 0; this.forceMap = null; this.forceShape = null; this.tut.reset();
    warmVoicePacks(); warmLines(PRO_AMBUSH); warmLines(PRO_CUIXUAN);
    this.intent = 0; this.intentVal = 0; this.hud.intent = 0; this.perks = newPerks(); this.room = 0; this.kills = 0; this.recent = []; this.visited = []; this.coins = 0;
    this.mods = runMods(profile()); this.defy = 0; this.eliteKills = 0; this.bossKilled = false; this.wine = false;
    TUNE.heroHp = 100 + this.mods.hpBonus; TUNE.dartCharges = 3 + this.mods.dartBonus;
    // Calm beginner-friendly prologue tuning: 1 attacker at a time, wide calm window, readable windups (never full Chapter-1 1.2×/2-attacker swarm!)
    TUNE.enemyHp = 0.85; TUNE.enemyDmg = 0.72; TUNE.aggression = 0.78 / this.mods.windupMul; TUNE.atkCalm = 1.65; TUNE.maxAttackers = 1;
    this.baseFoe.aggression = TUNE.aggression;
    this.plan = { type: 'fight', locale: PRO_ROOM.locale, reward: null, waves: PRO_ROOM.waves };
    this.locale = PRO_ROOM.locale; this.forceSpec = { ...PRO_ROOM.spec };
    // (the room the title built ahead was laid out for the opening that was chosen then)
    const seed0 = this.forceSeed, heardSeed = heardOpeningOn() ? seed0 ?? HEARD_PROPS : seed0;
    if (this.pre && this.pre.seed !== heardSeed) { this.pre.prep.drop(); this.pre = null; }
    this.forceSeed = heardSeed;
    const loading = this.buildRoom(true); if (loading) await loading;
    this.forceSeed = seed0;
    const fromMem = !!pov;
    if (fromMem) {
      GRADE.memory = 1;
      pov!.fill(0x000000, 0);
    } else {
      GRADE.memory = 0;
    }
    let povDone = false;
    const dropPov = () => { if (!povDone && pov) { povDone = true; pov.dispose(); } };
    // 「七年后」 over the snowy village while she walks in from the front; then the first sentries
    // (11-19 用户：「前面短促的悲伤音乐加字幕，突然就进入战斗了……需要一个timeline来放刘白走到战场中的过程，和敌人跳出来把她包围了的过程，
    //  辅以对话和文字」): the place and the year over the village from high; she walks in alone up the snowy lane (a long walk, the
    //  steps planted — heroWalk.ts), stops in the middle, turns her head to listen; sounds round her (rings in the snow); the first
    //  wave's sentries jump out from behind the houses and the walls on every side and close round her; the words; she sets her hand
    //  on the hilt — and the fight is on, the sentries already where they stood
    // (where she stops: 6.5 m up the lane, or short of it if a pot / crate / post stands there — her hands and the sabre clear of it)
    // (12-05 A1: with the black walk — heardOpening.ts, the default — the walk is the player's own and a little longer)
    const heardMode = heardOpeningOn();
    const h = this.hero, p0 = h.pos.clone(); let WALK = heardMode ? HEARD_WALK_DIST : 6.5;
    while (WALK > 3 && !(this.solids.free(p0.x, p0.z - WALK, 1.0, 0.3) && (!this.grid || this.grid.clear(p0.x, p0.z - WALK, 1.0)))) WALK -= 0.25;
    let stopZ = p0.z - WALK;   // (the black walk: where she actually stops, set when she gets there)
    this.proSpec0 = this.spec ?? null; this.proAt0 = { x: p0.x, z: stopZ };
    // (the black walk: they come from the left, the right and ahead — in that order, where the camera behind her can see them,
    //  and far enough up the yard that the walls they stand behind have not been heard yet; the one ahead beside the gate, not in it)
    const FRONT = [Math.PI + 0.70, Math.PI - 0.70, Math.PI + 0.33, Math.PI + 0.42, Math.PI - 0.45];
    const ring = (this.plan?.waves[0] ?? []).map((k, i, all) => ({ k, a: heardMode ? FRONT[i % FRONT.length] : Math.PI * 0.15 + (i / all.length) * Math.PI * 2 + 0.35, d: 3.4 + (i % 2) * 0.7 }));
    const jumpers: Array<{ f: Foe; from: THREE.Vector3; crest: THREE.Vector3; land: THREE.Vector3; to: THREE.Vector3; wall: number; t0: number; perched: boolean; landed: boolean }> = [];
    const snowRing = (x: number, z: number, r = 1.4) => fxRing(V3(x, 0.05, z), 0xdfe8ff, r, { life: 0.9 } as never);
    const stand = () => { h.pos.z = stopZ; motionOf(h.a).run = 0; };
    const cam = (dx: number, y: number, dz: number, lz: number, fov: number) => (): CamKey => ({ pos: [p0.x + dx, y, stopZ + dz] as V, look: [p0.x, 0.9, stopZ + lz] as V, fov });
    const ambushSound = () => { cue('roar', 0.35); this.musicHold = null; void audio.playMusic(this.musicName(), 2.5); };
    const spawnAmbushers = (quiet = false) => {
      if (jumpers.length) return;
      const b = this.grid ? this.grid.sp.box : { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0, z1: PLAY.z1 };
      for (const [i, r] of ring.entries()) {
        // (where each lands: round her at its own angle, turned a little at a time until the spot is clear of the props, the cover
        //  and the walls — none lands in a post or a crate)
        const clearAt = (x: number, z: number, rr: number) => this.solids.free(x, z, rr, 0.3) && (!this.grid || this.grid.clear(x, z, rr));
        let a = r.a, dd = r.d; const ok = (x: number, z: number) => clearAt(x, z, 0.9) && jumpers.every(j => j.to.distanceTo(V3(x, 0, z)) > 1.3);
        for (let tt = 0; tt < 24 && !ok(p0.x + Math.sin(a) * dd, stopZ + Math.cos(a) * dd); tt++) { a += (tt % 2 ? -1 : 1) * 0.22 * (tt + 1); if (tt === 12) dd += 0.6; }
        const ko = kindOr(r.k), to = V3(p0.x + Math.sin(a) * dd, 0, stopZ + Math.cos(a) * dd);
        // act-135 / act-137: opening ambushers start just behind the village perimeter wall, vault cleanly onto a realistic landing spot
        // 1.8–2.4m inside the wall, absorb the landing in a crouch, then sprint across the snow into encirclement around Liu Bai!
        let dx = Math.sin(a), dz = Math.cos(a);
        let sEdge = 1e9, hitFront = false;
        if (dx > 1e-4) { const s = (b.x1 - to.x) / dx; if (s > 0 && s < sEdge) { sEdge = s; hitFront = false; } }
        else if (dx < -1e-4) { const s = (b.x0 - to.x) / dx; if (s > 0 && s < sEdge) { sEdge = s; hitFront = false; } }
        if (dz > 1e-4) { const s = (b.z1 - to.z) / dz; if (s > 0 && s < sEdge) { sEdge = s; hitFront = true; } }
        else if (dz < -1e-4) { const s = (b.z0 - to.z) / dz; if (s > 0 && s < sEdge) { sEdge = s; hitFront = false; } }
        // (the black walk: where each comes over is set, not found — the west wall, the east wall, the north wall beside the gate,
        //  all further up the yard than she has heard: HEARD_AHEAD)
        if (heardMode) {
          const sz = Math.max(b.z0 + 1.4, stopZ - HEARD_AHEAD - 2.6);
          const c = i === 0 ? V3(b.x0, 0, sz) : i === 1 ? V3(b.x1, 0, sz) : V3(Math.max(b.x0 + 2, Math.min(b.x1 - 2, p0.x + (i % 2 ? 4.6 : -4.6))), 0, b.z0);
          sEdge = Math.hypot(c.x - to.x, c.z - to.z); dx = (c.x - to.x) / sEdge; dz = (c.z - to.z) / sEdge; hitFront = false;
        }
        const edgeDist = Math.min(heardMode ? 16 : 12, Math.max(2.2, sEdge));
        const crest = V3(to.x + dx * edgeDist, 0, to.z + dz * edgeDist);
        const from = V3(crest.x + dx * 0.9, 0, crest.z + dz * 0.9);
        const leapSpan = Math.min(2.2, edgeDist);
        const land = edgeDist <= 2.4 ? to.clone() : V3(crest.x - dx * leapSpan, 0, crest.z - dz * leapSpan);
        if (this.grid && this.grid.at(land.x, land.z) !== FLOOR) { const q = this.grid.nearestFloor(land.x, land.z); land.set(q[0], 0, q[1]); }
        const wall = hitFront ? (this.arena?.openFront ? 1.05 : SOUTH_WALL_H + 0.14) : wallHOf(styleOf(this.locale)) + 0.18;
        const f = spawnFoe(ko.kind, from, h.pos.clone(), ko.elite); f.st = 'enter'; f.cd = 2.5;
        f.a.root.visible = false;
        this.foes.push(f);
        jumpers.push({ f, from, crest, land, to, wall, t0: 0.08 + i * 0.28, perched: false, landed: false });
      }
      if (!quiet) ambushSound();
    };
    // Start slightly further back on the newly opened south snowy village road (no closed south wall behind her!)
    // so from frame 0 of 「七年后 · 许都冬」 she is ALREADY walking slowly, heavily forward into the silent village.
    const startZ = p0.z + 1.15;
    const totalWalk = startZ - stopZ;
    if (!heardMode) {
      h.pos.set(p0.x, 0, startZ);
      h.a.home.copy(h.pos);
      h.a.root.position.copy(h.pos);
      h.a.yaw = Math.PI;
      resetWalk(h.a);
      motionOf(h.a).run = 0.16;
      motionOf(h.a).phase = Math.PI * 0.5;
    }
    const walkDur = 6.2;   // unhurried, weighty solitary walk (~1.1 m/s) matching the calm somber opening music
    // the old way in (heardMode off): her back, the unhurried walk up the lane, the listening beat
    const walkIn: CineShot[] = [
      // Shot 1 (6.2s): Unbroken rear-3/4 medium-wide tracking shot following her full solitary silhouette & slow deliberate footsteps
      // forward along the open snow lane as GRADE.memory dissolves smoothly 1.0 → 0.0 (ZERO statue freeze, ZERO front-facing cut!)
      { dur: walkDur, ease: 'inOut', caption: { text: '七年后 · 许都冬', bottom: true, at: 0.45, hold: 2.8 },
        from: () => ({ pos: [p0.x + 3.1, 4.25, h.pos.z + 6.9] as V, look: [p0.x, 0.85, h.pos.z - 2.8] as V, fov: 38 }),
        to: () => ({ pos: [p0.x + 2.8, 3.25, h.pos.z + 5.45] as V, look: [p0.x, 0.88, h.pos.z - 2.2] as V, fov: 36 }),
        at: [[2.4, dropPov]],
        tick: (t, dt) => {
          if (fromMem) {
            const u = Math.max(0, Math.min(1, t / 2.2));
            GRADE.memory = 1 - u * u * (3 - 2 * u);
          } else {
            GRADE.memory = 0;
          }
          const m = motionOf(h.a);
          h.a.yaw = Math.PI;
          const moveT = walkDur - 0.55;
          const p = Math.max(0, Math.min(1, t / moveT));
          // Steady unhurried walk pace with a gentle ease-out over the final step into stopZ
          const easedP = p < 0.86 ? (p / 0.86) * 0.92 : 0.92 + 0.08 * (1 - Math.pow(1 - (p - 0.86) / 0.14, 2));
          const prevZ = h.pos.z;
          h.pos.z = startZ - totalWalk * easedP;
          const dz = Math.abs(h.pos.z - prevZ);
          if (dz > 1e-5) m.phase += (dz / 0.92) * Math.PI * 2;
          m.run = t < moveT - 0.35 ? 0.16 : Math.max(0, 0.16 * (1 - (t - (moveT - 0.35)) / 0.48));
          h.a.update(dt);
        } },
      // Shot 2 (2.1s): Continuous rear-3/4 listening beat (ZERO face cut!) — head tilts subtly as concentric snow sound rings ripple out
      { dur: 2.1, ease: 'out', from: cam(2.8, 3.25, 5.45, -2.2, 36), to: cam(2.6, 2.95, 4.95, -1.8, 35),
        at: [[0, () => { GRADE.memory = 0; dropPov(); }], [0.22, () => snowRing(p0.x - 3.2, stopZ - 1.8)], [0.65, () => snowRing(p0.x + 3.6, stopZ + 0.6)], [1.08, () => snowRing(p0.x - 1.0, stopZ - 3.8)], [1.5, () => snowRing(p0.x + 1.8, stopZ + 3.2)], [0.85, () => cue('foeSwing', 0.25)]],
        tick: (t, dt) => { stand(); h.a.update(dt); const hd = h.a.bones.head; if (hd) hd.rotation.y += 0.35 * Math.sin(Math.min(1, t / 1.35) * Math.PI); } },
    ];
    // the ambush (both ways in): over the walls, then the ring closed round her
    const ambush: CineShot[] = [
      // Shot 4A (2.35s): High-wide ambush cut as sentries vault cleanly over the snowy village walls
      { dur: 2.35, ease: 'out', from: cam(0.6, 7.2, 8.6, -0.8, 40), to: cam(0.4, 6.4, 7.6, -0.6, 40),
        at: [[0, () => spawnAmbushers()]],
        tick: (t, dt) => {
          stand(); h.a.update(dt);
          for (const j of jumpers) {
            const f = j.f, el = t - j.t0;
            if (el < 0) { f.a.root.visible = false; continue; }
            f.a.root.visible = true;
            const runDist = j.land.distanceTo(j.to), runDur = runDist > 0.3 ? Math.max(0.25, runDist / 4.8) : 0;
            let pPhase: VaultPhase | null = null, pU = 0;
            if (j.wall > 1.2) {
              const CLIMB = 0.28, PERCH = 0.12, LEAP = 0.44, LAND = 0.18;
              const tP = CLIMB, tL = tP + PERCH, tD = tL + LEAP, tR = tD + LAND;
              if (el < tP) {
                const u = el / CLIMB; pPhase = 'climb'; pU = u;
                f.pos.lerpVectors(j.from, j.crest, u * 0.38); f.pos.y = 0; f.a.home.copy(f.pos);
                f.a.off.y = (j.wall - 0.12) * (1 - (1 - u) * (1 - u));
                f.yaw = Math.atan2(j.crest.x - j.from.x, j.crest.z - j.from.z); f.a.setRunning(false);
              } else if (el < tL) {
                const u = (el - tP) / PERCH; pPhase = 'perch'; pU = u;
                if (!j.perched) { j.perched = true; fxSmoke(j.crest.clone().setY(j.wall), 0xdce4f0, 4, { r: 0.35, spd: 0.7, up: 0.25, s: 0.26, life: 0.42, alpha: 0.5 }); }
                f.pos.lerpVectors(j.from, j.crest, 0.38 + 0.62 * u); f.pos.y = 0; f.a.home.copy(f.pos);
                f.a.off.y = j.wall;
                f.yaw = Math.atan2(j.land.x - j.crest.x, j.land.z - j.crest.z); f.a.setRunning(false);
              } else if (el < tD) {
                const u = (el - tL) / LEAP; pPhase = 'leap'; pU = u;
                f.pos.lerpVectors(j.crest, j.land, u); f.pos.y = 0; f.a.home.copy(f.pos);
                f.a.off.y = j.wall * (1 - u * u) + 0.62 * 4 * u * (1 - u);
                f.yaw = Math.atan2(j.land.x - j.crest.x, j.land.z - j.crest.z); f.a.setRunning(false);
              } else if (el < tR) {
                const u = (el - tD) / LAND; pPhase = 'land'; pU = u;
                if (!j.landed) { j.landed = true; cue('land', 0.42); fxSmoke(j.land.clone().setY(0.1), 0xe8eef8, 8, { r: 0.65, spd: 1.0, up: 0.45, s: 0.42, life: 0.65, alpha: 0.65 }); }
                f.pos.copy(j.land); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0;
                f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.setRunning(false);
              } else if (runDur > 0 && el < tR + runDur) {
                const u = (el - tR) / runDur;
                f.pos.lerpVectors(j.land, j.to, u); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0; f.a.body.rotation.set(0, 0, 0);
                f.yaw = Math.atan2(j.to.x - j.land.x, j.to.z - j.land.z); f.a.setRunning(true, 4.8, f.yaw);
              } else {
                if (!j.landed) { j.landed = true; cue('land', 0.42); }
                f.pos.copy(j.to); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0; f.a.body.rotation.set(0, 0, 0);
                f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.setRunning(false);
              }
            } else {
              // Open front road: agile low hurdle + sprint straight in (zero invisible wall climb!)
              const HURDLE = 0.36, LAND = 0.14;
              const tD = HURDLE, tR = tD + LAND;
              if (el < tD) {
                const u = el / HURDLE; pPhase = 'hurdle'; pU = u;
                f.pos.lerpVectors(j.from, j.land, u); f.pos.y = 0; f.a.home.copy(f.pos);
                f.a.off.y = 0.55 * 4 * u * (1 - u);
                f.yaw = Math.atan2(j.land.x - j.from.x, j.land.z - j.from.z); f.a.setRunning(false);
              } else if (el < tR) {
                const u = (el - tD) / LAND; pPhase = 'land'; pU = u;
                if (!j.landed) { j.landed = true; cue('land', 0.36); fxSmoke(j.land.clone().setY(0.1), 0xe8eef8, 6, { r: 0.55, spd: 0.9, up: 0.35, s: 0.36, life: 0.55, alpha: 0.6 }); }
                f.pos.copy(j.land); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0;
                f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.setRunning(false);
              } else if (runDur > 0 && el < tR + runDur) {
                const u = (el - tR) / runDur;
                f.pos.lerpVectors(j.land, j.to, u); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0; f.a.body.rotation.set(0, 0, 0);
                f.yaw = Math.atan2(j.to.x - j.land.x, j.to.z - j.land.z); f.a.setRunning(true, 4.8, f.yaw);
              } else {
                if (!j.landed) { j.landed = true; cue('land', 0.36); }
                f.pos.copy(j.to); f.pos.y = 0; f.a.home.copy(f.pos); f.a.off.y = 0; f.a.body.rotation.set(0, 0, 0);
                f.yaw = Math.atan2(h.pos.x - f.pos.x, h.pos.z - f.pos.z); f.a.setRunning(false);
              }
            }
            f.a.yaw = f.yaw;
            f.a.update(dt);
            if (pPhase) poseWallVault(f.a, pPhase, pU);
          }
        } },
      // Shot 4B: HARD CUT dramatic low angle inside the closing ring — Liu Bai heroic center framed by the 4 ambushers!
      { dur: 1.55, ease: 'out', from: cam(4.4, 2.75, 5.4, -0.4, 37), to: cam(3.9, 2.55, 4.9, -0.3, 35),
        at: [[0, () => {
          for (const j of jumpers) {
            j.landed = true; j.f.a.root.visible = true; j.f.pos.copy(j.to); j.f.pos.y = 0; j.f.a.home.copy(j.to); j.f.a.off.y = 0; j.f.a.body.rotation.set(0, 0, 0); j.f.a.setRunning(false);
            j.f.yaw = Math.atan2(h.pos.x - j.f.pos.x, h.pos.z - j.f.pos.z); j.f.a.yaw = j.f.yaw;
          }
        }]],
        tick: (_t, dt) => { stand(); h.a.update(dt); for (const j of jumpers) j.f.a.update(dt); } },
    ];
    const landed = () => {
      GRADE.memory = 0; dropPov();
      // act-114 skip-safety: even if player skipped shot 0/1/2, hero is at stopZ and wave-0 ambushers are landed & music is live
      h.pos.set(p0.x, 0, stopZ); h.a.home.copy(h.pos); h.a.root.position.copy(h.pos); h.a.yaw = Math.PI; motionOf(h.a).run = 0;
      spawnAmbushers();
      for (const j of jumpers) {
        j.landed = true; j.f.a.root.visible = true; j.f.pos.copy(j.to); j.f.pos.y = 0; j.f.a.home.copy(j.to); j.f.a.off.y = 0; j.f.a.body.rotation.set(0, 0, 0); j.f.a.setRunning(false);
        j.f.yaw = Math.atan2(h.pos.x - j.f.pos.x, h.pos.z - j.f.pos.z); j.f.a.yaw = j.f.yaw; j.f.a.update(0.016);
      }
      if (this.musicHold) { this.musicHold = null; void audio.playMusic(this.musicName(), 2.0); }
    };
    const afterIntro = async () => {
      if (this.phase !== 'intro' || this.hero !== h) return;
      for (const j of jumpers) { j.f.a.root.visible = true; j.f.pos.copy(j.to); j.f.a.home.copy(j.to); j.f.a.off.y = 0; j.f.a.body.rotation.set(0, 0, 0); j.f.a.setRunning(false); }
      const clashFoe = jumpers.find(j => j.f.kind === 'hj_blade')?.f ?? jumpers[1]?.f ?? jumpers[0]?.f ?? null;
      let ambT = 0, hiltPose = false, drawCoil = 0, coilSparked = false, rivalStepped = false, rivalStepT = -1;
      const rivalFrom = clashFoe ? clashFoe.pos.clone() : V3();
      const rivalTo = clashFoe ? clashFoe.pos.clone() : V3();
      let aimHeroYaw: number | null = null;
      // Shot 0: CRISP HARD CUT low over-hero-shoulder framing the roaring sentries ahead
      this.cutCam([h.pos.x + 2.8, 2.55, h.pos.z + 4.2], [h.pos.x, 1.05, h.pos.z - 2.6], 38, { drift: [-0.28, -0.05, -0.35], fovDrift: -1.2 });
      this.talkTick = (dt: number) => {
        ambT += dt;
        // Aggressive step-in by the front blade sentry during his taunt so he looms cleanly at clash range (~3.0m)
        if (clashFoe && rivalStepT >= 0 && rivalStepT < 1) {
          rivalStepT = Math.min(1, rivalStepT + dt / 0.45);
          const u = 1 - Math.pow(1 - rivalStepT, 2);
          clashFoe.pos.lerpVectors(rivalFrom, rivalTo, u);
          clashFoe.pos.y = 0;
          this.clamp(clashFoe.pos, clashFoe.d.r);
          clashFoe.a.home.copy(clashFoe.pos);
          clashFoe.a.root.position.copy(clashFoe.pos);
          clashFoe.yaw = Math.atan2(h.pos.x - clashFoe.pos.x, h.pos.z - clashFoe.pos.z);
          clashFoe.a.yaw = clashFoe.yaw;
          clashFoe.a.setRunning(rivalStepT < 0.92, 2.4, clashFoe.yaw);
        }
        if (aimHeroYaw !== null) {
          let dy = aimHeroYaw - h.a.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          h.a.yaw += dy * Math.min(1, dt * 10);
        }
      };
      await this.talk(PRO_AMBUSH, (i, l) => {
        if (i === 0 && jumpers[0]) jumpers[0].f.a.roar();
        if (i === 1 && clashFoe) {
          clashFoe.a.roar();
          if (!rivalStepped) {
            rivalStepped = true;
            rivalFrom.copy(clashFoe.pos);
            const toHero = h.pos.clone().sub(clashFoe.pos).setY(0);
            const dist = toHero.length();
            if (dist > 3.15) {
              rivalTo.copy(clashFoe.pos).addScaledVector(toHero.normalize(), Math.min(0.95, dist - 3.05));
              this.clamp(rivalTo, clashFoe.d.r);
              rivalStepT = 0;
            }
          }
          this.cutCam([h.pos.x - 3.0, 2.55, h.pos.z + 4.0], [clashFoe.pos.x, 1.05, clashFoe.pos.z], 37, { drift: [0.30, -0.04, -0.30], fovDrift: -1.2 });
        }
        // act-246: Sentry ferocious comeback reaction right before the draw-blade swipe (no bogus hurt stagger!)
        if (i > 1 && l.who === 'sentry2' && clashFoe) {
          clashFoe.a.roar();
          cue('whoosh', 0.42);
          shake(0.08);
          fxSmoke(clashFoe.pos.clone().setY(0.10), 0xdce6f4, 5, { r: 0.36, spd: 1.0, up: 0.4, s: 0.24, life: 0.48, alpha: 0.58 });
          this.cutCam([h.pos.x - 2.6, 2.42, h.pos.z + 3.6], [clashFoe.pos.x, 1.08, clashFoe.pos.z], 35, { drift: [0.22, -0.03, -0.24], fovDrift: -1.3 });
        }
        if (l.who === 'jiangjin' || l.action) {
          if (clashFoe) aimHeroYaw = Math.atan2(clashFoe.pos.x - h.pos.x, clashFoe.pos.z - h.pos.z);
          if (!hiltPose) {
            hiltPose = true;
            h.scriptPose = () => heroHandOnHiltPose(h.a, ambT, drawCoil);
            cue('parry', 0.25); cue('snowWind', 0.45);
            fxRing(h.pos.clone().setY(0.06), 0xeef4ff, 2.2, { life: 0.85, width: 0.08, bright: 1.4 } as never);
          }
          if (l.action && clashFoe) {
            const mx = (h.pos.x + clashFoe.pos.x) * 0.5, mz = (h.pos.z + clashFoe.pos.z) * 0.5;
            const c = this.pickClearCam([
              [mx - 2.9, 3.35, mz + 5.3],
              [mx + 0.6, 3.65, mz + 5.6],
              [mx + 3.6, 3.35, mz + 5.4],
            ], [h.pos, clashFoe.pos]);
            this.cutCam(c, [mx, 1.0, mz], 39, { drift: [c[0] < mx ? 0.24 : -0.24, -0.05, -0.28], fovDrift: -1.0 });
          } else if (l.action) {
            this.cutCam([h.pos.x + 4.4, 3.3, h.pos.z + 5.8], [h.pos.x, 1.0, h.pos.z - 0.6], 40, { drift: [-0.35, -0.08, -0.40], fovDrift: -1.0 });
          } else {
            this.cutCam([h.pos.x + 2.55, 2.28, h.pos.z - 2.8], [h.pos.x, 1.08, h.pos.z], 34, { drift: [-0.20, -0.04, 0.20], fovDrift: -1.4 });
          }
        }
      }, (opt) => {
        if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
        if (clashFoe) aimHeroYaw = Math.atan2(clashFoe.pos.x - h.pos.x, clashFoe.pos.z - h.pos.z);
        if (!hiltPose) {
          hiltPose = true;
          h.scriptPose = () => heroHandOnHiltPose(h.a, ambT, drawCoil);
        }
        fxRing(h.pos.clone().setY(0.06), 0xeef4ff, 2.3, { life: 0.78, width: 0.08, bright: 1.5 } as never);
        if (opt.id === 'amb_draw') {
          drawCoil = 0.88;
          fxSparks(h.pos.clone().setY(0.92), 0xffe8a4, 12, 3.2);
        } else {
          drawCoil = opt.id === 'amb_cold' ? 0.34 : 0.24;
          if (clashFoe) {
            // Tense snow crunch & weapon-ready brace (never fake a hit-stagger before a blade is drawn!)
            fxSmoke(clashFoe.pos.clone().setY(0.08), 0xdce6f4, 3, { r: 0.26, spd: 0.65, up: 0.25, s: 0.18, life: 0.38, alpha: 0.45 });
          }
          this.cutCam([h.pos.x + 2.55, 2.28, h.pos.z - 2.8], [h.pos.x, 1.08, h.pos.z], 34, { drift: [-0.20, -0.04, 0.20], fovDrift: -1.4 });
        }
      }, {
        onActionProgress: (frac) => {
          drawCoil = frac;
          if (!coilSparked && frac >= 0.45) {
            coilSparked = true;
            fxSparks(h.pos.clone().setY(0.88), 0xffe8a0, 8, 2.6);
            fxRing(h.pos.clone().setY(0.06), 0xffe4a0, 1.8, { life: 0.45, width: 0.07, bright: 1.4 } as never);
          } else if (frac < 0.15) {
            coilSparked = false;
          }
        },
      });
      this.talkTick = null; h.scriptPose = null;
      if (clashFoe) clashFoe.a.setRunning(false);
      if (this.hero !== h) { this.releaseCutCam(); return; }
      // Pressing 「拔刀迎敌」 (or choosing 「沉默拔刀」) immediately unleashes Liu Bai's real iai draw-slash!
      // The front blade sentry catches it crosswise with ringing steel sparks & gets knocked back across the snow (ZERO damage).
      if (!this.dialogue.wasSkipped && clashFoe) {
        await this.playOpeningDrawClash(h, clashFoe);
      } else {
        this.releaseCutCam();
      }
      if (this.hero !== h) return;
      for (const j of jumpers) {
        j.f.st = 'move';
        j.f.cd = j.f === clashFoe ? 0.85 : 0.6 + Math.random() * 0.8;
      }
      // (the ambushers ARE the first wave: the fight starts with them on the floor; cutting them down brings the second as usual)
      this.phase = 'fight'; this.wave = 0; this.hud.on = true;
      this.inp.latch(false);
    };
    if (!heardMode) { void this.cine([...walkIn, ...ambush], landed).then(afterIntro); onReady?.(); return; }
    // ---- 12-05 A1 开场「黑屏走路搭世界」 (heardOpening.ts): no scene yet — black, her on one block of ground, the camera low
    //  behind her; the player walks her up the lane and each step builds more of the village against the dark. Where she used
    //  to stop and listen: a beat of nothing, then a heartbeat a man — red figures hanging in the dark, left, right, ahead —
    //  then one great ring from her feet builds the whole village, the lamps come on, the moon arrives; then they come over
    this.hud.on = false; this.banner.hide(); GRADE.memory = 0;
    h.a.yaw = Math.PI; resetWalk(h.a); motionOf(h.a).run = 0;
    // what has a voice of its own: the shut gate at the head of the lane, knocking in the wind — what she walks toward (the
    // fires beyond the walls used to be heard too: scraps of ground far off to one side that read as a fault, not as a place)
    const lures: Lure[] = [];
    const ng = this.arena?.gates.find(g => g.along === 'x' && g.out[1] < 0);
    if (ng) lures.push({ x: ng.x, z: ng.z + 0.4, r: 3.0, every: 4.2, t: 1.4, sound: 'knock' });
    const rcx = (PLAY.x0 + PLAY.x1) / 2, rcz = (PLAY.z0 + PLAY.z1) / 2;
    // lamps for the last frame, so the eye travels near to far (4 yard braziers + only 2 added PointLights = 6 total active
    // warm lights, staying inside the mobile-high 6-light cap):
    // - 2 voxel hanging lanterns flanking the north gate sharing 1 warm PointLight at the gate archway;
    // - 3 voxel hanging lanterns with timber eaves-caps beyond the north wall sharing 1 warm PointLight washing the outer eaves.
    const extraGlows: Array<{ meshes: THREE.Mesh[]; at: THREE.Vector3 }> = [];
    if (ng) {
      const root = this.stage!.root, gx = ng.w / 2 + 0.82;
      const gL = lantern(ng.x - gx, 2.55, ng.z + 0.78, { arm: [0, -0.5], lightOff: [gx, 0.35, 0.55], lightI: 6.5, lightD: 12.5, lightDecay: 1.45 });
      const gR = lantern(ng.x + gx, 2.55, ng.z + 0.78, { arm: [0, -0.5], noLight: true });
      root.add(gL.g, gR.g);
      extraGlows.push({ meshes: [gR.body], at: V3(ng.x + gx, 2.55, ng.z + 0.78) });
      try {
        const ray = new THREE.Raycaster(), down = V3(0, -1, 0); ray.far = 60;
        const topAt = (x: number, z: number) => { ray.set(V3(x, 40, z), down); const hit = ray.intersectObject(root, true)[0]; return hit ? hit.point.y : 0; };
        const outerSpots: Array<[number, number, number, boolean]> = [
          [-5.6, 2.1, 4.45, false],   // left outer eave lantern (owns the 1 shared outer warm PointLight)
          [ 5.3, 2.9, 4.85, true],    // right outer eave lantern (staggered higher & deeper)
          [-9.2, 6.0, 5.35, true],    // far-left upper roofline lantern (emissive only, 4th depth layer)
        ];
        for (const [ox, d, ly, noL] of outerSpots) {
          const x = ng.x + ox, z = ng.z - d, y0 = topAt(x, z);
          const poleY = y0 > ly - 0.6 ? Math.max(0, ly - 1.4) : Math.min(y0, 0.6);
          const lan = lantern(x, ly, z + 0.55, noL
            ? { arm: [0, -0.55], pole: poleY, roof: true, scale: 1.2, noLight: true }
            : { arm: [0, -0.55], pole: poleY, roof: true, scale: 1.25, lightOff: [-ox, 0.7, -1.0], lightI: 10.5, lightD: 24, lightDecay: 1.2 });
          root.add(lan.g);
          if (noL) extraGlows.push({ meshes: [lan.body], at: V3(x, ly, z + 0.55) });
        }
      } catch (e) { console.warn('[heard] no lanterns beyond the wall', e); }
    }
    const ho = this.heard = new HeardOpening({ root: this.stage!.root, lights: scene, pos: () => h.pos, cx: rcx, cz: rcz, lures, moonRimZ: ng ? ng.z + 1.1 : -11.5, extraGlows });
    this.heardWalk = true; this.heardGoalZ = stopZ;
    shot('act', () => this.camPose(), { cut: true, speed: 8 });
    this.timeline.card({ text: '七年后 · 许都冬', at: 0.6, hold: 2.4 });   // (bottom right: she is in the lower middle of this frame)
    this.heardArrive = () => {
      this.heardWalk = false; this.heardArrive = null; dropPov(); GRADE.memory = 0;
      // (the ambushers and the shots are laid out round where she actually stopped)
      const w0 = this.heardPose(), from: CamKey = { pos: w0.base.toArray() as V, look: w0.look.toArray() as V, fov: w0.fov };
      p0.x = h.pos.x; stopZ = h.pos.z; this.proAt0 = { x: p0.x, z: stopZ };
      h.vel.set(0, 0, 0); this.inp.move.x = this.inp.move.y = 0; motionOf(h.a).run = 0;
      spawnAmbushers(true);
      // 0.9 s of nothing, then a heartbeat a man (the ring's order: left, right, ahead)
      ho.listen(jumpers.map(j => ({ x: j.from.x, z: j.from.z, yaw: Math.atan2(h.pos.x - j.from.x, h.pos.z - j.from.z) })), 0.9);
      // the listening frame: still low behind her, back just far enough that every one of them is inside the letterbox
      const back = (D: number): CamKey => ({ pos: [p0.x, 5.6 + 0.16 * (D - 10.4), stopZ + D] as V, look: [p0.x, 1.6 + 0.03 * (D - 10.4), stopZ - 6 - 0.45 * (D - 10.4)] as V, fov: 54 });
      const probe = camera.clone() as THREE.PerspectiveCamera; probe.fov = 54; probe.updateProjectionMatrix();
      let D = 20;
      for (let d = 10.4; d <= 20; d += 0.5) {
        const c = back(d); probe.position.set(c.pos[0], c.pos[1], c.pos[2]); probe.lookAt(c.look[0], c.look[1], c.look[2]); probe.updateMatrixWorld(true);
        if (jumpers.every(j => [0, 2.4].every(y => { const q = V3(j.from.x, y, j.from.z).project(probe); return Math.abs(q.x) < 0.8 && Math.abs(q.y) < 0.68; }))) { D = d; break; }
      }
      // the whole village, for when it stands there: lower & slightly closer so the north gatehouse and layered village roofs beyond
      // rise clearly into the upper half while all four yard braziers and Liu Bai frame cleanly below; then closes in as they vault
      const estab = (k: number): CamKey => ({ pos: [rcx, 6.35 - 0.65 * k, PLAY.z1 + 11.9 - 4.2 * k] as V, look: [rcx, 1.72 - 0.15 * k, rcz - 8.0] as V, fov: 47 });
      // she stands, comes round to face up the lane, and her head turns to each of them as he is heard
      let headYaw = 0;
      const hark = (_t: number, dt: number) => {
        stand(); let dy = Math.PI - h.a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        h.a.yaw += dy * Math.min(1, dt * 5); h.a.update(dt);
        const fi = ho.heardFig; headYaw += ((fi === 0 ? 0.55 : fi === 1 ? -0.55 : 0) - headYaw) * Math.min(1, dt * 6);
        const hd = h.a.bones.head; if (hd) hd.rotation.y += headYaw;
      };
      void this.cine([
        // she stops; the camera eases back a little; nothing sounds
        { dur: 0.8, ease: 'out', from, to: back(D), tick: hark },
        // one heartbeat, one man — left, right, ahead: red in the dark, where no wall has been heard yet
        { dur: 2.75, ease: 'inOut', from: back(D), to: back(D - 0.4), tick: hark },
        // the great ring from her feet; the camera lifts from behind her to where the whole village can be seen going up
        { dur: 2.85, ease: 'inOut', from: back(D - 0.4), to: estab(0), at: [[0, () => { ho.complete(h.pos.x, h.pos.z); cue('snowWind', 0.6); }]], tick: hark },
        // …and it stands there: the lamps lit, the moon on the snow
        { dur: 0.8, ease: 'out', from: estab(0), to: estab(0.1), at: [[0, () => ho.finish()]], tick: hark },
        // over the walls, where the red figures were — seen from the same place, closing in a little
        { ...ambush[0], from: estab(0.1), to: estab(1), at: [[0, () => ambushSound()]] },
        ambush[1],
      ], () => { ho.finish(); landed(); }).then(afterIntro);
    };
    onReady?.();
  }
  /** 12-05 the black walk's camera: low behind her (18° down, her whole back in the lower part of the frame), black ahead; it
   *  eases back, levels a little (to 14°) and widens as the heard world grows, until the walls either side are well inside the
   *  frame and stand up against the black */
  private heardPose() { const ho = this.heard!, f = ho.follow, k = ho.wide; return { base: V3(f.x, 4.5 + 1.1 * k, f.z + 7.0 + 3.4 * k), look: V3(f.x, 1.4 + 0.2 * k, f.z - 2.6 - 3.4 * k), fov: 42 + 12 * k }; }
  /** 12-05 the black walk, each frame: the player walks her (no faster than a walk; the bot and the debug story-skip walk her up
   *  the lane themselves); at the listening spot the ambush begins */
  private heardWalkFrame(dt: number) {
    const h = this.hero, ho = this.heard, m = this.inp.move;
    if (!h || !ho) { this.heardWalk = false; return; }
    void dt;
    if (this.botOn || this.storySkip) { m.x = 0; m.y = 1; }
    const len = Math.hypot(m.x, m.y), cap = HEARD_WALK_SPEED / TUNE.heroSpeed;
    if (len > cap) { m.x *= cap / len; m.y *= cap / len; }
    if (h.pos.z <= this.heardGoalZ + 0.05 || ho.walked > 24) this.heardArrive?.();
  }
  /** Pick the candidate camera position with the fewest tall solids (lantern posts, wells, pillars) crossing its sightlines to targets. */
  private pickClearCam(candidates: V[], targets: THREE.Vector3[]): V {
    let best = candidates[0], bestPenalty = 1e9;
    for (const c of candidates) {
      let penalty = 0;
      for (const s of this.solids.list) {
        if (!s.on || (s.maxY ?? 99) < 1.15) continue;
        const pad = s.r + 0.62;
        for (const tgt of targets) {
          const abx = tgt.x - c[0], abz = tgt.z - c[2];
          const len2 = abx * abx + abz * abz;
          if (len2 < 1e-4) continue;
          const u = Math.max(0.05, Math.min(0.95, ((s.x - c[0]) * abx + (s.z - c[2]) * abz) / len2));
          const px = c[0] + abx * u, pz = c[2] + abz * u;
          const d = Math.hypot(s.x - px, s.z - pz);
          if (d < pad) penalty += (pad - d) * 10 + (1 - u) * 4;
        }
      }
      if (penalty < bestPenalty) { bestPenalty = penalty; best = c; }
      if (penalty === 0) break;
    }
    return best;
  }
  /** Opening draw-clash beat: pressing 「拔刀迎敌」 / 「沉默拔刀」 immediately fires Liu Bai's explosive iai draw-slash (`rel`),
   *  caught steel-on-steel by the front enemy (`poseFoeBladeBlock`) with bright sparks, brief hitstop & snow-skid knockback —
   *  strictly zero HP damage — before smoothly handing off camera & control straight into live combat. */
  private playOpeningDrawClash(h: Hero, foe: Foe): Promise<void> {
    return new Promise<void>(resolve => {
      this.phase = 'talk';
      this.hud.on = false;
      h.scriptPose = null;
      const m = motionOf(h.a);
      m.run = 0; m.charge = 0;

      const heroStart = h.pos.clone().setY(0);
      const foeStart = foe.pos.clone().setY(0);
      const dir = foeStart.clone().sub(heroStart).setY(0);
      const d0 = dir.length();
      if (d0 > 1e-4) dir.divideScalar(d0); else dir.set(0, 0, -1);

      const heroYaw = Math.atan2(dir.x, dir.z);
      const foeYaw = Math.atan2(-dir.x, -dir.z);
      h.a.yaw = heroYaw;
      foe.yaw = foeYaw; foe.a.yaw = foeYaw;
      foe.a.setRunning(false);
      foe.a.act?.cancel(); foe.a.act = null;

      // Liu Bai lunges forward cleanly to sword-clash reach (1.26m short of foe)
      const stepDist = Math.max(0.35, Math.min(2.35, d0 - 1.26));
      const heroEnd = heroStart.clone().addScaledVector(dir, stepDist);
      this.clamp(heroEnd, h.r);

      const knockDist = 1.65;
      const foeEnd = foeStart.clone().addScaledVector(dir, knockDist);
      this.clamp(foeEnd, foe.d.r);
      const mx = (heroEnd.x + foeStart.x) * 0.5, mz = (heroEnd.z + foeStart.z) * 0.5;
      const clashCam = this.pickClearCam([
        [mx - 2.6, 3.25, mz + 4.85],
        [mx + 0.5, 3.55, mz + 5.15],
        [mx + 3.25, 3.25, mz + 4.95],
      ], [heroEnd, foeStart, foeEnd]);
      this.cutCam(clashCam, [mx, 1.0, mz], 37, { drift: [clashCam[0] < mx ? 0.18 : -0.18, -0.04, -0.22], fovDrift: -1.0 });

      // Fire Liu Bai's genuine explosive draw-slash (ninjaAct `rel` + automatic 3D voxel blade trail!)
      h.a.play(new Action('rel', 0.72, 0.22));
      cue('draw', 0.95);
      cue('swishHeavy', 0.72);
      fxAfterimage(heroStart.clone(), 1.85, 0xc8dcff, { life: 0.26, glow: 0.38 });
      fxSmoke(heroStart.clone().setY(0.10), 0xe8eef8, 6, { r: 0.45, spd: 1.15, up: 0.45, s: 0.34, life: 0.52, alpha: 0.64 });

      const CLASH_T = 0.175;
      const SKID_DUR = 0.44;
      const TOTAL_T = 0.92;
      let t = 0;
      let midGhost = false;
      let clashed = false;
      let camReleased = false;
      let flashT = 0;
      let skidPuffs = 0;
      let finished = false;

      const finish = () => {
        if (finished) return;
        finished = true;
        this.talkTick = null;
        h.scriptPose = null;
        GRADE.flash = 0;
        foe.a.off.set(0, 0, 0);
        foe.a.body.rotation.set(0, 0, 0);
        foe.a.home.copy(foe.pos);
        foe.a.root.position.copy(foe.pos);
        if (!camReleased) this.releaseCutCam(false, 8.5);
        resolve();
      };

      this.talkTick = (dt: number) => {
        if (this.hero !== h || this.phase !== 'talk') { finish(); return; }
        t += dt;

        // Smooth flash decay so zero white veil ever lingers into combat
        if (flashT > 0) {
          flashT = Math.max(0, flashT - dt);
          GRADE.flash = (flashT / 0.14) * 0.15;
        }

        // Phase 1: Explosive draw-lunge toward the front enemy
        if (!clashed) {
          const u = Math.max(0, Math.min(1, (t - 0.025) / Math.max(0.01, CLASH_T - 0.025)));
          const ease = 1 - Math.pow(1 - u, 3);
          h.pos.lerpVectors(heroStart, heroEnd, ease);
          h.pos.y = 0;
          this.clamp(h.pos, h.r);
          h.a.home.copy(h.pos);
          h.a.root.position.copy(h.pos);
          h.a.yaw = heroYaw;
          h.a.root.rotation.y = heroYaw;
          if (!midGhost && stepDist > 1.05 && u >= 0.48) {
            midGhost = true;
            fxAfterimage(h.pos.clone(), 1.85, 0xd8e8ff, { life: 0.22, glow: 0.34 });
          }
        }

        // Phase 2: Exact steel-on-steel blade block moment (接刀，不掉血!)
        if (!clashed && t >= CLASH_T) {
          clashed = true;
          h.pos.copy(heroEnd);
          h.pos.y = 0;
          this.clamp(h.pos, h.r);
          h.a.home.copy(h.pos);
          h.a.root.position.copy(h.pos);
          h.a.yaw = heroYaw;
          h.a.root.rotation.y = heroYaw;
          const clashPt = heroEnd.clone().lerp(foeStart, 0.56).setY(1.06);
          hitstop(0.11);
          shake(0.26);
          cue('parry', 1.0);
          cue('bladeRing', 0.94);
          fxSparks(clashPt, 0xfff4c4, 34, 6.8);
          fxSparks(clashPt, 0xffaa44, 16, 4.6);
          fxImpact(clashPt, 0xfff8dc, 0.82, { stop: false, shake: false });
          fxRing(clashPt.clone().setY(0.08), 0xffe4a0, 2.35, { life: 0.46, width: 0.09, bright: 1.55 } as never);
          // Crisp 3D voxel clash sparks radiating from crossed blades
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2 + 0.35;
            addBlock(clashPt.clone(), {
              size: 0.065 + (k % 2) * 0.03,
              col: k % 2 ? 0xfff6d0 : 0xffbe54,
              bright: 2.0,
              life: 0.26 + (k % 3) * 0.05,
              shrink: 0.5,
              drag: 2.0,
              grav: 4.2,
              v: V3(Math.cos(a) * 4.2, 1.5 + (k % 3) * 1.0, Math.sin(a) * 4.2),
            });
          }
          GRADE.flashCol.setRGB(1.0, 0.95, 0.82);
          GRADE.flash = 0.15;
          flashT = 0.14;
        }

        // Phase 3: Enemy cross-parry pose & snow-skid knockback (strictly zero HP damage!)
        let blockW = 0;
        let recoil = 0;
        if (t < CLASH_T) {
          blockW = Math.min(1, t / 0.105);
        } else {
          const su = Math.max(0, Math.min(1, (t - CLASH_T) / SKID_DUR));
          const skid = 1 - Math.pow(1 - su, 2.6);
          foe.pos.set(foeStart.x + dir.x * knockDist * skid, 0, foeStart.z + dir.z * knockDist * skid);
          this.clamp(foe.pos, foe.d.r);
          foe.a.home.copy(foe.pos);
          foe.a.root.position.copy(foe.pos);
          foe.yaw = foeYaw; foe.a.yaw = foeYaw;

          // Boot snow-skid clouds & thud during knockback
          const wantPuff = su >= 0.58 ? 3 : su >= 0.28 ? 2 : su >= 0.03 ? 1 : 0;
          if (wantPuff > skidPuffs) {
            skidPuffs = wantPuff;
            if (skidPuffs === 1) cue('land', 0.34);
            fxSmoke(foe.pos.clone().setY(0.10), 0xe8eef8, 5, { r: 0.38, spd: 0.95, up: 0.42, s: 0.32, life: 0.50, alpha: 0.64 });
            for (let b = 0; b < 3; b++) {
              addBlock(foe.pos.clone().setY(0.08), {
                size: 0.065, col: 0xe6eef8, bright: 1.0, life: 0.34, shrink: 0.5, drag: 3.0, grav: 5.5,
                v: V3(-dir.x * 1.6 + (b - 1) * 0.9, 1.3 + b * 0.35, -dir.z * 1.6 + (1 - b) * 0.7),
              });
            }
          }

          recoil = Math.pow(1 - su, 1.35);
          // Hold guard cleanly through the skid, then smoothly blend back into combat idle over the final 0.26s
          blockW = t < 0.58 ? 1 : Math.max(0, 1 - (t - 0.58) / 0.26);
        }

        poseFoeBladeBlock(foe.a, blockW, recoil, t);

        // Smoothly glide camera back into combat framing as the knockback settles
        if (!camReleased && t >= 0.56) {
          camReleased = true;
          this.releaseCutCam(false, 8.5);
        }

        if (t >= TOTAL_T) finish();
      };
    });
  }
  /** act-169: Re-stage a hero/boss cutscene pair onto guaranteed open interior floor (>= margin from all walls, solids & pits)
   *  so knockbacks, thrown weapons, kneeling, and prone collapses NEVER clip into courtyard walls or pillars. */
  private stageSafePair(heroPos: THREE.Vector3, bossPos: THREE.Vector3, gap: number, margin = 3.0, mode: 'inward' | 'ns' = 'inward') {
    const b = this.grid ? this.grid.sp.box : { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0, z1: PLAY.z1 };
    const cx = (b.x0 + b.x1) * 0.5, cz = (b.z0 + b.z1) * 0.5;
    const minX = Math.min(cx, b.x0 + margin), maxX = Math.max(cx, b.x1 - margin);
    const minZ = Math.min(cz, b.z0 + margin), maxZ = Math.max(cz, b.z1 - margin);
    const inBox = (x: number, z: number, m: number) => x >= b.x0 + m && x <= b.x1 - m && z >= b.z0 + m && z <= b.z1 - m;
    const freePt = (x: number, z: number, r: number, m: number) =>
      inBox(x, z, m) && this.solids.free(x, z, r, 0.3) && (!this.grid || this.grid.clear(x, z, r));
    const checkPair = (hx: number, hz: number, bx: number, bz: number): boolean => {
      if (!freePt(hx, hz, 1.05, margin) || !freePt(bx, bz, 1.05, margin)) return false;
      const dx = bx - hx, dz = bz - hz, l = Math.hypot(dx, dz) || 1;
      const fx = dx / l, fz = dz / l, rx = -fz, rz = fx;
      // Verify knockback/prone & thrown-blade footprint stays well inside walls and clear of solids
      if (mode === 'inward') {
        if (!freePt(hx - fx * 1.65, hz - fz * 1.65, 0.85, 1.45)) return false;
        if (!freePt(hx + fx * 0.95 + rx * 0.95, hz + fz * 0.95 + rz * 0.95, 0.55, 1.2)) return false;
      } else {
        if (!freePt(bx - fx * 1.45, bz - fz * 1.45, 0.75, 1.35)) return false;
      }
      return true;
    };

    const seedMx = Math.max(minX, Math.min(maxX, (heroPos.x + bossPos.x) * 0.5));
    const seedMz = Math.max(minZ, Math.min(maxZ, (heroPos.z + bossPos.z) * 0.5));
    const half = gap * 0.5;
    const tryCenter = (mx: number, mz: number): [number, number, number, number] | null => {
      if (mode === 'ns') {
        const hx = mx, hz = mz + half, bx = mx, bz = mz - half;
        return checkPair(hx, hz, bx, bz) ? [hx, hz, bx, bz] : null;
      }
      // Prefer existing hero->boss axis if clean, else canonical N-S facing inward, else cardinal rotations
      const ox = bossPos.x - heroPos.x, oz = bossPos.z - heroPos.z, ol = Math.hypot(ox, oz);
      const dirs: Array<[number, number]> = [[0, -1], [0, 1], [1, 0], [-1, 0]];
      if (ol > 0.2) dirs.unshift([ox / ol, oz / ol]);
      for (const [fx, fz] of dirs) {
        const hx = mx - fx * half, hz = mz - fz * half;
        const bx = mx + fx * half, bz = mz + fz * half;
        if (checkPair(hx, hz, bx, bz)) return [hx, hz, bx, bz];
      }
      return null;
    };

    let picked = tryCenter(seedMx, seedMz);
    if (!picked) {
      // Spiral from clamped midpoint toward room center (cx, cz), then outward from center
      const anchors: Array<[number, number]> = [
        [seedMx * 0.5 + cx * 0.5, seedMz * 0.5 + cz * 0.5],
        [cx, cz],
      ];
      for (const [ax, az] of anchors) {
        picked = tryCenter(ax, az);
        if (picked) break;
        for (const rad of [1.2, 2.4, 3.6, 5.0]) {
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            picked = tryCenter(ax + Math.cos(ang) * rad, az + Math.sin(ang) * rad);
            if (picked) break;
          }
          if (picked) break;
        }
        if (picked) break;
      }
    }
    if (picked) {
      heroPos.set(picked[0], 0, picked[1]);
      bossPos.set(picked[2], 0, picked[3]);
    } else {
      heroPos.set(cx, 0, cz + half);
      bossPos.set(cx, 0, cz - half);
    }
    this.clamp(heroPos, 0.65);
    this.clamp(bossPos, 0.75);
  }
  /** 12-05 T6: Cui Xuan's Giant Hand dropping Go stones into her Heard World before prologueFall's kneel & dialogue */
  private playGiantHand(boss: Foe | null): Promise<void> {
    if (!this.stage?.root || !this.hero) return Promise.resolve();
    this.banner.hide();
    this.giantHand?.dispose();
    this.giantHand = null;
    this.giantHandCam = null;
    return new Promise<void>(resolve => {
      const h = this.hero!;
      const gh = this.giantHand = new GiantHandSequence({
        root: this.stage!.root,
        lights: scene,
        blocks: this.blocks,
        heroPos: () => h.pos,
        heroDodge: () => h.dodgeWin || h.inv > 0,
        hurtHeroNonLethal: (dmg, from) => {
          const cap = Math.max(0, Math.min(dmg, h.hp - 1));
          if (cap > 0) this.hurtHero(cap, from);
          else { shake(0.2); cue('hitHeavy', 0.6); }
        },
        clamp: (p, r) => this.clamp(p, r),
        setBossVisible: (vis) => { if (boss) boss.a.root.visible = vis; },
      }, () => {
        if (this.giantHand === gh) { this.giantHand = null; this.giantHandCam = null; }
        resolve();
      });
    });
  }
  /** the fight she cannot win: the blow, his word, the snow; dawn and the man with the donkey; the kiln */
  private async prologueFall() {
    if (this.proFalling || this.prologue !== 4) return; this.proFalling = true;
    warmLines(PRO_FALL); warmLines(PRO_DAWN); warmLines(PRO_WAKE); warmVoiceFile('jiangjin/hurt_breath.mp3');
    this.cancelQte();
    this.foeWorld.dark?.(0);
    this.musicHold = 'bgm_fall'; void audio.playMusic('bgm_fall', 0.8);   // (act-37: struck down → the camera rises → the dawn)
    const boss = this.foes.find(f => isBoss(f) && f.st !== 'dead') ?? null;
    this.hero.a.root.visible = true; this.hero.a.body.visible = true;
    for (const f of this.foes) { dropTeles(f); f.attacking = false; f.lunge = null; }   // nothing left half-swung on the snow
    for (const a of this.arrows) a.kill(); this.arrows.length = 0; this.hitArcs.clear();
    if (giantHandOn()) {
      this.hero.inv = 0;
      await this.playGiantHand(boss);
    }
    this.hero.inv = 99;
    if (boss) {
      // act-169: Re-stage hero & Cui Xuan onto clear interior courtyard floor (>= 3.0m from walls) so disarm, sword stab & prone collapse never clip walls!
      const hSafe = this.hero.pos.clone().setY(0), bSafe = boss.pos.clone().setY(0);
      this.stageSafePair(hSafe, bSafe, 2.75, 3.0, 'inward');
      this.hero.pos.copy(hSafe); this.hero.vel.set(0, 0, 0);
      this.hero.a.home.copy(hSafe); this.hero.a.root.position.copy(hSafe);
      this.hero.a.yaw = Math.atan2(bSafe.x - hSafe.x, bSafe.z - hSafe.z);
      boss.mem.noHide = true;
      revealFoe(boss);
      boss.st = 'move'; boss.inv = 99; boss.vel.set(0, 0, 0);
      if (boss.a.bones.blade) boss.a.bones.blade.visible = true;
      if (boss.a.bones.fan) boss.a.bones.fan.visible = false;
      boss.pos.copy(bSafe);
      boss.a.home.copy(bSafe); boss.a.root.position.copy(bSafe);
      boss.yaw = Math.atan2(hSafe.x - bSafe.x, hSafe.z - bSafe.z);
      boss.a.yaw = boss.yaw;
    } else {
      this.hero.a.home.copy(this.hero.pos);
    }
    const kneelPose = () => this.proKneel.frame(this.hero.a);
    if (boss) {
      await this.cine(fallShots(this.proHost, boss));
      if (!this.proKneel.active) { this.proKneel.start(true); setHurtBreath(true); }   // (the shot skipped before the blow landed: she still goes down on her knee)
      // act-114 / act-157 / act-165: Crisp hard-cut cinema coverage for PRO_FALL
      this.cuiInspect.start(boss, this.hero.pos, (p, r) => this.clamp(p, r));
      this.hero.scriptPose = kneelPose;
      const cutFallCam = (mode: 'wide' | 'reach' | 'cui' | 'stand') => {
        const hp = this.hero.pos, bp = boss.pos;
        const mx = (hp.x + bp.x) * 0.5, mz = (hp.z + bp.z) * 0.5;
        let dx = bp.x - hp.x, dz = bp.z - hp.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        let nx = -dz, nz = dx; if (nz < 0) { nx = -nx; nz = -nz; }
        if (mode === 'reach') {
          this.cutCam([mx + nx * 4.35 - dx * 0.25, 2.38, mz + nz * 4.35 + 0.9], [mx, 0.82, mz], 36, { drift: [-nx * 0.30, -0.05, -nz * 0.30], fovDrift: -1.4 });
        } else if (mode === 'cui') {
          this.cutCam([bp.x - nx * 2.9 - dx * 1.4, 2.32, bp.z - nz * 2.9 - dz * 1.4], [bp.x, 0.98, bp.z], 35, { drift: [nx * 0.22, -0.04, nz * 0.22], fovDrift: -1.2 });
        } else if (mode === 'stand') {
          this.cutCam([hp.x - dx * 3.2 + nx * 2.4, 2.35, hp.z - dz * 3.2 + nz * 2.4], [bp.x, 1.15, bp.z], 36, { drift: [dx * 0.28, 0.06, dz * 0.28], fovDrift: -1.0 });
        } else {
          this.cutCam([mx + nx * 5.0, 2.95, mz + nz * 5.0 + 1.2], [mx, 0.78, mz], 37, { drift: [-nx * 0.32, -0.06, -nz * 0.32], fovDrift: -1.0 });
        }
      };
      cutFallCam('wide');
      await this.talk(PRO_FALL, (i, l) => {
        if (l.action) {
          this.proKneel.reachWant = 0;
          this.cuiInspect.setStage('approach');
          cutFallCam('wide');
        } else if (i === 1) {
          this.proKneel.reachWant = 1;
          this.cuiInspect.setStage('reach');
          cutFallCam('reach');
        } else if (i === 2) {
          this.proKneel.reachWant = 0;
          cutFallCam('cui');
        } else if (i >= 3) {
          this.proKneel.reachWant = 0;
          this.cuiInspect.setStage('stand');
          cutFallCam('stand');
        }
      }, undefined, {
        onActionProgress: (frac) => { this.proKneel.reachWant = frac; },
        onActionDone: () => {
          this.proKneel.reachWant = 1;
          this.cuiInspect.setStage('reach');
          cutFallCam('reach');
          const hp = this.hero.pos;
          const f = V3(Math.sin(this.hero.a.yaw), 0, Math.cos(this.hero.a.yaw)), r = V3(-f.z, 0, f.x);
          const hiltSpot = hp.clone().addScaledVector(f, 0.85).addScaledVector(r, 0.72).setY(0.18);
          fxSmoke(hiltSpot, 0xe8f0fa, 5, { r: 0.28, spd: 0.7, up: 0.35, s: 0.22, life: 0.55, alpha: 0.55 });
          fxSparks(hiltSpot.clone().add(V3(0, 0.16, 0)), 0xfff2cc, 6, 2.0);
          blood.drip(this.hero.a.chest());
        },
      });
      this.cuiInspect.stop();
      this.releaseCutCam();
      this.proKneel.reachWant = 0; this.hero.scriptPose = null;
      this.phase = 'cine'; await this.cine(snowShots(this.proHost, boss));
      setHurtBreath(false);
    } else this.proKneel.start();
    // dawn outside: the snow has stopped, the frozen dead lie in the ditch (11-19 剧情改版: thrown out of 崔府's back gate — the
    //  snowy village's own yard at dawn stands in for the ditch outside the walls, where 杜五 picks over the dead)
    const sp = this.proSpec0 ?? this.spec, at = this.proAt0 ? { ...this.proAt0 } : { x: this.hero.pos.x, z: this.hero.pos.z }, yaw = this.hero.a.yaw;
    await wipeTransit(async () => {
      for (const f of this.foes) f.a.dispose(); this.foes.length = 0;
      this.noArena = true; this.viewSpec = this.dawnView();
      this.forceSpec = null; await this.buildRoom(true); this.viewSpec = null; this.noArena = false;
      this.queuePro('yard');   // (11-19: the kiln builds behind the dawn)
      this.hero.pos.set(at.x, 0, at.z); this.hero.a.place(this.hero.pos, yaw); this.hero.a.root.visible = true; this.hero.a.body.visible = true;
      this.proKneel.dawn(); this.hero.scriptPose = kneelPose; this.hero.a.update(0.016); kneelPose();
    });
    const dead: Array<[EKind, number, number]> = [['hj_mob', at.x - 3.2, at.z + 2.6], ['hj_blade', at.x - 1.4, at.z + 3.6], ['hj_mob', at.x + 2.4, at.z - 1.8]];
    const who: { duwu: BattleActor | null; donkey: BattleActor | null } = { duwu: null, donkey: null };
    await this.cine(dawnShots(this.proHost, at, dead, who), () => snapDawn(this.proHost, at, who));
    // act-156 / act-157 / act-165: sync Du Wu's 3D acting & crisp hard-cut camera coverage with PRO_DAWN
    let dawnKneel = 0, dawnRecoil = 0, dawnRecoilWant = 0, dawnGrabT = -1, dawnRecoiled = false;
    const dwOrig = who.duwu ? who.duwu.home.clone() : null;
    this.cutCam([at.x + 4.4, 3.6, at.z + 5.2], [at.x - 0.3, 0.55, at.z + 0.3], 37, { drift: [-0.30, -0.06, -0.35], fovDrift: -1.0 });
    this.talkTick = (dt: number) => {
      const dw = who.duwu as (BattleActor & { kneel?: number }) | null;
      if (!dw) return;
      if (dawnGrabT >= 0) {
        dawnGrabT += dt;
        if (!dawnRecoiled && dawnGrabT >= 0.16) {
          dawnRecoiled = true;
          dawnRecoilWant = 1;
          cue('land', 0.44); shake(0.16);
          fxSmoke(dw.home.clone().setY(0.14), 0xe8eef8, 6, { r: 0.45, spd: 1.0, up: 0.45, s: 0.3, life: 0.55, alpha: 0.65 });
          this.cutCam([at.x - 3.6, 2.65, at.z + 4.2], [at.x, 0.65, at.z + 0.2], 36, { drift: [0.24, -0.05, -0.28], fovDrift: -1.0 });
        }
      }
      dawnRecoil += (dawnRecoilWant - dawnRecoil) * Math.min(1, dt * 11);
      dw.kneel = dawnRecoilWant > 0 ? 0 : dawnKneel;
      if (dwOrig && dawnRecoil > 0.01) {
        const back = V3(dwOrig.x - at.x, 0, dwOrig.z - at.z);
        if (back.lengthSq() > 1e-4) back.normalize(); else back.set(-1, 0, 0);
        dw.home.copy(dwOrig).addScaledVector(back, 0.58 * dawnRecoil);
        dw.root.position.copy(dw.home);
      }
      dw.update(dt);
      if (dawnRecoil > 0.01) duwuRecoilPose(dw, dawnRecoil);
      who.donkey?.update(dt);
    };
    await this.talk(PRO_DAWN, (i, l) => {
      if (i === 1) {
        dawnKneel = 0.78;
        this.cutCam([at.x + 3.0, 2.38, at.z + 3.4], [at.x + 0.2, 0.45, at.z + 0.25], 34, { drift: [-0.22, -0.04, -0.25], fovDrift: -1.2 });
      }
      if (l.action) {
        dawnKneel = 0.92;
        this.proKneel.reachWant = 0;
        this.cutCam([at.x + 2.45, 2.22, at.z + 2.75], [at.x + 0.15, 0.35, at.z + 0.2], 32, { drift: [-0.16, -0.03, -0.18], fovDrift: -1.2 });
      }
      if (/活、活的/.test(l.text)) {
        this.proKneel.reachWant = 0;
        if (!dawnRecoiled) {
          dawnRecoiled = true;
          dawnRecoilWant = 1;
          cue('land', 0.35); shake(0.14);
          if (who.duwu) fxSmoke(who.duwu.home.clone().setY(0.15), 0xe8eef8, 5, { r: 0.45, spd: 0.9, up: 0.4, s: 0.3, life: 0.5, alpha: 0.6 });
          this.cutCam([at.x - 3.6, 2.65, at.z + 4.2], [at.x, 0.65, at.z + 0.2], 36, { drift: [0.24, -0.05, -0.28], fovDrift: -1.0 });
        }
      }
    }, undefined, {
      onActionProgress: (frac) => { this.proKneel.reachWant = frac * 0.85; },
      onActionDone: () => {
        this.proKneel.reachWant = 1;
        dawnGrabT = 0;
        fxRing(V3(at.x, 0.22, at.z), 0xdceeff, 1.35, { life: 0.48, width: 0.08, bright: 1.5 } as never);
        fxSmoke(V3(at.x, 0.18, at.z), 0xeef4ff, 5, { r: 0.32, spd: 0.8, up: 0.45, s: 0.24, life: 0.45, alpha: 0.6 });
      },
    });
    this.talkTick = null; this.hero.scriptPose = null; this.releaseCutCam();
    await this.cine(loadShots(this.proHost, who));
    this.proKneel.stop();
    for (const a of this.proPeople) a.dispose(); this.proPeople = [];
    // Checkpoint: survived Cui Xuan & carried to the kiln -> if the player quits now, Continue resumes cleanly at kiln wake-up
    profile().proStage = 'wake'; saveProfile();
    await this.playKilnWake();
  }
  /** act-127 checkpoint resume: jump straight back to Cui Xuan's forecourt duel (skipping earlier prologue rooms) */
  private async resumePrologueBoss(onReady?: () => void) {
    this.prologue = 4; this.proFalling = false; this.proFightT = 0; this.proUltDone = false; this.proSecondWind = false; this.forceMap = null; this.forceShape = null; this.tut.stop();
    this.intent = 0; this.intentVal = 0; this.hud.intent = 0; this.perks = newPerks(); this.room = 3; this.kills = 0; this.recent = []; this.visited = []; this.coins = 0;
    this.mods = runMods(profile()); this.defy = 0; this.eliteKills = 0; this.bossKilled = false; this.wine = false;
    TUNE.heroHp = 100 + this.mods.hpBonus; TUNE.dartCharges = 3 + this.mods.dartBonus;
    TUNE.enemyHp = 0.85; TUNE.enemyDmg = 0.72; TUNE.aggression = 0.78 / this.mods.windupMul; TUNE.atkCalm = 1.65; TUNE.maxAttackers = 1;
    this.baseFoe.aggression = TUNE.aggression;
    this.plan = PRO_BOSS; this.locale = PRO_BOSS.locale; this.forceSpec = { ...PRO_BOSS_SPEC };
    const loading = this.buildRoom(true); if (loading) await loading;
    onReady?.();
    this.queuePro('dawn');
  }
  /** act-127 shared kiln wake-up sequence (used both at the end of prologueFall and when resuming from the 'wake' checkpoint) */
  private async playKilnWake(onReady?: () => void) {
    this.prologue = 0; this.proFalling = false; this.forceSpec = null;
    let wakeK: (k: number) => void = () => {};
    let bloomWas = GRADE.bloomThreshold;
    let duwuSaved: { x: number; z: number; yaw: number } | null = null;
    // (act-40 / act-126 / act-142: anchor ALL wake camera beats strictly to HIDEOUT.spawn [孙媪's straw mat in the expanded hideout]
    //  so the camera never drifts back to the old pre-expansion (5.9, -6.2) courtyard coords, and hide HUD/banner during the establishing beat)
    const wakeMat = HIDEOUT.spawn;
    const [mx, mz] = wakeMat;
    let wakeJolt = 0, wakeTurn = 0, wakeTurnWant = 0;
    const cutWakeCam = (stage: 'est' | 'hero' | 'banter' | 'avert' | 'rise') => {
      if (stage === 'est') {
        this.cutCam([mx - 4.0, 3.95, mz + 4.7], [mx + 0.25, 0.72, mz - 0.15], 40, { drift: [0.32, -0.10, -0.36], fovDrift: -1.2, raw: true });
      } else if (stage === 'hero') {
        this.cutCam([mx - 2.65, 2.55, mz + 3.45], [mx + 0.05, 0.72, mz - 0.05], 35, { drift: [0.22, -0.04, -0.22], fovDrift: -1.4, raw: true });
      } else if (stage === 'banter') {
        // Reverse 3/4 framing Du Wu & Sun Ao beside the straw mat
        this.cutCam([mx - 3.45, 2.85, mz + 3.75], [mx + 0.45, 0.95, mz - 0.25], 37, { drift: [0.26, -0.05, -0.24], fovDrift: -1.0, raw: true });
      } else if (stage === 'avert') {
        // Tight close-medium cut on Liu Bai averting her face toward the cold kiln wall
        this.cutCam([mx - 2.15, 2.25, mz + 2.95], [mx + 0.05, 0.68, mz - 0.10], 33, { drift: [0.16, -0.03, -0.18], fovDrift: -1.4, raw: true });
      } else {
        // Rising two-shot as Liu Bai pushes herself up off the straw mat
        this.cutCam([mx - 2.45, 3.35, mz + 4.35], [mx + 0.35, 1.05, mz + 0.15], 38, { drift: [0.24, 0.08, -0.26], fovDrift: -1.0, raw: true });
      }
    };
    const setupWake = async () => {
      await this.enterYard({ time: 'dusk', weather: 'clear' }); this.noTalk = true; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels(); this.musicHold = 'bgm_kiln'; void audio.playMusic('bgm_kiln', 1.2);
      const h = this.hero; h.pos.set(wakeMat[0], 0, wakeMat[1]); h.a.place(h.pos, 0); h.a.root.visible = true; h.a.body.visible = true; let gk = 0; h.scriptPose = () => getUpPose(h.a, gk, wakeJolt, wakeTurn);
      if (h.a.bones.hat) h.a.bones.hat.visible = false;
      // Bring Du Wu beside Sun Ao's straw mat in the expanded hideout (clear of mat & stove) so he is cleanly in frame during PRO_WAKE
      const dw = this.npcs.find(n => n.id === 'duwu');
      if (dw) {
        duwuSaved = { x: dw.x, z: dw.z, yaw: dw.yaw };
        dw.x = wakeMat[0] - 1.25; dw.z = wakeMat[1] - 0.15; dw.yaw = Math.atan2(wakeMat[0] - dw.x, wakeMat[1] - dw.z);
        dw.a.place(V3(dw.x, 0, dw.z), dw.yaw); dw.a.yaw = dw.yaw; dw.sh.position.set(dw.x, 0.025, dw.z);
      }
      cutWakeCam('est');
      bloomWas = GRADE.bloomThreshold; GRADE.bloomThreshold = Math.max(bloomWas, 1.6);
      wakeK = (k: number) => { gk = k; };
    };
    if (onReady) { await setupWake(); onReady(); }
    else { await wipeTransit(setupWake); }
    // Crisp 3D wake-up acting tick (act-246: polite offering lean instead of bunny-hop; deflated pull-back on refusal!)
    let duwuLean = 0, duwuLeanWant = 0;
    this.talkTick = (dt: number) => {
      if (wakeJolt > 0) wakeJolt = Math.max(0, wakeJolt - dt * 1.35);
      wakeTurn += (wakeTurnWant - wakeTurn) * Math.min(1, dt * 6);
      duwuLean += (duwuLeanWant - duwuLean) * Math.min(1, dt * 6.5);
      const dw = this.npcs.find(n => n.id === 'duwu');
      if (dw && Math.abs(duwuLean) > 0.01) {
        if (dw.a.bones.spine) dw.a.bones.spine.rotation.x += 0.24 * duwuLean;
        if (dw.a.bones.armR) dw.a.bones.armR.rotation.x -= 0.35 * Math.max(0, duwuLean);
      }
    };
    await new Promise(r => after(0.65, () => r(null)));
    seeOnce('wake1'); let up = false, talked = false;
    const giveBlade = () => { const w = this.hero.a.bones.weapon; if (w) w.visible = true; };
    const getUp = (startK = 0) => { if (up) return; up = true; cutWakeCam('rise'); const h = this.hero; let k = Math.max(0, Math.min(0.95, startK)); const step = () => { k = Math.min(1, k + 1 / (30 * 2.05)); wakeK(k);
      if (k < 1) { after(1 / 30, step); return; }
      h.pos.x += Math.sin(h.a.yaw) * GETUP_STEP; h.pos.z += Math.cos(h.a.yaw) * GETUP_STEP; h.a.root.position.copy(h.pos); h.a.body.position.set(0, 0, 0); h.a.body.rotation.set(0, 0, 0); h.scriptPose = null; if (talked) giveBlade(); };
      step(); };
    await this.talk(PRO_WAKE, (i, l) => {
      if (i === 0) { wakeJolt = 1; cue('whoosh', 0.35); cutWakeCam('hero'); }
      else if (l.who === 'duwu' || l.who === 'sunao') {
        if (up) duwuLeanWant = 0;
        cutWakeCam('banter');
      } else if (l.action) {
        wakeTurnWant = 0; duwuLeanWant = 0;
        cutWakeCam('rise');
      } else if (/不喝外人/.test(l.text)) {
        wakeTurnWant = 1; cutWakeCam('avert');
      } else if (l.who === 'jiangjin' && up) {
        cutWakeCam('rise');
      } else if (l.who === 'jiangjin') {
        wakeTurnWant = 0;
        cutWakeCam('hero');
      }
    }, (opt) => {
      if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
      if (opt.id === 'wake_refuse') {
        wakeTurnWant = 1; duwuLeanWant = -0.35; cutWakeCam('avert');
      } else if (opt.id === 'wake_drink') {
        const p = profile(); p.bonds = p.bonds ?? {}; p.bonds.duwu = (p.bonds.duwu ?? 0) + 1; saveProfile();
        duwuLeanWant = 1;
        cutWakeCam('banter');
        const steamAt = V3(mx - 0.55, 0.72, mz - 0.05);
        fxSmoke(steamAt, 0xf8eed8, 6, { r: 0.25, spd: 0.35, up: 0.75, s: 0.20, life: 0.85, alpha: 0.55 });
        fxGlow(steamAt, 0xffbe64, 1.4, 0.55, 2.6);
      } else if (opt.id === 'wake_who') {
        cutWakeCam('banter');
      } else if (opt.id === 'wake_go') {
        cutWakeCam('rise');
      }
    }, {
      onActionProgress: (frac) => { if (!up) wakeK(frac * 0.42); },
      onActionDone: () => {
        wakeTurnWant = 0;
        getUp(0.42);
        fxSmoke(V3(mx, 0.14, mz + 0.12), 0xd8c8a8, 5, { r: 0.38, spd: 0.65, up: 0.35, s: 0.22, life: 0.55, alpha: 0.48 });
        blood.drip(this.hero.a.chest());
      },
    });
    this.talkTick = null;
    getUp(); this.musicHold = null; this.music();
    // Checkpoint: prologue complete -> future Continue always enters the hideout directly
    profile().proStage = 'done';
    // act-218: Starter herb gift from Sun Ao so Visit 1 lets the player unlock their first 悟性心法 (meta loop closure before Run 1!)
    if (seeOnce('wake_starter_herb')) {
      profile().herb += 16;
      this.hud.herb = profile().herb;
      this.feed.push('heal', () => '孙婆婆赠药引 +16', 0);
    }
    saveProfile();
    // Restore Du Wu cleanly back to his cook-pot station after PRO_WAKE
    const dwOrig = duwuSaved as { x: number; z: number; yaw: number } | null;
    if (dwOrig) {
      const dw = this.npcs.find(n => n.id === 'duwu');
      if (dw) { dw.x = dwOrig.x; dw.z = dwOrig.z; dw.yaw = dwOrig.yaw; dw.a.place(V3(dw.x, 0, dw.z), dw.yaw); dw.a.yaw = dw.yaw; dw.sh.position.set(dw.x, 0.025, dw.z); }
    }
    talked = true; this.noTalk = false; if (!this.hero.scriptPose) giveBlade();
    this.releaseCutCam(); GRADE.bloomThreshold = bloomWas;   // (the battle camera eases back in)
    // Immediate guiding wind toward Du Wu as control returns (pure environmental guidance, no mobile banner spam)
    this.yardGustT = 0.55;
  }
  /** the run's haul goes home (meta.ts bank: currencies, runs / wins / deaths), saved */
  private lastWon = false;
  private bankRun(won: boolean) {
    clearRunSave(); this.runEntrySave = null;
    this.lastWon = won;
    const p = profile();
    const premium = isPremiumEdition();
    const usedThirst = premium && thirstWeapon(p, this.dbgAllWeapons) === this.currentWeaponId(p);
    const list = regionsFor(this.route);
    const isFinalChapter = this.region >= list.length - 1;
    const finalWin = won && (this.runMode === 'gauntlet' || isFinalChapter);
    if (finalWin && !this.usedRevive) { p.soloWins = (p.soloWins ?? 0) + 1; }
    if (!won && p.godMode) { p.godModeDeaths = (p.godModeDeaths ?? 0) + 1; }
    // feat/chapter-crossroads: single-chapter roomsWorth counts only this chapter's cleared rooms with escalating chapter multipliers
    const rooms = roomsWorth(this.region, this.room, won, this.route, this.runMode) + Math.max(0, this.bosses - 1) * 2;
    recordStageProgress(p, this.region, won ? roomsIn(this.region, this.route) : this.room, this.route);
    if (this.route === 'north') {
      p.northRuns = (p.northRuns ?? 0) + 1;
      if (finalWin) p.northWins = (p.northWins ?? 0) + 1;
    }
    const baseReward = bank(p, { rooms, elites: this.eliteKills, boss: this.bossKilled, won, kills: this.kills, finalWin }, { premium, thirst: usedThirst });
    if (won && this.firstChapterClearBonus) {
      p.iron += this.firstChapterClearBonus.iron;
      p.herb += this.firstChapterClearBonus.herb;
      baseReward.iron += this.firstChapterClearBonus.iron;
      baseReward.herb += this.firstChapterClearBonus.herb;
    }
    this.banked = baseReward;
    clearRunAdBuffs(p);
    saveProfile();
    void flushCloudSave();
    this.syncCollectorVisuals();
  }
  /** Current active weapon id, honoring F2P B1 借刃一试 single-run rental (disabled on Steam buy-to-play) */
  private currentWeaponId(p = profile()): WeaponId {
    if (!isPremiumEdition()) {
      const rent = p.ads?.rentWeapon as WeaponId | null | undefined;
      if (rent && rent in WEAPONS) return rent;
    }
    return equippedWeapon(p, this.dbgAllWeapons);
  }
  /** Unified rewarded-ad runner: watches ad, records D1 长明灯 oil, auto-unlocks milestones & syncs visuals */
  private async watchAd(placement: AdPlacement, title: string, rewardText: string, directItemId?: string): Promise<boolean> {
    const res = await showRewardedAd({ placement, title, rewardText });
    if (!res.watched) return false;
    const p = profile();
    const { total, newlyUnlocked } = recordAdWatched(p, directItemId);
    saveProfile();
    this.syncCollectorVisuals();
    if (newlyUnlocked.length > 0) {
      const names = newlyUnlocked.map(x => x.name).join('、');
      after(0.45, () => {
        cue('reveal', 0.9);
        this.banner.show(msg`长明灯添油 · 已燃 ${total} 盏`, msg`永久解锁：${names}`, 2.6, '#ffe278');
      });
    }
    return true;
  }
  /** Called by cloudSave boot/resume hydration so late mobile cloud pulls immediately re-sync equipped outfit & visuals. */
  refreshFromCloud() {
    this.syncCollectorVisuals();
  }
  /** Sync all A1/A2/A3 collector visuals (outfit, blade FX skin, UI skin, Cinema Ink filter) from profile */
  private syncCollectorVisuals() {
    const p = profile(), allFree = this.dbgAllWeapons;
    const wantSkin = activeUiSkin(p, allFree);
    if (SKIN.id !== wantSkin) {
      setSkin(wantSkin);
      this.hud?.reskin();
      if (this.banner) { this.banner.dispose(); this.banner = new SkinBanner(this.L, wantSkin, () => this.hud.bossOn); }
    }
    slashArc.setSkin(activeBladeFx(p, allFree));
    GRADE.cinemaInk = p.inkFilter && isCollectorUnlocked(p, 'filter_ink', allFree) ? 1 : 0;
    const wantOutfit = activeOutfitId(p, allFree);
    if (this.wearing && this.wearing.id !== wantOutfit) {
      const def = HEROES.find(d => d.id === wantOutfit);
      if (def) this.wear(def);
    }
  }
  /** 11-18 / feat/chapter-crossroads: the foes' strength for region ri from the run's starting TUNE (gentle ramp on Ch1 opening rooms 0–1) */
  private scaleFoes(ri: number) {
    const k = regionScale(ri, this.runMode), b = this.baseFoe;
    TUNE.enemyHp = b.hp * k.hp; TUNE.enemyDmg = b.dmg * k.dmg; TUNE.aggression = b.aggression * k.quick; TUNE.atkCalm = Math.max(0.28, b.calm + k.calm); TUNE.maxAttackers = Math.max(b.attackers, k.attackers);
    if (!this.prologue && ri === 0 && this.runMode === 'chapter') {
      if (this.room <= 0) {
        TUNE.maxAttackers = 1;
        TUNE.atkCalm = Math.max(1.55, TUNE.atkCalm + 0.25);
        TUNE.aggression *= 0.88;
      } else if (this.room === 1) {
        TUNE.atkCalm = Math.max(1.38, TUNE.atkCalm + 0.08);
        TUNE.aggression *= 0.94;
      }
    }
  }
  /** back home: the TUNE values the run started with (the tune panel's own numbers again) */
  private unscaleFoes() { const b = this.baseFoe; if (!this.region) return; TUNE.enemyHp = b.hp; TUNE.enemyDmg = b.dmg; TUNE.atkCalm = b.calm; TUNE.maxAttackers = b.attackers; this.region = 0; }
  /** the hideout's people stand at their places (HIDEOUT anchors when the hideout scene is up; the yard's spots meanwhile) */
  private addSingleNpc(id: keyof typeof HIDEOUT_PEOPLE) {
    if (!this.stage || this.npcs.some(n => n.id === id)) return null;
    const sp = HIDEOUT.people[id];
    const a = new BattleActor(HIDEOUT_PEOPLE[id]); a.place(V3(sp.x, 0, sp.z), sp.yaw); a.yaw = sp.yaw; trimShadows(a.root, 4);
    const sh = contactShadow(); sh.scale.setScalar(id === 'fengtiebi' ? 0.55 : 0.42); sh.position.set(sp.x, 0.025, sp.z); this.stage.root.add(sh);
    const entry = { id, x: sp.x, z: sp.z, yaw: sp.yaw, a, sh };
    this.npcs.push(entry);
    return entry;
  }
  private syncHideoutNpcs() {
    if (!this.stage || this.phase !== 'yard') return;
    const want = new Set<string>(hideoutProgress(profile(), this.dbgAllWeapons).visibleNpcs);
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (!want.has(n.id)) {
        n.a.dispose(); n.sh.parent?.remove(n.sh);
        const mk = this.marks.get(n.id);
        if (mk) { mk.g.parent?.remove(mk.g); mk.ring.parent?.remove(mk.ring); this.marks.delete(n.id); }
        this.L.text.hide('act.beacon.' + n.id);
        this.npcs.splice(i, 1);
      }
    }
    for (const id of want) this.addSingleNpc(id as keyof typeof HIDEOUT_PEOPLE);
  }
  private *placeNpcs(spots: Array<{ id: keyof typeof HIDEOUT_PEOPLE; x: number; z: number; yaw: number }>) {
    this.clearNpcs();
    for (const sp of spots) {
      yield;
      const a = new BattleActor(HIDEOUT_PEOPLE[sp.id]); a.place(V3(sp.x, 0, sp.z), sp.yaw); a.yaw = sp.yaw; trimShadows(a.root, 4);
      const sh = contactShadow(); sh.scale.setScalar(sp.id === 'fengtiebi' ? 0.55 : 0.42); sh.position.set(sp.x, 0.025, sp.z); this.stage!.root.add(sh);
      this.npcs.push({ id: sp.id, x: sp.x, z: sp.z, yaw: sp.yaw, a, sh });
    }
  }
  private hideWorldPlates() {
    this.worldPlates?.hidePrefix('');
    this.L.text.hide('act.station.hint');
  }
  private hideHideoutLabels() {
    this.L.text.hide('act.npc');
    this.L.text.hide('act.yard.guide');
    this.L.text.hide('act.yard.exit');
    this.L.text.hide('act.station.hint');
    this.worldPlates?.hidePrefix('ho.');
    for (const id of ['fengtiebi', 'sunao', 'duwu', 'luzhao', 'huanyue', 'weaponRack', 'keepsakeBox', 'lantern', 'trialStele']) this.L.text.hide('act.beacon.' + id);
    for (const zid of HIDEOUT_ZONE_ORDER) this.L.text.hide('act.beacon.zone_' + zid);
    for (let i = 0; i < HIDEOUT.gardenPlots.length; i++) this.L.text.hide('act.beacon.garden_' + i);
    for (const m of this.marks.values()) {
      m.exc.visible = false; m.bub.visible = false;
      (m.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    for (const zm of this.zoneMonuments.values()) {
      zm.exc.visible = false;
      (zm.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    if (this.steleExclaim) this.steleExclaim.visible = false;
    if (this.duwuMemorialExclaim) this.duwuMemorialExclaim.visible = false;
    for (const ge of this.gardenExclaims) if (ge) ge.visible = false;
  }
  private weaponRackMesh: THREE.Group | null = null;
  private keepsakeBoxMesh: THREE.Group | null = null;
  private duwuMemorialMesh: THREE.Group | null = null;
  private duwuMemorialExclaim: THREE.Group | null = null;
  private roadActors: BattleActor[] = [];
  private roadShadows: THREE.Mesh[] = [];
  private roadExtras: THREE.Object3D[] = [];
  private roadStill = new Set<BattleActor>();
  private roadDuwu: {
    ri: 0 | 1; rKey: string; actor: BattleActor; pos: THREE.Vector3;
    talked: boolean; talking: boolean; exclaim: THREE.Group | null;
  } | null = null;
  private clearRoadActors() {
    for (const a of this.roadActors) a.dispose();
    this.roadActors.length = 0;
    this.roadStill.clear();
    for (const sh of this.roadShadows) sh.parent?.remove(sh);
    this.roadShadows.length = 0;
    for (const ex of this.roadExtras) ex.parent?.remove(ex);
    this.roadExtras.length = 0;
    if (this.roadDuwu?.exclaim) this.roadDuwu.exclaim.parent?.remove(this.roadDuwu.exclaim);
    this.roadDuwu = null;
    this.roadDuwuNear = false;
  }
  private gardenMeshes: THREE.Group[] = [];
  private gardenExclaims: Array<THREE.Group | null> = [];
  private zoneMonuments = new Map<HideoutZoneId, { mesh: THREE.Group; exc: THREE.Group; ring: THREE.Mesh }>();
  private springAnims: Array<{ obj: THREE.Object3D; t: number; dur: number; delay: number; onPop?: () => void; popped: boolean }> = [];
  private gardenRefreshT = 0;
  private generalEvent: GeneralEventRunner | null = null;
  private genBlessings = new Set<GeneralBlessingId>();
  private dbgAllWeapons = false;
  private ksShield = 0;
  private ksRevenge = false;
  private intentBonusAcc = 0;
  private queueSpringPop(obj: THREE.Object3D | null | undefined, delay: number, dur = 0.44, onPop?: () => void) {
    if (!obj) return;
    obj.visible = false;
    obj.scale.set(0.01, 0.01, 0.01);
    this.springAnims.push({ obj, t: 0, dur, delay, onPop, popped: false });
  }
  private tickSpringAnims(dt: number) {
    for (let i = this.springAnims.length - 1; i >= 0; i--) {
      const a = this.springAnims[i];
      a.t += dt;
      if (a.t < a.delay) continue;
      if (!a.popped) {
        a.popped = true;
        a.obj.visible = true;
        a.onPop?.();
      }
      const k = Math.min(1, (a.t - a.delay) / a.dur);
      const sy = k < 0.68 ? (k / 0.68) * 1.15 : 1.15 - ((k - 0.68) / 0.32) * 0.15;
      const sxz = 0.25 + 0.75 * Math.min(1, k * 1.35);
      if (k >= 1) {
        a.obj.scale.set(1, 1, 1);
        this.springAnims.splice(i, 1);
      } else {
        a.obj.scale.set(sxz, Math.max(0.04, sy), sxz);
      }
    }
  }
  private burstBuildBlocks(x: number, z: number, cols: number[], count = 14) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 1.6 + Math.random() * 2.8;
      addBlock(V3(x + (Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.5, z + (Math.random() - 0.5) * 0.6), {
        v: V3(Math.cos(a) * spd, 2.8 + Math.random() * 2.8, Math.sin(a) * spd),
        size: 0.1 + Math.random() * 0.09,
        col: cols[i % cols.length],
        life: 0.55 + Math.random() * 0.35,
        grav: 14,
        floor: 0.05,
        debris: true,
        spin: 5,
      });
    }
  }
  private clearZoneMonuments() {
    for (const zm of this.zoneMonuments.values()) {
      zm.mesh.parent?.remove(zm.mesh);
      zm.exc.parent?.remove(zm.exc);
      zm.ring.parent?.remove(zm.ring);
    }
    this.zoneMonuments.clear();
  }
  private syncHideoutSolids(prog = hideoutProgress(profile(), this.dbgAllWeapons)) {
    this.solids.clear();
    for (const so of hideoutSolids({ rackBuilt: prog.rackBuilt, forgeBuilt: prog.forgeBuilt, gardenBuilt: prog.gardenBuilt })) {
      this.solids.add({ kind: 'prop', ...so });
    }
    const p = profile(), allOpen = this.dbgAllWeapons;
    const lockedIds = new Set<string>();
    this.trailUnlocked.clear();
    for (const t of HIDEOUT_TRAILS) {
      const st: ChapterState = t.mode === 'gauntlet'
        ? (isGauntletUnlocked(p, t.route, allOpen) ? 'active' : 'locked')
        : chapterState(p, t.route, t.region, allOpen);
      if (st === 'locked') lockedIds.add(t.id);
      else this.trailUnlocked.add(t.id);
    }
    for (const so of hideoutTrailLockSolids(lockedIds)) {
      this.solids.add({ kind: 'prop', ...so });
    }
    // Physical chain barrier sealing the West Fence pass into North Valley until Du Wu's arc unlocks North Route
    if (!prog.northUnlocked) {
      const ne = HIDEOUT.northExit;
      this.solids.add({ kind: 'prop', shape: 'box', x: ne.x - 0.25, z: (ne.z0 + ne.z1) * 0.5, hx: 0.45, hz: (ne.z1 - ne.z0) * 0.5 + 0.1, maxY: 1.8 });
    }
  }
  private refreshHideoutProps(force = false) {
    if (!this.stage || (!force && this.phase !== 'yard')) return;
    if (this.weaponRackMesh) { this.weaponRackMesh.parent?.remove(this.weaponRackMesh); this.weaponRackMesh = null; }
    if (this.keepsakeBoxMesh) { this.keepsakeBoxMesh.parent?.remove(this.keepsakeBoxMesh); this.keepsakeBoxMesh = null; }
    if (this.duwuMemorialMesh) { this.duwuMemorialMesh.parent?.remove(this.duwuMemorialMesh); this.duwuMemorialMesh = null; }
    if (this.duwuMemorialExclaim) { this.duwuMemorialExclaim.parent?.remove(this.duwuMemorialExclaim); this.duwuMemorialExclaim = null; }
    if (this.lanternMesh) { this.lanternMesh.parent?.remove(this.lanternMesh); this.lanternMesh = null; this.lanternTick = null; }
    if (this.decorMesh) { this.decorMesh.parent?.remove(this.decorMesh); this.decorMesh = null; this.decorTick = null; }
    if (this.trialSteleMesh) { this.trialSteleMesh.parent?.remove(this.trialSteleMesh); this.trialSteleMesh = null; }
    if (this.northGateMesh) { this.northGateMesh.parent?.remove(this.northGateMesh); this.northGateMesh = null; }
    if (this.northExitSign) { this.northExitSign.parent?.remove(this.northExitSign); this.northExitSign = null; }
    if (this.northExitGlow) { this.northExitGlow.dispose(); this.northExitGlow = null; }
    for (const gm of this.gardenMeshes) gm.parent?.remove(gm);
    this.gardenMeshes = [];
    this.clearZoneMonuments();
    const p = profile();
    const prog = hideoutProgress(p, this.dbgAllWeapons);
    this.syncHideoutSolids(prog);

    // act-169 / act-188: stage-gated 古窑长明灯 (unlocks after Forge built or oil > 0) & 西翼试锋碑 (unlocks with 刀廊/韩越)
    {
      if (prog.lanternReady) {
        const oil = isPremiumEdition() ? collectorUnlockedCount(p, this.dbgAllWeapons) : ensureAds(p).total;
        const lt = buildLanternStand(oil);
        lt.g.position.set(HIDEOUT.lantern.x, 0, HIDEOUT.lantern.z);
        this.stage.root.add(lt.g);
        this.lanternMesh = lt.g;
        this.lanternTick = lt.tick;
      }

      const dec = buildHideoutDecor(activeHideoutDecors(p, this.dbgAllWeapons));
      this.stage.root.add(dec.g);
      this.decorMesh = dec.g;
      this.decorTick = dec.tick;

      if (prog.rackBuilt) {
        const ts = buildTrialStele();
        ts.position.set(HIDEOUT.trialStele.x, 0, HIDEOUT.trialStele.z);
        this.stage.root.add(ts);
        this.trialSteleMesh = ts;
      }
    }

    // Second Entrance: West-North Mountain Pass Gate (北出官道 · 封关铁链 / 解封引路灯)
    {
      const ne = HIDEOUT.northExit;
      const nz = (ne.z0 + ne.z1) * 0.5;
      const ng = buildNorthGateMesh(prog.northUnlocked);
      ng.position.set(ne.x - 0.25, 0, nz);
      this.stage.root.add(ng);
      this.northGateMesh = ng;
      const label = !prog.northUnlocked ? '北道封关' : isDuwuDead(p) ? '北道 · 破局' : '北道 · 寻踪';
      const ns = makeSign(label, { w: 1.65, h: 0.62, post: 0.95 });
      ns.position.set(ne.x + 1.05, 0, ne.z0 - 0.55);
      ns.rotation.y = Math.PI * 0.36;
      this.stage.root.add(ns);
      this.northExitSign = ns;
    }

    // act-154 / dual-route: when Du Wu has perished in the North Poison Valley, his SE hearth becomes a warm memorial tended by Sun Ao
    if (isDuwuDead(p)) {
      const mem = buildDuwuMemorial();
      mem.position.set(HIDEOUT.people.duwu.x, 0, HIDEOUT.people.duwu.z);
      mem.rotation.y = HIDEOUT.people.duwu.yaw;
      this.stage.root.add(mem);
      this.duwuMemorialMesh = mem;
    }

    if (prog.rackBuilt) {
      const unl: Record<WeaponId, boolean> = {
        hanshan: isWeaponUnlocked(p, 'hanshan', this.dbgAllWeapons),
        thunder: isWeaponUnlocked(p, 'thunder', this.dbgAllWeapons),
        frost: isWeaponUnlocked(p, 'frost', this.dbgAllWeapons),
        blunt: isWeaponUnlocked(p, 'blunt', this.dbgAllWeapons),
      };
      const rack = buildCourtyardWeaponRack(unl, this.currentWeaponId(p));
      rack.position.set(HIDEOUT.weaponRack.x, 0, HIDEOUT.weaponRack.z);
      rack.rotation.y = HIDEOUT.weaponRack.yaw;
      this.stage.root.add(rack);
      this.weaponRackMesh = rack;
    }

    if (prog.forgeBuilt) {
      const kbox = buildKeepsakeBoxModel(!!equippedKeepsake(p, this.dbgAllWeapons));
      kbox.position.set(HIDEOUT.keepsakeBox.x, 0, HIDEOUT.keepsakeBox.z);
      kbox.rotation.y = HIDEOUT.keepsakeBox.yaw;
      this.stage.root.add(kbox);
      this.keepsakeBoxMesh = kbox;
    }

    // act-132 / act-135 / act-182: 6 pure-3D voxel garden plots with crystal-clear 4-state visual coding
    if (prog.gardenBuilt) {
      const now = Date.now();
      const { state: gState } = ensureGarden(p, now);
      const hasSeeds = totalSeeds(p) > 0;
      for (let i = 0; i < HIDEOUT.gardenPlots.length; i++) {
        const gp = HIDEOUT.gardenPlots[i];
        const m = buildGardenPlotMesh(i < gState.unlocked, gState.plots[i] ?? null, now, {
          nextUnlockable: i === gState.unlocked,
          canPlant: hasSeeds,
        });
        m.position.set(gp.x, 0, gp.z);
        this.stage.root.add(m);
        this.gardenMeshes.push(m);
      }
    } else {
      for (const ge of this.gardenExclaims) if (ge) ge.visible = false;
    }

    // Seamless Hideout branching trails: 3-state physical roadblocks, milepost lanterns/banners & native GateGlow exits!
    for (const m of this.trailMeshes) m.parent?.remove(m);
    this.trailMeshes = [];
    for (const { glow } of this.trailGlows.values()) glow.dispose();
    this.trailGlows.clear();
    for (const t of HIDEOUT_TRAILS) {
      const st: ChapterState = t.mode === 'gauntlet'
        ? (isGauntletUnlocked(p, t.route, this.dbgAllWeapons) ? 'active' : 'locked')
        : chapterState(p, t.route, t.region, this.dbgAllWeapons);
      const ov = buildTrailStateMesh(t, st);
      this.stage.root.add(ov);
      this.trailMeshes.push(ov);
      if (st !== 'locked') {
        const inward = t.dir === 'w' ? V3(1, 0, 0) : t.dir === 'e' ? V3(-1, 0, 0) : t.dir === 's' ? V3(0, 0, -1) : V3(0, 0, 1);
        const overWater = t.id === 's2' || t.id === 's3';
        const glow = new GateGlow(this.stage.root, V3(t.exitPos[0], 0, t.exitPos[1]), t.exitWidth, inward, {
          radius: overWater ? 2.05 : 4.2,
          spillLen: overWater ? 2.8 : 3.4,
          height: 2.35,
        });
        glow.update(0, st === 'active' ? 1.0 : 0.72);
        this.trailGlows.set(t.id, { glow, state: st });
      }
    }

    // act-135: mount 3D voxel 落成工碑 for each newly unlocked zone awaiting hand-built ceremony
    for (const zid of prog.pendingZones) {
      const zdef = HIDEOUT_ZONES[zid];
      const mesh = buildZoneMonumentModel(zid);
      mesh.position.set(zdef.monument.x, 0, zdef.monument.z);
      this.stage.root.add(mesh);
      const exc = new THREE.Group();
      exc.add(npcExclaim());
      this.stage.root.add(exc);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.76, 0.94, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: zdef.hex, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      ring.position.set(zdef.monument.x, 0.05, zdef.monument.z);
      ring.renderOrder = 3;
      this.stage.root.add(ring);
      this.zoneMonuments.set(zid, { mesh, exc, ring });
    }
  }
  private clearNpcs() {
    for (const n of this.npcs) { n.a.dispose(); n.sh.parent?.remove(n.sh); }
    this.npcs = []; this.npcNear = null; this.stele?.dispose(); this.stele = null;
    if (this.weaponRackMesh) { this.weaponRackMesh.parent?.remove(this.weaponRackMesh); this.weaponRackMesh = null; }
    if (this.keepsakeBoxMesh) { this.keepsakeBoxMesh.parent?.remove(this.keepsakeBoxMesh); this.keepsakeBoxMesh = null; }
    if (this.duwuMemorialMesh) { this.duwuMemorialMesh.parent?.remove(this.duwuMemorialMesh); this.duwuMemorialMesh = null; }
    if (this.duwuMemorialExclaim) { this.duwuMemorialExclaim.parent?.remove(this.duwuMemorialExclaim); this.duwuMemorialExclaim = null; }
    if (this.lanternMesh) { this.lanternMesh.parent?.remove(this.lanternMesh); this.lanternMesh = null; this.lanternTick = null; }
    if (this.decorMesh) { this.decorMesh.parent?.remove(this.decorMesh); this.decorMesh = null; this.decorTick = null; }
    if (this.trialSteleMesh) { this.trialSteleMesh.parent?.remove(this.trialSteleMesh); this.trialSteleMesh = null; }
    if (this.northGateMesh) { this.northGateMesh.parent?.remove(this.northGateMesh); this.northGateMesh = null; }
    if (this.northExitSign) { this.northExitSign.parent?.remove(this.northExitSign); this.northExitSign = null; }
    if (this.northExitGlow) { this.northExitGlow.dispose(); this.northExitGlow = null; }
    for (const gm of this.gardenMeshes) gm.parent?.remove(gm);
    this.gardenMeshes = [];
    for (const ge of this.gardenExclaims) ge?.parent?.remove(ge);
    this.gardenExclaims = [];
    this.clearZoneMonuments();
    this.springAnims.length = 0;
    for (const m of this.marks.values()) { m.g.parent?.remove(m.g); m.ring.parent?.remove(m.ring); }
    this.marks.clear();
    this.steleExclaim?.parent?.remove(this.steleExclaim); this.steleExclaim = null;
    this.exitGlow?.dispose(); this.exitGlow = null;
    this.clearHideoutTrails();
    this.hideHideoutLabels();
  }
  /** Environmental hideout guidance (guiding wind leaves.gust + combat-style golden departure gate light FX + 3D voxel ! markers) */
  private yardGustT = 1.4;
  private exitGlow: GateGlow | null = null;
  private steleExclaim: THREE.Group | null = null;
  private hideoutObjective(): { x: number; z: number; isExit: boolean } {
    const prof = profile();
    const prog = hideoutProgress(prof, this.dbgAllWeapons);
    const ex = (HIDEOUT.exit.x0 + HIDEOUT.exit.x1) / 2, ez = HIDEOUT.exit.z;
    if (prog.pendingZones.length) {
      const zdef = HIDEOUT_ZONES[prog.pendingZones[0]];
      return { x: zdef.monument.x, z: zdef.monument.z + 0.8, isExit: false };
    }
    if (prog.gardenBuilt) {
      const ripe = ripePlotIndices(prof);
      if (ripe.length) { const gp = HIDEOUT.gardenPlots[ripe[0]]; return { x: gp.x, z: gp.z + 0.8, isExit: false }; }
    }
    if (!prof.meal && prof.runs === 0) return { x: HIDEOUT.people.duwu.x, z: HIDEOUT.people.duwu.z, isExit: false };
    if (prog.forgeBuilt && (hasAffordable(prof, 'forge') || hasAnyWeaponForgeable(prof, this.dbgAllWeapons))) return { x: HIDEOUT.people.fengtiebi.x, z: HIDEOUT.people.fengtiebi.z, isExit: false };
    if (hasAffordable(prof, 'medic')) return { x: HIDEOUT.people.sunao.x, z: HIDEOUT.people.sunao.z, isExit: false };
    if (hasMirrorAffordable(prof)) return { x: HIDEOUT.stele.x, z: HIDEOUT.stele.z + 0.6, isExit: false };
    if (prog.forgeBuilt && !equippedKeepsake(prof, this.dbgAllWeapons) && KEEPSAKE_ORDER.some(id => isKeepsakeUnlocked(prof, id, this.dbgAllWeapons))) return { x: HIDEOUT.keepsakeBox.x, z: HIDEOUT.keepsakeBox.z + 0.6, isExit: false };
    if (prog.gardenBuilt && hasPlantablePlot(prof)) {
      const { state } = ensureGarden(prof);
      const emptyIdx = state.plots.findIndex((pl, i) => i < state.unlocked && !pl);
      if (emptyIdx >= 0) { const gp = HIDEOUT.gardenPlots[emptyIdx]; return { x: gp.x, z: gp.z + 0.8, isExit: false }; }
    }
    if (!prof.meal && !isDuwuMissing(prof)) return { x: HIDEOUT.people.duwu.x, z: HIDEOUT.people.duwu.z, isExit: false };
    if (prog.northUnlocked && isDuwuMissing(prof)) {
      const ne = HIDEOUT.northExit;
      return { x: ne.x + 0.4, z: (ne.z0 + ne.z1) * 0.5, isExit: true };
    }
    return { x: ex, z: ez, isExit: true };
  }
  /** 3D voxel exclamation mark (!) above actionable NPCs & 复仇碑, clean speech bubble on idle approach, guiding wind toward active objective */
  private marks = new Map<string, { g: THREE.Group; bub: THREE.Mesh; exc: THREE.Mesh; ring: THREE.Mesh; k: number }>();
  private npcMarks(dt: number, near: string | null) {
    const t = clock.rtime, prof = profile(), h = this.hero;
    const prog = hideoutProgress(prof, this.dbgAllWeapons);
    const uiClear = !this.noTalk && !this.inCombat() && this.phase !== 'talk' && this.phase !== 'cine' && !this.dialogue.on && !this.cards.on && !this.demo.on && !this.pause.on;
    const dev = this.inp.lastDevice;
    const talkKey = dev === 'touch' ? '点右下交谈' : dev === 'pad' ? msg`[${actPad('attack')}]` : msg`[${actKey('attack')}]`;
    const roleOf: Record<string, string> = { fengtiebi: '名刀·锻造', sunao: '悟性牌阵', duwu: '干粮', luzhao: '听风阁·问卦', huanyue: '试锋论刀', stele: '仇家名录' };
    const beaconOf = (id: string): { text: string; col: string; hex: number } | null => {
      if (id === 'fengtiebi' && (hasAffordable(prof, 'forge') || hasAnyWeaponForgeable(prof, this.dbgAllWeapons))) return { text: '可锻造', col: '#ffd868', hex: 0xffc848 };
      if (id === 'sunao' && hasArcanaActionable(prof)) return { text: '可参悟', col: '#8effb8', hex: 0x62e898 };
      if (id === 'duwu' && !prof.meal) return { text: '领干粮', col: '#ffbe78', hex: 0xffa858 };
      if (id === 'luzhao' && !isKeepsakeUnlocked(prof, 'luzhao')) return { text: '赠信物', col: '#ff9688', hex: 0xff6e64 };
      return null;
    };
    const minY = this.banner.bottomY > 0 ? this.banner.bottomY + 8 : 10;
    // act-176: 场景悬停小标统一预算管理——走近任一可交互目标（near !== null）时自动隐藏其余环境小标；
    // 漫步时去掉冗余副标题、缩短显示半径，按优先级+距离仅展示最多 3 个，并做屏幕空间防重叠剔除！
    const ambientTags: Array<{ key: string; dist: number; prio: number; spec: TagSpec }> = [];
    const allTagKeys: string[] = [];
    const pushTag = (key: string, dist: number, prio: number, spec: TagSpec | null) => {
      allTagKeys.push(key);
      if (spec && spec.visible !== false) ambientTags.push({ key, dist, prio, spec });
    };
    for (const n of this.npcs) {
      let m = this.marks.get(n.id);
      if (!m) {
        const g = new THREE.Group(), bub = npcBubble(), exc = npcExclaim(), ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 8, 1, Math.PI / 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2f4f8, transparent: true, opacity: 0, depthWrite: false }));
        ring.renderOrder = 3; exc.visible = false; g.add(bub, exc); this.stage?.root.add(g); this.stage?.root.add(ring); m = { g, bub, exc, ring, k: 0 }; this.marks.set(n.id, m);
      }
      const on = near === n.id && !this.noTalk, bc = beaconOf(n.id);
      m.k += ((on ? 1 : 0) - m.k) * Math.min(1, dt * 10);
      const top = n.a.height ?? 1.8, pulse = 0.5 + 0.5 * Math.sin(t * 4.5 + n.x);
      m.g.position.set(n.x, top + 0.52 + Math.sin(t * 2.8 + n.x) * 0.06 + 0.1 * m.k + (bc ? 0.06 * pulse : 0), n.z);
      m.g.rotation.y = bc ? t * 1.4 : Math.sin(t * 0.9 + n.z) * 0.35;
      // Distinct 3D voxel ! when NPC has an active quest/meal/upgrade; subtle white speech bubble only when idle/approached
      m.exc.visible = !!bc && uiClear;
      m.bub.visible = !bc && uiClear && (m.k > 0.05 || (h ? Math.hypot(h.pos.x - n.x, h.pos.z - n.z) < 4.5 : false));
      if (m.exc.visible) {
        m.exc.scale.setScalar(0.56 * (1 + 0.2 * m.k + 0.1 * pulse));
        const em = m.exc.material as THREE.MeshLambertMaterial;
        em.emissive.setHex(bc!.hex); em.emissiveIntensity = 0.42 + 0.32 * pulse + 0.25 * m.k;
      }
      if (m.bub.visible) {
        m.bub.scale.setScalar(0.30 * (1 + 0.42 * m.k));
        const bm = m.bub.material as THREE.MeshLambertMaterial;
        bm.emissive.setHex(0xffffff); bm.emissiveIntensity = 0.12 + 0.28 * m.k;
      }
      m.ring.position.set(n.x, 0.04, n.z); const rs = 1 + 0.08 * Math.sin(t * 5); m.ring.scale.set(rs, 1, rs);
      const rm = m.ring.material as THREE.MeshBasicMaterial;
      rm.color.setHex(bc ? bc.hex : 0xf2f4f8); rm.opacity = uiClear ? Math.max(0.7 * m.k, bc ? 0.26 + 0.18 * pulse : 0) : 0;
      const dHero = h ? Math.hypot(h.pos.x - n.x, h.pos.z - n.z) : 99;
      const npcIcon = (id: string): MiniIcon => id === 'fengtiebi' ? 'forge' : id === 'sunao' ? 'herb' : 'talk';
      const maxD = bc ? 6.2 : 4.4;
      if (uiClear && near !== n.id && dHero < maxD) {
        const p = worldToUi(V3(n.x, top + 1.04, n.z));
        const baseName = HIDEOUT_PEOPLE[n.id as keyof typeof HIDEOUT_PEOPLE]?.name ?? '';
        pushTag('ho.npc.' + n.id, dHero, bc ? 3 : 1, p.z < 1 ? {
          text: baseName, icon: npcIcon(n.id),
          x: p.x, y: p.y, color: bc ? bc.col : '#f0e6d2', accent: bc ? bc.col : '#7e6a46', minY, visible: true,
        } : null);
      } else pushTag('ho.npc.' + n.id, dHero, 0, null);
    }
    // act-135: 3D voxel 落成工碑 monuments (pulsing golden square frame + hovering 3D !)
    for (const zid of HIDEOUT_ZONE_ORDER) {
      const zm = this.zoneMonuments.get(zid);
      if (!zm) { pushTag('ho.zone_' + zid, 99, 0, null); continue; }
      const zdef = HIDEOUT_ZONES[zid], key = 'zone_' + zid;
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.6 + zdef.monument.x);
      zm.exc.visible = uiClear;
      zm.exc.position.set(zdef.monument.x, 2.02 + 0.08 * pulse, zdef.monument.z);
      zm.exc.rotation.y = t * 1.5;
      const em = (zm.exc.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial;
      em.emissive.setHex(zdef.hex); em.emissiveIntensity = 0.52 + 0.36 * pulse;
      zm.exc.children[0].scale.setScalar(0.62 * (1 + 0.12 * pulse));
      const rs = 1 + 0.09 * Math.sin(t * 4.8);
      zm.ring.scale.set(rs, 1, rs);
      (zm.ring.material as THREE.MeshBasicMaterial).opacity = uiClear ? (near === key ? 0.85 : 0.34 + 0.24 * pulse) : 0;
      const dZone = h ? Math.hypot(h.pos.x - zdef.monument.x, h.pos.z - zdef.monument.z) : 99;
      if (uiClear && near !== key && dZone < 8.5) {
        const pt = worldToUi(V3(zdef.monument.x, 2.42, zdef.monument.z));
        const zl = zoneMonumentLabels(zid, prof);
        pushTag('ho.' + key, dZone, 4, pt.z < 1 ? { text: zl.beacon, icon: 'forge', x: pt.x, y: pt.y, color: zdef.color, accent: zdef.color, minY, visible: true } : null);
      } else pushTag('ho.' + key, dZone, 0, null);
    }
    // act-185: 复仇碑 is purely an in-world 3D story monument (no popup menu / no interaction prompt)
    if (this.steleExclaim) this.steleExclaim.visible = false;
    pushTag('ho.stele', 99, 0, null);
    // 文家刀廊、信物匣、古窑长明灯 & 试锋碑 proximity beacons (minimal single-line tags)
    const eqWep = weaponDef(this.currentWeaponId(prof));
    const eqKs = keepsakeDef(equippedKeepsake(prof, this.dbgAllWeapons));
    const dRack = h ? Math.hypot(h.pos.x - HIDEOUT.weaponRack.x, h.pos.z - HIDEOUT.weaponRack.z) : 99;
    if (this.weaponRackMesh && uiClear && near !== 'weaponRack' && dRack < 4.4) {
      const p = worldToUi(V3(HIDEOUT.weaponRack.x, 2.75, HIDEOUT.weaponRack.z + 0.35));
      pushTag('ho.weaponRack', dRack, 1, p.z < 1 ? { text: '文家刀廊', icon: 'blade', x: p.x, y: p.y, color: eqWep.col, accent: eqWep.col, minY, visible: true } : null);
    } else pushTag('ho.weaponRack', dRack, 0, null);
    const dBox = h ? Math.hypot(h.pos.x - HIDEOUT.keepsakeBox.x, h.pos.z - HIDEOUT.keepsakeBox.z) : 99;
    if (this.keepsakeBoxMesh && uiClear && near !== 'keepsakeBox' && dBox < 4.4) {
      const p = worldToUi(V3(HIDEOUT.keepsakeBox.x, 1.88, HIDEOUT.keepsakeBox.z + 0.35));
      pushTag('ho.keepsakeBox', dBox, 1, p.z < 1 ? { text: '信物匣', icon: 'star', x: p.x, y: p.y, color: eqKs ? eqKs.col : '#ffd898', accent: '#c89e4e', minY, visible: true } : null);
    } else pushTag('ho.keepsakeBox', dBox, 0, null);
    const dLantern = h ? Math.hypot(h.pos.x - HIDEOUT.lantern.x, h.pos.z - HIDEOUT.lantern.z) : 99;
    if (this.lanternMesh && uiClear && near !== 'lantern' && dLantern < 4.2) {
      const p = worldToUi(V3(HIDEOUT.lantern.x, 1.82, HIDEOUT.lantern.z));
      pushTag('ho.lantern', dLantern, 1, p.z < 1 ? { text: '长明灯', icon: 'fire', x: p.x, y: p.y, color: '#ffe48c', accent: '#e0a448', minY, visible: true } : null);
    } else pushTag('ho.lantern', dLantern, 0, null);
    const dTrial = h ? Math.hypot(h.pos.x - HIDEOUT.trialStele.x, h.pos.z - HIDEOUT.trialStele.z) : 99;
    if (this.trialSteleMesh && uiClear && near !== 'trialStele' && dTrial < 4.2) {
      const p = worldToUi(V3(HIDEOUT.trialStele.x, 1.82, HIDEOUT.trialStele.z));
      pushTag('ho.trialStele', dTrial, 1, p.z < 1 ? { text: '试锋碑', icon: 'boss', x: p.x, y: p.y, color: '#a8e8ff', accent: '#6cb8dc', minY, visible: true } : null);
    } else pushTag('ho.trialStele', dTrial, 0, null);

    // act-132 / act-135 / act-143 / act-176: Bamboo Stream Garden Terrace — icon + countdown / 可收 only, budgeted & de-overlapped
    const nowMs = Date.now();
    let gState: ReturnType<typeof ensureGarden>['state'] | null = null;
    let seedBag = 0;
    if (prog.gardenBuilt && this.gardenMeshes.length > 0) {
      gState = ensureGarden(prof, nowMs).state;
      seedBag = totalSeeds(prof);
      this.gardenRefreshT += dt;
      if (this.gardenRefreshT >= 15) { this.gardenRefreshT = 0; this.refreshHideoutProps(); }
      for (let i = 0; i < HIDEOUT.gardenPlots.length; i++) {
        const gp = HIDEOUT.gardenPlots[i], unl = i < gState.unlocked, plot = unl ? gState.plots[i] : null;
        const st = plotStatus(plot, nowMs), key = 'garden_' + i;
        const nextUnlock = !unl && i === gState.unlocked && canUnlockPlot(prof, i);
        const plantable = unl && !plot && seedBag > 0;
        const showExc = uiClear && (st.done || plantable || nextUnlock);
        if (showExc) {
          if (!this.gardenExclaims[i] && this.stage) {
            const g = new THREE.Group(), exc = npcExclaim();
            g.add(exc); this.stage.root.add(g); this.gardenExclaims[i] = g;
          }
          const ge = this.gardenExclaims[i];
          if (ge) {
            const pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + i);
            ge.visible = true;
            ge.position.set(gp.x, (st.done ? 1.58 : 1.26) + 0.06 * pulse, gp.z);
            ge.rotation.y = t * 1.4;
            const em = (ge.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial;
            em.emissive.setHex(st.done ? 0xffd258 : plantable ? 0x72e894 : 0xdcb46a);
            em.emissiveIntensity = 0.45 + 0.3 * pulse;
            ge.children[0].scale.setScalar((st.done ? 0.56 : 0.42) * (1 + 0.1 * pulse));
          }
        } else if (this.gardenExclaims[i]) this.gardenExclaims[i]!.visible = false;

        const dPlot = h ? Math.hypot(h.pos.x - gp.x, h.pos.z - gp.z) : 99;
        // act-182: 4-state ultra-clean garden tags — ripe (gold), plantable (emerald), growing (compact X/Y屋), next-unlock (amber); future locked plots stay silent!
        if (uiClear && near !== key) {
          const pt = worldToUi(V3(gp.x, 1.50, gp.z));
          if (st.done && dPlot < 7.5) {
            pushTag('ho.' + key, dPlot, 4, pt.z < 1 ? { text: '可采收', icon: 'leaf', x: pt.x, y: pt.y, color: '#ffe878', accent: '#ffd258', minY, scale: 0.94, visible: true } : null);
          } else if (plantable && dPlot < 5.0) {
            pushTag('ho.' + key, dPlot, 2, pt.z < 1 ? { text: '可播种', icon: 'leaf', x: pt.x, y: pt.y, color: '#8effb0', accent: '#5cd084', minY, scale: 0.90, visible: true } : null);
          } else if (unl && plot && !st.done && dPlot < 4.8) {
            const def = SEEDS[plot.seed];
            pushTag('ho.' + key, dPlot, 1, pt.z < 1 ? { text: msg`${st.stepsDone}/${st.stepsTotal}屋`, icon: 'leaf', x: pt.x, y: pt.y, color: def.hex, accent: def.hex, minY, scale: 0.88, visible: true } : null);
          } else if (nextUnlock && dPlot < 4.8) {
            pushTag('ho.' + key, dPlot, 2, pt.z < 1 ? { text: '可开垦', icon: 'leaf', x: pt.x, y: pt.y, color: '#ffe090', accent: '#c8a050', minY, scale: 0.88, visible: true } : null);
          } else {
            pushTag('ho.' + key, dPlot, 0, null);
          }
        } else pushTag('ho.' + key, dPlot, 0, null);
      }
    } else {
      for (let i = 0; i < HIDEOUT.gardenPlots.length; i++) {
        pushTag('ho.garden_' + i, 99, 0, null);
        if (this.gardenExclaims[i]) this.gardenExclaims[i]!.visible = false;
      }
    }

    // act-154: Du Wu's hearthside memorial beacon & floating tag (100% seamless handover of meal rations)
    if (this.duwuMemorialMesh) {
      const mx = HIDEOUT.people.duwu.x, mz = HIDEOUT.people.duwu.z;
      const dMem = h ? Math.hypot(h.pos.x - mx, h.pos.z - mz) : 99;
      const showExc = uiClear && !prof.meal;
      if (showExc) {
        if (!this.duwuMemorialExclaim && this.stage) {
          const g = new THREE.Group(), exc = npcExclaim();
          g.add(exc); this.stage.root.add(g); this.duwuMemorialExclaim = g;
        }
        const de = this.duwuMemorialExclaim;
        if (de) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 4.4);
          de.visible = true;
          de.position.set(mx, 2.05 + 0.06 * pulse, mz);
          de.rotation.y = t * 1.4;
          const em = (de.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial;
          em.emissive.setHex(0xffa858); em.emissiveIntensity = 0.45 + 0.3 * pulse;
          de.children[0].scale.setScalar(0.56 * (1 + 0.1 * pulse));
        }
      } else if (this.duwuMemorialExclaim) this.duwuMemorialExclaim.visible = false;
      if (uiClear && near !== 'duwu_memorial' && dMem < (!prof.meal ? 6.2 : 4.4)) {
        const pt = worldToUi(V3(mx, 1.9, mz));
        pushTag('ho.duwuMemorial', dMem, !prof.meal ? 3 : 1, pt.z < 1 ? { text: '杜五的遗灶', icon: 'herb', x: pt.x, y: pt.y, color: !prof.meal ? '#ffbe78' : '#dfd4be', accent: '#c8964e', minY, visible: true } : null);
      } else pushTag('ho.duwuMemorial', dMem, 0, null);
    } else {
      pushTag('ho.duwuMemorial', 99, 0, null);
      if (this.duwuMemorialExclaim) this.duwuMemorialExclaim.visible = false;
    }

    // Active nearest interactive plaque (crisp dark-iron plaque + keycap/gamepad glyph)
    const nn = near ? this.npcs.find(x => x.id === near) : null;
    if (near && near.startsWith('zone_') && uiClear) {
      const zid = near.slice(5) as HideoutZoneId;
      const zdef = HIDEOUT_ZONES[zid];
      if (zdef) {
        const zl = zoneMonumentLabels(zid, prof);
        const pt = worldToUi(V3(zdef.monument.x, 2.48, zdef.monument.z));
        this.worldPlates.setInteract('ho.active', { title: zl.beacon, sub: zl.action, action: '落成启建', icon: 'forge', color: zdef.color, accent: zdef.color, x: pt.x, y: pt.y, minY, visible: pt.z < 1 });
      }
    } else if (near && near.startsWith('garden_') && uiClear && gState) {
      const idx = Number(near.slice(7)), gp = HIDEOUT.gardenPlots[idx];
      const unl = idx < gState.unlocked, plot = unl ? gState.plots[idx] : null, st = plotStatus(plot, nowMs);
      const pt = worldToUi(V3(gp.x, 1.75, gp.z));
      if (!unl) {
        const c = PLOT_COSTS[idx];
        const costSub = c ? (c.cur === 'herb' ? msg`药引 ${c.n}` : msg`残铁 ${c.n}`) : undefined;
        this.worldPlates.setInteract('ho.active', { title: msg`荒畦 ${idx + 1}`, sub: costSub, action: '开垦', icon: 'leaf', color: '#ffe090', accent: '#c8a050', x: pt.x, y: pt.y, minY, visible: pt.z < 1 });
      } else if (plot) {
        const def = SEEDS[plot.seed];
        this.worldPlates.setInteract('ho.active', {
          title: def.name,
          sub: st.done ? undefined : (realTimeGardenEnabled() ? msg`${st.leftSteps}屋 · ${st.leftMins}分` : msg`还差 ${st.leftSteps} 屋成熟`),
          action: st.done ? '采收' : '查看',
          icon: 'leaf', color: st.done ? '#ffe878' : def.hex, accent: st.done ? '#ffd258' : '#5ca874',
          x: pt.x, y: pt.y, minY, visible: pt.z < 1,
        });
      } else {
        this.worldPlates.setInteract('ho.active', {
          title: '药畦', sub: msg`余种 ${seedBag}`,
          action: seedBag > 0 ? '播种' : '查看', icon: 'leaf', color: '#8effb0', accent: '#64c884',
          x: pt.x, y: pt.y, minY, visible: pt.z < 1,
        });
      }
    } else if (near === 'weaponRack' && uiClear) {
      const p = worldToUi(V3(HIDEOUT.weaponRack.x, 2.90, HIDEOUT.weaponRack.z + 0.35));
      this.worldPlates.setInteract('ho.active', { title: '文家刀廊', sub: eqWep.name, action: '名刀佩换', icon: 'blade', color: '#ffe698', accent: eqWep.col, x: p.x, y: p.y, minY, visible: p.z < 1 });
    } else if (near === 'keepsakeBox' && uiClear) {
      const p = worldToUi(V3(HIDEOUT.keepsakeBox.x, 2.02, HIDEOUT.keepsakeBox.z + 0.35));
      this.worldPlates.setInteract('ho.active', { title: '信物匣', sub: eqKs ? eqKs.name : '未佩', action: '选佩', icon: 'star', color: '#8effd0', accent: '#d4a652', x: p.x, y: p.y, minY, visible: p.z < 1 });
    } else if (near === 'lantern' && uiClear) {
      const p = worldToUi(V3(HIDEOUT.lantern.x, 2.02, HIDEOUT.lantern.z));
      const lanternSub = isPremiumEdition()
        ? msg`已藏 ${collectorUnlockedCount(prof, this.dbgAllWeapons)}/${COLLECTORS.length} · 典藏与营造`
        : msg`已添灯油 ${ensureAds(prof).total} 盏 · 典藏外观`;
      this.worldPlates.setInteract('ho.active', { title: '古窑长明灯', sub: lanternSub, action: '打开典藏阁', icon: 'fire', color: '#ffe48c', accent: '#e0a448', x: p.x, y: p.y, minY, visible: p.z < 1 });
    } else if (near === 'trialStele' && uiClear) {
      const p = worldToUi(V3(HIDEOUT.trialStele.x, 2.02, HIDEOUT.trialStele.z));
      const unl = isCollectorUnlocked(prof, 'archive_sandbox', this.dbgAllWeapons);
      this.worldPlates.setInteract('ho.active', { title: '试锋碑', sub: unl ? '约战五关首领 · 自由配招练剑' : (isPremiumEdition() ? '击败任意首领后开启试剑' : '典藏解锁 · 首领约战与自由配招'), action: unl ? '开启试剑' : '查看解锁', icon: 'boss', color: '#a8e8ff', accent: '#6cb8dc', x: p.x, y: p.y, minY, visible: p.z < 1 });
    } else if (near === 'duwu_memorial' && uiClear) {
      const p = worldToUi(V3(HIDEOUT.people.duwu.x, 2.05, HIDEOUT.people.duwu.z));
      const mealSub = !prof.meal ? '可领干粮' : ensureAds(prof).mealUpgraded ? '行囊已备齐' : '已领干粮 · 可再沏热茶';
      this.worldPlates.setInteract('ho.active', {
        title: '杜五的遗灶', sub: mealSub, action: !prof.meal ? '领干粮' : '查行囊',
        icon: 'herb', color: '#ffbe78', accent: '#d4964c', x: p.x, y: p.y, minY, visible: p.z < 1,
      });
    } else if (near === 'north_gate_locked' && uiClear) {
      const nz = (HIDEOUT.northExit.z0 + HIDEOUT.northExit.z1) * 0.5;
      const p = worldToUi(V3(HIDEOUT.northExit.x + 0.3, 2.1, nz));
      this.worldPlates.setInteract('ho.active', {
        title: '北道封关 · 铁锁未开', sub: '通往北道的铁锁官道', action: '查看',
        icon: 'door', color: '#c8b8a0', accent: '#a84434', x: p.x, y: p.y, minY, visible: p.z < 1,
      });
    } else if (nn && uiClear) {
      const p = worldToUi(V3(nn.x, (nn.a.height ?? 1.8) + 1.18, nn.z));
      const bc = beaconOf(nn.id);
      const baseName = HIDEOUT_PEOPLE[nn.id as keyof typeof HIDEOUT_PEOPLE]?.name ?? '';
      const role = bc ? bc.text : (roleOf[nn.id] ?? '');
      const ico: MiniIcon = nn.id === 'fengtiebi' ? 'forge' : nn.id === 'sunao' ? 'herb' : 'talk';
      this.worldPlates.setInteract('ho.active', {
        title: baseName, sub: role || undefined,
        action: nn.id === 'fengtiebi' ? '名刀与锻造' : nn.id === 'sunao' ? '悟性牌阵' : nn.id === 'duwu' ? (!prof.meal ? '领取干粮' : '查行囊') : nn.id === 'luzhao' ? '听风阁' : nn.id === 'huanyue' ? '试锋约战' : '交谈',
        icon: ico, color: bc ? bc.col : '#ffe6b0', accent: bc ? bc.col : '#c89a4c', x: p.x, y: p.y, minY, visible: p.z < 1,
      });
    } else this.worldPlates.hide('ho.active');
    void talkKey;
    // Environmental Ghost-of-Tsushima guiding wind (leaves.gust) toward the active hideout objective — zero crude arrows or top bars!
    this.L.text.hide('act.yard.guide');
    this.L.text.hide('act.yard.exit');
    if (this.phase === 'yard' && uiClear && h) {
      const obj = this.hideoutObjective();
      const dx = obj.x - h.pos.x, dz = obj.z - h.pos.z, dist = Math.hypot(dx, dz);
      const inCourtyard = h.pos.z <= 11.4 && h.pos.x >= -14.8;
      if (inCourtyard && dist > 2.6 && this.leaves) {
        this.yardGustT -= dt;
        if (this.yardGustT <= 0) {
          this.yardGustT = 3.4;
          this.leaves.gust(h.pos.x, h.pos.z, obj.x, obj.z);
          cue('exitChime', 0.16);
        }
      }
      // Natural south & west mountain pass labels (no sci-fi portal GateGlow curtains; road leads seamlessly to branching chapter trails!)
      this.exitGlow?.dispose(); this.exitGlow = null;
      this.northExitGlow?.dispose(); this.northExitGlow = null;
      const ex = (HIDEOUT.exit.x0 + HIDEOUT.exit.x1) / 2, ez = 11.4;
      const dExit = Math.hypot(ex - h.pos.x, ez - h.pos.z);
      const gp = worldToUi(V3(ex, 2.35, ez));
      pushTag('ho.exit', dExit, obj.isExit ? 2 : 1, (inCourtyard && gp.z < 1 && dExit >= 3.6 && (obj.isExit || dExit < 6.8))
        ? { text: '嵩南古道', icon: 'door', x: gp.x, y: gp.y, color: '#ffe898', accent: '#d8a64e', minY, visible: true }
        : null);
      const nProg = hideoutProgress(prof, this.dbgAllWeapons);
      if (nProg.northUnlocked && inCourtyard) {
        const ne = HIDEOUT.northExit, nz = (ne.z0 + ne.z1) * 0.5;
        const dNorth = Math.hypot(ne.x - h.pos.x, nz - h.pos.z);
        const np = worldToUi(V3(ne.x, 2.35, nz));
        const nTag = isDuwuDead(prof) ? '北出 · 破局' : '北出官道';
        pushTag('ho.northExit', dNorth, 2, (np.z < 1 && dNorth < 10.5)
          ? { text: nTag, icon: 'door', x: np.x, y: np.y, color: '#ffd98a', accent: '#d88844', minY, visible: true }
          : null);
      } else {
        pushTag('ho.northExit', 99, 0, null);
      }
    } else {
      pushTag('ho.exit', 99, 0, null);
      pushTag('ho.northExit', 99, 0, null);
    }

    // act-176: Apply ambient tag budget (Focus Suppression + Top-3 + Screen-space De-overlap)
    const shownKeys = new Set<string>();
    if (uiClear && !near && ambientTags.length > 0) {
      const kk = Math.max(0.75, Math.min(2.2, Math.min(this.L.w / 1280, this.L.h / 720)));
      const padX = 108 * kk, padY = 38 * kk;
      ambientTags.sort((a, b) => (b.prio - a.prio) || (a.dist - b.dist));
      const placed: Array<{ x: number; y: number }> = [];
      for (const item of ambientTags) {
        if (placed.length >= 3) break;
        const { x, y } = item.spec;
        if (placed.some(p => Math.abs(x - p.x) < padX && Math.abs(y - p.y) < padY)) continue;
        this.worldPlates.setTag(item.key, item.spec);
        placed.push({ x, y });
        shownKeys.add(item.key);
      }
    }
    for (const k of allTagKeys) {
      if (!shownKeys.has(k)) this.worldPlates.hide(k);
    }
  }
  /** act-135 / act-246 / act-252: Hideout zone settlement ceremony!
   *  - If already met in the field cutscene (`met_<npc>`), plays a brisk warm arrival greeting + juicy Stage 2 3D construction!
   *  - Veteran fallback (`!met_<npc>`): plays a smooth walk-in / vault-in approach (`hideoutApproachShots`, ZERO pop-in!) -> guarded confrontation -> Stage 2 construction! */
  private async buildHideoutZone(zone: HideoutZoneId) {
    if (this.phase !== 'yard' || this.noTalk) return;
    const zdef = HIDEOUT_ZONES[zone];
    this.noTalk = true;
    this.hideHideoutLabels();
    this.banner.hide();
    const h = this.hero;
    const mx = zdef.monument.x, mz = zdef.monument.z;
    const alreadyMet = !!profile().seen['met_' + zdef.npc];

    // Stage 1: Persist unlock so the arriving newcomer stands cleanly at their post (facilities pop in Stage 2!)
    seeOnce(zdef.flag);
    seeOnce('greet_' + zdef.npc);
    const p = profile();
    if (zone === 'garden') ensureGarden(p);
    saveProfile();
    // Clear the mystery beacon marker without popping the new facility meshes yet
    const mon = this.zoneMonuments.get(zone);
    if (mon) {
      mon.mesh.parent?.remove(mon.mesh);
      mon.exc.parent?.remove(mon.exc);
      mon.ring.parent?.remove(mon.ring);
      this.zoneMonuments.delete(zone);
    }
    this.syncHideoutNpcs();

    const arriving = this.npcs.find(n => n.id === zdef.npc);
    const arrivingActor = arriving?.a as FieldNpcActor | undefined;
    const sp = HIDEOUT.people[zdef.npc];
    const npcPos = V3(sp.x, 0, sp.z);
    // Position Liu Bai cleanly facing the newcomer at ~2.5-2.8m confrontation distance
    const heroSpot = zone === 'forge'
      ? V3(sp.x - 0.55, 0, sp.z + 2.65)
      : zone === 'rack'
        ? V3(sp.x + 2.25, 0, sp.z + 1.85)
        : V3(sp.x - 2.45, 0, sp.z + 1.05);
    this.clamp(heroSpot, 0.5);
    h.pos.copy(heroSpot); h.vel.set(0, 0, 0);
    const heroYaw = Math.atan2(npcPos.x - heroSpot.x, npcPos.z - heroSpot.z);
    h.a.place(heroSpot, heroYaw); h.a.yaw = heroYaw;
    const npcYaw = Math.atan2(heroSpot.x - npcPos.x, heroSpot.z - npcPos.z);
    if (arriving && arrivingActor) {
      arrivingActor.stand = true;
      arriving.yaw = npcYaw; arriving.a.yaw = npcYaw; arriving.a.root.rotation.y = npcYaw;
    }

    const midX = (heroSpot.x + npcPos.x) * 0.5, midZ = (heroSpot.z + npcPos.z) * 0.5;
    const cutArrCam = (shotMode: 'two' | 'hero' | 'npc') => {
      const dx = npcPos.x - heroSpot.x, dz = npcPos.z - heroSpot.z;
      const l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
      let nx = -fz, nz = fx; if (nz < 0) { nx = -nx; nz = -nz; }
      if (shotMode === 'hero') {
        this.cutCam(
          [heroSpot.x + fx * 3.1 + nx * 3.3, 2.55, heroSpot.z + fz * 3.1 + nz * 3.3],
          [heroSpot.x * 0.68 + midX * 0.32, 0.98, heroSpot.z * 0.68 + midZ * 0.32],
          37,
          { drift: [-nx * 0.16, -0.02, -nz * 0.16], fovDrift: -0.9 },
        );
      } else if (shotMode === 'npc') {
        this.cutCam(
          [npcPos.x - fx * 3.2 + nx * 3.3, 2.62, npcPos.z - fz * 3.2 + nz * 3.3],
          [npcPos.x * 0.68 + midX * 0.32, 1.02, npcPos.z * 0.68 + midZ * 0.32],
          37,
          { drift: [nx * 0.16, -0.02, nz * 0.16], fovDrift: -0.9 },
        );
      } else {
        this.cutCam(
          [midX + nx * 5.2, 3.15, midZ + nz * 5.2 + 0.9],
          [midX, 0.95, midZ],
          38,
          { drift: [-nx * 0.22, -0.04, -nz * 0.22], fovDrift: -0.9 },
        );
      }
    };

    if (alreadyMet) {
      // act-252: Already had the full field intro cutscene — warm 1-line greeting then jump straight into juicy facility pop!
      cutArrCam('two');
      await frames(2);
      await this.talk([{ who: zdef.npc, text: zdef.npcLine }]);
      this.releaseCutCam();
    } else {
      // act-252 / act-253 Veteran fallback: walk/vault cleanly onto post (never instant pop-in!) with fitting character BGM & no field-held hideout props
      this.musicHold = FIELD_NEWCOMER_BGM[zdef.npc];
      void audio.playMusic(this.musicHold, 1.0);
      if (arriving && arrivingActor) {
        arrivingActor.field = true;
        arrivingActor.walkW = 0;
        const approachFrom = zone === 'forge'
          ? V3(sp.x - 2.6, 0, sp.z - 0.6)
          : zone === 'rack'
            ? V3(sp.x - 2.6, 0, sp.z - 1.5)
            : V3(sp.x + 1.8, 0, sp.z - 2.4);
        const snapArriving = () => {
          arrivingActor.vault = undefined;
          arrivingActor.walkPh = undefined;
          arrivingActor.walkW = 0;
          arrivingActor.field = true;
          arrivingActor.stand = true;
          arrivingActor.home.copy(npcPos);
          arrivingActor.off.set(0, 0, 0);
          arrivingActor.root.position.copy(npcPos);
          arriving.yaw = npcYaw; arrivingActor.yaw = npcYaw; arrivingActor.root.rotation.y = npcYaw;
          arriving.sh.position.set(npcPos.x, 0.025, npcPos.z);
        };
        await this.cine(
          hideoutApproachShots(this.cineHost, arrivingActor, approachFrom, npcPos, npcYaw, zone === 'rack'),
          snapArriving,
        );
        snapArriving();
      }
      // Opening environmental audio/VFX beat establishing WHY Liu Bai stops and grips her blade
      let arrT = 0, arrCoil = 0.42, hiltGuard = false;
      let npcLean = 0, npcLeanTarget = 0;
      this.talkTick = (dt: number) => {
        arrT += dt;
        npcLean += (npcLeanTarget - npcLean) * Math.min(1, dt * 3.2);
        if (arriving) {
          const b = arriving.a.bones;
          if (b.spine && Math.abs(npcLean) > 0.005) b.spine.rotation.x += 0.06 * npcLean;
        }
      };
      cutArrCam('npc');
      if (zone === 'forge') {
        const tap = (heavy: boolean) => {
          cue(heavy ? 'parry' : 'clack', heavy ? 0.72 : 0.42);
          fxSparks(V3(sp.x, 0.92, sp.z), heavy ? 0xffb840 : 0xffe8a8, heavy ? 14 : 6, heavy ? 3.8 : 2.2);
          fxRing(V3(sp.x, 0.08, sp.z), heavy ? 0xffc060 : 0xeef4ff, heavy ? 2.1 : 1.3, { life: 0.55, width: 0.07 });
          if (heavy) shake(0.11);
        };
        tap(false);
        await new Promise(r => after(0.22, () => { tap(false); r(null); }));
        await new Promise(r => after(0.22, () => { tap(false); r(null); }));
        await new Promise(r => after(0.32, () => { tap(true); r(null); }));
        await new Promise(r => after(0.30, () => { tap(true); r(null); }));
        await new Promise(r => after(0.25, () => r(null)));
      } else if (zone === 'rack') {
        cue('bladeRing', 0.65); cue('clack', 0.55);
        fxRing(V3(sp.x, 0.08, sp.z), 0xffe698, 2.0, { life: 0.65, width: 0.08 });
        fxSmoke(V3(sp.x, 0.16, sp.z), 0xc8c0b4, 6, { r: 0.45, spd: 0.85, up: 0.35, s: 0.26, life: 0.55, alpha: 0.5 });
        await new Promise(r => after(0.55, () => r(null)));
      } else {
        cue('snowWind', 0.60); cue('whoosh', 0.35);
        fxSmoke(V3(sp.x, 0.55, sp.z), 0x98cfa0, 9, { r: 0.75, spd: 0.9, up: 0.45, s: 0.32, life: 0.85, alpha: 0.45 });
        fxRing(heroSpot.clone().setY(0.08), 0xd8f4e2, 2.0, { life: 0.65, width: 0.07 });
        await new Promise(r => after(0.55, () => r(null)));
      }

      const arrivalLines = ARRIVAL_BY_ZONE[zone];
      await this.talk(arrivalLines, (idx, l) => {
        if (l.who === 'jiangjin') {
          if (!hiltGuard && idx === 0) {
            hiltGuard = true;
            h.scriptPose = () => heroHandOnHiltPose(h.a, arrT, arrCoil);
            fxRing(heroSpot.clone().setY(0.06), 0xeef4ff, 2.0, { life: 0.75, width: 0.08, bright: 1.4 } as never);
          }
          if (/先斩你/.test(l.text)) {
            cue('sheathe', 0.65);
            arrCoil = 0.08;
          }
          cutArrCam('hero');
        } else if (l.who === zdef.npc) {
          npcLeanTarget = zone === 'garden' ? 0.45 : zone === 'forge' ? 0.28 : -0.20;
          if (idx === 0) cutArrCam('two');
          else cutArrCam('npc');
        }
      }, (opt) => {
        if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
        if (!hiltGuard) {
          hiltGuard = true;
          h.scriptPose = () => heroHandOnHiltPose(h.a, arrT, arrCoil);
        }
        if (opt.id === 'arr_feng_blade') {
          arrCoil = 0.10; npcLeanTarget = 0.55;
          cue('bladeRing', 0.55);
          fxSparks(heroSpot.clone().setY(0.95), 0xffe8a4, 10, 2.8);
          cutArrCam('two');
        } else if (opt.id === 'arr_feng_guard') {
          arrCoil = 0.65; npcLeanTarget = -0.28;
          cue('parry', 0.70); shake(0.12);
          fxSparks(V3(sp.x, 0.92, sp.z), 0xffb040, 14, 4.0);
          cutArrCam('hero');
        } else if (opt.id === 'arr_hy_warn') {
          arrCoil = 0.72; npcLeanTarget = 0.35;
          cue('bladeRing', 0.68); shake(0.10);
          fxSparks(heroSpot.clone().setY(0.94), 0xffe698, 12, 3.2);
          fxRing(V3(sp.x, 0.08, sp.z), 0xffe698, 2.2, { life: 0.6, width: 0.08 });
          cutArrCam('two');
        } else if (opt.id === 'arr_hy_ask') {
          arrCoil = 0.35; npcLeanTarget = -0.28;
          cue('draw', 0.52);
          fxSparks(V3(sp.x, 1.05, sp.z), 0xdceeff, 10, 3.0);
          cutArrCam('npc');
        } else if (opt.id === 'arr_lz_deal') {
          arrCoil = 0.22; npcLeanTarget = 0.65;
          cutArrCam('two');
        } else if (opt.id === 'arr_lz_doubt') {
          arrCoil = 0.58; npcLeanTarget = -0.22;
          fxRing(heroSpot.clone().setY(0.06), 0xeef4ff, 1.9, { life: 0.65, width: 0.07 });
          cutArrCam('hero');
        }
      });
      this.talkTick = null;
      h.scriptPose = null;
      this.releaseCutCam();
    }

    if (arrivingActor) {
      arrivingActor.stand = undefined;
      arrivingActor.field = undefined;
      arrivingActor.walkW = 0;
    }
    if (!alreadyMet) {
      this.musicHold = null;
      if (!this.storySkip && !this.pendingStoryJump) this.music();
    }

    // If user skipped directly to another story node during Stage 1, settle meshes immediately without stalling on Stage 2 celebration
    if (this.storySkip || this.pendingStoryJump) {
      this.refreshHideoutProps();
      if (arriving) {
        arriving.yaw = sp.yaw; arriving.a.yaw = sp.yaw; arriving.a.root.rotation.y = sp.yaw;
      }
      this.noTalk = false;
      return;
    }

    // Stage 2: Now construct & ignite the facility with elastic 3D voxel celebration!
    this.camOverride = {
      base: V3(...zdef.camBase),
      look: V3(...zdef.camLook),
      fov: zdef.camFov,
    };
    this.refreshHideoutProps();

    if (zone === 'forge') {
      this.burstBuildBlocks(sp.x, sp.z, [0xff8c2c, 0x767168, 0xffd268], 16);
      fxEmbers(V3(sp.x, 0.8, sp.z), 0xff8c2c, 26, { r: 1.2, up: 2.4, life: 1.1 });
      fxSmoke(V3(sp.x, 0.4, sp.z), 0x686058, 16, { r: 1.0, spd: 1.3, up: 1.1, s: 0.5, life: 0.85 });
      fxRing(V3(sp.x, 0.08, sp.z), 0xffb840, 2.8, { life: 0.75, width: 0.08 });
      cue('bladeRing', 0.95);
      shake(0.22 * TUNE.shake);
      this.queueSpringPop(this.keepsakeBoxMesh, 0.35, 0.44, () => {
        const kb = HIDEOUT.keepsakeBox;
        this.burstBuildBlocks(kb.x, kb.z, [0x4a241c, 0xdca840, 0xffe278], 12);
        fxFlare(V3(kb.x, 0.9, kb.z), 0xffd868, 2.0, 0.5);
        fxRing(V3(kb.x, 0.08, kb.z), 0x8effd0, 2.2, { life: 0.65, width: 0.07 });
        cue('reveal', 0.9);
      });
    } else if (zone === 'garden') {
      for (let i = 0; i < this.gardenMeshes.length; i++) {
        const gp = HIDEOUT.gardenPlots[i];
        const isLast = i === this.gardenMeshes.length - 1;
        this.queueSpringPop(this.gardenMeshes[i], 0.10 + i * 0.14, 0.36, () => {
          this.burstBuildBlocks(gp.x, gp.z, [0x463526, 0x6a5038, 0x62b858], 10);
          fxSmoke(V3(gp.x, 0.3, gp.z), 0x6a7852, 8, { r: 0.8, spd: 1.0, up: 0.75, s: 0.42, life: 0.65 });
          fxRing(V3(gp.x, 0.08, gp.z), 0x72e894, 1.8, { life: 0.55, width: 0.06 });
          cue(isLast ? 'reveal' : 'clack', isLast ? 0.95 : 0.78);
          if (isLast) shake(0.18 * TUNE.shake);
        });
      }
      this.feed.push('boon', () => '孙媪赠予初种 · 东桥药圃可栽', 0, 'gd:starter');
    } else {
      this.queueSpringPop(this.weaponRackMesh, 0.14, 0.48, () => {
        const wr = HIDEOUT.weaponRack;
        this.burstBuildBlocks(wr.x, wr.z, [0x644832, 0xdca840, 0xe4ecf8], 18);
        fxFlare(V3(wr.x, 1.1, wr.z), 0xffe698, 2.6, 0.6);
        fxSparks(V3(wr.x, 1.1, wr.z), 0xffe890, 20, 5.5);
        fxRing(V3(wr.x, 0.08, wr.z), 0xffd258, 3.0, { life: 0.75, width: 0.09 });
        cue('draw', 0.95);
        cue('bladeRing', 0.95);
        shake(0.24 * TUNE.shake);
      });
      this.queueSpringPop(this.trialSteleMesh, 0.48, 0.44, () => {
        const ts = HIDEOUT.trialStele;
        this.burstBuildBlocks(ts.x, ts.z, [0x767168, 0xdca840, 0xe4ecf8], 12);
        fxRing(V3(ts.x, 0.08, ts.z), 0xffe698, 2.2, { life: 0.65, width: 0.07 });
        cue('reveal', 0.88);
      });
    }
    this.burstBuildBlocks(mx, mz, [0x767168, 0x644832, 0xdca840, zdef.hex], 12);
    this.banner.show(zdef.bannerTitle, zdef.bannerSub, 2.9, zdef.color);
    await new Promise(r => after(zone === 'garden' ? 1.85 : 1.55, () => r(null)));
    this.camOverride = null;
    await new Promise(r => after(0.35, () => r(null)));
    if (arriving) {
      arriving.yaw = sp.yaw; arriving.a.yaw = sp.yaw; arriving.a.root.rotation.y = sp.yaw;
    }
    this.noTalk = false;
  }

  /** act-252 / act-253: Full in-world field newcomer encounter cutscene (Act 1 Village -> Feng Tiebi; Act 1 Temple -> Han Yue; Act 2 Luoyang -> Lu Zhao).
   *  Features fitting character BGM, bespoke 3D props, zero-snap weighted entry/exit animations, and calm interactive 2-choice confrontation! */
  private async playFieldNewcomerEncounter(which: 'fengtiebi' | 'huanyue' | 'luzhao') {
    if (!this.stage || !this.hero || this.noTalk) return;
    this.noTalk = true;
    const bgm = FIELD_NEWCOMER_BGM[which];
    this.musicHold = bgm;
    void audio.playMusic(bgm, 0.95);
    this.hideWorldPlates();
    this.banner.hide();
    const h = this.hero;
    const safeSpot = (x: number, z: number, r = 0.72) => {
      const cx = Math.max(PLAY.x0 + 2.4, Math.min(PLAY.x1 - 2.4, x));
      const cz = Math.max(PLAY.z0 + 2.4, Math.min(PLAY.z1 - 2.2, z));
      const v = this.grid ? V3(...this.grid.nearestFloor(cx, cz)) : V3(cx, 0, cz);
      this.clamp(v, r);
      return v;
    };

    // Place Liu Bai in an open unobstructed courtyard/street spot; for Han Yue's temple wall-vault, anchor in the upper-middle
    // courtyard (~7.2m south of north wall) so Han Yue strolls a natural ~2.8m after landing instead of sprinting 8m across the yard!
    const heroSpot = which === 'huanyue'
      ? safeSpot(
        Math.max(PLAY.x0 + 3.6, Math.min(PLAY.x1 - 3.6, h.pos.x)),
        Math.max(PLAY.z0 + 6.8, Math.min(PLAY.z0 + 7.6, h.pos.z)),
        0.65,
      )
      : safeSpot(
        Math.max(PLAY.x0 + 3.6, Math.min(PLAY.x1 - 3.6, h.pos.x)),
        Math.max(PLAY.z0 + 4.2, Math.min(PLAY.z1 - 2.4, Math.max(h.pos.z, 0.8))),
        0.65,
      );
    h.pos.copy(heroSpot);
    h.vel.set(0, 0, 0);
    h.a.place(heroSpot, h.a.yaw);

    // Stage newcomer & prop on the more open horizontal side of the arena
    const side = heroSpot.x <= 0 ? 1 : -1;
    const stopPos = safeSpot(heroSpot.x + side * 2.55, heroSpot.z - 1.55, 0.65);
    if (Math.hypot(stopPos.x - heroSpot.x, stopPos.z - heroSpot.z) < 2.2) {
      stopPos.copy(safeSpot(heroSpot.x + side * 3.1, heroSpot.z - 0.8, 0.65));
    }
    const faceHeroYaw = Math.atan2(heroSpot.x - stopPos.x, heroSpot.z - stopPos.z);

    const actor = new BattleActor(HIDEOUT_PEOPLE[which]) as FieldNpcActor;
    trimShadows(actor.root, 4);
    actor.field = true;
    actor.walkW = 0;
    actor.stand = true;
    this.stage.root.add(actor.root);
    const sh = contactShadow();
    sh.scale.setScalar(which === 'fengtiebi' ? 0.55 : 0.42);
    sh.position.set(stopPos.x, 0.025, stopPos.z);
    sh.visible = which !== 'huanyue';
    this.stage.root.add(sh);

    let prop: THREE.Group | null = null;
    let anvilPos: THREE.Vector3 | null = null;
    let cartPos: THREE.Vector3 | null = null;
    let exitPos = safeSpot(stopPos.x + side * 5.2, stopPos.z - 2.4, 0.65);

    let introShots;
    if (which === 'fengtiebi') {
      anvilPos = safeSpot(stopPos.x + side * 1.45, stopPos.z - 1.55, 0.85);
      const startPos = safeSpot(anvilPos.x + side * 0.45, anvilPos.z - 0.85, 0.65);
      // Pick an unobstructed village exit spot ~3.2-3.5m away (unhurried dignified stride, clear of wells & carts)
      const fengExitTries: Array<[number, number]> = [
        [stopPos.x + side * 3.0, stopPos.z - 1.5],
        [stopPos.x + side * 3.3, stopPos.z + 0.4],
        [stopPos.x + side * 3.0, stopPos.z + 1.8],
      ];
      exitPos = safeSpot(fengExitTries[0][0], fengExitTries[0][1], 0.85);
      for (const [tx, tz] of fengExitTries) {
        const cand = safeSpot(tx, tz, 0.85);
        if (this.solids.free(cand.x, cand.z, 1.05, 0.3)) { exitPos = cand; break; }
      }
      prop = buildRuinAnvilProp();
      prop.position.copy(anvilPos);
      prop.rotation.y = Math.atan2(heroSpot.x - anvilPos.x, heroSpot.z - anvilPos.z) + 0.35;
      this.stage.root.add(prop);
      sh.position.set(startPos.x, 0.025, startPos.z);
      introShots = fengFieldIntroShots(this.cineHost, actor, anvilPos, startPos, stopPos);
    } else if (which === 'huanyue') {
      // act-253 / 13h: On collapsed temple setpiece (hj_boss_temple), the north main hall & brick wall have fallen,
      // leaving the permanent carved limestone hall dais (templeHallBase: x=±[2.52..13.16], z=[-16.30..-12.66], top y=0.70m).
      // Perch Han Yue solidly atop that stone dais (clear of center gap & column stubs) instead of floating at 3.71m!
      let wallX: number;
      let wallZ: number;
      let wallY: number;
      if (this.templeSetpiece) {
        // Place Han Yue on the EAST limestone hall dais (clear of the rolled bronze bell at x=-3.6, z=3.3!)
        wallX = 4.35;
        wallZ = -14.15;
        wallY = 0.70;
      } else {
        const northGates = (this.arena?.gates ?? []).filter(g => g.along === 'x' && Math.abs(g.z - PLAY.z0) < 1.0);
        const clearOfNorthGate = (x: number) => !northGates.some(g => Math.abs(x - g.x) < g.w * 0.5 + 1.85);
        wallX = Math.max(PLAY.x0 + 3.4, Math.min(PLAY.x1 - 3.4, stopPos.x + side * 0.5));
        if (!clearOfNorthGate(wallX)) {
          const cands = [stopPos.x + side * 3.6, stopPos.x - side * 3.6, PLAY.x0 + 4.4, PLAY.x1 - 4.4]
            .map(x => Math.max(PLAY.x0 + 3.2, Math.min(PLAY.x1 - 3.2, x)));
          const ok = cands.find(clearOfNorthGate);
          if (ok != null) wallX = ok;
        }
        const wallGap = this.arena?.wall.gap ?? 0.1;
        wallZ = PLAY.z0 - wallGap - 0.24;
        if (this.grid) {
          let zProbe = Math.max(PLAY.z0 + 4.5, stopPos.z - 1.0);
          while (zProbe > PLAY.z0 - 0.4 && this.grid.at(wallX, zProbe) !== OUT) zProbe -= 0.25;
          wallZ = zProbe - 0.24;
        }
        wallY = wallHOf(this.arena?.style ?? styleOf(this.locale)) + 0.21;
      }
      const wallPos = V3(wallX, wallY, wallZ);
      // Choose an unobstructed courtyard landing zone ~2.6-3.1m north of stopPos clear of oil jars / pots & fallen temple bell
      const landTries: Array<[number, number]> = this.templeSetpiece
        ? [
          [2.8, -8.2],
          [1.6, -8.4],
          [3.4, -7.4],
          [0.8, -7.8],
        ]
        : [
          [wallX - side * 0.25, wallZ + 3.6],
          [wallX - side * 1.05, wallZ + 3.8],
          [wallX + side * 0.75, wallZ + 3.9],
          [wallX - side * 0.25, wallZ + 4.4],
        ];
      let landPos = safeSpot(landTries[0][0], landTries[0][1], 0.75);
      for (const [lx, lz] of landTries) {
        const cand = safeSpot(lx, lz, 0.75);
        if (this.solids.free(cand.x, cand.z, 1.35, 0.3)) { landPos = cand; break; }
      }
      exitPos = safeSpot(stopPos.x + side * 3.0, stopPos.z + 1.6, 0.72);
      introShots = huanyueFieldIntroShots(this.cineHost, actor, wallPos, landPos, stopPos);
    } else {
      // Pick an unobstructed Luoyang street spot clear of lantern posts & crates for the burning overturned prison cart
      const cartTries: Array<[number, number]> = [
        [stopPos.x + side * 1.95, stopPos.z - 2.05],
        [stopPos.x + side * 2.35, stopPos.z - 1.25],
        [stopPos.x + side * 1.45, stopPos.z - 2.65],
      ];
      cartPos = safeSpot(cartTries[0][0], cartTries[0][1], 1.15);
      for (const [tx, tz] of cartTries) {
        const cand = safeSpot(tx, tz, 1.15);
        if (this.solids.free(cand.x, cand.z, 1.35, 0.3)) { cartPos = cand; break; }
      }
      exitPos = safeSpot(stopPos.x + side * 3.0, stopPos.z + 1.6, 0.72);
      const toHero = V3(stopPos.x - cartPos.x, 0, stopPos.z - cartPos.z);
      if (toHero.lengthSq() < 0.01) toHero.set(-side, 0, 1);
      toHero.normalize();
      prop = buildPrisonCartProp();
      prop.position.copy(cartPos);
      // Orient busted-open front iron gate (+z local) directly toward Liu Bai so Lu Zhao visibly steps straight out!
      prop.rotation.y = Math.atan2(toHero.x, toHero.z);
      this.stage.root.add(prop);
      const emergeStart = safeSpot(cartPos.x + toHero.x * 1.05, cartPos.z + toHero.z * 1.05, 0.6);
      sh.position.set(emergeStart.x, 0.025, emergeStart.z);
      introShots = luzhaoFieldIntroShots(this.cineHost, actor, cartPos, emergeStart, stopPos);
    }

    const snapStand = () => {
      actor.vault = undefined;
      actor.walkPh = undefined;
      actor.walkW = 0;
      actor.tap = undefined;
      actor.field = true;
      actor.stand = true;
      actor.home.copy(stopPos);
      actor.off.set(0, 0, 0);
      actor.root.position.copy(stopPos);
      actor.yaw = faceHeroYaw;
      actor.root.rotation.y = faceHeroYaw;
      sh.visible = true;
      sh.position.set(stopPos.x, 0.025, stopPos.z);
      h.pos.copy(heroSpot);
      h.a.place(heroSpot, Math.atan2(stopPos.x - heroSpot.x, stopPos.z - heroSpot.z));
    };

    const midX = (heroSpot.x + stopPos.x) * 0.5, midZ = (heroSpot.z + stopPos.z) * 0.5;
    const cutFieldCam = (shotMode: 'two' | 'hero' | 'npc') => {
      const dx = stopPos.x - heroSpot.x, dz = stopPos.z - heroSpot.z;
      const l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
      let nx = -fz, nz = fx; if (nz < 0) { nx = -nx; nz = -nz; }
      if (shotMode === 'hero') {
        this.cutCam(
          [heroSpot.x + fx * 3.1 + nx * 3.4, 2.55, heroSpot.z + fz * 3.1 + nz * 3.4],
          [heroSpot.x * 0.68 + midX * 0.32, 1.02, heroSpot.z * 0.68 + midZ * 0.32],
          37,
          { drift: [-nx * 0.16, -0.02, -nz * 0.16], fovDrift: -0.9 },
        );
      } else if (shotMode === 'npc') {
        this.cutCam(
          [stopPos.x - fx * 3.1 + nx * 3.4, 2.60, stopPos.z - fz * 3.1 + nz * 3.4],
          [stopPos.x * 0.68 + midX * 0.32, 1.05, stopPos.z * 0.68 + midZ * 0.32],
          37,
          { drift: [nx * 0.16, -0.02, nz * 0.16], fovDrift: -0.9 },
        );
      } else {
        this.cutCam(
          [midX + nx * 5.2, 3.05, midZ + nz * 5.2 + 1.0],
          [midX, 1.02, midZ],
          38,
          { drift: [-nx * 0.20, -0.04, -nz * 0.20], fovDrift: -0.9 },
        );
      }
    };

    try {
      // Phase 1: Full multi-shot cinematic field entrance
      await this.cine(introShots, snapStand);
      snapStand();

      // Phase 2: Interactive 2-choice confrontation dialogue with restrained calm 3D acting & prop atmosphere
      if (!this.storySkip && !this.pendingStoryJump) {
        let arrT = 0, arrCoil = 0.45, hiltGuard = true;
        let npcLean = 0, npcLeanTarget = 0, fxAcc = 0;
        h.scriptPose = () => heroHandOnHiltPose(h.a, arrT, arrCoil);
        this.talkTick = (dt: number) => {
          arrT += dt;
          npcLean += (npcLeanTarget - npcLean) * Math.min(1, dt * 3.2);
          actor.update(dt);
          sh.position.set(actor.home.x, 0.025, actor.home.z);
          const b = actor.bones;
          if (b.spine && Math.abs(npcLean) > 0.005) b.spine.rotation.x += 0.06 * npcLean;
          fxAcc += dt;
          if (fxAcc >= 0.14) {
            fxAcc = 0;
            if (anvilPos) fxEmbers(anvilPos.clone().add(V3(0.2, 0.45, 0)), 0xff8a30, 2, { r: 0.45, up: 1.7, life: 0.9 });
            if (cartPos) fxEmbers(cartPos.clone().add(V3(0.4, 0.95, 0)), 0xff8628, 3, { r: 0.65, up: 2.3, life: 1.0 });
          }
        };

        cutFieldCam('two');
        await frames(2);
        await this.talk(ARRIVAL_FIELD_BY_NPC[which], (idx, l) => {
          if (l.who === 'jiangjin') {
            if (/先斩你/.test(l.text)) { cue('sheathe', 0.65); arrCoil = 0.08; }
            cutFieldCam('hero');
          } else if (l.who === which) {
            npcLeanTarget = which === 'luzhao' ? 0.42 : which === 'fengtiebi' ? 0.28 : -0.18;
            cutFieldCam(idx === 0 ? 'two' : 'npc');
          }
        }, (opt) => {
          if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
          if (!hiltGuard) {
            hiltGuard = true;
            h.scriptPose = () => heroHandOnHiltPose(h.a, arrT, arrCoil);
          }
          if (opt.id === 'arr_feng_blade') {
            arrCoil = 0.10; npcLeanTarget = 0.55;
            cue('bladeRing', 0.55); fxSparks(heroSpot.clone().setY(0.95), 0xffe8a4, 10, 2.8); cutFieldCam('two');
          } else if (opt.id === 'arr_feng_guard') {
            arrCoil = 0.65; npcLeanTarget = -0.28;
            cue('parry', 0.70); shake(0.12); fxSparks(stopPos.clone().setY(0.95), 0xffb040, 14, 4.0); cutFieldCam('hero');
          } else if (opt.id === 'arr_hy_warn') {
            arrCoil = 0.72; npcLeanTarget = 0.35;
            cue('bladeRing', 0.68); shake(0.10); fxSparks(heroSpot.clone().setY(0.94), 0xffe698, 12, 3.2); cutFieldCam('two');
          } else if (opt.id === 'arr_hy_ask') {
            arrCoil = 0.35; npcLeanTarget = -0.28;
            cue('draw', 0.52); fxSparks(stopPos.clone().setY(1.05), 0xdceeff, 10, 3.0); cutFieldCam('npc');
          } else if (opt.id === 'arr_lz_deal') {
            arrCoil = 0.22; npcLeanTarget = 0.65; cutFieldCam('two');
          } else if (opt.id === 'arr_lz_doubt') {
            arrCoil = 0.58; npcLeanTarget = -0.22;
            fxRing(heroSpot.clone().setY(0.06), 0xeef4ff, 1.9, { life: 0.65, width: 0.07 }); cutFieldCam('hero');
          }
        });
        this.talkTick = null;
        h.scriptPose = null;
        this.releaseCutCam(true);
      }

      // Phase 3: Grounded, dignified exit stride off stage (never teleporting or floating out!)
      if (!this.storySkip && !this.pendingStoryJump) {
        sh.visible = false;
        const exitShots = which === 'fengtiebi'
          ? fengFieldExitShots(this.cineHost, actor, exitPos)
          : which === 'huanyue'
            ? huanyueFieldExitShots(this.cineHost, actor, exitPos)
            : luzhaoFieldExitShots(this.cineHost, actor, exitPos, cartPos ?? stopPos);
        await this.cine(exitShots);
      }

      seeOnce('met_' + which);
      saveProfile();
      if (which === 'fengtiebi') this.feed.push('boon', () => '冯铁臂已往城外古窑去 · 回据点可启建锻坊', 0, 'met:feng');
      else if (which === 'huanyue') this.feed.push('boon', () => '韩越扛走旧刀架往古窑去 · 回据点可立刀廊试锋碑', 0, 'met:hy');
      else this.feed.push('boon', () => '卢昭已往嵩山古窑去 · 回据点可启建竹溪药圃', 0, 'met:lz');
    } finally {
      this.talkTick = null;
      h.scriptPose = null;
      this.releaseCutCam();
      actor.dispose();
      sh.parent?.remove(sh);
      prop?.parent?.remove(prop);
      if (this.storySkip || this.pendingStoryJump) {
        this.musicHold = null;
      } else if (bgm === 'bgm_coldopen') {
        // Hold calm temple aftermath while choosing reward & walking out to Act 2 Luoyang (released cleanly in leave())
        this.musicHold = 'bgm_calm';
        void audio.playMusic('bgm_calm', 1.8);
      } else {
        this.musicHold = bgm;
      }
      this.noTalk = false;
    }
  }
  /** Grant a hideout/general keepsake on first unlock with banner + toast */
  private grantKeepsake(id: KeepsakeId) {
    const p = profile();
    if (!unlockKeepsake(p, id)) return false;
    saveProfile();
    const ks = KEEPSAKES[id];
    cue('reveal', 0.9);
    this.banner.show(msg`获得信物 · ${ks.name}`, msg`可回古窑信物匣佩戴 · ${ks.owner}所赠`, 2.2, ks.col);
    this.feed.push('boon', () => msg`信物 · ${ks.name}`, 0, 'ks:' + id);
    this.refreshHideoutProps();
    return true;
  }
  /** act-182 / act-246: play full portrait greeting ONLY on first-ever interaction with an NPC; uses slow-burn 3-tier relationship lines & prologue choice memory! */
  private async greetNpcOnce(id: string, line?: string) {
    const text = line ?? pickNpcLine(id, profile());
    if (!text) return;
    if (seeOnce('greet_' + id)) {
      saveProfile();
      await this.talk([{ who: id, text }]);
    } else {
      const npc = this.npcs.find(n => n.id === id);
      if (npc) (this.barks ??= new Barks(this.L)).say(() => npc.a.head(), text);
    }
  }
  /** act-246: Check whether Du Wu's next hideout bond scene (0..3) has met its real gameplay pacing gate (never triggers bond_1 at runs=0 before her coat is even torn!) */
  private nextEligibleDuwuBond(p: Profile): number {
    const down = bossesDown(p.seen ?? {});
    const bestReg = p.bestRegion ?? 0;
    if (!p.seen['duwu_bond_1']) return p.runs >= 1 ? 0 : -1;
    if (!p.seen['duwu_bond_2']) return (p.runs >= 2 || bestReg >= 1 || down >= 1) ? 1 : -1;
    if (!p.seen['duwu_bond_3']) return (bestReg >= 1 || down >= 1 || p.runs >= 3) ? 2 : -1;
    if (!p.seen['duwu_bond_4']) return (bestReg >= 2 || down >= 2 || p.runs >= 4) ? 3 : -1;
    return -1;
  }
  /** a word with someone at the hideout; 落成工碑 builds a new wing, 文家刀廊/冯铁臂 unified 3-tab forge, 信物匣 equips keepsakes, 复仇碑 views vengeance names, 竹溪药圃 plants/harvests */
  private async npcTalk(id: string) {
    if (id.startsWith('zone_')) { await this.buildHideoutZone(id.slice(5) as HideoutZoneId); return; }
    if (id.startsWith('garden_')) { await this.gardenInteract(Number(id.slice(7))); return; }
    if (id === 'weaponRack') { await this.forgeHubMenu(0); return; }
    if (id === 'keepsakeBox') { await this.keepsakeMenu(); return; }
    if (id === 'lantern') { await this.lanternMenu(); return; }
    if (id === 'trialStele') { await this.trialSandboxMenu(); return; }
    if (id === 'north_gate_locked') {
      await this.talk([
        { who: 'jiangjin', text: '官军铁链封死了北道。先去南边讨债。' },
      ]);
      return;
    }
    if (id === 'duwu' || id === 'duwu_memorial') {
      if (id === 'duwu' && !this.duwuBondedThisVisit) {
        const p = profile();
        const nextBond = this.nextEligibleDuwuBond(p);
        if (nextBond >= 0 && DUWU_BONDS[nextBond]?.length) {
          this.duwuBondedThisVisit = true;
          seeOnce(`duwu_bond_${nextBond + 1}`);
          p.bonds['duwu'] = (p.bonds['duwu'] ?? 0) + 1;
          saveProfile();
          await this.playDuwuBondInteractive(nextBond);
        }
      }
      await this.mealMenu();
      this.grantKeepsake('duwu');
      return;
    }
    if (id === 'luzhao') {
      await this.greetNpcOnce('luzhao', pickNpcLine('luzhao', profile()));
      await this.divineOrArchiveMenu('luzhao');
      this.grantKeepsake('luzhao');
      return;
    }
    if (id === 'huanyue') {
      await this.greetNpcOnce('huanyue', pickNpcLine('huanyue', profile()));
      await this.trialSandboxMenu();
      return;
    }
    await this.greetNpcOnce(id);
    if (id === 'fengtiebi') {
      await this.forgeHubMenu(0);
      this.grantKeepsake('fengtiebi');
    } else if (id === 'sunao') {
      await this.arcanaMenu();
      this.grantKeepsake('sunao');
    }
  }
  /** act-182: 文家刀廊 delegates directly to 冯铁臂锻坊 Tab 0 (名刀佩换) so blade switching & tempering live cleanly in one 3-tab hub */
  private async weaponRackMenu() {
    await this.forgeHubMenu(0);
  }
  /** act-132: 竹溪梯田药圃交互 — 成熟一键收获 / 空地选种播种 / 荒地开垦 / 生长中查看双轨进度 */
  private async gardenInteract(idx: number) {
    const p = profile(), now = Date.now(), { state } = ensureGarden(p, now);
    const gp = HIDEOUT.gardenPlots[idx];
    if (!gp) return;
    if (!isPlotUnlocked(p, idx)) {
      const cost = PLOT_COSTS[idx];
      if (!cost || idx !== state.unlocked) {
        cue('click', 0.5);
        this.banner.show('荒地药畦', '请按顺序先开垦前一块药畦', 1.4, '#d8c8a8');
        return;
      }
      const curName = cost.cur === 'herb' ? '药引' : '残铁';
      const afford = canUnlockPlot(p, idx);
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const ch = await this.cards.open([
        {
          boon: {
            id: 'gd_unlock', school: 'md' as never,
            name: msg`荒畦 ${idx + 1}`,
            desc: [msg`${curName} ${cost.n}`, afford ? '开垦此畦，多种一株灵草' : msg`${curName}不足`],
            col: afford ? '#8effb0' : '#8a8278', glyph: SPROUT,
            tag: afford ? msg`${cost.n}${curName}` : '不足',
            locked: !afford,
          } as CardBoon,
          tier: afford ? 2 : 0,
        },
      ], {
        leave: true,
        header: { title: '开垦药畦', col: '#90f0a8' },
        wallet: { iron: p.iron, herb: p.herb, focus: cost.cur },
        footer: uiLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (ch === 0 && unlockPlot(p, idx)) {
        saveProfile();
        this.refreshHideoutProps();
        fxSmoke(V3(gp.x, 0.35, gp.z), 0x8a785c, 12, { r: 0.9, spd: 1.2, up: 0.7, s: 0.45, life: 0.8 });
        cue('reveal', 0.85);
        this.banner.show('药畦已开垦', '', 1.2, '#8effb0');
      }
      return;
    }

    const plot = state.plots[idx];
    if (plot) {
      const st = plotStatus(plot, now);
      const def = SEEDS[plot.seed];
      if (st.done) {
        if (isPremiumEdition()) {
          // Steam buy-to-play: instant clean harvest (6 unlocked plots automatically trigger Bamboo Abundance bonus!)
          const res = harvestPlot(p, idx, now, false);
          if (res) {
            saveProfile();
            this.refreshHideoutProps();
            const lush = !!res.abundant;
            fxFlare(V3(gp.x, 0.85, gp.z), res.seed.col, lush ? 2.8 : 2.2, 0.6);
            fxEmbers(V3(gp.x, 0.6, gp.z), res.seed.col, lush ? 24 : 16, { r: 0.9, up: 1.9, life: 0.95 });
            fxRing(V3(gp.x, 0.08, gp.z), res.seed.col, 2.5, { life: 0.75, width: 0.07 });
            cue('coin', 1);
            const parts: string[] = [];
            if (res.herb > 0) parts.push(msg`药引 +${res.herb}`);
            if (res.iron > 0) parts.push(msg`残铁 +${res.iron}`);
            if (res.bonusSeed) parts.push(msg`赠种×1`);
            if (res.buff && res.seed.buffName) parts.push(msg`下局「${res.seed.buffName}」`);
            this.banner.show(msg`${lush ? '丰饶采收' : '收获'} · ${res.seed.name}`, parts.join(' · '), 2.4, lush ? '#ffe478' : res.seed.hex);
          }
          return;
        }
        // act-169 (F2P): 成熟采收提供「直接采收」与「添油丰收 · 观影双倍收成」
        const baseDesc = [def.herb > 0 ? msg`药引 +${def.herb}` : '', def.iron > 0 ? msg`残铁 +${def.iron}` : '', def.buffName ? msg`赠「${def.buffName}」` : ''].filter(Boolean).join(' · ');
        const dblDesc = [def.herb > 0 ? msg`药引 +${def.herb * 2}` : '', def.iron > 0 ? msg`残铁 +${def.iron * 2}` : '', msg`另回赠${def.name}种×1`].filter(Boolean).join(' · ');
        const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
        const pick = await this.cards.open([
          {
            boon: {
              id: 'gd_harv_1', school: 'md' as never,
              name: msg`直接采收 · ${def.name}`,
              desc: [baseDesc, '不观影直接收入行囊'],
              col: def.hex, glyph: SPROUT, tag: '直接采收',
            } as CardBoon,
            tier: 1,
          },
          {
            boon: {
              id: 'gd_harv_2', school: 'fg' as never,
              name: msg`添油丰收 · 双倍${def.name}`,
              desc: [dblDesc, '观影一则即享双倍收成，并计入长明灯灯油'],
              col: '#ffe478', glyph: SPROUT, tag: '观影双倍',
            } as CardBoon,
            tier: 2,
          },
        ], {
          leave: true,
          header: { title: msg`竹溪药圃 · ${def.name}已熟`, sub: '可直接采收，或观影添油享双倍丰收', col: '#ffe478' },
          wallet: { iron: p.iron, herb: p.herb },
          footer: uiLeaveFooter(),
        });
        this.phase = was; this.hud.on = true;
        if (pick < 0) return;
        let dbl = false;
        if (pick === 1) {
          const ok = await this.watchAd('garden_double', msg`竹溪药圃 · 丰收翻倍`, msg`${def.name} 双倍收成并回赠 1 枚同种灵种`);
          if (!ok) return;
          dbl = true;
        }
        const res = harvestPlot(p, idx, now, dbl);
        if (res) {
          saveProfile();
          this.refreshHideoutProps();
          fxFlare(V3(gp.x, 0.85, gp.z), res.seed.col, dbl ? 2.8 : 2.2, 0.6);
          fxEmbers(V3(gp.x, 0.6, gp.z), res.seed.col, dbl ? 24 : 16, { r: 0.9, up: 1.9, life: 0.95 });
          fxRing(V3(gp.x, 0.08, gp.z), res.seed.col, 2.5, { life: 0.75, width: 0.07 });
          cue('coin', 1);
          const parts: string[] = [];
          if (res.herb > 0) parts.push(msg`药引 +${res.herb}`);
          if (res.iron > 0) parts.push(msg`残铁 +${res.iron}`);
          if (res.bonusSeed) parts.push(msg`赠种×1`);
          if (res.buff && res.seed.buffName) parts.push(msg`下局「${res.seed.buffName}」`);
          this.banner.show(msg`${dbl ? '双倍丰收' : '收获'} · ${res.seed.name}`, parts.join(' · '), 2.4, dbl ? '#ffe478' : res.seed.hex);
        }
        return;
      }
      if (isPremiumEdition()) {
        // Steam buy-to-play: pure room-driven growth + optional herb irrigation (+2 combat rooms, zero ads / zero daily cap)
        const canWater = p.herb >= GARDEN_WATER_HERB_COST;
        const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
        const ch = await this.cards.open([
          {
            boon: {
              id: 'gd_wait', school: 'md' as never,
              name: msg`${def.name} · 生长中`,
              desc: [msg`还差 ${st.leftSteps} 间战斗屋成熟`, '每通关一间战斗屋推进一格'],
              col: def.hex, glyph: SPROUT, tag: msg`${st.stepsDone}/${st.stepsTotal}`,
            } as CardBoon,
            tier: 0,
          },
          {
            boon: {
              id: 'gd_water', school: 'fg' as never,
              name: '引溪活水 · 药泉灌溉',
              desc: [msg`消耗 ${GARDEN_WATER_HERB_COST} 药引灌溉此畦，立刻推进 2 间屋生长进度`, canWater ? '随时可浇灌，无次数限制' : '药引不足'],
              col: canWater ? '#8effd8' : '#7e7872', glyph: SPROUT,
              tag: msg`${GARDEN_WATER_HERB_COST}药引`,
              locked: !canWater,
            } as CardBoon,
            tier: canWater ? 2 : 0,
          },
        ], {
          leave: true,
          header: { title: msg`竹溪药圃 · ${def.name}`, sub: '随局内战斗清房自然生长，亦可用药引灌溉加速', col: def.hex },
          wallet: { iron: p.iron, herb: p.herb, focus: 'herb' },
          footer: uiLeaveFooter(),
        });
        this.phase = was; this.hud.on = true;
        if (ch === 1) {
          const wRes = waterPlotWithHerb(p, idx, now);
          if (!wRes) { cue('deny', 0.45); return; }
          saveProfile();
          this.refreshHideoutProps();
          fxFlare(V3(gp.x, 0.7, gp.z), 0x7effd8, 2.2, 0.5);
          fxRing(V3(gp.x, 0.08, gp.z), 0x7effd8, 2.3, { life: 0.7, width: 0.07 });
          cue('reveal', 0.9);
          this.banner.show(
            msg`药泉灌溉 · ${def.name}`,
            wRes.ripened ? '灵植已熟，可立刻采收' : '长势喜人，生长进度推进两格',
            2.0,
            '#8effd8',
          );
        }
        return;
      }
      // B2 (F2P): 生长中作物提供「引溪活水 · 观影立刻催熟」（每日限 3 次）
      const leftDaily = gardenSpeedLeft(p, now);
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const ch = await this.cards.open([
        {
          boon: {
            id: 'gd_wait', school: 'md' as never,
            name: msg`${def.name} · 生长中`,
            desc: [msg`还差 ${st.leftSteps} 间战斗屋，或静候 ${st.leftMins} 分钟自然成熟`, '离开继续历练'],
            col: def.hex, glyph: SPROUT, tag: msg`${st.stepsDone}/${st.stepsTotal}`,
          } as CardBoon,
          tier: 0,
        },
        {
          boon: {
            id: 'gd_speed', school: 'fg' as never,
            name: '引溪活水 · 立刻催熟',
            desc: [leftDaily > 0 ? msg`观影一则引竹溪活水浇灌，立刻催熟此畦（今日剩 ${leftDaily}/${GARDEN_SPEED_DAILY_MAX} 次）` : '今日引溪次数已用尽，明日再来', '催熟后即可立刻采收'],
            col: leftDaily > 0 ? '#8effd8' : '#7e7872', glyph: SPROUT,
            tag: leftDaily > 0 ? msg`观影 · 剩${leftDaily}次` : '今日已满',
            locked: leftDaily <= 0,
          } as CardBoon,
          tier: leftDaily > 0 ? 2 : 0,
        },
      ], {
        leave: true,
        header: { title: msg`竹溪药圃 · ${def.name}`, sub: '战斗通关与离线皆可自然生长，亦可引溪活水催熟', col: def.hex },
        footer: uiLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (ch === 1 && leftDaily > 0) {
        const ok = await this.watchAd('garden_speed', '竹溪药圃 · 引溪催熟', msg`引竹溪活水立刻催熟「${def.name}」`);
        if (ok && consumeGardenSpeed(p, now) && ripenPlotNow(p, idx, now)) {
          saveProfile();
          this.refreshHideoutProps();
          fxFlare(V3(gp.x, 0.7, gp.z), 0x7effd8, 2.2, 0.5);
          fxRing(V3(gp.x, 0.08, gp.z), 0x7effd8, 2.3, { life: 0.7, width: 0.07 });
          cue('reveal', 0.9);
          this.banner.show(msg`引溪催熟 · ${def.name}`, '灵植已熟，可立刻采收', 2.0, '#8effd8');
        }
      }
      return;
    }

    // Empty unlocked plot: open 2×2 seed-planting card board + Steam herb rare seed exchange / F2P ad rare seed card
    const premiumGarden = isPremiumEdition();
    const useRt = realTimeGardenEnabled();
    const leftSeedDaily = premiumGarden ? 0 : gardenSpeedLeft(p, now);
    const canBuyRare = premiumGarden && p.herb >= GARDEN_RARE_SEED_HERB_COST;
    const cards: BoonPick[] = SEED_ORDER.map(sid => {
      const def = SEEDS[sid], cnt = state.seeds[sid] ?? 0, steps = seedStepsFor(sid, useRt);
      return {
        boon: {
          id: 'seed_' + sid, school: 'md' as never,
          name: msg`${def.name} ×${cnt}`,
          desc: [def.desc, def.buffDesc ?? ''],
          col: cnt > 0 ? def.hex : '#7e7872', glyph: SPROUT,
          tag: cnt > 0 ? (useRt ? msg`${steps}屋/${steps * def.minsPerStep}分` : msg`${steps}间屋`) : '缺种',
          locked: cnt <= 0,
        } as CardBoon,
        tier: cnt > 0 ? (def.buff ? 2 : 1) : 0,
      };
    });
    if (premiumGarden) {
      cards.push({
        boon: {
          id: 'seed_buy_rare', school: 'fg' as never,
          name: '药棚换奇种',
          desc: [msg`消耗 ${GARDEN_RARE_SEED_HERB_COST} 药引换取 霜魂莲 或 九叶玄芝 ×1`, gardenAbundanceActive(p) ? '六畦全开 · 丰饶采收已生效' : '开垦全部六畦永久解锁丰饶采收'],
          col: canBuyRare ? '#e0a8ff' : '#7e7872', glyph: SPROUT,
          tag: msg`${GARDEN_RARE_SEED_HERB_COST}药引`,
          locked: !canBuyRare,
        } as CardBoon,
        tier: canBuyRare ? 2 : 0,
      });
    } else if (leftSeedDaily > 0) {
      cards.push({
        boon: {
          id: 'seed_ad_rare', school: 'fg' as never,
          name: '引溪求奇种',
          desc: [msg`观影获赠 霜魂莲 或 九叶玄芝 稀有灵种 ×1`, msg`与引溪催熟共享次数 · 今日剩 ${leftSeedDaily}/${GARDEN_SPEED_DAILY_MAX} 次`],
          col: '#e0a8ff', glyph: SPROUT, tag: '观影赠种',
        } as CardBoon,
        tier: 2,
      });
    }
    const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
    const sel = await this.cards.open(cards, {
      leave: true, layout: 'grid2',
      header: { title: '竹溪药圃 · 播种', sub: useRt ? '通屋与离线皆可渐次成熟' : '每通关一间战斗屋自动生长一格', col: '#90f0a8' },
      wallet: { iron: p.iron, herb: p.herb, focus: 'herb' },
      footer: uiLeaveFooter(),
    });
    this.phase = was; this.hud.on = true;
    if (sel < 0) return;
    if (sel === SEED_ORDER.length && premiumGarden) {
      const rare = buyRareSeedWithHerb(p);
      if (!rare) { cue('deny', 0.45); return; }
      saveProfile();
      cue('reveal', 0.85);
      this.banner.show(msg`换得奇种 · ${SEEDS[rare].name}`, '已放入药囊，可立即播下', 2.0, SEEDS[rare].hex);
      return;
    }
    if (sel === SEED_ORDER.length && leftSeedDaily > 0) {
      const ok = await this.watchAd('garden_seed', '竹溪药圃 · 引溪求奇种', '获赠稀有灵种（霜魂莲或九叶玄芝）×1');
      if (ok && consumeGardenSpeed(p, now)) {
        const rare: 'frostlotus' | 'xuanzhi' = Math.random() < 0.55 ? 'frostlotus' : 'xuanzhi';
        addSeed(p, rare, 1);
        saveProfile();
        cue('reveal', 0.85);
        this.banner.show(msg`获赠奇种 · ${SEEDS[rare].name}`, '已放入药囊，可立即播下', 2.0, SEEDS[rare].hex);
      }
      return;
    }
    if (sel >= SEED_ORDER.length) return;
    const chosen = SEED_ORDER[sel];
    if (!plantSeed(p, idx, chosen, Date.now())) {
      cue('deny', 0.45);
      this.banner.show('缺种', '清房 / 秘藏获种', 1.3, '#d0a890');
      return;
    }
    saveProfile();
    this.refreshHideoutProps();
    fxSmoke(V3(gp.x, 0.3, gp.z), 0x6a8a4c, 10, { r: 0.7, spd: 1.0, up: 0.6, s: 0.4, life: 0.7 });
    cue('reveal', 0.75);
    const def = SEEDS[chosen], steps = seedStepsFor(chosen, useRt);
    this.banner.show(def.name, useRt ? msg`${steps}屋 · ${steps * def.minsPerStep}分` : msg`${steps}间战斗屋成熟`, 1.4, def.hex);
  }
  /** act-125 / act-136: 乌漆铜扣信物匣 — 4×2 Hades-style showcase grid + large bottom detail panel */
  private async keepsakeMenu() {
    let focusIdx = Math.max(0, KEEPSAKE_ORDER.indexOf(equippedKeepsake(profile(), this.dbgAllWeapons) as KeepsakeId));
    let instant = false;
    for (;;) {
      const p = profile(), cur = equippedKeepsake(p, this.dbgAllWeapons);
      const cards: BoonPick[] = KEEPSAKE_ORDER.map(id => {
        const ks = KEEPSAKES[id], unl = isKeepsakeUnlocked(p, id, this.dbgAllWeapons), eq = cur === id;
        const st = keepsakeStar(p, id);
        return {
          boon: {
            id: 'ks_' + id, school: 'mr' as never,
            name: ks.name,
            desc: [unl ? ks.effect(st) : ks.source, ''],
            col: unl ? ks.col : '#7e7872', glyph: ks.glyph,
            locked: !unl,
            ksInfo: { shortName: ks.name, stars: st, unlocked: unl, equipped: eq },
          } as CardBoon,
          tier: eq ? 2 : unl ? 1 : 0,
        };
      });
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const i = await this.cards.open(cards, {
        leave: true, layout: 'keepsake', instant, initialFocus: focusIdx,
        header: { title: '信物匣', sub: '限佩一件 · 通屋升星', col: '#8effd0', accent: '#62b898' },
        keepsakeDetail: idx => {
          const kid = KEEPSAKE_ORDER[idx], ks = KEEPSAKES[kid];
          const unl = isKeepsakeUnlocked(p, kid, this.dbgAllWeapons), eq = cur === kid;
          const st = keepsakeStar(p, kid), rms = keepsakeRooms(p, kid);
          const nextNeed = st === 1 ? KEEPSAKE_STARS[0] : st === 2 ? KEEPSAKE_STARS[1] : null;
          const prog = !unl ? ks.source : nextNeed != null ? msg`升星 ${rms}/${nextNeed} 屋` : '★★★ 圆满';
          return {
            title: msg`${ks.owner} · ${ks.name}`,
            badge: !unl ? '未获赠' : eq ? '佩戴中' : '已获赠',
            badgeCol: !unl ? '#9a929c' : eq ? '#ffe278' : '#88e8b8',
            stars: unl ? st : 0,
            starsMax: 3,
            line1: ks.effect(unl ? st : 1),
            line2: prog,
            action: !unl ? '未解锁' : eq ? '卸下' : '佩戴',
            accent: !unl ? '#666070' : eq ? '#ffd872' : ks.col,
          };
        },
        footer: uiLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (i < 0 || i >= KEEPSAKE_ORDER.length) return;
      focusIdx = i; instant = true;
      const kid = KEEPSAKE_ORDER[i], ks = KEEPSAKES[kid];
      if (!isKeepsakeUnlocked(p, kid, this.dbgAllWeapons)) {
        cue('deny', 0.45);
        continue;
      }
      const nextId = cur === kid ? null : kid;
      equipKeepsake(p, nextId, this.dbgAllWeapons); saveProfile();
      this.refreshHideoutProps();
      cue('reveal', 0.8);
    }
  }
  /** act-149: concise Before ▶ After stat rows for Forge & Medic workbench panels */
  private metaWorkbenchStats(id: string, lv: number, maxLv: number): WorkbenchStatRow[] {
    const next = Math.min(maxLv, lv + 1), isMax = lv >= maxLv;
    switch (id) {
      case 'blade':
        return [
          { label: '斩击增伤', before: `+${lv * 5}%`, after: isMax ? undefined : `+${next * 5}%`, highlight: !isMax },
          { label: '暴击几率', before: `+${lv * 2}%`, after: isMax ? undefined : `+${next * 2}%`, highlight: !isMax },
        ];
      case 'haste':
        return [
          { label: '出刀速度', before: `+${lv * 5}%`, after: isMax ? undefined : `+${next * 5}%`, highlight: !isMax },
        ];
      case 'charge': {
        const ch = [0, 12, 22, 32];
        return [
          { label: '蓄力速度', before: `+${ch[Math.min(3, lv)]}%`, after: isMax ? undefined : `+${ch[Math.min(3, next)]}%`, highlight: !isMax },
          { label: '回气速度', before: `+${lv * 15}%`, after: isMax ? undefined : `+${next * 15}%`, highlight: !isMax },
        ];
      }
      case 'darts':
        return [
          { label: '飞镖上限', before: msg`${3 + lv}枚`, after: isMax ? undefined : msg`${3 + next}枚`, highlight: !isMax },
          { label: '装填时间', before: lv > 0 ? `-${lv * 12}%` : '标准', after: isMax ? undefined : `-${next * 12}%`, highlight: !isMax },
        ];
      case 'manual':
        return [
          { label: '开局刀谱', before: lv > 0 ? '先选一本' : '未启', after: isMax ? undefined : '先选一本', highlight: !isMax },
        ];
      case 'vigor':
        return [
          { label: '气血上限', before: `+${lv * 12}`, after: isMax ? undefined : `+${next * 12}`, highlight: !isMax },
        ];
      case 'ear':
        return [
          { label: '敌招变慢', before: lv > 0 ? msg`慢${lv * 6}%` : '常速', after: isMax ? undefined : msg`慢${next * 6}%`, highlight: !isMax },
        ];
      case 'intent':
        return [
          { label: '开场杀意', before: msg`${lv}格`, after: isMax ? undefined : msg`${next}格`, highlight: !isMax },
          { label: '开场真气', before: lv > 0 ? '半格' : '无', after: isMax ? undefined : '半格', highlight: !isMax },
        ];
      case 'leech':
        return [
          { label: '反击回血', before: msg`${lv * 3}点`, after: isMax ? undefined : msg`${next * 3}点`, highlight: !isMax },
        ];
      case 'breath':
        return [
          { label: '免死续命', before: lv > 0 ? '每局1次' : '无', after: isMax ? undefined : '每局1次', highlight: !isMax },
        ];
      default:
        return [{ label: '当前等阶', before: `${lv}/${maxLv}`, after: isMax ? undefined : `${next}/${maxLv}`, highlight: !isMax }];
    }
  }
  /** act-199: 冯铁臂 · 古窑锻坊 — 合并名刀佩换与名刀淬炼为单一「名刀」页签（3 页签精简为「名刀 · 铁炉」2 页签，对齐 v3_06） */
  private async forgeHubMenu(initialTab = 0) {
    let tab = Math.max(0, Math.min(1, initialTab === 2 ? 1 : 0));
    let focusIdx = tab === 0 ? Math.max(0, WEAPON_ORDER.indexOf(this.currentWeaponId(profile()))) : 0;
    let instant = false;
    this.menuCamTarget = 'forge';
    try {
      for (;;) {
        const p = profile(), cur = this.currentWeaponId(p), rented = p.ads?.rentWeapon as WeaponId | null | undefined;
        let switched = false, forgedInline = false;
        const tabs = {
          items: [
            { id: 'wep', label: '名刀' },
            { id: 'meta', label: '铁炉' },
          ],
          active: tab,
          onSwitch: (next: number) => {
            tab = next;
            focusIdx = next === 0 ? Math.max(0, WEAPON_ORDER.indexOf(this.currentWeaponId(p))) : 0;
            instant = true; switched = true;
            this.cards.cancelSilent();
          },
        };
        const ups = META.filter(u => u.who === 'forge');
        const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();

        const cards: BoonPick[] = tab === 0
          ? WEAPON_ORDER.map(id => {
            const w = WEAPONS[id], unl = isWeaponUnlocked(p, id, this.dbgAllWeapons), lv = weaponLevel(p, id), cost = weaponNextCost(p, id);
            const eq = cur === id, isRent = !unl && rented === id;
            const can = canForgeWeapon(p, id, this.dbgAllWeapons);
            return {
              boon: {
                id: 'wf_' + id, school: 'fg' as never, name: w.name,
                desc: [w.summary, w.special], col: unl || isRent ? w.col : '#989088', glyph: w.glyph,
                locked: false,
                workInfo: {
                  name: w.name, lv: isRent ? 0 : lv, maxLv: 3, cost, have: p.iron, cur: 'iron',
                  canAfford: can, unlocked: unl || isRent, equipped: eq, rented: isRent, theme: 'forge', weaponId: id,
                },
              } as CardBoon,
              tier: eq ? 2 : unl || isRent ? 1 : 0,
            };
          })
          : ups.map(u => {
            const lv = level(p, u.id), cost = nextCost(p, u.id), max = u.costs.length;
            const canAfford = cost != null && p.iron >= cost;
            return {
              boon: {
                id: 'mu_' + u.id, school: 'fg' as never, name: u.name,
                desc: [u.desc[0], u.desc[1]], col: canAfford ? '#ffd878' : '#989088', glyph: ANVIL,
                locked: cost != null && !canAfford,
                workInfo: { name: u.name, lv, maxLv: max, cost, have: p.iron, cur: 'iron', canAfford, theme: 'forge' },
              } as CardBoon,
              tier: cost == null ? 2 : canAfford ? 1 : 0,
            };
          });

        const i = await this.cards.open(cards, {
          leave: true, layout: 'workbench', instant, initialFocus: focusIdx,
          header: { title: '古窑锻坊', col: '#f5ede0', accent: '#c89248' },
          wallet: { iron: p.iron, herb: p.herb, focus: 'iron' },
          tabs,
          onSub: tab === 0 ? idx => {
            const wid = WEAPON_ORDER[idx], w = WEAPONS[wid];
            focusIdx = idx;
            if (!w || !forgeWeapon(p, wid, this.dbgAllWeapons)) { cue('deny', 0.45); return; }
            saveProfile();
            const newLv = weaponLevel(p, wid);
            if (this.hero && this.hero.weaponId === wid) this.hero.applyWeapon(wid, newLv);
            this.refreshHideoutProps();
            cue('bladeRing', 0.95); cue('coin', 0.7);
            instant = true; forgedInline = true;
            this.cards.cancelSilent();
          } : undefined,
          workbench: idx => {
            if (tab === 1) {
              const u = ups[idx];
              const lv = level(p, u.id), cost = nextCost(p, u.id), max = u.costs.length;
              const canAfford = cost != null && p.iron >= cost;
              return {
                theme: 'forge',
                layoutStyle: 'forge',
                title: u.name,
                sub: u.desc[0],
                lv,
                maxLv: max,
                stats: this.metaWorkbenchStats(u.id, lv, max),
                btnLabel: cost == null ? '已臻圆满' : uiPrimaryBtnLabel('开炉锻造'),
                btnCost: cost != null ? { cur: 'iron', amount: cost, have: p.iron } : undefined,
                btnEnabled: canAfford,
                accent: '#d49a4c',
              };
            }
            const wid = WEAPON_ORDER[idx], w = WEAPONS[wid];
            const unl = isWeaponUnlocked(p, wid, this.dbgAllWeapons), lv = weaponLevel(p, wid), cost = weaponNextCost(p, wid);
            const eq = cur === wid, isRent = !isPremiumEdition() && !unl && rented === wid;
            const can = canForgeWeapon(p, wid, this.dbgAllWeapons);
            const isThirst = isPremiumEdition() && unl && thirstWeapon(p, this.dbgAllWeapons) === wid;
            const rankCn = ['一', '二', '三'][Math.min(2, lv)];
            const wepTrait = wid === 'hanshan'
              ? '五段连环刀顺滑连贯，收尾重劈带出月牙刀光。'
              : msg`${w.summary}，${w.special}。`;
            return {
              theme: 'forge',
              layoutStyle: 'weapon',
              title: w.name,
              trait: unl || isRent ? wepTrait : msg`${w.unlockHint} · ${w.summary}。`,
              lv: unl ? lv : 0,
              maxLv: 3,
              stats: [],
              note: !unl && !isRent
                ? (isPremiumEdition() ? w.unlockHint : '观影可借刃试手一局')
                : isThirst
                  ? '淬锋契机 · 携此刀出征结算残铁与药引 +25%'
                  : lv >= 3
                    ? msg`圆满特技 | ${w.forgeDesc[2]}`
                    : msg`淬炼${rankCn}阶效果 | ${w.forgeDesc[lv]}`,
              btnLabel: isRent ? '借试中' : !unl ? (isPremiumEdition() ? '未夺回' : uiPrimaryBtnLabel('借试')) : eq ? '当前佩带' : uiPrimaryBtnLabel('佩带'),
              btnEnabled: (!isPremiumEdition() && !unl && !isRent) || (unl && !eq),
              subBtnLabel: !unl ? undefined : cost == null ? '三阶圆满' : uiSubBtnLabel('淬炼升阶'),
              subBtnCost: unl && cost != null ? { cur: 'iron', amount: cost, have: p.iron } : undefined,
              subBtnEnabled: unl && can,
              accent: unl ? w.col : '#6a6670',
            };
          },
          footer: uiConsoleFooter(tab === 0 ? 'forgeWeapon' : 'forgeIron'),
        });
        if (!this.cards.on) { this.phase = was; this.hud.on = true; }
        if (switched || forgedInline) continue;
        if (i < 0) return;
        focusIdx = i; instant = true;
        if (tab === 0) {
          const wid = WEAPON_ORDER[i], w = WEAPONS[wid];
          if (!w) continue;
          if (!isWeaponUnlocked(p, wid, this.dbgAllWeapons)) {
            if (isPremiumEdition()) {
              cue('deny', 0.45);
              this.banner.show(msg`尚未夺回 · ${w.name}`, w.unlockHint, 1.6, '#b8b0a8');
              continue;
            }
            if (rented === wid) {
              this.banner.show(msg`借试中 · ${w.name}`, '本局出征即携此刃上路', 1.4, w.col);
              continue;
            }
            const ok = await this.watchAd('weapon_rent', msg`冯铁臂 · 借试${w.name}`, msg`向冯铁臂借试「${w.name}」征战下一局（不替代永久夺回）`);
            if (!ok) continue;
            ensureAds(p).rentWeapon = wid;
            saveProfile();
            this.hero?.applyWeapon(wid, 0);
            this.refreshHideoutProps();
            cue('draw', 0.9); cue('bladeRing', 0.85);
            this.banner.show(msg`借刃一试 · ${w.name}`, '已暂佩一局，去试剑坪或出征试试锋芒', 2.0, w.col);
            continue;
          }
          if (p.ads) p.ads.rentWeapon = null;
          if (cur === wid && !rented) continue;
          equipWeapon(p, wid, this.dbgAllWeapons); saveProfile();
          this.hero?.applyWeapon(wid, weaponLevel(p, wid));
          this.refreshHideoutProps();
          cue('draw', 0.9); cue('bladeRing', 0.85);
        } else {
          const u = ups[i];
          if (!u || nextCost(p, u.id) == null) continue;
          if (!buy(p, u.id)) { cue('deny', 0.45); continue; }
          saveProfile(); this.mods = runMods(p); this.syncHeroMods(); cue('coin', 0.8);
        }
      }
    } finally {
      this.menuCamTarget = 'none';
      this.mods = runMods(profile()); this.syncHeroMods();
    }
  }
  /** act-125: 名刀淬炼直接入口（委托至合并锻坊名刀页签） */
  private async weaponForgeMenu() {
    await this.forgeHubMenu(0);
  }
  /** 杜五 (or 杜五的遗灶 after Xiapi) packs provisions + Steam 温一壶老酒 (herb cost or free at high bond) / F2P rewarded ad */
  private async mealMenu() {
    const p = profile(), dead = isDuwuDead(p), pick = (a: string[]) => a[Math.floor(Math.random() * a.length)], ads = ensureAds(p);
    const premium = isPremiumEdition();
    const wineCost = (p.bonds?.['duwu'] ?? 0) >= 3 || dead ? 0 : 6;
    const canWine = !premium || p.herb >= wineCost;
    if (p.meal) {
      if (ads.mealUpgraded) {
        await this.talk([dead ? { who: 'act', text: '（行囊里已备齐热茶与干粮，灶边余烬微红）' } : { who: 'duwu', text: pick(MEAL_TALK.packed) }]);
        return;
      }
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      this.menuCamTarget = 'hearth';
      let ch = -1;
      try {
        ch = await this.cards.open([
          {
            boon: {
              id: 'meal_keep', school: 'md' as never,
              name: '行囊已备妥',
              desc: ['已领免费干粮，直接出征即可', '每局出征前限领一份'],
              col: '#d8ccb4', glyph: MEAL_GLYPH[p.meal] ?? MEAL_GLYPH.feast, tag: '已备',
            } as CardBoon,
            tier: 0,
          },
          {
            boon: {
              id: 'meal_ad_wine', school: 'fg' as never,
              name: '再沏一壶热茶',
              desc: [
                '额外携带 40 铜钱，并附姜枣热茶（攻速+8% 移速+6% 攒气+20%）',
                premium
                  ? (wineCost === 0 ? '情义相托 · 免费温茶加备' : msg`消耗 ${wineCost} 药引温茶加备`)
                  : '每局出发前限一次 · 计入长明灯灯油',
              ],
              col: canWine ? '#ffe280' : '#7e7872', glyph: MEAL_GLYPH.wine,
              tag: premium ? (wineCost === 0 ? '免费温茶' : msg`${wineCost}药引`) : '观影升级',
              locked: !canWine,
            } as CardBoon,
            tier: canWine ? 2 : 0,
          },
        ], {
          leave: true,
          consoleTopBar: true,
          wallet: { iron: p.iron, herb: p.herb, coins: this.coins },
          header: dead
            ? { title: '杜五的遗灶 · 火塘行囊', col: '#ffd27a' }
            : { title: '杜五 · 火塘行囊', col: '#ffd27a' },
        });
      } finally {
        this.menuCamTarget = 'none';
        this.phase = was; this.hud.on = true;
      }
      if (ch === 1) {
        if (premium) {
          if (p.herb < wineCost) { cue('deny', 0.45); return; }
          p.herb -= wineCost;
          ads.mealUpgraded = true;
          saveProfile();
          cue('coin', 0.85);
          this.banner.show('豪华行囊已备', '下局额外携带 40 铜钱 + 姜枣热茶增益', 2.0, '#ffe280');
        } else {
          const ok = await this.watchAd('meal_upgrade', '杜五 · 再沏一壶热茶', '下一局额外带 40 铜钱并享姜枣热茶增益');
          if (ok) {
            ads.mealUpgraded = true;
            saveProfile();
            cue('coin', 0.85);
            this.banner.show('豪华行囊已备', '下局额外携带 40 铜钱 + 姜枣热茶增益', 2.0, '#ffe280');
          }
        }
      }
      return;
    }
    if (!p.meal) {
      const offerLine = pickMealOffer(p);
      if (seeOnce('greet_duwu_meal')) {
        saveProfile();
        await this.talk([dead ? { who: 'act', text: '（东南遗灶旁温着胡饼、五铢钱与姜枣热茶，白灯在晚风里轻晃）' } : { who: 'duwu', text: offerLine }]);
      } else {
        const dw = this.npcs.find(n => n.id === 'duwu');
        if (dw && !dead) (this.barks ??= new Barks(this.L)).say(() => dw.a.head(), offerLine);
      }
      const mealSubLine = (id: string) => id === 'feast'
        ? '夯实气血根基 · 本趟全程生效'
        : id === 'purse'
          ? '可在行商购秘传与砥石升阶'
          : '身轻手快出刀更疾 · 本趟全程生效';
      const cards: BoonPick[] = MEALS.map(m => ({
        boon: {
          id: 'meal_' + m.id, school: 'md' as never, name: m.name,
          desc: [m.desc, mealSubLine(m.id)],
          col: '#ffd27a', glyph: MEAL_GLYPH[m.id], tag: '免费',
        } as CardBoon,
        tier: 0,
      }));
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      this.menuCamTarget = 'hearth';
      let adInFlight = false;
      let i = -1;
      try {
        i = await this.cards.open(cards, {
          leave: true,
          consoleTopBar: true,
          wallet: { iron: p.iron, herb: p.herb, coins: this.coins },
          header: dead
            ? { title: '杜五的遗灶 · 火塘行囊', col: '#ffd27a' }
            : { title: '杜五 · 火塘行囊', col: '#ffd27a' },
          subBar: !ads.mealUpgraded ? {
            label: PAD.device === 'touch' ? '再沏一壶热茶' : PAD.device === 'pad' ? `${padName(2)} · 再沏一壶热茶` : 'F · 再沏一壶热茶',
            desc: premium
              ? (wineCost === 0 ? '情义免费温茶：额外携 40 铜钱 + 姜枣热茶增益' : msg`消耗 ${wineCost} 药引升级行囊：额外携 40 铜钱 + 姜枣热茶增益`)
              : '观影升级豪华行囊：额外携 40 铜钱 + 姜枣热茶增益',
            onTrigger: () => {
              if (adInFlight || ads.mealUpgraded) return;
              if (premium) {
                if (p.herb < wineCost) { cue('deny', 0.45); return; }
                p.herb -= wineCost;
                ads.mealUpgraded = true;
                saveProfile();
                cue('coin', 0.85);
                this.cards.clearSubBar();
                return;
              }
              adInFlight = true;
              void (async () => {
                try {
                  const ok = await this.watchAd('meal_upgrade', '杜五 · 再沏一壶热茶', '下一局额外带 40 铜钱并享姜枣热茶增益');
                  if (ok) {
                    ads.mealUpgraded = true;
                    saveProfile();
                    cue('coin', 0.85);
                    this.cards.clearSubBar();
                  }
                } finally {
                  adInFlight = false;
                }
              })();
            },
          } : undefined,
        });
      } finally {
        this.menuCamTarget = 'none';
        this.phase = was; this.hud.on = true;
      }
      const m = MEALS[i]; if (!m) return;
      p.meal = m.id; saveProfile(); cue('coin', 0.6);
      this.banner.show(
        msg`行囊已备 · ${m.name}`,
        ads.mealUpgraded ? msg`${m.desc} · 另备热茶与铜钱` : m.desc,
        1.6,
        '#ffd27a',
      );
      return;
    }
  }
  /** Settings helper: cycle through unlocked outfits (new default + classic looks + any unlocked collector outfits) */
  private cycleUnlockedOutfit() {
    const p = profile(), allFree = this.dbgAllWeapons;
    const avail = COLLECTORS.filter(c => c.cat === 'outfit' && isCollectorUnlocked(p, c.id, allFree));
    if (avail.length <= 1) return;
    const cur = activeOutfitId(p, allFree);
    const idx = avail.findIndex(c => c.value === cur);
    const next = avail[(idx + 1 + avail.length) % avail.length];
    p.wear = next.value;
    ensureAds(p).trialOutfit = null;
    saveProfile();
    void flushCloudSave();
    this.syncCollectorVisuals();
  }
  /** Current equipped outfit display name for Settings */
  private currentOutfitLabel(): string {
    const p = profile(), id = activeOutfitId(p, this.dbgAllWeapons);
    return COLLECTORS.find(c => c.cat === 'outfit' && c.value === id)?.name ?? this.wearing.name;
  }
  /** Settings helper: cycle through unlocked UI skins (iron + unlocked lacquer / bamboo) */
  private cycleUnlockedSkin() {
    const p = profile(), allFree = this.dbgAllWeapons || __DEBUG_UI__;
    const avail = SKINS.filter(id => id === 'iron' || isCollectorUnlocked(p, id === 'lacquer' ? 'skin_lacquer' : 'skin_bamboo', allFree));
    if (avail.length <= 1) {
      cue('deny', 0.45);
      this.banner.show('兵戈铁器', '于古窑长明灯添油即可解锁「汉代漆器」「竹简木牌」', 1.8, '#ffe08a');
      return;
    }
    const next = avail[(avail.indexOf(SKIN.id) + 1) % avail.length];
    p.uiSkin = next; saveProfile();
    this.cycleSkin(next);
  }
  /** Settings helper: toggle A3 剑戟片水墨滤镜 */
  private toggleInkFilterSetting() {
    const p = profile(), allFree = this.dbgAllWeapons || __DEBUG_UI__;
    if (!isCollectorUnlocked(p, 'filter_ink', allFree)) {
      cue('deny', 0.45);
      this.banner.show('剑戟水墨滤镜', '于古窑长明灯添油解锁后可随时开关', 1.8, '#f0eadc');
      return;
    }
    p.inkFilter = !p.inkFilter; saveProfile();
    this.syncCollectorVisuals();
    this.banner.show('剑戟水墨滤镜', p.inkFilter ? '已开启 · 黑白水墨留血金' : '已关闭', 1.4, '#f0eadc');
  }
  /** B4: 韩越 / 卢昭 · 酒前问一卦（Steam 消耗 8 药引 / F2P 观影定向本局首间秘传流派并保底珍品） */
  private async divineMenu(who: 'huanyue' | 'luzhao') {
    const p = profile(), ads = ensureAds(p), premium = isPremiumEdition();
    const DIVINE_HERB_COST = 8;
    const canPay = !premium || p.herb >= DIVINE_HERB_COST;
    const cur = ads.divineSchool as Archetype | null | undefined;
    const archs: Archetype[] = ['blood', 'poise', 'shadow', 'gale'];
    const cards: BoonPick[] = archs.map(a => {
      const ai = ARCH_INFO[a], picked = cur === a;
      return {
        boon: {
          id: 'div_' + a, school: 'fg' as never,
          name: picked ? msg`${ai.name}卦 · 已定` : msg`问卦 · ${ai.name}`,
          desc: [msg`本局首间秘传必出「${ai.name}」且保底珍品`, msg`贰重成势 · ${ai.b2}`],
          col: picked || canPay ? ai.col : '#7e7872', glyph: NEEDLE,
          tag: picked ? '已定向' : premium ? msg`${DIVINE_HERB_COST}药引` : '观影问卦',
          locked: !picked && !canPay,
        } as CardBoon,
        tier: picked ? 2 : canPay ? 1 : 0,
      };
    });
    const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
    const sel = await this.cards.open(cards, {
      leave: true, layout: 'grid2',
      wallet: premium ? { iron: p.iron, herb: p.herb, focus: 'herb' } : undefined,
      header: {
        title: who === 'huanyue' ? '韩越 · 酒前问一卦' : '卢昭 · 听风问一卦',
        sub: premium ? msg`消耗 ${DIVINE_HERB_COST} 药引定向本局首间秘传流派，且保底珍品` : '观影定向本局首间秘传流派，且保底珍品',
        col: '#ffd888',
      },
      footer: uiLeaveFooter(),
    });
    this.phase = was; this.hud.on = true;
    if (sel < 0 || sel >= archs.length) return;
    const chosen = archs[sel], ai = ARCH_INFO[chosen];
    if (cur === chosen) {
      this.banner.show(msg`已定卦 · ${ai.name}`, '出征首间秘传房必出该流派珍品', 1.5, ai.col);
      return;
    }
    if (premium) {
      if (p.herb < DIVINE_HERB_COST) { cue('deny', 0.45); return; }
      p.herb -= DIVINE_HERB_COST;
    } else {
      const ok = await this.watchAd('divine_school', msg`酒前问卦 · ${ai.name}`, msg`本局首间秘传必出「${ai.name}」且保底珍品`);
      if (!ok) return;
    }
    ads.divineSchool = chosen;
    saveProfile();
    cue('reveal', 0.85);
    this.banner.show(msg`卦象已定 · ${ai.name}`, '下一局首间秘传必出此流派且保底珍品', 2.0, ai.col);
  }
  /** 卢昭快捷分支：免费听风阁名录 或 听风问卦 */
  private async divineOrArchiveMenu(who: 'luzhao') {
    const premium = isPremiumEdition();
    const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
    const ch = await this.cards.open([
      {
        boon: {
          id: 'lz_archive', school: 'md' as never,
          name: '听风阁 · 江湖名录',
          desc: ['免费翻阅人物立绘、试听原声配音与五首领破阵志', '随时可查各关首领机制要诀'],
          col: '#a8e8ff', glyph: SPROUT, tag: '免费开放',
        } as CardBoon,
        tier: 2,
      },
      {
        boon: {
          id: 'lz_divine', school: 'fg' as never,
          name: '听风问一卦',
          desc: [premium ? '消耗 8 药引定向本局首间秘传流派并保底珍品' : '观影定向本局首间秘传流派并保底珍品', '每局出发前可择一流派'],
          col: '#ffd888', glyph: NEEDLE, tag: premium ? '8药引' : '观影问卦',
        } as CardBoon,
        tier: 1,
      },
    ], {
      leave: true,
      header: { title: '卢昭 · 竹溪水榭', sub: '免费翻阅听风阁江湖名录，或问卦定向开局流派', col: '#98dcff' },
      footer: uiLeaveFooter(),
    });
    this.phase = was; this.hud.on = true;
    if (ch === 0) await this.archiveMenu();
    else if (ch === 1) await this.divineMenu(who);
  }
  /** act-185: 古窑长明灯 · 专属灯笼展柜（Steam 双轨：功绩里程碑 + 残铁/药引营造；F2P 灯油轨） */
  private async lanternMenu(initialTab = 0) {
    const TAB_DEFS: Array<{ id: string; label: string; cats: CollectorItem['cat'][] }> = [
      { id: 'outfit', label: '行头', cats: ['outfit'] },
      { id: 'bladefx', label: '刀光', cats: ['bladefx'] },
      { id: 'ui', label: '界面', cats: ['skin', 'filter'] },
      { id: 'mood', label: '时辰', cats: ['mood'] },
      { id: 'decor', label: '摆件', cats: ['decor'] },
    ];
    let tab = Math.max(0, Math.min(TAB_DEFS.length - 1, initialTab)), focusIdx = 0, instant = false;
    const premium = isPremiumEdition();
    for (;;) {
      const p = profile(), ads = ensureAds(p), allFree = this.dbgAllWeapons;
      const oil = ads.total;
      let switched = false, addOilRequested = false;
      const tabs = {
        items: TAB_DEFS.map(td => ({ id: td.id, label: td.label })),
        active: tab,
        onSwitch: (next: number) => { tab = next; focusIdx = 0; instant = true; switched = true; this.cards.cancelSilent(); },
      };

      const curTab = TAB_DEFS[tab];
      const items = COLLECTORS.filter(c => curTab.cats.includes(c.cat));
      const curOutfit = activeOutfitId(p, allFree);
      const curFx = activeBladeFx(p, allFree);
      const curMood = activeHideoutMood(p, allFree).id;
      const curDec = activeHideoutDecors(p, allFree);

      const states = items.map(item => {
        const unl = isCollectorUnlocked(p, item.id, allFree);
        let on = false, isTrial = false;
        if (item.cat === 'outfit') { on = curOutfit === item.value; isTrial = !premium && !unl && ads.trialOutfit === item.value; }
        else if (item.cat === 'bladefx') { on = curFx === item.value; isTrial = !premium && !unl && ads.trialBladeFx === item.value; }
        else if (item.cat === 'skin') { on = SKIN.id === item.value; }
        else if (item.cat === 'filter') { on = !!(p.inkFilter && unl); }
        else if (item.cat === 'mood') { on = curMood === item.value; }
        else if (item.cat === 'decor') { on = !!curDec[item.value as HideoutDecorId]; }
        return { item, unl, on, isTrial };
      });

      const cards: BoonPick[] = states.map(({ item, unl, on, isTrial }) => {
        const rule = item.steamUnlock;
        const steamBadge = premium && !unl
          ? (rule.kind === 'cost'
              ? { badgeText: String(rule.amount), badgeIcon: rule.cur, badgeCol: p[rule.cur] >= rule.amount ? '#ffe48c' : '#8c848c' }
              : { badgeText: '功绩', badgeIcon: 'star' as const, badgeCol: '#b8d4ff' })
          : undefined;
        return {
          boon: {
            id: 'col_' + item.id, school: 'fg' as never,
            name: item.name, desc: [item.desc, ''],
            col: item.col, glyph: ANVIL,
            locked: !unl && !isTrial,
            lanternInfo: {
              name: item.name,
              unlocked: unl,
              active: on,
              trial: isTrial,
              lanternAt: item.lanternAt,
              col: item.col,
              ...steamBadge,
            },
          } as CardBoon,
          tier: on ? 2 : unl ? 1 : 0,
        };
      });

      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const i = await this.cards.open(cards, {
        leave: true, layout: 'lantern', instant, initialFocus: Math.min(focusIdx, Math.max(0, cards.length - 1)),
        header: { title: premium ? '古窑典藏阁' : '古窑长明灯', col: '#ffe48c', accent: '#d89e48' },
        wallet: premium ? { iron: p.iron, herb: p.herb } : undefined,
        oilTrack: !premium ? {
          oil,
          milestones: LANTERN_MILESTONES.map(m => m.at),
          onAddOil: () => { addOilRequested = true; instant = true; this.cards.cancelSilent(); },
        } : undefined,
        tabs,
        detail: idx => {
          const st = states[idx] ?? states[0];
          const { item, unl, on, isTrial } = st;
          const toggleable = item.cat === 'filter' || item.cat === 'decor';
          const rule = item.steamUnlock;
          const canBuyIt = premium && !unl && canBuyCollector(p, item.id);
          const badge = on
            ? (isTrial ? '试穿中' : '已用')
            : unl
              ? '已拥有'
              : premium
                ? (rule.kind === 'cost' ? msg`${rule.amount}${rule.cur === 'iron' ? '残铁' : '药引'}` : '功绩解锁')
                : msg`${item.lanternAt}盏灯油`;
          const badgeCol = on ? '#ffd868' : unl ? '#86efa8' : canBuyIt ? '#ffe48c' : '#d8b478';
          const action = on
            ? (toggleable ? '收起' : '已用')
            : unl
              ? '使用'
              : premium
                ? (rule.kind === 'cost' ? (canBuyIt ? '置办解锁' : '材料不足') : '未达成')
                : item.trial ? '添油试穿' : '添油 +1';
          const line1 = premium && !unl && rule.kind !== 'free'
            ? msg`${item.desc}（${rule.hint}）`
            : item.desc;
          return {
            title: item.name,
            badge,
            badgeCol,
            line1,
            action,
            accent: item.col,
          };
        },
        footer: uiTabLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;

      if (!premium && addOilRequested) {
        const ok = await this.watchAd('collector_unlock', '古窑长明灯 · 添油', '总灯油 +1，点亮长明灯典藏');
        if (ok) this.refreshHideoutProps();
        continue;
      }
      if (switched) continue;
      if (i < 0 || i >= states.length) return;
      focusIdx = i; instant = true;

      const { item, unl } = states[i];
      let ownedNow = unl;
      if (!ownedNow && premium) {
        const rule = item.steamUnlock;
        if (rule.kind === 'cost') {
          if (!buyCollector(p, item.id)) {
            cue('deny', 0.45);
            this.banner.show('材料不足', rule.hint, 1.5, '#d0a890');
            continue;
          }
          ownedNow = true;
          saveProfile();
          this.refreshHideoutProps();
          cue('coin', 0.85);
          this.banner.show(msg`典藏解锁 · ${item.name}`, item.desc, 1.8, item.col);
        } else {
          cue('deny', 0.45);
          this.banner.show(msg`尚未解锁 · ${item.name}`, rule.kind === 'free' ? '' : rule.hint, 1.6, '#b8d4ff');
          continue;
        }
      }
      if (item.cat === 'outfit' || item.cat === 'bladefx') {
        if (ownedNow) {
          if (item.cat === 'outfit') { p.wear = item.value; ads.trialOutfit = null; }
          else { p.bladeFx = item.value; ads.trialBladeFx = null; }
          saveProfile(); this.syncCollectorVisuals(); cue('reveal', 0.8);
          this.banner.show(msg`已切换 · ${item.name}`, item.desc, 1.5, item.col);
        } else {
          const ok = await this.watchAd('collector_unlock', msg`长明灯添油 · ${item.name}`, msg`灯油添至 ${oil + 1}/${item.lanternAt} 盏，并试穿一局`);
          if (!ok) continue;
          if (isCollectorUnlocked(p, item.id, allFree)) {
            if (item.cat === 'outfit') { p.wear = item.value; ads.trialOutfit = null; }
            else { p.bladeFx = item.value; ads.trialBladeFx = null; }
          } else {
            if (item.cat === 'outfit') ads.trialOutfit = item.value;
            else ads.trialBladeFx = item.value;
          }
          saveProfile(); this.syncCollectorVisuals(); cue('reveal', 0.85);
        }
      } else if (item.cat === 'skin' || item.cat === 'filter') {
        if (ownedNow) {
          if (item.cat === 'skin') { p.uiSkin = item.value as SkinId; saveProfile(); this.cycleSkin(item.value as SkinId); }
          else { p.inkFilter = !p.inkFilter; saveProfile(); this.syncCollectorVisuals(); this.banner.show(item.name, p.inkFilter ? '已开启 · 黑白水墨留血金' : '已关闭', 1.4, item.col); }
          cue('reveal', 0.8);
        } else {
          const ok = await this.watchAd('collector_unlock', msg`长明灯添油 · ${item.name}`, msg`灯油添至 ${oil + 1}/${item.lanternAt} 盏`);
          if (ok && isCollectorUnlocked(p, item.id, allFree)) {
            if (item.cat === 'skin') { p.uiSkin = item.value as SkinId; saveProfile(); this.cycleSkin(item.value as SkinId); }
            else { p.inkFilter = true; saveProfile(); this.syncCollectorVisuals(); }
          }
        }
      } else if (item.cat === 'mood' || item.cat === 'decor') {
        if (!ownedNow) {
          const ok = await this.watchAd('collector_unlock', msg`长明灯添油 · ${item.name}`, msg`灯油添至 ${oil + 1}/${item.lanternAt} 盏`);
          if (!ok || !isCollectorUnlocked(p, item.id, allFree)) continue;
        }
        if (item.cat === 'mood') {
          p.hideoutMood = item.value as HideoutMoodId;
          saveProfile(); cue('reveal', 0.85);
          this.banner.show(msg`古窑氛围 · ${item.name}`, '正在切换天色与气候', 1.4, item.col);
          const mood = activeHideoutMood(p, allFree);
          void wipeTransit(() => this.enterYard({ time: mood.time as HideoutTime, weather: mood.weather as HideoutWeather }));
          return;
        } else {
          if (!p.hideoutDecors) p.hideoutDecors = {};
          const key = item.value as HideoutDecorId;
          p.hideoutDecors[key] = !p.hideoutDecors[key];
          saveProfile(); this.refreshHideoutProps(); cue('reveal', 0.8);
          this.banner.show(item.name, p.hideoutDecors[key] ? '已在古窑中摆出' : '已暂时收起', 1.4, item.col);
        }
      }
    }
  }
  /** A5 / act-182: 「听风阁」人物语音名录与五首领破阵志（免费向全体玩家开放） */
  private async archiveMenu() {
    let tab = 0, focusIdx = 0, instant = false;
    for (;;) {
      let switched = false;
      const tabs = {
        items: [{ id: 'cast', label: '江湖名录·试听' }, { id: 'boss', label: '五首领破阵志' }],
        active: tab,
        onSwitch: (next: number) => { tab = next; focusIdx = 0; instant = true; switched = true; this.cards.cancelSilent(); },
      };
      const list = tab === 0 ? ARCHIVE_PEOPLE.slice(0, 5) : ARCHIVE_PEOPLE.slice(5);
      const cards: BoonPick[] = list.map(person => ({
        boon: {
          id: 'arc_' + person.id, school: 'md' as never,
          name: msg`${person.name} · ${person.title}`,
          desc: [person.lore, msg`点击试听语音：「${person.voiceText}」`],
          col: person.col, glyph: SPROUT, tag: '听声',
        } as CardBoon,
        tier: 1,
      }));
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const i = await this.cards.open(cards, {
        leave: true, layout: 'grid2', instant, initialFocus: focusIdx,
        header: { title: '听风阁 · 江湖名录与破阵志', sub: '点选人物立听原声配音并查战法要诀', col: '#a8e8ff' },
        tabs,
        footer: uiTabLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (switched) continue;
      if (i < 0 || i >= list.length) return;
      focusIdx = i; instant = true;
      const person = list[i];
      cue('scroll', 0.4);
      sayLine(person.id, person.voiceText);
      this.banner.show(msg`${person.name} · ${person.title}`, msg`「${person.voiceText}」`, 2.2, person.col);
    }
  }
  /** A5: 西翼试剑坪「试锋碑」自由沙盒（Steam 击败任意首领自动解锁并逐个收录已斩首领；F2P 观影/灯油解锁） */
  private async trialSandboxMenu() {
    const p = profile(), allFree = this.dbgAllWeapons, premium = isPremiumEdition();
    if (!isCollectorUnlocked(p, 'archive_sandbox', allFree)) {
      if (premium) {
        cue('deny', 0.45);
        this.banner.show('试锋碑未启', '击败任意关首领后自动开启试剑约战', 2.0, '#a8e8ff');
        return;
      }
      const prog = collectorProgress(p, 'archive_sandbox');
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const ch = await this.cards.open([
        {
          boon: {
            id: 'sb_unlock', school: 'fg' as never,
            name: msg`开启试锋碑 · 进度 ${prog}/4`,
            desc: ['开启后可在试剑坪自由约战五关首领、任配流派秘传练招', '观影 4 次直接开启，或长明灯满 20 盏自动开启'],
            col: '#a8e8ff', glyph: WEAPONS.hanshan.glyph, tag: '观影解锁',
          } as CardBoon,
          tier: 2,
        },
      ], {
        leave: true,
        header: { title: '试锋碑 · 自由试剑', sub: '开启后可随时约战五关首领，并任配秘传试手', col: '#a8e8ff' },
        footer: uiLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (ch === 0) await this.watchAd('collector_unlock', '开启试锋碑 · 自由试剑', msg`推进开启进度至 ${prog + 1}/4，并添一盏灯油`, 'archive_sandbox');
      return;
    }

    let tab = 0, focusIdx = 0, instant = false;
    for (;;) {
      let switched = false;
      const tabs = {
        items: [{ id: 'boss', label: '首领约战' }, { id: 'build', label: '自由配招' }],
        active: tab,
        onSwitch: (next: number) => { tab = next; focusIdx = 0; instant = true; switched = true; this.cards.cancelSilent(); },
      };
      let cards: BoonPick[] = [];
      if (tab === 0) {
        cards = SANDBOX_BOSSES.map(b => {
          const bossOpen = isSandboxBossUnlocked(p, b.kind, allFree);
          return {
            boon: {
              id: 'sb_' + b.kind, school: 'fg' as never,
              name: bossOpen ? b.name : msg`${b.regionName} · 未知首领`,
              desc: bossOpen ? [b.regionName, b.tip] : ['先在正篇击败该关首领后即可随时约战', ''],
              col: bossOpen ? b.col : '#7e7872', glyph: WEAPONS.thunder.glyph, tag: bossOpen ? '约战' : '未击败',
              locked: !bossOpen,
            } as CardBoon,
            tier: bossOpen ? 2 : 0,
          };
        });
      } else {
        cards = BOONS.slice(0, 8).map(b => {
          const lv = this.perks.owned[b.id];
          return {
            boon: {
              ...b,
              tag: lv != null ? msg`已配·${TIER_NAMES[lv]}` : '试配',
            } as CardBoon,
            tier: lv != null ? Math.min(2, lv) : 1,
          };
        });
      }
      const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
      const i = await this.cards.open(cards, {
        leave: true, layout: 'grid2', instant, initialFocus: focusIdx,
        header: { title: '试锋碑 · 自由试剑', sub: '试剑坪内不死不计败绩，出征时自动清空试配秘传', col: '#a8e8ff' },
        tabs,
        footer: uiTabLeaveFooter(),
      });
      this.phase = was; this.hud.on = true;
      if (switched) continue;
      if (i < 0) return;
      focusIdx = i; instant = true;
      if (tab === 0) {
        const sb = SANDBOX_BOSSES[i];
        if (!sb) return;
        if (!isSandboxBossUnlocked(p, sb.kind, allFree)) {
          cue('deny', 0.45);
          this.banner.show('尚未击败', '先在正篇击败该关首领后解锁约战', 1.6, '#b8b0a8');
          continue;
        }
        for (let fi = this.foes.length - 1; fi >= 0; fi--) {
          if (this.foes[fi].kind !== 'dummy') { dropTeles(this.foes[fi]); this.foes[fi].a.dispose(); this.foes.splice(fi, 1); }
        }
        const at = V3(-10.3, 0, -2.8);
        const f = spawnFoe(sb.kind as EKind, at, this.hero.pos.clone());
        this.foes.push(f);
        fxSmoke(at.clone().add(V3(0, 0.3, 0)), 0x8a8278, 14, { r: 0.9, spd: 1.4, up: 0.8, s: 0.48, life: 0.8 });
        cue('roar', 0.8); f.a.roar();
        this.banner.show(msg`试锋约战 · ${sb.name}`, sb.tip, 2.0, sb.col);
        return;
      } else {
        const b = BOONS[i];
        if (b) { this.take(b, 2); cue('relic', 0.7); }
      }
    }
  }
  /** act-149 / act-182: 孙婆婆 · 悟性牌阵 (Hades 2 Altar of Ashes faithful 2-mode tabs: 配牌 | 精进 — one clear action per mode, zero Q-upgrade ambiguity!) */
  private async upgradeMenu(who: 'forge' | 'medic') {
    if (who === 'forge') { await this.forgeHubMenu(0); return; }
    await this.arcanaMenu();
  }
  /** act-188 / act-199: 孙婆婆 · 悟性牌阵 Steam Console UI (v3_05: 0 tabs, matte obsidian-ink 3x3 tiles + frameless 4-corner-tick 3D showcase + 2 stacked hairline console buttons) */
  private async arcanaMenu() {
    let focusIdx = 0, instant = false;
    this.menuCamTarget = 'altar';
    try {
      for (;;) {
        const p = profile();
        ensureArcana(p);
        const used = arcanaUsed(p), cap = arcanaCap(p), nextCap = arcanaNextCapCost(p), actCnt = arcanaActiveCount(p);
        let refreshAction = false;
        const cards: BoonPick[] = ARCANA.map(def => {
          const rk = arcanaRank(p, def.id);
          const active = isArcanaActive(p, def.id);
          const unlocked = rk > 0;
          const canAct = !unlocked && p.herb >= def.unlockCost;
          return {
            boon: {
              id: 'arc_' + def.id, school: 'md' as never, name: def.name,
              desc: [def.desc, ''], col: unlocked ? def.col : '#7c808a', glyph: def.glyph,
              locked: !unlocked,
              arcanaInfo: {
                short: def.short, grasp: def.grasp, rank: rk, active,
                unlockCost: def.unlockCost, have: p.herb, canUnlock: canAct, awakening: def.grasp === 0,
              },
            } as CardBoon,
            tier: active ? 2 : unlocked ? 1 : 0,
          };
        });
        const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideHideoutLabels();
        const i = await this.cards.open(cards, {
          leave: true, layout: 'arcana', instant, initialFocus: focusIdx,
          header: {
            title: '悟性牌阵',
            col: '#f5ede0', accent: '#4eb47c',
          },
          wallet: { herb: p.herb, focus: 'herb' },
          graspBar: {
            used, cap, nextCost: nextCap, have: p.herb, canExpand: nextCap != null && p.herb >= nextCap,
            onExpand: () => {
              if (expandArcanaCap(p)) {
                saveProfile();
                cue('reveal', 0.85);
                instant = true; refreshAction = true;
                this.cards.cancelSilent();
              } else {
                cue('deny', 0.45);
              }
            },
          },
          onSub: idx => {
            const def = ARCANA[idx];
            if (!def) return;
            focusIdx = idx;
            if (arcanaRank(p, def.id) > 0 && upgradeArcana(p, def.id)) {
              saveProfile();
              cue('reveal', 0.85);
              instant = true; refreshAction = true;
              this.cards.cancelSilent();
            } else {
              cue('deny', 0.45);
            }
          },
          workbench: idx => {
            const def = ARCANA[idx];
            const rk = arcanaRank(p, def.id);
            const unlocked = rk > 0;
            const active = isArcanaActive(p, def.id);
            const isAwk = def.grasp === 0;
            const curVal = unlocked ? def.vals[Math.min(2, rk - 1)] : def.vals[0];
            const nextVal = unlocked && rk < 3 ? def.vals[rk] : def.vals[0];
            const upCost = arcanaUpgradeCost(p, def.id);
            const canUp = upCost != null && p.herb >= upCost;
            const availGrasp = Math.max(0, cap - used);
            const canEquip = unlocked && !active && !isAwk && availGrasp >= def.grasp;
            const graspSub = isAwk
              ? msg`不占悟性 · 已启 ${actCnt}/3 枚，满三枚自动生效`
              : undefined;
            const fmt = (val: number) => {
              if (def.id === 'wind') return `-${val}%`;
              if (def.id === 'ear') return msg`慢${val}%`;
              if (def.unit === '%') return `+${val}%`;
              if (def.unit === '点') return `+${val}点`;
              return def.unit ? `${val}${def.unit}` : `+${val}`;
            };
            const fmt2 = (val: number) => def.unit2 ? `+${val}${def.unit2}` : `+${val}`;
            const has2 = !!(def.statLabel2 && def.vals2);
            const cur2 = has2 ? (unlocked ? def.vals2![Math.min(2, rk - 1)] : def.vals2![0]) : 0;
            const next2 = has2 ? (unlocked && rk < 3 ? def.vals2![rk] : def.vals2![0]) : 0;
            const statName = def.statLabel === '生命上限' ? '气血上限' : def.statLabel;
            const trait = def.desc;
            const nextRankTxt = rk === 1 ? '精进至二阶' : '精进至三阶';
            const note = !unlocked
              ? (has2
                ? msg`参悟后一阶效果：${statName} ${fmt(def.vals[0])} · ${def.statLabel2!} ${fmt2(def.vals2![0])}`
                : msg`参悟后一阶效果：${statName} ${fmt(def.vals[0])}`)
              : rk < 3
                ? (has2
                  ? msg`${nextRankTxt}：${statName} ${fmt(nextVal)} · ${def.statLabel2!} ${fmt2(next2)}`
                  : msg`${nextRankTxt}：${fmt(curVal)} → ${fmt(nextVal)}`)
                : '心法已至三阶圆满';
            const stats: WorkbenchStatRow[] = unlocked
              ? [{ label: def.statLabel, before: fmt(curVal), after: rk < 3 ? fmt(nextVal) : undefined, highlight: rk < 3 }]
              : [{ label: def.statLabel, before: '未参悟', after: fmt(def.vals[0]), highlight: true }];
            if (has2) {
              stats.push(unlocked
                ? { label: def.statLabel2!, before: fmt2(cur2), after: rk < 3 ? fmt2(next2) : undefined, highlight: rk < 3 }
                : { label: def.statLabel2!, before: '未参悟', after: fmt2(def.vals2![0]), highlight: true });
            }
            const btnLabel = !unlocked
              ? uiPrimaryBtnLabel('参悟心法')
              : isAwk
                ? (active ? '已自动生效' : msg`再启 ${Math.max(0, 3 - actCnt)} 枚自动生效`)
                : active
                  ? uiPrimaryBtnLabel('卸下心法')
                  : canEquip
                    ? uiPrimaryBtnLabel('启用入阵')
                    : '悟性不足 · 请先拓悟性';
            const btnCost = !unlocked
              ? { cur: 'herb' as const, amount: def.unlockCost, have: p.herb }
              : undefined;
            const subRankLabel = uiSubBtnLabel(rk === 1 ? '精进二阶' : '精进三阶');
            return {
              theme: 'medic',
              layoutStyle: 'altar',
              title: def.name,
              sub: graspSub,
              graspCost: isAwk ? undefined : def.grasp,
              trait,
              lv: rk,
              maxLv: 3,
              stats,
              note,
              btnLabel,
              btnCost,
              btnEnabled: !unlocked ? p.herb >= def.unlockCost : isAwk ? false : (active || canEquip),
              subBtnLabel: unlocked ? (upCost == null ? '三阶圆满' : subRankLabel) : undefined,
              subBtnCost: unlocked && upCost != null ? { cur: 'herb', amount: upCost, have: p.herb } : undefined,
              subBtnEnabled: unlocked && canUp,
              accent: active ? (isAwk ? '#ffe078' : '#7ef0aa') : '#4e9670',
            };
          },
          footer: uiConsoleFooter('altar'),
        });
        if (!this.cards.on) { this.phase = was; this.hud.on = true; }
        if (refreshAction) continue;
        if (i < 0 || i >= ARCANA.length) return;
        focusIdx = i; instant = true;
        const def = ARCANA[i];
        const rk = arcanaRank(p, def.id);
        if (rk <= 0) {
          if (unlockArcana(p, def.id)) { saveProfile(); cue('reveal', 0.85); }
          else cue('deny', 0.45);
        } else {
          const res = toggleArcana(p, def.id);
          if (res === 'on') { saveProfile(); cue('reveal', 0.72); }
          else if (res === 'off') { saveProfile(); cue('click', 0.5); }
          else cue('deny', 0.45);
        }
      }
    } finally {
      this.menuCamTarget = 'none';
      this.mods = runMods(profile()); this.syncHeroMods();
    }
  }
  private runEntrySave: RunSave | null = null;
  private currentShopSpecial: ShopSpecial | null = null;
  private startManualDone = false;
  private pendingResume: RunSave | null = null;
  private snapshotRun(cleared: boolean): RunSave | null {
    if (this.prologue || this.botOn || this.labOn || this.viewSpec || this.room < 0 || !this.plan || !this.hero) return null;
    if (this.phase === 'dead' || this.phase === 'end') return null;
    return {
      v: 1,
      at: Date.now(),
      route: this.route,
      mode: this.runMode,
      region: this.region,
      room: this.room,
      locale: this.locale,
      plan: this.plan,
      nextRooms: this.nextRooms,
      cleared,
      shopSpecial: this.currentShopSpecial,
      spentStations: this.stations ? this.stations.list.filter(s => s.done).map(s => s.id) : [],
      mapId: this.arena?.shape?.fixed?.id ?? null,
      roomSeed: this.spec?.seed ?? null,
      hp: Math.max(1, Math.round(this.hero.hp)),
      maxHp: Math.max(1, Math.round(this.hero.maxHp)),
      qi: this.hero.qi,
      intent: this.intent,
      intentVal: this.intentVal,
      coins: this.coins,
      perks: { moves: { ...this.perks.moves }, owned: { ...this.perks.owned } },
      kills: this.kills,
      eliteKills: this.eliteKills,
      bosses: this.bosses,
      bossKilled: this.bossKilled,
      defy: this.defy,
      usedRevive: this.usedRevive,
      wine: this.wine,
      ksShield: this.ksShield,
      ksRevenge: this.ksRevenge,
      divineSchoolRun: this.divineSchoolRun,
      visited: [...this.visited],
      maps: [...this.maps],
      shapes: [...this.shapes],
      usedPoolBosses: [...this.usedPoolBosses],
      genBlessings: [...this.genBlessings],
      baseFoe: { ...this.baseFoe },
      mods: { ...this.mods },
      startManualDone: this.startManualDone,
    };
  }
  private saveRunCheckpoint(cleared: boolean, updateEntry = false) {
    const snap = this.snapshotRun(cleared);
    if (!snap) return;
    if (updateEntry) this.runEntrySave = snap;
    else if (cleared) this.runEntrySave = null;
    saveRunState(snap);
  }
  private flushRunSave() {
    if (this.prologue || this.botOn || this.labOn || this.viewSpec || this.room < 0 || !this.plan || !this.hero) return;
    if (this.phase === 'dead' || this.phase === 'end') return;
    if (this.phase === 'doors') {
      this.saveRunCheckpoint(true);
    } else if (this.runEntrySave) {
      this.runEntrySave.usedRevive = this.runEntrySave.usedRevive || this.usedRevive;
      this.runEntrySave.defy = Math.min(this.runEntrySave.defy, this.defy);
      saveRunState(this.runEntrySave);
    } else {
      this.saveRunCheckpoint(false, true);
    }
  }
  private syncSynergies() {
    const c = archCounts(this.perks);
    const active: Array<{ id: Archetype; name: string; count: number; col: string }> = [];
    for (const a of ['blood', 'poise', 'shadow', 'gale'] as Archetype[]) {
      const n = c[a], ai = ARCH_INFO[a];
      if (n >= 1) active.push({ id: a, name: ai.name, count: n, col: ai.col });
    }
    active.sort((a, b) => b.count - a.count);
    this.hud.synergies = active;
  }
  /** 断点续战: restore an in-progress run checkpoint (room-entry or cleared-room state) */
  private resumeRun(saved: RunSave) {
    this.donningHat = false; this.departAnim = null; this.departZoom = 0; this.releaseCutCam(true);
    this.prologue = 0; this.forceSpec = null; this.viewSpec = null; this.noArena = false;
    this.forceShape = null; this.forceSeed = null; this.forceMap = null;
    this.hud.on = true;
    if (this.hero) this.hero.scriptPose = null;
    this.route = saved.route === 'north' ? 'north' : 'south';
    this.runMode = saved.mode === 'gauntlet' ? 'gauntlet' : 'chapter';
    this.region = saved.region; this.room = saved.room; this.locale = saved.locale; this.plan = saved.plan;
    this.perks = { moves: { ...saved.perks.moves }, owned: { ...saved.perks.owned } };
    this.coins = saved.coins; this.kills = saved.kills; this.eliteKills = saved.eliteKills;
    this.bosses = saved.bosses; this.bossKilled = saved.bossKilled;
    this.intent = saved.intent; this.intentVal = saved.intentVal; this.hud.intent = saved.intent;
    this.lastIntentAt = -9; this.poiseHealAt = -9; this.bloodHealAt = -9; this.roomDrinkHeal = 0; this.shadowEchoAt = -9;
    this.defy = saved.defy; this.usedRevive = saved.usedRevive; this.wine = saved.wine;
    this.ksShield = saved.ksShield; this.ksRevenge = saved.ksRevenge; this.divineSchoolRun = saved.divineSchoolRun;
    this.intentBonusAcc = 0; this.regionIn = false;
    this.visited = [...saved.visited]; this.maps = [...saved.maps]; this.shapes = [...saved.shapes]; this.recent = [];
    this.usedPoolBosses = new Set(saved.usedPoolBosses);
    this.genBlessings = new Set(saved.genBlessings);
    this.baseFoe = { ...saved.baseFoe };
    this.mods = { ...saved.mods };
    this.startManualDone = !!saved.startManualDone;
    this.currentShopSpecial = saved.shopSpecial ?? null;
    this.runEntrySave = saved.cleared ? null : saved;
    this.fightLog = { t0: clock.time, dmg: {}, bosses: [], taken: { n: 0, sum: 0, byBoss: 0 }, healed: 0 };
    TUNE.heroHp = 100 + this.mods.hpBonus; TUNE.dartCharges = 3 + this.mods.dartBonus; TUNE.aggression = this.baseFoe.aggression;
    this.scaleFoes(this.region);
    this.demo.stop(); this.resetCombo(); this.syncMarks(); this.syncSynergies();
    this.pendingResume = saved;
    const loading = this.buildRoom(false);
    const pick = () => {
      if (this.mods.startManual && !this.startManualDone && this.room === 0 && !saved.cleared) {
        after(1.4, () => {
          if (this.room === 0 && !this.startManualDone) {
            this.startManualDone = true;
            void this.manualPick().then(() => this.saveRunCheckpoint(this.phase === 'doors', this.phase !== 'doors'));
          }
        });
      }
    };
    if (loading) return loading.then(pick);
    pick();
  }
  /** 继续游戏: resumes at the last prologue checkpoint, mid-run checkpoint, or directly in the hideout */
  continueGame(onReady?: () => void) {
    this.dropPreCompound();
    const p = profile();
    if (p.proStage === 'village') return this.startPrologue(null, onReady);
    if (p.proStage === 'boss') return this.resumePrologueBoss(onReady);
    if (p.proStage === 'wake') return this.playKilnWake(onReady);
    const saved = loadRunSave();
    if (saved) return this.resumeRun(saved);
    return this.enterYard();
  }
  /** 12-05 破坏系统 (act/blocks.ts): the room's block pieces — what a blade cuts through, what collapses, the debris, the scars */
  blocks = new Blocks({
    root: () => this.stage?.root ?? null,
    groundAt: (x, z) => this.grid ? this.grid.groundAt(x, z) : 0,
    grid: () => this.grid, solids: () => this.solids, refreshNav: () => this.refreshGridBlocks(),
    hurt: o => {
      const from = V3(o.x, 0.5, o.z), sh = { k: 'rect' as const, len: o.len, w: o.w };
      for (const f of this.foes.slice()) if (f.st !== 'dead' && f.kind !== 'dummy' && inside(sh, o.x, o.z, o.yaw, f.pos.x, f.pos.z, f.d.r)) this.hitFoe(f, o.dmgFoe, from, { knock: 1.2, heavy: true, kind: 'school', stagger: isBoss(f) ? 0 : o.down });
      const h = this.hero; if (h?.alive && h.y < 0.6 && !h.iframe && inside(sh, o.x, o.z, o.yaw, h.pos.x, h.pos.z, 0.38)) this.hurtHero(o.dmgHero, from);
    },
    sunk: r => { const h = this.hero; if (h?.alive && h.y < 0.1 && h.pos.x > r.x0 && h.pos.x < r.x1 && h.pos.z > r.z0 && h.pos.z < r.z1) this.onHeroLand(h.pos, h.r); },
  });
  solids = new Solids(); props: Breakables | null = null; gates: Gates | null = null; leaves: Leaves | null = null; private gustT = 0; arena: ArenaPlan | null = null; private lastPush: Push | null = null; private slamAt = new WeakMap<Foe, number>();
  /** 11-18 屋子形态: this room's floor grid (null = the act-19 rectangle), the shapes of the run's last rooms, a forced shape (__dh.shape) */
  grid: FloorGrid | null = null; private shapes: ShapeId[] = []; private forceShape: ShapeId | null = null; private forceSeed: number | null = null;
  /** 11-18 定死的屋子: the drawn rooms used this run; one forced by __dh.room */ private maps: string[] = []; private forceMap: string | null = null;
  /** 11-18 定死的屋子: its moving pieces (doors, hollow walls, barricades, drop-bridges, bells, rewards — act/puzzles.ts); the floor's
   *  pieces fought in turn (zone labels), which of them each wave is in, the next one she has to walk into before its wave comes */
  pieces: RoomPieces | null = null; private stageZ: number[] = []; private stageOf: number[] = []; private waitZone = -1; private rewardsGot = 0;
  /** how long the last room took to build (ms, the place and its meshes; captures read it) */
  buildMs = 0;
  /** the foes going down into a pit (打出界): falling, then gone */
  private falling: Array<{ f: Foe; t: number; vy: number; kind: PitKind; v: THREE.Vector3 }> = [];
  private coinsFx = new Coins(); private stations: Stations | null = null; private hitArcs = new HitArcs();
  /** __dh.scene: the spec overrides for a fight-less view of one place; the last assembler report */
  private viewSpec: Partial<Spec> | null = null; private lastReport: Report | null = null;
  /** act-253: story-node room build flag — builds real onward() doors & gates while skipping intro banner & wave spawn */
  private skipRoomIntro = false;
  private spec: Spec | null = null; private layout: Layout | null = null; private doors: Array<{ ex: ExitInfo; g: THREE.Group; lift: number; scrollUp?: boolean }> = []; private locale = 'ninja_wilds';
  private cam = V3(0, 0, 0); private recent: Spec[] = [];
  private botWp = 0; private botTalkT = 0; botOn = false; kills = 0; log: string[] = []; private introT = 0; /** 12-05 A1 开场「黑屏走路搭世界」 (heardOpening.ts): the walk's state; true while she walks in the dark (only movement is open); what happens when she reaches the listening spot */ heard: HeardOpening | null = null; private heardWalk = false; private heardArrive: (() => void) | null = null; private heardGoalZ = 0; private audioOn = false; private hinted = false; tut!: Tutorial; feed!: RewardFeed;
  /** the training yard (room −1) and the costume on the hero */
  yard: Yard | null = null; wearing: ModelDef = savedHero(); private lineupActors: BattleActor[] = [];
  private aimLine!: THREE.Mesh;
  private propContacts?: ContactBatch;
  private foeContacts?: ContactBatch;
  private ring!: THREE.Mesh; private ringK = -1; private sparkT = 0; private shadows: THREE.Mesh[] = []; private exitSign: THREE.Group | null = null; private blob: THREE.Mesh;
  constructor(private platform: Platform, deferStart = false) {
    SELF = this; this.dialogue = new Dialogue(this.L, this.ov); this.timeline = new Timeline(this.L);
    HP_FACE.id = this.wearing.id;   // the HP medallion shows the look she wears
    this.hud = new ActHud(this.L); this.cards = new CardPick(this.L); this.worldPlates = new UiPlatePool(this.L); this.banner = new SkinBanner(this.L, SKIN.id, () => this.hud.bossOn);
    if (adsEnabled()) {
      this.adModal = new AdSimModal(this.L); setAdSimHost(info => this.adModal!.open(info));
    } else {
      setAdSimHost(null);
    }
    if (!isSteamEdition()) {
      this.gameClub = new GameClubBadge(this.L);
    }
    if (isSteamEdition()) {
      void steamInitDisplayMode();
      steamOnOverlay(active => { if (active && this.canPause()) this.pauseGame(); });
      steamOnBeforeQuit(() => { if (this.room >= 0 && this.hero?.alive) this.saveRunCheckpoint(this.phase === 'doors', this.phase !== 'doors'); saveProfile(); });
    }
    this.syncCollectorVisuals();
    // act-165: latch all inputs whenever a modal card/hideout UI opens or closes so confirm/back presses (e.g. Pad A = dash, Space, J) never leak to the hero
    this.cards.onOpen = () => { this.inp.latch(true); padNav.sync(); };
    this.cards.onClose = () => { this.inp.latch(true); };
    this.tut = new Tutorial(this.L); this.feed = new RewardFeed(this.L); this.duel = new Duel(this.duelHost);   // 11-18 QTE 拼刀 / 连环破势 (act/qte.ts)
    platform.onPointer(ev => {
      const touch = isTouchPointer(ev);
      const rawBtn = (ev as { raw?: { button?: number } }).raw?.button;
      if (!touch && (ev.type === 'down' || ev.type === 'up') && rawBtn != null && rawBtn !== 0) return;
      if (ev.type === 'down') this.unlockAudio();
      this.pointer(ev.type, (ev as { id?: number }).id ?? 0, ev.x, ev.y, touch);
    });
    platform.onResize(() => this.layout2());
    if (HAS_DOM) {
      window.addEventListener('keydown', e => this.key(e));
      window.addEventListener('keyup', e => this.keyUp(e));
      window.addEventListener('contextmenu', e => {
        if (isSteamEdition() || (e.target instanceof HTMLCanvasElement)) e.preventDefault();
      });
      let lastMx = -999, lastMy = -999;
      window.addEventListener('mousemove', e => {
        const dx = e.clientX - lastMx, dy = e.clientY - lastMy;
        lastMx = e.clientX; lastMy = e.clientY;
        const canvas = document.querySelector('canvas');
        const rect = canvas?.getBoundingClientRect();
        const cx = screenTurned() ? e.clientY : (rect ? e.clientX - rect.left : e.clientX);
        const cy = screenTurned() ? window.innerWidth - e.clientX : (rect ? e.clientY - rect.top : e.clientY);
        this.inp.setMousePos(cx, cy);
        if (Math.hypot(dx, dy) > 3 && PAD.device === 'pad') {
          PAD.device = 'key';
          syncPadCursor('key');
        }
      }, { passive: true });
      window.addEventListener('mousedown', e => {
        if (e.button === 0 && this.pause.waitingRebind) {
          if (this.pause.mouseRebind(0)) e.preventDefault();
          return;
        }
        if (e.button === 2) {
          this.unlockAudio();
          if (this.pause.on) { if (this.pause.backFromMouse()) e.preventDefault(); return; }
          if (this.cards.on) { if (this.cards.leave()) { this.inp.latch(true); e.preventDefault(); } return; }
          if (this.phase === 'title') { if (titleBack()) e.preventDefault(); return; }
          if (!this.adModal?.on && !bladeBusy() && !this.timeline.on && !this.dialogue.on && !this.demo.on && this.hud.on && !isTouchLayout()) {
            this.inp.mousePress(2);
            e.preventDefault();
          }
          return;
        }
        if (e.button === 1 || e.button === 3 || e.button === 4) {
          if (this.pause.waitingRebind) { if (this.pause.mouseRebind(e.button)) e.preventDefault(); return; }
          if (!this.pause.on && !this.cards.on && !this.dialogue.on && !this.timeline.on && !this.adModal?.on && this.phase !== 'title' && !bladeBusy() && !this.demo.on && this.hud.on && !isTouchLayout()) {
            this.inp.mousePress(e.button);
            e.preventDefault();
          }
        }
      });
      window.addEventListener('mouseup', e => { this.inp.mouseRelease(e.button); });
    }
    onUpdate((dt, rdt) => this.frame(dt, rdt));
    onRealUpdate(() => this.syncGameClub());
    onMiniMemoryWarning(() => {
      this.dropAhead();
      evictStagePack();
      this.pruneChapterModels();
    });
    this.layout2();
    // the player's settings: the tuning panel shows the long labels, the pause menu's 设置 page the short ones (act-30 之后)
    // (11-18 用户：「调试只在我们本地打的桌面包里面存在就行了，比如换角色、换开场场景啥的」: dbg = a test switch — the WeChat and
    //  CrazyGames packages leave it out of 设置; they keep 震动, 试一下震动, 画质 and 语言)
    const SET: Array<{ label: () => string; short: () => string; run: () => void; dbg?: true; show?: () => boolean; inLookTab?: true }> = [
      { label: () => msg`行头：${this.currentOutfitLabel()}`, short: () => msg`行头：${this.currentOutfitLabel()}`, run: () => this.cycleUnlockedOutfit() },
      { label: () => `界面风格：${SKIN_NAME[SKIN.id]}（点这里换）`, short: () => msg`界面：${SKIN_NAME[SKIN.id]}`, run: () => this.cycleUnlockedSkin(), show: () => { const p = profile(); return isCollectorUnlocked(p, 'skin_lacquer', this.dbgAllWeapons) || isCollectorUnlocked(p, 'skin_bamboo', this.dbgAllWeapons); } },
      { label: () => msg`水墨滤镜：${profile().inkFilter && isCollectorUnlocked(profile(), 'filter_ink', this.dbgAllWeapons) ? '开' : isCollectorUnlocked(profile(), 'filter_ink', this.dbgAllWeapons) ? '关' : '长明灯解锁'}`, short: () => msg`水墨滤镜：${profile().inkFilter && isCollectorUnlocked(profile(), 'filter_ink', this.dbgAllWeapons) ? '开' : '关'}`, run: () => this.toggleInkFilterSetting(), show: () => isCollectorUnlocked(profile(), 'filter_ink', this.dbgAllWeapons) },
      { dbg: true, label: () => msg`正文字体：${BODY_FONT_NAME[BODY_FONT.current]}`, short: () => msg`正文字体：${BODY_FONT_NAME[BODY_FONT.current]}`, run: () => { const order: BodyFont[] = ['wenkai', 'serif', 'sans', 'pixel']; setBodyFont(order[(order.indexOf(BODY_FONT.current) + 1) % order.length]); } },
      // act-15 用户：「我浏览器玩没有震动诶」 — a switch, a test, and what this device supports
      { label: () => `震动：${VIBE.on ? '开' : '关'}（${({ api: '这台设备支持', ios: `iPhone iOS ${iosMajor()}：系统触感，点屏幕时最灵`, 'ios-old': `iPhone iOS ${iosMajor() || '17 及以下'}：网页没法震，要 iOS 18`, none: '这个浏览器不支持', mini: isTapMini() ? 'TapTap：手机震动' : '微信：手机震动' } as const)[vibeSupport()]}）`, short: () => msg`震动：${VIBE.on ? '开' : '关'}`, run: () => { VIBE.on = !VIBE.on; try { localStorage.setItem('ub.vibe', VIBE.on ? '1' : '0'); } catch { /* private mode */ } } },
      { label: () => '试一下震动', short: () => '试一下震动', run: () => { const was = VIBE.on; VIBE.on = true; this.platform.vibrate('heavy'); VIBE.on = was; } },
      // act-20: her look (the story's heroine: the 斗笠 or the 白发 — the user's two picks); the hideout has no costume rack
      { dbg: true, label: () => `造型：${this.wearing.name}（点这里换）`, short: () => msg`造型：${this.wearing.name}`, run: () => { const ids = ['fine_hat', 'fine_white', 'fine_hat_classic', 'fine_white_classic'], n = HEROES.find(d => d.id === ids[(ids.indexOf(this.wearing.id) + 1) % ids.length]); if (n) this.wear(n); } },
      { dbg: isSteamEdition() ? undefined : true, inLookTab: true, label: () => `像素：${PX.on ? PX.size + 'x' : '关'}（点这里换）`, short: () => msg`像素：${PX.on ? PX.size + 'x' : '关'}`, run: () => { const order = ['2', '3', 'off', '1'], cur = PX.on ? String(PX.size) : 'off', nx = order[(order.indexOf(cur) + 1) % order.length]; if (nx === 'off') setPixel(false); else setPixel(true, +nx); try { localStorage.setItem('ub.px', nx); } catch { /* private mode */ } } },
      // Steam / PC console settings: display mode, native high-refresh FPS cap, and Hades-style God Mode (护心模式)
      {
        show: () => isSteamEdition(),
        label: () => msg`显示模式：${({ borderless: '无边框全屏', fullscreen: '独占全屏', windowed: '窗口模式' } as const)[PC_VIDEO.displayMode]}`,
        short: () => msg`显示：${({ borderless: '无边框全屏', fullscreen: '独占全屏', windowed: '窗口模式' } as const)[PC_VIDEO.displayMode]}`,
        run: () => { void steamCycleDisplayMode(); },
      },
      {
        show: () => isSteamEdition() || (!__WX__ && !QUALITY.phone),
        label: () => msg`帧率上限：${PC_VIDEO.fpsCap === 'vsync' ? '原生高刷' : `${PC_VIDEO.fpsCap} FPS`}`,
        short: () => msg`帧率：${PC_VIDEO.fpsCap === 'vsync' ? '原生高刷' : `${PC_VIDEO.fpsCap} FPS`}`,
        run: () => { cycleFpsCap(); },
      },
      {
        show: () => isPremiumEdition(),
        label: () => { const p = profile(), pct = Math.round(godModeDr(p) * 100); return p.godMode ? msg`护心模式：开（减伤 ${pct}%）` : '护心模式：关'; },
        short: () => { const p = profile(), pct = Math.round(godModeDr(p) * 100); return p.godMode ? msg`护心模式：${pct}%` : '护心模式：关'; },
        run: () => {
          const p = profile();
          p.godMode = !p.godMode;
          saveProfile();
          this.syncHeroMods();
          const pct = Math.round(godModeDr(p) * 100);
          this.banner.show(p.godMode ? '护心模式已启' : '护心模式已关', p.godMode ? msg`当前受击减伤 ${pct}% · 每次战败递增两成之二` : '恢复标准江湖难度', 1.8, p.godMode ? '#98f0c8' : '#d8ccb4');
        },
      },
      // 11-19 新手引导: the prologue's freezes can be turned off
      { label: () => msg`操作提示：${this.tut.enabled ? '开' : '关'}`, short: () => msg`操作提示：${this.tut.enabled ? '开' : '关'}`, run: () => this.tut.setEnabled(!this.tut.enabled) },
      // Device-adaptive UI layout switch (自动 / 键鼠手柄 / 触屏 — hidden on Steam PC/Console where HUD is always PC/Console dock)
      { show: () => !isSteamEdition(), label: () => uiModeLabel(), short: () => uiModeLabel(), run: () => { cycleUiMode(); this.hud.layout(this.L.w, this.L.h); } },
      // 11-18 微信帧率: the quality tier (Steam: 极致 → 高 → 中 → 低; Mobile: 自动 → 高 → 中 → 低), kept on the device
      { label: () => qualityLabel(), short: () => qualityLabel(), run: () => cycleQuality() },
      // 11-21: experimental visual style presets stay in desktop/dev builds only; classic 2x pixel craft is the unified main look
      { inLookTab: true, label: () => craftLabel(), short: () => craftLabel(), run: () => cycleCraft() },
      // Steam desktop quit button (saves in-progress run checkpoint cleanly before exit)
      {
        show: () => isSteamDesktop(),
        label: () => '退出到桌面',
        short: () => '退出到桌面',
        run: () => {
          if (this.room >= 0 && this.hero?.alive) this.saveRunCheckpoint(this.phase === 'doors', this.phase !== 'doors');
          saveProfile();
          steamQuitApp();
        },
      },
      // (11-19 用户：「github页面上的版本就是开发版……微信和crazygames都必须要做成面向用户的版本」: the frame meter is a debug item)
      { dbg: true, label: meterLabel, short: meterLabel, run: toggleMeter }];
    if (__DEBUG_UI__) installActTune([
      // Exclude 像素 & 画面风格 from the System tab — they now live in the dedicated 「画面调参」 tab with live parameter readout
      ...SET.filter(x => !x.inLookTab).map(x => ({ label: x.label, run: x.run, group: 'sys' as const })),
      // act-50 (用户：「加入一个跳过当前剧情的调试按钮」): the cutscene / the talk running now and the ones chained after it, fast-forwarded
      //  until she can be played again (fast-forward, not a cut: every shot's own events — 杜五 and the donkey coming in, her getting up — still happen)
      { label: () => (this.storySkip ? '跳过剧情：快进中…' : '跳过剧情（演出和对话快进到能操作）'), run: () => this.skipStory(), group: 'play' as const },
      // 11-18 测关卡用: she can't die / every 刀谱 move on (the tune panel only, not the pause menu)
      { label: () => `打不死：${this.god ? '开' : '关'}`, run: () => { this.god = !this.god; }, group: 'play' as const },
      { label: () => `全部招式：${this.dbgAllMoves ? '开' : '关'}`, run: () => { this.dbgAllMoves = !this.dbgAllMoves; if (this.hero && !this.prologue) this.hero.moves = this.dbgAllMoves ? ALL_MOVES : this.perks.moves; }, group: 'play' as const },
      { label: () => `全部名刀与信物：${this.dbgAllWeapons ? '开' : '关'}`, run: () => { this.dbgAllWeapons = !this.dbgAllWeapons; this.syncHideoutNpcs(); this.refreshHideoutProps(); }, group: 'play' as const }],
      {
        regions: REGIONS.map(r => r.name),
        rooms: ri => REGIONS[ri].rooms,
        go: (ri, room, type) => { const r = this.jumpRegion(ri, room, type, 'south'); return 'why' in r ? r.why : undefined; },
        routes: [
          {
            id: 'south', label: '南门旧道 (5关)',
            regions: REGIONS.map(r => r.name),
            rooms: ri => REGIONS[ri].rooms,
            go: (ri, room, type) => { const r = this.jumpRegion(ri, room, type, 'south'); return 'why' in r ? r.why : undefined; },
          },
          {
            id: 'north', label: '北出官道 (4关)', shortPrefix: '北',
            regions: NORTH_REGIONS.map(r => r.name),
            rooms: ri => NORTH_REGIONS[ri].rooms,
            go: (ri, room, type) => {
              const p = profile(); p.seen['north_unlocked'] = 1; saveProfile();
              const r = this.jumpRegion(ri, room, type, 'north');
              return 'why' in r ? r.why : undefined;
            },
          },
        ],
      },
      [],
      {
        nodes: STORY_TIMELINE,
        current: () => this.storyNodeIdx,
        jump: idx => this.jumpStoryNode(idx),
        step: delta => this.stepStoryNode(delta),
        onChange: cb => { this.storyNavSync = cb; },
      });
    // the pause menu (act-30 之后, user: 「帮我把手柄的按键映射和手柄支持做了吧」): Start / Esc, a pad pulled out, the page hidden
    this.pause = new PauseMenu({ L: this.L, settings: [...SET.filter(x => __DEBUG_UI__ || !x.dbg).map(x => ({ label: x.short, run: x.run, show: x.show })), { id: 'language', label: () => language === 'en' ? 'Language: English' : '语言：简体中文', run: () => setLanguage(language === 'en' ? 'zh' : 'en') }], canGiveUp: () => this.canGiveUp(), giveUp: () => this.giveUp(), closed: () => this.unpaused(), toTitle: () => this.backToTitle(), onRun: () => this.canGiveUp(),
      runLabel: () => {
        if (this.room < 0 || this.phase === 'yard') {
          const dom = this.trailAtmo?.dominantTrail();
          return dom ? `${localize('断碑古窑')} · ${localize(dom.title)}` : localize('断碑古窑 · 备战');
        }
        const regs = regionsFor(this.route);
        const reg = regs[Math.max(0, Math.min(regs.length - 1, this.region))];
        const chNums = ['壹', '贰', '叁', '肆', '伍'];
        const chTag = language === 'zh' ? `${chNums[this.region] ?? String(this.region + 1)} · ` : '';
        const rmTxt = isBossRoom(this.region, this.room, this.route)
          ? localize('首领战')
          : msg`第 ${this.room + 1} 间`;
        const suffix = this.runMode === 'gauntlet' ? ` · ${localize('千里独行')}` : '';
        return `${chTag}${localize(reg?.name ?? '')} · ${rmTxt}${suffix}`;
      },
      statusLine: () => {
        const p = profile();
        const wid = equippedWeapon(p, this.dbgAllWeapons);
        const wName = localize(weaponDef(wid).name);
        const counts = archCounts(this.perks);
        const synParts: string[] = [];
        for (const a of ['blood', 'poise', 'shadow', 'gale'] as Archetype[]) {
          if (counts[a] >= 2) synParts.push(`${localize(ARCH_INFO[a].name)}${counts[a] >= 3 ? localize('极势') : localize('成势')}`);
        }
        const synTxt = synParts.length ? ` · ${synParts.join(' ')}` : '';
        return `${localize('佩刀')}：${wName}${synTxt}  |  ${localize('铁')} ${p.iron}  ${localize('药')} ${p.herb}  ${localize('钱')} ${this.coins}`;
      },
      build: () => this.buildSections(),
      buildTabs: () => this.buildHeroTabs(),
      heroStats: () => this.heroShowcaseData(),
      wallet: () => { const p = profile(); return this.room >= 0 ? { iron: p.iron, herb: p.herb, coins: this.coins } : { iron: p.iron, herb: p.herb, coins: this.coins }; },
      boonCount: () => ({ count: boonCount(this.perks), cap: BOON_CAP }),
      miniContext: () => { const p = profile(), wid = this.currentWeaponId(p); return { def: this.wearing, weaponId: wid, weaponLv: weaponLevel(p, wid), hatOff: this.hero?.a?.bones?.hat?.visible === false }; },
      preview: id => this.previewMove(id), previewing: () => this.previewOn, stopPreview: () => { if (this.previewOn) this.demo.stop(true); } });
    // 11-18 (用户：「游戏里也没有一个可以呼出暂停窗口的按钮」): the iron button at the top right opens it too
    this.hud.onPause = () => this.pauseGame();
    this.hud.onOpenOwned = () => this.openOwnedQuick();
    // 11-18 (用户：「选了强化后根本看不到自己选的强化是啥，在哪儿」): a taken 秘传 / 刀谱 flies onto the button it changes and leaves a mark
    this.cards.flight = {
      at: t => this.hud.targetAt(t),
      start: () => { this.hud.on = true; },
      land: e => { this.hud.markLanded(e.target, e.col); cue('clack', 0.7); this.syncMarks(); },
    };
    RUMBLE.fn = padRumble;
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepaddisconnected', () => { if (PAD.device === 'pad') this.pauseGame(); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { this.flushRunSave(); void flushCloudSave(); this.pauseGame(); } });
    }
    const wxg = (globalThis as unknown as { wx?: { onHide?: (cb: () => void) => void } }).wx;
    wxg?.onHide?.(() => { this.flushRunSave(); void flushCloudSave(); });
    if (__DEBUG_UI__ && typeof window !== 'undefined') window.addEventListener('keydown', e => { if ((e.key === 'u' || e.key === 'U') && !this.cards.on) this.cycleSkin(); });
    dh.add({ voxCompare: (id: string, only = -1, x?: number, z?: number) => {
        // before (the code model) on the left, the edited file on the right, beside the hero (captures of a model edit);
        // only = 0 / 1: just the original / just the edited one, at (x, z)
        const def = HEROES.find(d => d.id === id) ?? ROSTER.find(d => d.id === id), code = CODE_BUILD.get(id); if (!def) return 'no model';
        for (const a of this.lineupActors) a.dispose(); this.lineupActors = [];
        const h = this.hero.pos, cx = x ?? h.x, cz = z ?? h.z;
        const pair: Array<[ModelDef, number]> = [[code ? { ...def, build: code } : def, -1.5], [def, 1.5]];
        (only >= 0 ? [[pair[only][0], 0] as [ModelDef, number]] : pair).forEach(([d, dx]) => { const a = new BattleActor(d); a.place(V3(cx + dx, 0, cz), 0); a.yaw = 0; this.lineupActors.push(a); });
        return { at: [cx, cz], edited: !!code };
      }, prof: () => profile(), steleTest: (n = 0, cut = -1) => { const st = new Stele(n); st.g.position.set(this.hero.pos.x, 0, this.hero.pos.z - 2.2); this.stage!.root.add(st.g); if (cut >= 0) after(0.8, () => st.strike(cut)); return st; },
      // 11-18 一局五关: jump to a room of a region (n 0 起; room within it; the boss room = REGIONS[n].rooms), or straight to region n's boss
      bench: (tiers?: Tier[]) => this.bench(tiers),
      region: (n = 1, room = 0, type: RoomType = 'fight') => this.jumpRegion(n, room, type),
      boss: (n = 0) => { this.jumpRegion(n, REGIONS[Math.max(0, Math.min(REGIONS.length - 1, n))].rooms, 'boss'); },
      /** act-125: jump straight to Three Kingdoms general puzzle encounter (0=赵云, 1=吕布, 2=夏侯惇, 3=陆逊) */
      general: (n = 0) => { const ri = Math.max(0, Math.min(GENERAL_EVENTS.length - 1, n)); return this.jumpRegion(ri, 2, 'event'); },
      /** act-125: debug solve current general puzzle event, swap weapon, toggle all weapons/keepsakes unlocked */
      solveEvent: () => { this.generalEvent?.forceSolve(); return !!this.generalEvent; },
      /** act-161: this run's fight numbers — damage by source, each boss's body / barrier seconds, blows taken, health given back */
      fight: () => this.fightReport(),
      weapon: (id: WeaponId = 'hanshan', lv?: number) => {
        const p = profile();
        if (lv != null) { if (!p.weaponLv) p.weaponLv = {}; p.weaponLv[id] = Math.max(0, Math.min(3, lv)); }
        p.weapon = id; saveProfile();
        this.hero?.applyWeapon(id, weaponLevel(p, id));
        this.refreshHideoutProps();
        return { id, lv: weaponLevel(p, id) };
      },
      /** act-169: add lantern oil & unlock collectors / toggle ink filter / preview menus for instant testing */
      ads: (n = 20) => {
        const p = profile();
        for (let i = 0; i < n; i++) recordAdWatched(p);
        saveProfile(); this.syncCollectorVisuals(); this.refreshHideoutProps();
        return { total: ensureAds(p).total };
      },
      inkFilter: (on = true) => {
        const p = profile();
        ensureAds(p).unlocks.filter_ink = true;
        p.inkFilter = on; saveProfile(); this.syncCollectorVisuals();
        return { inkFilter: GRADE.cinemaInk };
      },
      lantern: (tab = 0) => { void this.lanternMenu(tab); return { tab }; },
      testDead: () => { this.usedRevive = false; this.dead(); return true; },
      /** Toggle unified ChangBanDianSong-16 combat HUD typography (default true; pass false to compare legacy mixed HUD fonts). */
      hudFont: (on?: boolean) => { if (typeof on === 'boolean') HUD_FONT.unified = on; return HUD_FONT.unified; },
      gameClub: () => getGameClubState(),
      allWeapons: (on = true) => { this.dbgAllWeapons = on; this.syncHideoutNpcs(); this.refreshHideoutProps(); return on; },
      /** act-253: inspect current music score & exit-door state for automated verification */
      musicState: () => ({ want: this.musicName(), hold: this.musicHold, playing: audio.musicName, doors: this.doors.length, next: this.nextRooms.length, phase: this.phase }),
      /** act-135 / act-252: preview a hideout zone monument (run=false), already-met quick build (alreadyMet=true), or veteran approach arrival */
      revealZone: (zone: HideoutZoneId = 'forge', run = true, alreadyMet = false) => {
        const p = profile();
        this.dbgAllWeapons = false;
        delete p.seen[HIDEOUT_ZONES[zone].flag];
        if (alreadyMet) p.seen['met_' + HIDEOUT_ZONES[zone].npc] = 1;
        else delete p.seen['met_' + HIDEOUT_ZONES[zone].npc];
        if (zone === 'forge') { recordStageProgress(p, 0, 2); }
        else if (zone === 'rack') { p.seen['build_forge'] = 1; recordStageProgress(p, 1, 0); p.weapon = 'hanshan'; p.weaponLv = {}; }
        else { p.seen['build_forge'] = 1; p.seen['build_rack'] = 1; recordStageProgress(p, 1, 3); delete p.garden; }
        saveProfile();
        this.syncHideoutNpcs();
        this.refreshHideoutProps();
        if (run && this.phase === 'yard') void this.buildHideoutZone(zone);
        return { zone, run, alreadyMet, pending: hideoutProgress(p, this.dbgAllWeapons).pendingZones };
      },
      /** act-252: preview the full in-world field newcomer encounter cutscene (Act 1 Village / Act 1 Temple / Act 2 Luoyang) */
      fieldNewcomer: (which: 'fengtiebi' | 'huanyue' | 'luzhao' = 'fengtiebi') => {
        void this.previewFieldNewcomer(which);
        return { stage: 'fieldNewcomer', which };
      },
      gardenDemo: () => {
        const p = profile();
        seeOnce('build_garden');
        const { state } = ensureGarden(p);
        state.unlocked = 5;
        state.plots = [
          { seed: 'xuanzhi', plantedAt: Date.now() - 36000000, rooms: 9 },
          { seed: 'frostlotus', plantedAt: Date.now() - 36000000, rooms: 6 },
          { seed: 'ironorchid', plantedAt: Date.now(), rooms: 3 },
          { seed: 'angelica', plantedAt: Date.now(), rooms: 0 },
          null,
          null,
        ];
        saveProfile();
        this.syncHideoutNpcs();
        this.refreshHideoutProps();
        return true;
      },
      keepsake: (id: KeepsakeId | null = null) => {
        const p = profile();
        if (id) unlockKeepsake(p, id);
        p.keepsake = id; saveProfile();
        this.refreshHideoutProps();
        return id;
      },
      /** switch or inspect active input device & UI layout ('key' | 'pad' | 'touch' | 'auto', plus optional pad family 'xbox' | 'ps' | 'ns') */
      device: (d?: Device | 'auto', family?: PadFamily) => {
        if (family) PAD.family = family;
        if (d === 'auto') { setUiMode('auto'); PAD.device = detectInitialDevice(); }
        else if (d) { setUiMode('auto'); PAD.device = d; }
        this.hud.layout(this.L.w, this.L.h);
        return { device: PAD.device, family: PAD.family, uiMode: PAD.uiMode, touchLayout: isTouchLayout() };
      },
      /** act-114: preview Ch5 blade-at-throat ending choice, or directly play ending 'a' | 'b' | 'c' */
      ending: (choice?: 'a' | 'b' | 'c') => { void this.debugEnding(choice); },
      /** act-156 / act-169: preview prologue Cui Xuan disarm (pass wallEdge=true to test wall-hugging anti-clip re-staging) */
      proFall: (wallEdge = false) => {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          this.prologue = 4; this.proFalling = false; this.proFightT = 0; this.tut.stop();
          this.room = 3; this.region = 0;
          this.plan = { ...PRO_BOSS, waves: [] }; this.locale = PRO_BOSS.locale; this.forceSpec = { ...PRO_BOSS_SPEC };
          await this.buildRoom(false);
          this.forceSpec = null;
          this.phase = 'fight';
          this.waveGen++;
          const bStart = wallEdge ? V3(PLAY.x0 + 1.4, 0, PLAY.z1 - 1.5) : V3(0, 0, -2.2);
          const hStart = wallEdge ? V3(PLAY.x0 + 0.55, 0, PLAY.z1 - 0.65) : V3(0, 0, 2.2);
          const cx = spawnFoe('cx_boss', bStart, hStart.clone());
          this.foes.push(cx);
          this.hero.pos.copy(hStart); this.hero.a.place(this.hero.pos, Math.atan2(bStart.x - hStart.x, bStart.z - hStart.z));
          await frames(2);
          await this.prologueFall();
        })();
        return { stage: 'proFall', wallEdge };
      },
      /** act-157 / act-165: preview prologue Cui Xuan immediate frame-0 wall-vault + hard-cut PRO_CUIXUAN confrontation */
      proCuixuan: () => {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          this.prologue = 4; this.proFalling = false; this.proFightT = 0; this.tut.stop();
          this.room = 3; this.region = 0;
          this.plan = PRO_BOSS; this.locale = PRO_BOSS.locale; this.forceSpec = { ...PRO_BOSS_SPEC };
          await this.buildRoom(false);
          this.forceSpec = null;
        })();
        return { stage: 'proCuixuan' };
      },
      /** act-165: preview hideout departure 3D put-on-hat ceremony (pass freezeK in [0..1] to hold a specific pose frame) */
      departHat: (freezeK?: number) => {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          if (this.room >= 0 || this.phase !== 'yard') {
            await this.enterYard({ time: 'dusk', weather: 'clear' });
            await frames(2);
          }
          await this.playDepartHatCeremony({ preview: freezeK != null, freezeK });
        })();
        return { stage: 'departHat', freezeK: freezeK ?? null };
      },
      /** act-157: preview kiln wake-up cutscene directly (for visual verification of jiangjin_hurt & camera angles) */
      proWake: () => {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          await this.playKilnWake();
        })();
        return { stage: 'proWake' };
      },
      /** act-157: trigger hero directional hit-react pose (0 = front, PI = back, PI/2 = left) for visual verification */
      heroHurt: (fromAngle = 0, freezeK?: number) => {
        const h = this.hero;
        if (!h) return null;
        const a = new Action('hurt', freezeK != null ? 99 : 0.32, 0.09, { power: 0.95, fromAngle });
        if (freezeK != null) a.t = freezeK * a.dur;
        h.a.play(a);
        return { fromAngle, freezeK };
      },
      /** act-154 / dual-route: preview Du Wu 4-Act arc ('road1' | 'road2' | 'missing' | 'clue1' | 'clue2' | 'die' | 'memorial' | 'endingA' | 'endingC' | 'trueEnding') */
      duwuArc: (stage: 'road1' | 'road2' | 'missing' | 'clue1' | 'clue2' | 'die' | 'memorial' | 'endingA' | 'endingC' | 'trueEnding' = 'die') => {
        const why = this.previewDuwuArc(stage);
        return why ? { stage, why } : { stage };
      },
      /** Dual-route preview: jump directly to North Route (ri = 0..3, room, type) */
      northRoute: (ri = 0, room = 0, type: RoomType = 'fight') => {
        const p = profile(); p.seen['north_unlocked'] = 1; saveProfile();
        return this.jumpRegion(ri, room, type, 'north');
      },
      /** Dual-route preview: toggle & view Hideout West-North Second Entrance */
      northGate: (unlocked = true) => {
        const why = this.previewNorthGate(unlocked);
        return why ? { northUnlocked: unlocked, why } : { northUnlocked: unlocked };
      },
      /** Story director navigator: jump to any timeline node by index (0..24) or id, or step to next story node */
      story: (idxOrId: number | string = 0) => {
        const idx = typeof idxOrId === 'number' ? idxOrId : STORY_TIMELINE.findIndex(n => n.id === idxOrId);
        if (idx < 0 || idx >= STORY_TIMELINE.length) return { error: 'unknown story node', count: STORY_TIMELINE.length };
        this.jumpStoryNode(idx);
        return { idx, id: STORY_TIMELINE[idx].id, label: STORY_TIMELINE[idx].label };
      },
      nextStory: () => {
        this.stepStoryNode(1);
        const i = this.storyNodeIdx;
        return { idx: i, id: STORY_TIMELINE[i]?.id, label: STORY_TIMELINE[i]?.label };
      },
      /** act-137: preview Ch1–Ch4 boss first-kill kneel + execution slash staging (ri = 0..3) */
      bossAfter: (ri = 0, executeNow = false) => { void this.debugBossAfter(Math.max(0, Math.min(3, ri)), executeNow); },
      /** act-114: preview hideout stele carving cutscene for name index n (0..4) */
      steleCut: (n = 0) => { void this.debugSteleCut(Math.max(0, Math.min(4, n))); },
      newGame: () => this.startNewGame(), talkTest: (n = 0) => this.talk(n ? CHULEI_BEFORE : WAKE_DUWU), act: () => this, bot: (on = true) => { this.botOn = on; }, run: (ri = 0, route: RouteId = 'south', mode: RunMode = 'chapter') => this.startRun(true, route, ri, mode), yard: () => this.enterYard(), trails: (route: RouteId = 'south', clearedCount?: number) => {
        const p = profile();
        if (typeof clearedCount === 'number') {
          const list = Array.from({ length: Math.max(0, Math.min(regionsFor(route).length, clearedCount)) }, (_, i) => i);
          if (route === 'north') { p.northCleared = list; p.seen['north_unlocked'] = 1; }
          else p.southCleared = list;
          saveProfile();
        } else if (route === 'north') {
          p.seen['north_unlocked'] = 1;
          saveProfile();
        }
        const go = () => {
          this.refreshHideoutProps();
          if (this.hero) {
            if (route === 'north') { this.hero.pos.set(-19.0, 0, -0.7); this.hero.a.yaw = -Math.PI * 0.5; this.cam.set(-19.0, 0, -0.7); }
            else { this.hero.pos.set(0.4, 0, 18.2); this.hero.a.yaw = 0; this.cam.set(0.4, 0, 18.2); }
            this.hero.a.place(this.hero.pos, this.hero.a.yaw);
            this.trailAtmo?.update(this.hero.pos.x, this.hero.pos.z, 0.016, this.trailUnlocked, true);
          }
        };
        if (this.phase === 'yard' && this.stage) { go(); return true; }
        return Promise.resolve(this.enterYard()).then(() => { go(); return true; });
      }, wear: (id: string) => { const d = HEROES.find(h => h.id === id); if (d) this.wear(d); },
      /** T4 场景观感: read / live-patch the shown place's mood (light colours & strengths, fog, exposure) without rebuilding — for tuning a
       *  region's look in one page session; the numbers then go back into the locale's mood */
      /** T4：战斗镜头注视点离南墙至少几米（默认 6.8；3.2 = 原来的下限，拍对比用） */
      camSouth: (m?: number) => { if (m != null) CAM_SOUTH.keep = m; return CAM_SOUTH.keep; },
      mood: (patch?: Partial<Mood>) => {
        const st = currentStage(); if (!st) return null;
        if (patch) { Object.assign(st.def.mood, patch); applyMood(st.def.mood); if (patch.exposure != null) GRADE.exposure = patch.exposure; if (patch.bloomT != null) GRADE.bloomThreshold = patch.bloomT; }
        return { ...st.def.mood };
      },
      weather: (w: Spec['weather'], t?: Spec['time']) => {
        if (this.room < 0) {
          const hw: HideoutWeather = w === 'snow' || w === 'rain' || w === 'mist' || w === 'clear' ? w : 'rain';
          const ht: HideoutTime = t === 'day' || t === 'dawn' || t === 'night' || t === 'dusk' ? t : (hw === 'snow' ? 'night' : 'dusk');
          void this.enterYard({ time: ht, weather: hw });
          return { hideout: true, time: ht, weather: hw };
        }
        this.forceSpec = { ...(this.spec ?? {}), weather: w, ...(t ? { time: t } : {}) };
        void Promise.resolve(this.buildRoom(false)).finally(() => { this.forceSpec = null; });
        return { locale: this.spec?.locale, time: t ?? this.spec?.time, weather: w };
      },
      skin: (id: SkinId) => this.cycleSkin(id),
      cardsDemo: () => { void this.cards.open([BOONS[0], BOONS[6], BOONS[12]].map((boon, tier) => ({ boon, tier }))); },
      /** captures: these boons as a pick, tiers 0 / 1 / 2 in turn */ cardsOf: (ids: string[]) => { void this.cards.open(ids.map((id, i) => ({ boon: BOONS.find(b => b.id === id) ?? BOONS[0], tier: i % 3 }))); },
      /** act-44 animation lab (用户：「你动画做精细点可以吗」): a stand-alone heroine / donkey / 杜五 on the current stage for close checks —
       *  labSpawn() puts them at (x, z), lab() returns them for posing from the console / captures, labTick(fn) runs fn(dt, t) every frame */
      ...(() => {
        let foeStage: THREE.Object3D | undefined;
        let floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial> | undefined;
        let grid: THREE.GridHelper | undefined;
        const keep = new Set<THREE.Object3D>();
        const hidden = new Map<THREE.Object3D, boolean>();
        const hide = (o: THREE.Object3D) => {
          if (keep.has(o) || (o as THREE.Light).isLight) return;
          let hasLight = false;
          o.traverse(child => { if ((child as THREE.Light).isLight) hasLight = true; });
          if (hasLight || o === foeStage) { o.children.forEach(hide); return; }
          if (!hidden.has(o)) hidden.set(o, o.visible);
          o.visible = false;
        };
        const clear = () => {
          foeStage = undefined;
          for (const a of this.labActs) a.dispose();
          this.labActs = [];
          floor?.removeFromParent(); floor?.geometry.dispose(); floor?.material.dispose(); floor = undefined;
          grid?.removeFromParent(); grid?.dispose(); grid = undefined;
          for (const [o, wasVisible] of hidden) o.visible = wasVisible;
          hidden.clear(); keep.clear();
        };
        const spawn = (def: ModelDef, x: number, z: number, yaw: number) => {
          const a = new BattleActor(def);
          a.place(V3(x, 0, z), yaw);
          this.stage?.root.add(a.root);
          a.update(0.016);
          this.labActs.push(a); keep.add(a.root);
        };
        const bareFloor = (parent: THREE.Object3D, x: number, z: number) => {
          floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshLambertMaterial({ color: 0x9a968c }));
          floor.rotation.x = -Math.PI / 2; floor.position.set(x, -0.002, z); floor.receiveShadow = true;
          grid = new THREE.GridHelper(30, 60, 0x55524c, 0x77736a); grid.position.set(x, 0.001, z);
          parent.add(floor, grid); keep.add(floor); keep.add(grid);
        };
        onUpdate(dt => {
          if (!foeStage) return;
          if ((this.stage?.root ?? scene) !== foeStage) { clear(); return; }
          scene.children.forEach(hide);
          for (const a of this.labActs) a.update(dt);
        });
        const namedImpact: Record<string, number> = {
          thrust: 0.6, sweepHalberd: 0.55, paw: 0.92, bash: 0.55, aimXbow: 0.85, lob: 0.75,
          axeSweep: 0.62, axeChop: 0.55, ram: 0.9, axeThrow: 0.7, kick: 0.7,
          backstab: 0.6, backstab2: 0.6, blow: 0.85, sow: 0.7, rise: 0.75,
          whirl: 0.6, slamChain: 0.55, snip: 0.6, needleFan: 0.8, burst: 0.85,
        };
        return {
          labSpawn: (x = 0, z = 1.5, bare = false) => {
            clear();
            spawn(this.wearing, x, z, 0); spawn(HIDEOUT_DONKEY, x + 2.2, z, Math.PI / 2); spawn(HIDEOUT_PEOPLE.duwu, x - 2.2, z, 0);
            hide(this.hero.a.root);
            if (bare && this.stage) { this.stage.root.children.forEach(hide); bareFloor(this.stage.root, x, z); }
            return this.labActs.length;
          },
          foeLab: (kinds: string[], { gap = 2.8, z = 1.5 } = {}) => {
            if (!kinds.length) { if (foeStage) clear(); return 0; }
            const defs = kinds.map(id => {
              const def = ROSTER.find(model => model.id === id);
              if (!def) throw new Error('Unknown foe model: ' + id);
              return def;
            });
            clear();
            foeStage = this.stage?.root ?? scene;
            defs.forEach((def, i) => spawn(def, (i - (defs.length - 1) / 2) * gap, z, Math.PI / 2));
            bareFloor(foeStage, 0, z);
            scene.children.forEach(hide);
            return this.labActs.length;
          },
          foeLabSpeed: (v: number) => {
            if (!foeStage) return;
            const speed = Number.isFinite(v) ? Math.max(0, v) : 0;
            for (const a of this.labActs) a.setRunning(speed > 0.6, speed);
          },
          foeLabAct: (i: number, name: string, dur?: number, at?: number) => {
            const a = foeStage ? this.labActs[i] : undefined;
            if (!a) return;
            a.dead = name === 'fall' || name === 'collapse';
            if (dur === undefined && at === undefined) {
              if (name === 'attack') return a.attack();
              if (name === 'cast') return a.cast();
              if (name === 'hurt') return a.hurt();
              if (name === 'fall') return a.fall();
              if (name === 'collapse') return a.collapse();
              if (name === 'roar') return a.roar();
            }
            const variant = /^(wl|cx|gen)_/.test(a.def.id) && !['attack', 'cast', 'hurt', 'fall', 'collapse', 'roar'].includes(name);
            const impact = at ?? (name === 'cast' || name === 'fall' ? 0.6 : name === 'hurt' ? 0.1 : name === 'roar' ? 0.35 : namedImpact[name] ?? 0.5);
            return a.play(new Action(variant ? 'attack' : name, dur ?? 1.2, impact, variant ? { atk: name } : {}));
          },
          foeLabHurtFrom: (i: number, angleRad: number) => {
            const a = foeStage ? this.labActs[i] : undefined;
            if (a && Number.isFinite(angleRad)) { a.dead = false; return a.hurt(1.4, angleRad); }
          },
        };
      })(),
      lab: () => this.labActs,
      /** 11-19: the sound engine, for captures that check which samples a cue plays */ audio: () => audio,
      /** 11-19: the foes' slide round a prop they're stuck on (on by default) */ unstick: (on = true) => { UNSTICK.on = on; return on; },
      /** 11-19: the locomotion state of lab actor i (to drive a walk on the lab floor) */ motionOfLab: (i: number) => motionOf(this.labActs[i]),
      /** the cutscene poses, for the lab: drape(i, x, y, z, yaw, ph), getUp(i, k) */
      /** the colour grade / bloom settings, for lab checks */ grade: GRADE,
      labPose: { drape: (i: number, x: number, y: number, z: number, yaw: number, ph: number) => drapeOver(this.labActs[i], x, y, z, yaw, ph), getUp: (i: number, k: number) => getUpPose(this.labActs[i], k),
        /** 11-18: the prologue's kneel on lab actor i, running every frame (reach 0..1, dawn = the planted sabre, no bleeding) */
        /** the kneel's arm angles, live (fitting the hands) */ kneelArms: KNEEL_ARMS,
        kneel: (i: number, o: { reach?: number; dawn?: boolean } = {}) => { const a = this.labActs[i], k = new Kneel(); if (!a) return null; if (o.dawn) k.dawn(); else k.start(); k.reachWant = o.reach ?? 0; this.labFn = dt => { a.update(dt); k.frame(a); }; this.labT = 0; return k; } },
      /** world positions of an actor's bones (rounded to cm), to check a pose by numbers */
      labBones: (i: number) => { const a = this.labActs[i]; if (!a) return null; a.root.updateMatrixWorld(true); const o: Record<string, number[]> = {}, v = new THREE.Vector3();
        for (const [k, b] of Object.entries(a.bones)) { if (!b) continue; (b as THREE.Object3D).getWorldPosition(v); o[k] = [v.x, v.y, v.z].map(n => Math.round(n * 100) / 100); } return o; },
      labTick: (fn: ((dt: number, t: number) => void) | null) => { this.labFn = fn; this.labT = 0; },
      /** captures (act-41): any item / card ids as cards (a boon's own card if it is one, else a plain card carrying that item) */ itemCards: (ids: string[]) => { void this.cards.close?.(); void this.cards.open(ids.map((id, i) => ({ boon: BOONS.find(b => b.id === id) ?? ({ id, school: 'ms' as never, name: id, desc: [id, ''], col: '#ffd27a', glyph: BOONS[0].glyph, tag: '' } as Boon), tier: i % 3 }))); },
      /** 11-18 captures: a 刀谱 pick (these, or three not learnt yet) as in a run — take one, it flies to its button, the ghost plays it */
      manualsOf: (ids?: string[]) => { const list = ids ? ids.map(id => MANUALS.find(m => m.id === id)).filter((m): m is (typeof MANUALS)[number] => !!m) : null; void (list ? this.pickManuals(list) : this.manualPick()); },
      /** 11-18: play a 刀谱's demonstration now */ demo: (id: string) => this.demoMove(id),
      /** 11-18: the HUD's marks as if these were taken (ids: 'm:keep', 'b:quick:2') */ take: (ids: string[]) => { for (const s of ids) { const [k, id, t] = s.split(':'); if (k === 'm') this.perks.moves[id] = true; else applyBoon(this.perks, id, +(t ?? 0)); } this.syncMarks(); },
      boon: (id: string, tier = 0) => applyBoon(this.perks, id, tier), // wp/boons: browser effect checks
      /** 11-18 captures: exactly these boons at this tier (the old ones dropped); the hero reads this.perks */ boons: (ids: string[], tier = 0) => { this.perks.owned = {}; for (const id of ids) applyBoon(this.perks, id, tier); this.hero.perks = this.perks; return Object.keys(this.perks.owned); },
      intent: (n = 3) => { this.intentVal = Math.max(0, Math.min(3, n)); this.intent = Math.floor(this.intentVal); this.hud.intent = this.intent; },
      /** act-214 visual QA: equip a blade and trigger its signature Ultimate immediately */
      ultNow: (w?: WeaponId) => { if (w && this.hero) this.hero.applyWeapon(w, 2); this.intentVal = 3; this.intent = 3; this.hud.intent = 3; void this.ult(); return this.hero?.weaponId; },
      /** A19 captures: hold a blade's closing pose at t seconds on its clock (w null = let go); yaw turns her; ov / x lay values over the pose */
      ultPose: (w: WeaponId | null, t = 0, yaw?: number, ov: Record<string, number> | null = null, x: Record<string, unknown> | null = null) => {
        const h = this.hero; if (!h) return null;
        ULT_DEBUG.ov = ov; ULT_DEBUG.x = x as typeof ULT_DEBUG.x;
        if (!w) { h.a.act?.cancel(); h.a.act = null; return null; }
        if (h.weaponId !== w) h.applyWeapon(w, 2);
        if (yaw != null) { h.a.yaw = yaw; h.a.root.rotation.y = yaw; }
        const cur = h.a.act;
        if (cur && cur.name === 'ultEnd_' + w) cur.data.t = t; else h.a.play(new Action('ultEnd_' + w, 9999, 2, { t, xin: 0.001 }));
        return { w, t, len: ultEndLen(w as UltBlade), marks: ULT_END[w as UltBlade] };
      },
      /** act-214 visual QA: fire all 4 floating combat text tiers + low-energy callouts around hero/foes */
      demoPopups: () => {
        const h = this.hero; if (!h) return;
        const f0 = this.foes.find(f => f.st !== 'dead') ?? null;
        const pL = f0 ? f0.a.head().add(V3(-1.3, 0.25, 0)) : h.a.head().add(V3(-2.0, 0.35, 0));
        const pC = f0 ? f0.a.head().add(V3(0.0, 0.45, 0)) : h.a.head().add(V3(0.0, 0.72, -0.6));
        const pR = h.a.head().add(V3(2.1, 0.35, 0));
        popPix('24', pR, { tier: 'normal', dirX: 1, life: 2.4 });
        popPix('58', pL, { tier: 'heavy', dirX: -1, life: 2.4 });
        popPix('136', pC, { tier: 'crit', dirX: 0.5, life: 2.4 });
        popPix('破势', pC.clone().add(V3(-1.35, 0.72, 0)), { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 2.4 });
        popPix('血爆', pR.clone().add(V3(0.0, 0.85, 0)), { tier: 'highlight', slash: 'blood', color: '#ff8a78', accent: '#ff3a2c', life: 2.4 });
        popPix('斩', pL.clone().add(V3(0.0, 0.85, 0)), { tier: 'highlight', seal: true, color: '#fff6e8', accent: '#ba221a', life: 2.4 });
        popPix('气竭', h.a.chest().add(V3(0.62, 0.18, 0)), { tier: 'warn', color: '#ffe6dc', accent: '#c8342a', life: 2.4 });
        this.hud.denyAttack();
        h.dartAmmo = 0; h.dartReload = TUNE.dartReload * 0.52;
      },
      ...(__DEBUG_UI__ ? { tutorial: (id?: LessonId | 'off' | 'on') => { if (id === 'off' || id === 'on') this.tut.setEnabled(id === 'on'); else if (id) this.tut.force(id); return { cur: this.tut.cur, k: this.tut.k, on: this.tut.enabled }; } } : {}),
      qi: (n?: number) => { if (n != null) this.hero.qi = Math.max(0, Math.min(Hero.QI_MAX, n)); return this.hero.qi; },
      untaught: () => { try { localStorage.removeItem('ub.taught'); } catch { /* */ } this.taught = null; },
      // 12-05 A1: the opening's switch — true = the black walk (default), false = the old walk-in cutscene; kept on this device
      heardOpening: (on?: boolean) => { if (on != null) setHeardOpening(on); return heardOpeningOn(); },
      // 12-05 T6: Giant Hand switch (default true) & direct preview in Cui Manor snowy courtyard
      giantHandOn: (on?: boolean) => { if (on != null) setGiantHand(on); return giantHandOn(); },
      giantHandState: () => this.giantHand ? { active: this.giantHand.active, t: +this.giantHand.t.toFixed(2), dropIdx: this.giantHand.dropIdx, blackedOut: this.giantHand.blackedOut, locksInput: this.giantHand.locksInput, phase: this.phase, hp: this.hero?.hp ?? 0 } : { active: false, phase: this.phase, hp: this.hero?.hp ?? 0 },
      mintState: () => this.mintSetpiece?.state() ?? null,
      mintShift: () => { this.mintSetpiece?.startShift(); return this.mintSetpiece?.state() ?? null; },
      mintSkip: () => { this.mintSetpiece?.skipShift(); return this.mintSetpiece?.state() ?? null; },
      mintQte: (m?: SetpieceQteMode) => {
        if (m !== undefined) {
          this.mintQteMode = m;
          this.mintSetpiece?.setQteMode(m);
        }
        return this.mintQteMode;
      },
      mintFreeze: (t: number | null) => { this.mintSetpiece?.freezeShiftAt(t); return this.mintSetpiece?.state() ?? null; },
      mintElement: (stage: number) => { this.mintSetpiece?.demoElementStage(stage); return this.mintSetpiece?.state() ?? null; },
      templeState: () => this.templeSetpiece?.state() ?? null,
      templeShift: () => { this.templeSetpiece?.startShift(); return this.templeSetpiece?.state() ?? null; },
      templeQte: (m?: SetpieceQteMode) => {
        if (m !== undefined) {
          this.templeQteMode = m;
          this.templeSetpiece?.setQteMode(m);
        }
        return this.templeQteMode;
      },
      templeDescent: () => { this.templeSetpiece?.startDescent(); return this.templeSetpiece?.state() ?? null; },
      templeCloudTier: (t: 'auto' | 'high' | 'mid' | 'low' | 'off') => this.templeSetpiece?.setCloudTier(t) ?? null,
      templeCloudFlash: (x: number, y: number, z: number, pow = 2.4, rad = 64, life = 0.24) => { this.templeSetpiece?.triggerCloudFlash(x, y, z, pow, rad, life); },
      templeP2Bolt: (x = -10.5, z = -22.0) => { this.templeSetpiece?.triggerP2CloudBolt(x, z); },
      templeFreeze: (t: number | null) => { this.templeSetpiece?.freezeShiftAt(t); return this.templeSetpiece?.state() ?? null; },
      templeFireStep: (sec = 6) => { this.templeSetpiece?.fireSea.advanceSeconds(sec); },
      templeFireIgnite: (x: number, z: number, r = 12) => { this.templeSetpiece?.fireSea.igniteAt(x, z, r); },
      templeCardAtlas: () => this.templeSetpiece?.skyCards.exportAtlas2xDataUrl() ?? null,
      templeCardFlash: (idx?: number) => { this.templeSetpiece?.skyCards.flashCard(idx); },
      templeAudioLog: () => ({
        events: setpieceAudioLog.slice(),
        cueLog: cueLog.slice(),
        stats: audio.setpieceStats(),
      }),
      demoBolt: (x = 0.0, z = -4.0, seed = 2026) => {
        const lx = getActiveLightning();
        if (!lx) return false;
        lx.strike({
          from: V3(x, 22.0, z - 1.5),
          to: V3(x, 0.05, z),
          seed,
          thickness: 0.24,
          branches: 3,
          restrikes: 2,
          screenFlash: true,
          flashStrength: 1.0,
          sound: true,
          soundDelay: 0.08,
          shakeAmt: 0.45,
          groundArcs: true,
          groundArcCount: 5,
          groundArcReach: 4.5,
          conduct: true,
          charWood: true,
          lightIntensity: 14.0,
        });
        return true;
      },
      demoFire: (action: 'start' | 'stop' = 'start') => {
        if (this.demoFireRig) {
          this.demoFireRig.front.dispose();
          this.demoFireRig.sparks.dispose();
          this.demoFireRig.smoke.dispose();
          this.demoFireRig = null;
        }
        if (action === 'stop' || !this.stage) return false;
        const front = new AdvancingFireFront(
          { xMin: -8.5, xMax: 8.5, zStart: -9.5, advanceDir: 1, maxTravel: 13.0, y: 0.02, cellSize: 0.72, speed: 1.45, initialProgress: 1.4, flameHeight: 2.3, seed: 404 },
          { wind: [0.85, 0.55], withBlaze: true, blazeDensity: 0.55, showUnburned: true, maxTrailRows: 20 },
        );
        const sparks = new BuoyantSparks(220, { wind: [2.2, 0.7], buoyancy: 4.2 });
        const smoke = new SmokePlumeField([
          { x: -4.4, y: 1.0, z: -6.8, baseW: 0.92, ceilingH: 7.2, windX: 2.3, windZ: 0.3, puffs: 24 },
          { x:  0.8, y: 1.0, z: -7.6, baseW: 1.05, ceilingH: 8.2, windX: 2.5, windZ: 0.25, puffs: 26 },
          { x:  5.4, y: 1.0, z: -6.2, baseW: 0.88, ceilingH: 6.8, windX: 2.2, windZ: 0.3, puffs: 22 },
        ]);
        this.stage.root.add(front.group, sparks.mesh, smoke.mesh);
        this.demoFireRig = { front, sparks, smoke, acc: 0 };
        return true;
      },
      baimenState: () => this.baimenSetpiece?.state() ?? null,
      baimenShift: () => { this.baimenSetpiece?.startShift(); return this.baimenSetpiece?.state() ?? null; },
      flagshipState: () => this.flagshipSetpiece?.state() ?? null,
      flagshipShift: () => { this.flagshipSetpiece?.startShift(); return this.flagshipSetpiece?.state() ?? null; },
      cxHallState: () => this.cxHallSetpiece?.state() ?? null,
      cxHallShift: () => { this.cxHallSetpiece?.startShift(); return this.cxHallSetpiece?.state() ?? null; },
      kilnState: () => this.kilnSetpiece?.state() ?? null,
      kilnShift: () => { this.kilnSetpiece?.startShift(); return this.kilnSetpiece?.state() ?? null; },
      yardState: () => this.yardSetpiece?.state() ?? null,
      yardShift: () => { this.yardSetpiece?.startShift(); return this.yardSetpiece?.state() ?? null; },
      giantHand: (arg?: boolean | 'model' | 'only') => {
        if (typeof arg === 'boolean') { setGiantHand(arg); return giantHandOn(); }
        const startInCourt = async () => {
          if (this.phase === 'title') { stopTitle(); }
          this.banner.hide();
          this.phase = 'fight';
          this.room = 3;
          this.prologue = 4; this.proFalling = false; this.proFightT = 0; this.tut.stop();
          this.forceMap = null; this.forceShape = null;
          this.plan = { ...PRO_BOSS, waves: [] }; this.locale = arg === 'model' ? 'hj_village' : PRO_BOSS.locale;
          this.forceSpec = arg === 'model' ? { layout: 'axis', mirror: false, landmark: null, season: 'autumn', weather: 'clear', time: 'day', seed: 12 } : { ...PRO_BOSS_SPEC };
          const loading = this.buildRoom(true); if (loading) await loading;
          this.banner.hide();
          this.phase = 'fight';
          const cx = (PLAY.x0 + PLAY.x1) * 0.5, cz = (PLAY.z0 + PLAY.z1) * 0.5;
          if (this.hero) {
            this.hero.pos.set(cx, 0, cz + 2.6);
            this.hero.vel.set(0, 0, 0);
            this.hero.a.place(this.hero.pos, Math.PI);
          }
          if (arg === 'model') {
            this.hud.on = false;
            this.banner.hide();
            this.giantHandModel?.dispose();
            const rig = this.giantHandModel = new GiantHandRig(false);
            rig.root.position.set(cx, 0.25, cz - 1.2);
            this.stage!.root.add(rig.root);
            // Clean front-side fill light to reveal knuckles, nails, palm hollow & gold-trimmed dark indigo sleeve clearly
            const fL = new THREE.DirectionalLight(0xdce8fc, 0.85); fL.position.set(-8, 10, 16);
            rig.root.add(fL);
            if (this.hero) {
              this.hero.pos.set(cx - 3.6, 0, cz + 1.8);
              this.hero.a.place(this.hero.pos, 0.55);
            }
            this.camOverride = { base: V3(cx - 4.4, 5.2, cz + 17.8), look: V3(cx + 0.1, 5.6, cz - 1.2), fov: 45 };
            return;
          }
          if (arg === 'only') {
            await this.playGiantHand(null);
            return;
          }
          // Spawn Cui Xuan & trigger full prologueFall (Giant Hand -> pitch black -> kneel & dialogue)
          const boss = spawnFoe('cx_boss', V3(cx, 0, cz - 3.2), V3(cx, 0, cz + 2.6));
          boss.mem.noHide = true; boss.mem.prologueBoss = true;
          this.foes.push(boss);
          setGiantHand(true);
          void this.prologueFall();
        };
        void startInCourt();
        return true;
      },
      prologue: (n = 1) => { this.startPrologue(); if (n >= 2) { after(0.3, () => { this.prologue = 2; this.proFightT = 0; this.plan = { ...PRO_BOSS }; this.locale = PRO_BOSS.locale; this.room = 1; this.buildRoom(false); }); } },
      sfx: () => ({ ready: audio.ready, all: audio.buf.size, loaded: [...audio.buf.keys()].filter(k => /^ub_(hit|vo|sw)_/.test(k)), muted: audio.muted, ctx: audio.ctx ? audio.ctx.state : 'none', recent: audio.recent.slice() }), unlockAudio: () => audio.unlock().then(() => audio.loading).then(() => audio.ready),
      cam: (b: number[] | null, l?: number[], fov = 30) => { this.camOverride = b ? { base: V3(b[0], b[1], b[2]), look: V3(l![0], l![1], l![2]), fov } : null; },
      press: (n: 'attack' | 'dash' | 'special' | 'jump', ms = 80) => { this.inp.hold(n, ms / 1000); },
      unpress: (n: 'attack' | 'dash' | 'special' | 'jump') => { this.inp.unhold(n); },
      stick: (x: number, y: number, ms = 300) => { this.inp.push(x, y, ms / 1000); },
      // captures: hold a lineup model in a locomotion state (run 0..1 at a stride phase, height off the ground…) or play it an action
      motion: (i: number, m: Record<string, number>) => { const a = this.lineupActors[i]; if (a) Object.assign(motionOf(a), m); },
      /** 11-18: how far her planted foot slides (cm per step) walking at v m/s with run r and the stride phase advancing at rate rad/s —
       *  the scripted walks in the cutscenes set these three themselves; a real walk is ~0 */
      /** 11-18: her feet relative to her root over one stride cycle at run r (ph 0..2π): z (forward, cm) and height (cm) of each */
      footCycle: (r: number, n = 16) => {
        const h = this.hero; if (!h) return null; const a = h.a, m = motionOf(a), V = THREE.Vector3, out: number[][] = [];
        for (let i = 0; i < n; i++) { m.run = r; m.phase = (i / n) * Math.PI * 2; a.update(1 / 60); a.root.updateMatrixWorld(true);
          const L = a.root.worldToLocal(a.bones.footL.localToWorld(new V(0, -0.03, 0.02))), R = a.root.worldToLocal(a.bones.footR.localToWorld(new V(0, -0.03, 0.02)));
          out.push([i, Math.round(L.z * 100), Math.round(L.y * 100), Math.round(R.z * 100), Math.round(R.y * 100), a.act ? 1 : 0]); }
        m.run = 0; return out;
      },
      footSlide: (v: number, r: number, rate: number, secs = 3) => {
        // the slip: while a foot is down (within 1.5 cm of the lowest a foot gets), how fast it moves over the ground (cm/s, averaged)
        const h = this.hero; if (!h) return null; const a = h.a, m = motionOf(a), V = THREE.Vector3, p0 = a.home.clone(), yaw = a.yaw;
        const fw = new V(Math.sin(yaw), 0, Math.cos(yaw)), dt = 1 / 60, rec: Array<[number, number, number, number]> = [];
        for (let t = 0; t < secs; t += dt) {
          a.home.addScaledVector(fw, v * dt); m.run = r; m.phase += rate * dt; a.update(dt); a.root.updateMatrixWorld(true);
          for (const [i, n] of [[0, 'footL'], [1, 'footR']] as const) { const q = a.bones[n].localToWorld(new V(0, -0.03, 0.02)); rec.push([i, q.x, q.y, q.z]); }
        }
        a.home.copy(p0); m.run = 0;
        // each frame the lower foot is the one carrying her: its speed over the ground (same foot as the frame before)
        let slip = 0, n = 0, prev = -1, px = 0, pz = 0;
        for (let k = 0; k + 1 < rec.length; k += 2) { const L = rec[k], R = rec[k + 1], c = L[2] <= R[2] ? L : R;
          if (c[0] === prev) { slip += Math.hypot(c[1] - px, c[3] - pz) / dt; n++; } prev = c[0]; px = c[1]; pz = c[3]; }
        return { slipCmS: Math.round(slip / Math.max(1, n) * 100) };
      },
      lplay: (i: number, name: string, dur = 0.5, at = 0.5) => { this.lineupActors[i]?.play(new Action(name, dur, at)); },
      // tests: an arrow from d metres in front of the hero, flying at it
      // agents / captures: a fight-less room in one place (the scene builders check their place with it) — returns the assembler's report
      scene: (id: string, seed?: number, o: Partial<Spec> = {}) => { this.viewSpec = { ...o, locale: id, ...(seed != null ? { seed } : {}) }; this.room = 0; this.locale = id; this.buildRoom(true); this.viewSpec = null; const r = this.lastReport; return r ? { name: r.name, spec: r.spec, placed: r.placed.length, rejected: r.rejected.map(x => x.id + ':' + x.issues.map(i => i.kind).join('/')), empty: r.empty, warnings: r.warnings, lights: r.lights } : null; },
      // 11-18 屋子形态 (captures / tests): a fight room of this place in this shape (the next rooms pick their own again); null = pick
      /** 11-18 定死的屋子: the room's puzzle pieces and their state; solve one */
      puzzle: () => this.pieces?.list() ?? [], solve: (i: number) => this.pieces?.solve(i),
      /** 11-18 小刀转场: play the loading blade over the current view while a pretend load takes ms (it is drawn every frame in the web build too) */
      bladeBusy: () => bladeBusy(),
      /** the last frame-split room build: busy ms in its steps, wall ms, frames it spanned, steps, the longest single step (ms) */
      buildStats: () => ({ ...BUILD_STATS }),
      /** the camera tile pass since the last call: frames, index rebuilds, ms in rebuilds / the whole pass, terrain faces (resets) */
      tileStats: () => { const o = { ...TILE_STATS }; TILE_STATS.frames = TILE_STATS.rebuilds = TILE_STATS.byCam = TILE_STATS.byTile = TILE_STATS.byGroup = 0; TILE_STATS.rebuildMs = TILE_STATS.passMs = 0; return o; },
      bladeTimes: () => bladeTimes.map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)]))),
      bladeDemo: (ms = 800, cover: 'bamboo' = 'bamboo') => withLoadingBlade(() => new Promise<void>(r => setTimeout(r, ms)), cover),
      /** 12-05 破坏系统: the block pieces at work near her — 'slice' | 'collapse' | 'topple' | 'floor' | 'scar' | 'row' (a row of bamboo to cut) | 'all' */
      blocksDemo: (kind = 'all') => blocksDemo(this.blocks, this.props, this.hero?.pos ?? V3(), this.grid, kind),
      blocks: () => this.blocks,
      /** 11-18 定死的屋子: enter this drawn room (asm/roomMaps.ts id) with its actual region's waves, boss or stations */
      room: (id: string, type?: RoomType) => {
        const m = MAP_BY_ID[id]; if (!m) return null;
        let route: RouteId = 'south';
        let ri = REGIONS.findIndex(r => r.locales.includes(m.locale) || r.bossLocale === m.locale);
        if (ri < 0) {
          route = 'north';
          ri = NORTH_REGIONS.findIndex(r => r.locales.includes(m.locale) || r.bossLocale === m.locale);
        }
        if (ri < 0) return null;
        const visit = m.kind === 'boss' ? 'boss' : m.kind === 'calm' ? (type === 'rest' || type === 'boon' ? type : 'shop') : type === 'elite' ? 'elite' : 'fight';
        this.forceMap = id;
        try {
          const result = this.jumpRegion(ri, 1, visit, route);
          if ('why' in result) return result;
          const sp = this.arena?.shape; return sp ? { id: sp.fixed?.id, box: sp.box, exits: this.spec?.exits } : null;
        } finally { this.forceMap = null; }
      },
      shape: (id: ShapeId | null, locale = 'hj_village', seed?: number) => {
        this.startRun(); this.forceShape = id; this.locale = locale; if (this.plan) this.plan.locale = locale; if (seed != null) this.forceSeed = seed;
        this.room = 1; this.buildRoom(false); this.forceShape = null; this.forceSeed = null;
        const sp = this.arena?.shape; return sp ? { id: sp.id, name: SHAPE_CN[sp.id], box: sp.box, solid: sp.solid, pits: sp.pits, bridges: sp.bridges, floor: this.grid?.floorCount() ?? 0 } : { id: 'square' };
      },
      grid: () => this.grid,
      // agents / captures: a foe of any kind at (x, z), facing the hero (elite: the stronger variant, where the kind has one)
      spawn: (kind: EKind, x = 0, z = -2, elite = false) => { const f = spawnFoe(kind, V3(x, 0, z), this.hero.pos.clone(), elite); /* wp/foes: elite into spawnFoe */ f.st = 'move'; this.foes.push(f); return f.uid; },
      // 11-18 QTE: 拼刀 ('clash') / 连环破势 ('chain') against the nearest elite / boss at once (captures); what they did
      qte: (kind: 'clash' | 'chain' | 'arrow' = 'clash') => this.duel.force(kind), qteStats: () => this.duel.state,
      arrow: (d = 6) => { const h = this.hero, f = h.a.fwd(), p = h.pos.clone().addScaledVector(f, d).setY(1.25); this.arrows.push(new Arrow(p, Math.atan2(-f.x, -f.z), 8)); },
      // captures: every costume in a row facing the camera (the hero hidden), or gone again
      // any models by id (foes, the hideout's people…) standing in a row facing the camera (captures of model work); [] clears
      models: (ids: string[], z = 1.0, gap = 1.6, yaw = 0, x0?: number) => {
        for (const a of this.lineupActors) a.dispose(); this.lineupActors = [];
        const list = ids.map(id => ROSTER.find(d => d.id === id)).filter((d): d is ModelDef => !!d);
        list.forEach((d, i) => { const a = new BattleActor(d); const x = (x0 ?? -(list.length - 1) / 2 * gap) + i * gap; a.place(V3(x, 0, z), yaw); a.yaw = yaw; this.lineupActors.push(a); });
        if (this.hero && list.length) this.hero.pos.set(0, 0, -6);
        return list.map(d => d.id);
      },
      // 11-18: any bestiary models in a row in front of her (foe models under construction): ids, the action to loop ('' = idle)
      foeLineup: (ids: string[], z = 1.6, gap = 1.6, act = '') => { for (const a of this.lineupActors) a.dispose(); this.lineupActors = []; ids.forEach((id, i) => { const a = new BattleActor(id); const x = (i - (ids.length - 1) / 2) * gap; a.place(V3(x, 0, z), 0); a.yaw = 0; this.lineupActors.push(a); if (act) a.play(new Action(act, 1.2, 0.5)); }); return this.lineupActors.length; },
      lineup: (on = true, z = 2.4, gap = 1.5, act = '', ids: string[] | null = null) => {
        for (const a of this.lineupActors) a.dispose(); this.lineupActors = [];
        if (this.hero && on) this.hero.pos.set(0, 0, -3.5);
        if (!on) return;
        const list = ids ? HEROES.filter(d => ids.includes(d.id)) : HEROES;
        list.forEach((d, i) => { const a = new BattleActor(d); const x = (i - (list.length - 1) / 2) * gap; a.place(V3(x, 0, z), 0); a.yaw = 0; this.lineupActors.push(a); if (act) a.play(new Action(act, 0.9, 0.5)); });
      } });
    // a soft dark spot under the hero while it is off the ground: shows where it will land
    // contact shadows: a soft dark spot under every fighter's feet (act-08 用户：「角色都有点没有踩在地上」 — the sun's shadows fall
    // well off to one side, so nothing dark touched the feet); the hero's also marks where a jump lands
    this.blob = contactShadow(); this.blob.visible = false; scene.add(this.blob);
    // act-27: an aimed dart's line on the ground — pale, gold when it will bend onto a foe; a square cap at the end
    { const m = new THREE.MeshBasicMaterial({ color: 0xe8eeff, transparent: true, opacity: 0.9, depthWrite: false });
      const g = new THREE.PlaneGeometry(0.11, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); this.aimLine = new THREE.Mesh(g, m);
      // a dark band under it so it reads on the pale loess floors
      const under = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1).rotateX(-Math.PI / 2).translate(0, -0.005, 0.5), new THREE.MeshBasicMaterial({ color: 0x1a1620, transparent: true, opacity: 0.45, depthWrite: false })); this.aimLine.add(under);
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28).rotateX(-Math.PI / 2), m); cap.position.z = 1; cap.name = 'cap'; this.aimLine.add(cap);
      this.aimLine.visible = false; this.aimLine.renderOrder = 4; scene.add(this.aimLine); }
    // the charge ring under the hero: a gold arc that grows round with the charge
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 48, 1, 0, 0.01).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc848, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.renderOrder = 3; this.ring.visible = false; scene.add(this.ring);
    this.qteW = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    this.qteW.renderOrder = 3; this.qteW.visible = false; scene.add(this.qteW);
    // browsers only let sound start after a touch or a key: the first input starts the music (a touch also comes through the platform:
    // unlockAudio)
    if (HAS_DOM) { const unlock = () => this.unlockAudio(); window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock); }
    if (!deferStart) this.startWithAudio();
    installR45(this);
  }
  /** act-19: the music for where we are — the opening, the yard, or the room's kind (a fight, a 死士 room, the 渠帅, a calm room);
   *  the same track carries on across rooms, a different one cross-fades in */
  private musicHold: string | null = null;
  /** act-44: the animation lab's actors and per-frame hook (debug only) */
  private labActs: BattleActor[] = []; private labFn: ((dt: number, t: number) => void) | null = null; private labT = 0;
  /** act-40: the foes' shouts over their heads */
  private barks: Barks | null = null;
  /** the first touch / key starts the sound. 11-18 微信小游戏 (act-65 on a phone: a picture, no sound): this hung only on `window`'s
   *  pointerdown / keydown, and a mini-game has no `window` — the platform's own touches start it now (WeChat's wx.onTouchStart);
   *  later touches resume a context the system paused (a call, the app sent to the background) */
  private unlockAudio() {
    if (this.audioOn) { const c = audio.ctx; if (c && c.state === 'suspended') void Promise.resolve(c.resume()).catch(() => { /* still paused */ }); return; }
    this.audioOn = true;
    // (a browser's autoplay rule: the context comes up suspended without a gesture — resume() then never settles, so the music is
    //  asked for right away; it sounds the moment the context runs, on the first touch or key)
    audio.prepare(); this.music();
    audio.unlock().then(() => this.music()).catch(e => { console.warn('[audio] waiting for a touch to start the sound:', e); });
  }
  music() {
    if (!this.audioOn) return;
    // (act-37: a scored piece holds until its scene is over; the prologue's temple fight has its own; the hideout is the kiln's)
    if (this.musicHold) { void audio.playMusic(this.musicHold, 1.2); return; }
    void audio.playMusic(this.musicName(), 1.8);
  }
  /** the track for where we are now (music() plays it; a mini-game decodes it at boot, before the first touch asks for it) */
  private musicName() {
    if (this.musicHold) return this.musicHold;
    const t = this.plan?.type ?? 'fight', ph = this.phase as string;
    // (11-18: a region's own fight / boss track, from the songs there are — REGIONS[…].music)
    const rm = regionsFor(this.route)[this.region]?.music;
    return ph === 'opening' || ph === 'title' ? 'bgm_opening' : this.room < 0 || ph === 'yard' ? 'bgm_yard' : this.prologue === 4 ? 'bgm_boss' : t === 'boss' ? rm?.boss ?? 'bgm_boss' : t === 'elite' ? 'bgm_elite' : t === 'shop' || t === 'rest' || t === 'boon' ? 'bgm_calm' : rm?.fight ?? 'bgm_battle';
  }
  layout2() {
    const s = this.platform.canvasSize(), dpr = Math.min(this.platform.dpr(), 2);
    this.L.resize(s.w, s.h, dpr); this.ov.resize(s.w, s.h, dpr); this.hud.layout(s.w, s.h);
  }
  // ------------------------------------------------------------ rooms
  startWithAudio() {
    const ready = this.start();
    const isTap = typeof GameGlobal !== 'undefined' && !!(GameGlobal as { __ubTapMiniGame?: boolean }).__ubTapMiniGame;
    if (isTap) {
      // On TapTap single-package builds, defer bgm_opening decode until ~550ms after the title frame is steady
      // so audio I/O & decode never contend with cold-start scene unpack, shader compile, or first-frame metrics.
      void Promise.resolve(ready).then(() => {
        setTimeout(() => {
          audio.prepare({ warm: [this.musicName()], prefetch: false });
          this.unlockAudio();
        }, 550);
      });
      return ready;
    }
    // start() selects the title, yard or fight synchronously, so preload its
    // music alongside the scenery even when preparing the scene takes frames.
    if (!HAS_DOM) {
      audio.prepare({ warm: [this.musicName()], prefetch: true });
      // act-140: silently pre-download WeChat voice subpackages (audio5/6/7) right after boot so no dialogue ever stalls on wx.loadSubpackage
      void audio.loading?.then(() => warmVoicePacks());
    }
    // (11-19 用户：「每次开场的音乐都要我点一下屏幕才播，我希望是加载完了就开始播了」: start the sound as soon as the page is up,
    //  not on the first touch. A mini-game's WebAudio may play at once; a browser blocks sound until the first touch or key — there
    //  the context stays suspended and the first input resumes it (unlockAudio), the music then starts from where it would be)
    void Promise.resolve(ready).then(() => this.unlockAudio());
    return ready;
  }
  start() {
    dh.add({ opening: () => this.opening(), title: (n = 1) => this.title(n) });
    dh.add({ rack: (n = 30) => { if (this.stage) this.stage.root.add(rackBlades(n)); return n; } });   // captures: the hideout's rack with n blades   // captures: the old opening / a title variant again
    if (!__DEBUG_UI__) return this.title(1);   // (the packages: no URL switches — the title the player gets)
    // ?lab, or the desktop model page (window.__LAB): the model viewer (lab.ts, act-21)
    if (typeof window !== 'undefined' && ((window as unknown as { __LAB?: number }).__LAB || /[?&#]lab\b/.test(location.href))) { this.lab(); return; }
    // 11-18 ?anim, or the desktop page (window.__ANIM): every character's moves side by side (animPreview.ts)
    if (HAS_DOM && ((window as unknown as { __ANIM?: number }).__ANIM || /[?&#]anim\b/.test(location.href))) { this.animPreview(); return; }
    // act-140 ?moves, or the desktop full moveset page (window.__MOVES): interactive 3D showcase of all base/weapon/manual/boon moves (movesPreview.ts)
    if (HAS_DOM && ((window as unknown as { __MOVES?: number }).__MOVES || /[?&#]moves\b/.test(location.href))) { this.movesPreview(); return; }
    // ?model (vox/打开游戏看效果.bat): straight into the hideout, the camera close behind her — for checking a model edited in MagicaVoxel
    if (typeof location !== 'undefined' && /[?&#]model\b/.test(location.href)) { Object.assign(TUNE, { camH: 7.5, camD: 10.5, camFov: 34 }); return this.enterYard(); }
    const tn = wantTitle();
    if (typeof location !== 'undefined' && /[?&#]run\b/.test(location.href)) return this.startRun(); else if (tn) return this.title(tn); else if (wantOpening()) return this.opening(); else return this.enterYard();
  }
  /** 开始画面 (title.ts, act-20): a wide shot of one of the place / weather variants with the menu (开始游戏 / 继续游戏 / 设置);
   *  the title builds its own place and poses its own heroine while frame() idles; the choice cuts into startNewGame / continueGame */
  title(n = 1) {
    this.dropAhead();
    this.dropPreCompound();
    const warmGen = this.steamWarmGen;
    // a room may be up (__dh.title from the yard): its actors go the way a room change sends them
    this.propContacts?.dispose(); this.propContacts = undefined;
    this.foeContacts?.dispose(); this.foeContacts = undefined;
    this.duel?.newRoom(); for (const f of this.foes) f.a.dispose(); this.foes.length = 0; for (const a of this.arrows) a.kill(); this.arrows.length = 0; for (const w of this.waves) w.kill(); this.waves = []; for (const d of this.darts) d.kill(); this.darts = []; this.entering.length = 0; this.clearBossDrops(); this.clearFleeing(); this.bossDefeated = false; this.poolBossRoom = false; this.kneelingBoss = null; this.waveQueue = []; this.wavePending = 0; this.waveGen++; this.bossIntroActive = false;
    this.yard?.dispose(); this.yard = null; this.props?.dispose(); this.props = null; this.gates?.dispose(); this.gates = null; this.pieces?.dispose(); this.pieces = null; this.leaves?.dispose(); this.leaves = null; this.stations?.dispose(); this.stations = null; this.hero?.a.dispose();
    this.clearNpcs();
    this.phase = 'title'; GRADE.memory = 0; audio.setWeatherSound('none', 0.4); this.hud.on = false; this.hud.update(0, this.inp, []); this.banner.hide(); this.barks?.clear(); this.blob.visible = false; this.ring.visible = false; for (const m of this.shadows) m.visible = false;
    const titleReady = playTitle(n, { ov: this.ov, L: this.L, hasSave, settings: () => this.pause.open('set', { fromTitle: true }), quit: isSteamEdition() ? () => { this.flushRunSave(); void steamQuitApp(); } : undefined, resumeNote: () => { const s = loadRunSave(); return s ? runSaveLabel(s) : (hasSave() ? localize('断碑古窑') : ''); }, enter: k => new Promise<void>(resolve => { let done = false; const ready = () => { if (!done) { done = true; resolve(); } }; this.hud.on = true; if (k === 'continue') { void Promise.resolve(this.continueGame(ready)).finally(ready); } else { void this.startNewGame(ready).finally(ready); } }) });
    this.music();
    // (before the title's first frame: the page is still dark and loading then — a frozen first picture with the snow hanging in the
    //  air would read as a hang)
    if (!__WX__ && !isSteamEdition()) this.prefetchNewGame();
    if (isSteamEdition()) {
      void Promise.resolve(titleReady).then(() => {
        setTimeout(() => {
          if (warmGen === this.steamWarmGen && this.phase === 'title') {
            void this.startSteamTitleWarmup(warmGen);
          }
        }, 220);
      });
    }
    return titleReady;
  }
  /** Steam PC title-screen background pre-warm: silently unpacks `compound-snow` (UBK3) + warms Opening CG actor templates
   *  while the player sits on the Title Screen, so clicking「新的江湖」or「继续江湖」splits open instantaneously. */
  private async startSteamTitleWarmup(gen: number) {
    const active = () => gen === this.steamWarmGen;
    if (!active() || this.phase !== 'title') return;
    if (hasSave()) {
      const p = profile();
      const target = p.proStage === 'village' ? 'pro-village' : p.proStage === 'boss' ? 'pro-boss' : 'yard';
      void readStagePack(target);
      void readStagePack('compound-snow');
      await loadInFrames(modelTemplateSteps(this.wearing), 4);
      return;
    }
    // Primary New Game path: pre-build `compound-snow` from UBK3 offscreen, upload to GPU, warm 7 CG actor templates, and cache `pro-village`.
    const keep = stageNow();
    const def = compoundTitleDefinition();
    setStage(keep.big, keep.k);
    this.preCompoundBudget = 5;
    const job = loadInFrames(prepareStageSteps(def, { background: true }), () => this.preCompoundBudget)
      .then((prep): PreparedStage | null => {
        if (!active()) { prep.drop(); return null; }
        this.preCompound = prep;
        if (this.phase === 'title' && this.preCompoundBudget < 60) warm(prep.root);
        return prep;
      })
      .catch((e) => {
        console.warn('[act] steam title prewarm failed', e);
        return null;
      });
    this.preCompoundJob = job;
    const built = await job;
    if (this.preCompoundJob === job) this.preCompoundJob = null;
    if (!built || !active() || this.phase !== 'title') return;
    const models = compoundColdOpenModelDefs();
    await loadInFrames((function* () {
      for (const m of models) {
        if (!active()) return;
        yield* modelTemplateSteps(m);
        yield;
      }
    })(), 4);
    if (active()) void readStagePack('pro-village');
  }
  /** act-34 (用户：「开场那个一砍变成两半的效果本来很牛逼，结果卡住半天才揭开」): the first room of a new game took ~6 s to build in
   *  the frame the title split, so the split stood still that long. It is built now, while the title loads (the page is still
   *  coming up), off the live scene; the split only puts it up. (Continue goes to the hideout, which is quick to build.) */
  private prefetchNewGame() {
    this.pre?.prep.drop(); this.pre = null;
    const keep = stageNow();
    try {
      // act-37: a new game opened on 寒山坞 (the cold open); act-40: with the cold open as black cards, the snowy village of 「七年后」 is
      // the first place again — built now, exactly as startPrologue will ask for it
      if (COLD_AS_CARDS) { const pin = this.prologueRoomIn(), r = prepRoom(pin); this.pre = { ...r, locale: PRO_ROOM.locale, seed: pin.seed ?? null }; warm(r.prep.root); }
      else { const r = prepRoom(COLD_ROOM); this.pre = { ...r, locale: 'hs_forge' }; warm(r.prep.root); }
    } catch (e) { console.warn('[act] prefetch failed', e); }
    setStage(keep.big, keep.k);
  }
  /** 模型查看页 (lab.ts, act-21, user: 「建模个白发女给我看看，在一个页面里看，带技能动作的」): the hideout's 试剑坪, the fine white-haired
   *  heroine before a dummy, a panel of moves (real button presses), views, the 2x pixels, the 7 cm model to switch to or stand beside.
   *  The look chosen here is not remembered (the game's own costume stays as it was). */
  private labOn = false; private movesPreviewOn = false; private labCmp: BattleActor | null = null; private labDummy: Foe | null = null; private labHome: () => void = () => {}; private labFaceExpr: FaceExpr | null = null;
  lab() {
    this.labOn = true; this.noTalk = true;
    const findLabDef = (id: string) => HEROES.find(d => d.id === id) ?? Object.values(HIDEOUT_PEOPLE).find(d => d.id === id) ?? ROSTER.find(d => d.id === id);
    const reqModel = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('model') : null;
    const fine = (reqModel && findLabDef(reqModel)) || HEROES.find(d => d.id === DEFAULT_HERO); if (fine) this.wearing = fine;
    this.enterYard(); this.banner.hide(); this.hud.on = false;
    if (fine && this.wearing.id !== fine.id) { this.wearing = fine; this.hero?.setModel(fine); }
    // Wide sunlit center of the yard facing +Z so face/nose/cheekbones catch clean warm key light
    const HOME = { x: 0.0, z: 3.0, yaw: 0 };
    { const f = spawnFoe('dummy', V3(-3.2, 0, 1.0), V3(HOME.x, 0, HOME.z)); f.st = 'move'; f.a.root.visible = false; this.foes.push(f); this.labDummy = f; }
    const home = () => { const h = this.hero; if (!h) return; h.pos.set(HOME.x, 0, HOME.z); h.vel.set(0, 0, 0); h.a.yaw = HOME.yaw; h.a.place(h.pos.clone(), HOME.yaw); for (const a of this.arrows) a.kill(); this.arrows.length = 0; };
    this.labHome = home;
    after(0.1, () => { home(); this.banner.hide(); });
    const applyExpr = (expr: FaceExpr | null) => {
      this.labFaceExpr = expr;
      if (this.hero) this.hero.a.faceOverride = expr;
      if (this.labCmp) this.labCmp.faceOverride = expr;
    };
    const modelIds = ['fine_hat', 'fine_white', 'npc_luzhao', 'fine_snow', 'fine_obsidian', 'fine_crimson', 'fine_hat_classic', 'fine_white_classic', 'slim_white']
      .filter(id => !!findLabDef(id))
      .map(id => ({ id }));
    openLab({
      home,
      hold: (b, sec) => this.inp.hold(b, sec),
      stick: (x, y, sec) => this.inp.push(x, y, sec),
      cam: (b, l, fov = 30) => { this.camOverride = b ? { base: V3(b[0], b[1], b[2]), look: V3(l![0], l![1], l![2]), fov } : null; },
      hero: () => ({ x: this.hero.pos.x, y: this.hero.y, z: this.hero.pos.z, yaw: this.hero.a.yaw }),
      setYaw: yaw => {
        if (this.hero) { this.hero.a.yaw = yaw; this.hero.a.place(this.hero.pos.clone(), yaw); }
        if (this.labCmp) { this.labCmp.yaw = yaw; this.labCmp.place(V3(HOME.x + 1.15, 0, HOME.z), yaw); }
      },
      other: () => (this.labCmp ? { x: HOME.x + 1.15, z: HOME.z } : null),
      model: () => this.wearing.id,
      setModel: id => {
        const d = findLabDef(id); if (!d) return;
        this.wearing = d; this.hero?.setModel(d);
        if (this.hero) this.hero.a.faceOverride = this.labFaceExpr;
        if (this.labCmp) { this.labCompare(false); this.labCompare(true); }
      },
      weapon: () => this.hero?.weaponId ?? 'hanshan',
      setWeapon: id => { this.hero?.applyWeapon(id, 3); },
      compare: (on, otherId) => this.labCompare(on, otherId),
      pixel: on => { if (on != null) setPixel(on); return PX.on; },
      hud: on => { if (on != null) this.hud.on = on; return this.hud.on; },
      dummy: on => {
        const d = this.labDummy; if (!d) return;
        d.a.root.visible = on;
        d.pos.set(on ? HOME.x : -3.2, 0, on ? HOME.z + 1.45 : 1.0);
        d.a.place(d.pos.clone(), on ? Math.PI : 0);
      },
      faceExpr: expr => { if (expr !== undefined) applyExpr(expr); return this.labFaceExpr; },
      arrow: d => { const h = this.hero, f = h.a.fwd(), p = h.pos.clone().addScaledVector(f, d).setY(1.25); this.arrows.push(new Arrow(p, Math.atan2(-f.x, -f.z), 8)); },
      intent: n => { this.intent = n; this.hud.intent = n; },
      stats: () => (dh.api.stats as () => { calls: number; tris: number })(),
    }, modelIds);
  }
  /** 11-18 动作预览 (用户：「其他角色我看不到，能不能给我做一个网页我整体预览一下」): the hideout's people and each region's enemies on
   *  a bare floor, side by side — walk, run, attack, hurt, fall, from any side, slowed down (animPreview.ts) */
  animPreview() {
    this.labOn = true; this.enterYard(); this.banner.hide(); this.hud.on = false; this.noTalk = true;
    const home = { x: this.hero.pos.x, z: this.hero.pos.z };
    const reg = (pre: string | RegExp) => ROSTER.filter(d => (typeof pre === 'string' ? d.id.startsWith(pre) : pre.test(d.id)))
      .map(def => ({ def, npc: false, name: def.name + (def.group === '精英' && !def.name.includes('精英') ? '·精英' : def.group === '首领' ? '·头目' : '') }));
    const people = [...Object.values(HIDEOUT_PEOPLE), HIDEOUT_DONKEY].map(def => ({ def, npc: true, name: def.name }));
    const northItems = reg(/^nr\d?_/);
    const generalItems = reg('gen_');
    const wenItems = reg('wen_').map(it => ({ ...it, npc: true }));
    after(0.2, () => { this.hero.a.root.visible = false; this.banner.hide(); });
    openAnimPreview({ home, make: def => new BattleActor(def), cam: (b, l, fov = 30) => { this.camOverride = b ? { base: V3(b[0], b[1], b[2]), look: V3(l![0], l![1], l![2]), fov } : null; } },
      [
        { name: '据点的人', items: people },
        { name: '第一关 · 黄巾', items: reg('hj_') },
        { name: '第二关 · 洛阳', items: reg('ly_') },
        { name: '第三关 · 下邳', items: reg('xp_') },
        { name: '第四关 · 乌林', items: reg('wl_') },
        { name: '第五关 · 崔府', items: reg('cx_') },
        ...(northItems.length ? [{ name: '北道 · 敌兵与首领', items: northItems }] : []),
        ...(generalItems.length ? [{ name: '三国名将', items: generalItems }] : []),
        ...(wenItems.length ? [{ name: '寒山坞', items: wenItems }] : []),
      ]);
  }
  /** act-140 全招式预览页 (movesPreview.ts, user: 「全招式的预览做一个页面放桌面上，我想看。」):
   *  open sunlit courtyard, real hero combat engine & real sparring foes in clean formations, full 4-weapon / 12-manual / 16-boon interactive preview */
  movesPreview() {
    this.labOn = true; this.movesPreviewOn = true;
    const fine = HEROES.find(d => d.id === DEFAULT_HERO); if (fine) this.wearing = fine;
    this.enterYard(); this.banner.hide(); this.hud.on = false; this.noTalk = true;
    const HOME = { x: -2.2, z: 2.2, yaw: Math.PI / 2 };
    let curWeapon: WeaponId = 'hanshan';
    let curLv = 3;

    const clearEntities = () => {
      this.cancelQte(); this.duel?.newRoom();
      for (const f of this.foes) { f.tele?.dispose(); for (const e of f.extra) e.t.dispose(); f.a.dispose(); }
      this.foes.length = 0;
      for (const a of this.arrows) a.kill(); this.arrows.length = 0;
      for (const w of this.waves) w.kill(); this.waves.length = 0;
      for (const d of this.darts) d.kill(); this.darts.length = 0;
      this.pinned.clear(); this.dropDecoy();
      this.decoyCd = 0; this.parryCd = 0; this.dodgeCd = 0;
    };

    const spawnSpar = (x: number, z: number, opts: { hp?: number; maxHp?: number; immortal?: boolean; passive?: boolean; elite?: boolean } = {}) => {
      const f = spawnFoe('hj_blade', V3(x, 0, z), V3(HOME.x, 0, HOME.z), !!opts.elite);
      f.st = 'move'; f.t = 0; f.dur = 0;
      const maxHp = opts.maxHp ?? (opts.elite ? 420 : 260);
      f.maxHp = maxHp; f.hp = opts.hp ?? maxHp;
      if (opts.passive !== false) {
        f.d = { ...f.d, speed: 0 };
        f.cd = 99;
        f.mem.passive = true;
      } else {
        f.cd = 0.25;
      }
      if (opts.immortal !== false) f.mem.immortal = true;
      this.foes.push(f);
      return f;
    };

    const resetStage = (setup: StageSetup = {}) => {
      const h = this.hero; if (!h) return;
      clearEntities();
      this.duel?.abort();
      if (setup.weapon) curWeapon = setup.weapon;
      if (setup.weaponLv != null) curLv = setup.weaponLv;
      h.forceFree(); h.clearInput();
      h.pos.set(HOME.x, 0, HOME.z); h.vel.set(0, 0, 0); h.y = 0; h.vy = 0;
      h.a.place(h.pos.clone(), HOME.yaw); h.a.yaw = HOME.yaw;
      h.maxHp = TUNE.heroHp; h.hp = setup.heroHp ?? TUNE.heroHp;
      h.qi = setup.qi ?? 3; h.dashCd = 0; h.dartCd = 0; h.dartAmmo = TUNE.dartCharges; h.dartReload = 0;
      h.inv = 0; h.counterT = 0; h.parryT = 0;
      this.intentVal = setup.intent ?? 0; this.intent = Math.floor(this.intentVal); this.hud.intent = this.intent;
      const moveFlags: Record<string, boolean> = setup.manuals === 'all' ? { ...ALL_MOVES } : {};
      if (Array.isArray(setup.manuals)) {
        for (const m of setup.manuals) moveFlags[m] = true;
      }
      this.perks = { moves: moveFlags, owned: {} };
      this.wardCd = 0; this.wardShield = 0; this.swiftStacks = 0; this.swiftT = 0; this.counterEdgeReady = false;
      if (setup.boons) {
        for (const [id, tier] of Object.entries(setup.boons)) {
          if (tier != null) this.perks.owned[id] = tier;
        }
      }
      h.moves = this.perks.moves; h.perks = this.perks;
      h.applyWeapon(curWeapon, curLv);
      h.freeFlash = !!setup.freeFlash;
      this.banner.hide(); this.hud.on = false;

      const form = setup.formation ?? 'line';
      if (form === 'line') {
        spawnSpar(HOME.x + 1.80, HOME.z);
        spawnSpar(HOME.x + 3.55, HOME.z);
        spawnSpar(HOME.x + 5.30, HOME.z);
      } else if (form === 'ring') {
        spawnSpar(HOME.x + 2.15, HOME.z);
        spawnSpar(HOME.x - 2.15, HOME.z);
        spawnSpar(HOME.x, HOME.z - 2.15);
        spawnSpar(HOME.x, HOME.z + 2.15);
      } else if (form === 'close') {
        spawnSpar(HOME.x + 1.25, HOME.z);
        spawnSpar(HOME.x + 3.15, HOME.z);
        spawnSpar(HOME.x + 1.75, HOME.z + 1.55);
      } else if (form === 'far') {
        spawnSpar(HOME.x + 3.9, HOME.z);
        spawnSpar(HOME.x + 3.6, HOME.z - 1.5);
        spawnSpar(HOME.x + 3.6, HOME.z + 1.5);
      } else if (form === 'lowhp') {
        spawnSpar(HOME.x + 1.75, HOME.z, { hp: 8, maxHp: 60, immortal: false });
        spawnSpar(HOME.x + 3.55, HOME.z);
        spawnSpar(HOME.x + 2.45, HOME.z + 1.55);
      } else if (form === 'decoy') {
        spawnSpar(HOME.x + 2.5, HOME.z - 0.75, { passive: false, immortal: true });
        spawnSpar(HOME.x + 2.5, HOME.z + 0.75, { passive: false, immortal: true });
      } else if (form === 'duel') {
        spawnSpar(HOME.x + 1.95, HOME.z, { elite: true, maxHp: 460, immortal: true, passive: true });
      }
    };

    after(0.1, () => resetStage({ weapon: 'hanshan', weaponLv: 3, formation: 'line' }));
    openMovesPreview({
      resetStage,
      weapon: () => curWeapon,
      setWeapon: (id, lv = 3) => { curWeapon = id; curLv = lv; this.hero?.applyWeapon(id, lv); },
      hold: (b, sec) => this.inp.hold(b, sec),
      stick: (x, y, sec) => this.inp.push(x, y, sec),
      arrow: d => { const h = this.hero, f = h.a.fwd(), p = h.pos.clone().addScaledVector(f, d).setY(1.25); this.arrows.push(new Arrow(p, Math.atan2(-f.x, -f.z), 8)); },
      hero: () => ({ x: this.hero.pos.x, y: this.hero.y, z: this.hero.pos.z, yaw: this.hero.a.yaw }),
      cam: (b, l, fov = 34) => { this.camOverride = b ? { base: V3(b[0], b[1], b[2]), look: V3(l![0], l![1], l![2]), fov } : null; },
      setSpeed: s => { FX.speed = s; },
      speed: () => FX.speed,
      ult: () => {
        this.duel?.abort();
        this.camOverride = null;
        this.intentVal = 3; this.intent = 3; this.hud.intent = 3;
        void this.ult();
      },
      qte: kind => {
        this.camOverride = null;
        this.duel?.abort();
        if (kind !== 'arrow' && !this.foes.some(f => f.st !== 'dead' && f.elite)) {
          spawnSpar(HOME.x + 1.95, HOME.z, { elite: true, maxHp: 460, immortal: true, passive: true });
        }
        return this.duel.force(kind);
      },
      qteState: () => this.duel.state,
      abortQte: () => { this.duel?.abort(); },
      popups: () => {
        const h = this.hero; if (!h) return;
        const f0 = this.foes.find(f => f.st !== 'dead') ?? null;
        const pL = f0 ? f0.a.head().add(V3(-1.3, 0.25, 0)) : h.a.head().add(V3(-2.0, 0.35, 0));
        const pC = f0 ? f0.a.head().add(V3(0.0, 0.45, 0)) : h.a.head().add(V3(0.0, 0.72, -0.6));
        const pR = h.a.head().add(V3(2.1, 0.35, 0));
        popPix('24', pR, { tier: 'normal', dirX: 1, life: 2.2 });
        popPix('58', pL, { tier: 'heavy', dirX: -1, life: 2.2 });
        popPix('136', pC, { tier: 'crit', dirX: 0.5, life: 2.2 });
        popPix('破势', pC.clone().add(V3(-1.35, 0.72, 0)), { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 2.2 });
        popPix('血爆', pR.clone().add(V3(0.0, 0.85, 0)), { tier: 'highlight', slash: 'blood', color: '#ff8a78', accent: '#ff3a2c', life: 2.2 });
        popPix('斩', pL.clone().add(V3(0.0, 0.85, 0)), { tier: 'highlight', seal: true, color: '#fff6e8', accent: '#ba221a', life: 2.2 });
        popPix('气竭', h.a.chest().add(V3(0.62, 0.18, 0)), { tier: 'warn', color: '#ffe6dc', accent: '#c8342a', life: 2.2 });
      },
      setIntent: n => { this.intentVal = Math.max(0, Math.min(3, n)); this.intent = Math.floor(this.intentVal); this.hud.intent = this.intent; },
      grantFreeFlash: () => { if (this.hero) this.hero.freeFlash = true; },
    });
  }
  /** the other model standing beside her (not moving), for a side-by-side look */
  private labCompare(on: boolean, otherId?: string) {
    if (this.labCmp) { this.labCmp.dispose(); this.lineupActors = this.lineupActors.filter(a => a !== this.labCmp); this.labCmp = null; }
    const d = this.labDummy; if (d && on) { d.a.root.visible = false; d.pos.set(-3.2, 0, 1.0); d.a.place(d.pos.clone(), 0); }
    if (!on) return;
    this.labHome();
    const fallbackId = this.wearing.id === 'npc_luzhao' ? 'fine_white' : (this.wearing.id === 'fine_hat' ? 'fine_white' : 'fine_hat');
    const other = HEROES.find(x => x.id === (otherId ?? fallbackId)) ?? Object.values(HIDEOUT_PEOPLE).find(x => x.id === (otherId ?? fallbackId)); if (!other) return;
    const yaw = this.hero?.a.yaw ?? 0;
    const a = new BattleActor(other); a.faceOverride = this.labFaceExpr; a.place(V3(1.15, 0, 3.0), yaw); a.yaw = yaw; this.labCmp = a; this.lineupActors.push(a);
  }
  /** 开场「雨夜听雨」(opening.ts): the room builder lays the rain road (clearing whatever room was up), then the opening poses this
   *  hero by hand while frame() idles; the tap cuts into the yard. Only the first entry plays it (a run ends in enterYard). */
  async opening() {
    this.viewSpec = { ...OPENING_SPEC }; this.room = 0; this.locale = OPENING_SPEC.locale; const loading = this.buildRoom(true); if (loading) await loading; this.viewSpec = null;
    this.phase = 'opening'; this.hud.on = false; this.hud.update(0, this.inp, []); this.banner.hide(); this.blob.visible = false; for (const m of this.shadows) m.visible = false;
    void playOpening({ actor: this.hero.a, stage: this.stage!, ov: this.ov, enter: () => { this.hud.on = true; return this.enterYard(); }, soundOn: () => this.audioOn });
  }
  private yardVisit = 0;
  private yardAtmo: { time: HideoutTime; weather: HideoutWeather } = { time: 'dusk', weather: 'clear' };
  private clearHideoutTrails() {
    this.trailAtmo?.dispose(); this.trailAtmo = null;
    for (const m of this.trailMeshes) m.parent?.remove(m);
    this.trailMeshes = [];
    for (const { glow } of this.trailGlows.values()) glow.dispose();
    this.trailGlows.clear();
    this.trailUnlocked.clear();
    this.worldPlates?.hidePrefix('ht.');
  }
  /** Drive seamless Hideout branching mountain roads: real-time climate transition, native GateGlow exit ripples,
   *  guiding wind down target road, roadside milepost plates, and walk-to-trailhead bamboo-hat departure. */
  private updateHideoutTrails(dt: number) {
    const h = this.hero;
    if (!h || this.phase !== 'yard') return;
    const prof = profile(), allOpen = this.dbgAllWeapons;
    this.trailAtmo?.update(h.pos.x, h.pos.z, dt, this.trailUnlocked);
    for (const { glow, state } of this.trailGlows.values()) {
      glow.update(dt, state === 'active' ? 1.0 : 0.72);
    }

    const inSouthValley = h.pos.z > 10.6;
    const inNorthValley = h.pos.x < -14.4 && h.pos.z < 11.2;
    const uiClear = this.hud.on && !this.pause.on && !this.cards.on && !this.dialogue.on && !this.timeline.on && !this.donningHat && !this.noTalk;
    const minY = this.banner.bottomY > 0 ? this.banner.bottomY + 8 : 10;

    if (!inSouthValley && !inNorthValley) {
      this.worldPlates.hidePrefix('ht.');
      return;
    }

    const activeRoute: RouteId = inNorthValley ? 'north' : 'south';
    const routeTrails = HIDEOUT_TRAILS.filter(t => t.route === activeRoute);

    // Subtle guiding wind blowing down the current main-quest unlocked trail when standing in the valley fork
    if (uiClear && this.leaves) {
      const targetReg = currentTargetChapter(prof, activeRoute, allOpen);
      const tgt = routeTrails.find(t => t.mode === 'chapter' && t.region === targetReg) ?? routeTrails[0];
      if (tgt) {
        const tx = (tgt.corridor.x0 + tgt.corridor.x1) * 0.5, tz = (tgt.corridor.z0 + tgt.corridor.z1) * 0.5;
        if (Math.hypot(tx - h.pos.x, tz - h.pos.z) > 3.2) {
          this.trailGustT -= dt;
          if (this.trailGustT <= 0) {
            this.trailGustT = 3.6;
            this.leaves.gust(h.pos.x, h.pos.z, tx, tz);
            cue('exitChime', 0.14);
          }
        }
      }
    }

    // Find closest trail for roadside milepost plaque (only in active valley)
    let nearTrail: HideoutTrail | null = null;
    let nearDist = 5.4;
    for (const t of routeTrails) {
      const ds = Math.hypot(t.signPos[0] - h.pos.x, t.signPos[1] - h.pos.z);
      const db = Math.hypot(t.blockPos[0] - h.pos.x, t.blockPos[1] - h.pos.z);
      const inside = h.pos.x >= t.corridor.x0 - 0.5 && h.pos.x <= t.corridor.x1 + 0.5 && h.pos.z >= t.corridor.z0 - 0.5 && h.pos.z <= t.corridor.z1 + 0.5;
      const d = inside ? Math.min(ds, db, 2.5) : Math.min(ds, db);
      if (d < nearDist) { nearDist = d; nearTrail = t; }
    }

    if (uiClear) {
      const uiW = Math.max(1, this.L.w || 1280), uiH = Math.max(1, this.L.h || 720);
      const occupied: Array<{ x: number; y: number; hw: number; hh: number }> = [];
      const claimRect = (x: number, y: number, hw: number, hh: number) => {
        if (occupied.some(o => Math.abs(o.x - x) < o.hw + hw && Math.abs(o.y - y) < o.hh + hh)) return false;
        occupied.push({ x, y, hw, hh });
        return true;
      };
      // Process closest trail first so active interact plate & closest road signs take priority over distant tags (zero overlap!)
      const ordered = [...HIDEOUT_TRAILS].sort((a, b) => {
        if (nearTrail?.id === a.id) return -1;
        if (nearTrail?.id === b.id) return 1;
        return Math.hypot(a.signPos[0] - h.pos.x, a.signPos[1] - h.pos.z) - Math.hypot(b.signPos[0] - h.pos.x, b.signPos[1] - h.pos.z);
      });
      for (const t of ordered) {
        if (t.route !== activeRoute) { this.worldPlates.hide('ht.tag.' + t.id); continue; }
        const st: ChapterState = t.mode === 'gauntlet'
          ? (isGauntletUnlocked(prof, t.route, allOpen) ? 'active' : 'locked')
          : chapterState(prof, t.route, t.region, allOpen);
        const anchorPos = st === 'locked' ? t.blockPos : t.signPos;
        const d = Math.hypot(anchorPos[0] - h.pos.x, anchorPos[1] - h.pos.z);
        const p = worldToUi(V3(anchorPos[0], nearTrail?.id === t.id ? 2.55 : st === 'locked' ? 2.45 : 2.7, anchorPos[1]));
        const ico: MiniIcon = st === 'locked' ? 'lock' : t.mode === 'gauntlet' ? 'blade' : st === 'cleared' ? 'star' : 'boss';
        if (nearTrail?.id === t.id && p.z < 1) {
          this.worldPlates.hide('ht.tag.' + t.id);
          const sub = st === 'locked'
            ? t.lockHint
            : st === 'cleared'
              ? msg`${t.boss} · 已伏诛`
              : t.mode === 'gauntlet'
                ? t.sub
                : msg`${t.boss} · ${t.sub}`;
          const action = st === 'locked' ? '前路受阻' : st === 'cleared' ? '顺路重温' : t.mode === 'gauntlet' ? '顺路连战' : '顺路出征';
          claimRect(p.x, p.y, 130, 52);
          this.worldPlates.setInteract('ht.active', {
            title: st === 'locked' ? msg`${t.title} · 未开放` : t.title, sub, action,
            icon: ico, showKey: false, disabled: st === 'locked',
            color: st === 'locked' ? '#e4d2b8' : st === 'cleared' ? '#c6e2f2' : '#fff0c8',
            accent: st === 'locked' ? '#c84438' : st === 'cleared' ? '#7aaec8' : t.accentHex,
            x: p.x, y: p.y, minY, visible: true,
          });
        } else {
          const maxTagDist = nearTrail ? 15.5 : 19.5;
          const inHudCorner = p.x < uiW * 0.27 && p.y < uiH * 0.24;
          const inBottomBar = p.y > uiH * 0.78 && p.x > uiW * 0.28 && p.x < uiW * 0.72;
          const inFrame = p.z < 1 && p.x > uiW * 0.05 && p.x < uiW * 0.95 && p.y > minY && p.y < uiH * 0.92 && !inHudCorner && !inBottomBar;
          if (d < maxTagDist && inFrame && claimRect(p.x, p.y, 108, 22)) {
            this.worldPlates.setTag('ht.tag.' + t.id, {
              text: st === 'locked' ? msg`${t.title} · 未开放` : t.title,
              icon: ico, x: p.x, y: p.y,
              color: st === 'locked' ? '#e4d2b8' : st === 'cleared' ? '#b4d6e8' : '#ffeaa8',
              accent: st === 'locked' ? '#c84438' : st === 'cleared' ? '#6a9ab4' : t.accentHex,
              minY, visible: true,
            });
          } else {
            this.worldPlates.hide('ht.tag.' + t.id);
          }
        }
      }
      if (!nearTrail) this.worldPlates.hide('ht.active');
    } else {
      this.worldPlates.hidePrefix('ht.');
    }

    // Seamless walk-to-trail-end departure (zero menus, zero portal doors!)
    for (const t of routeTrails) {
      if (!this.trailUnlocked.has(t.id)) continue;
      const tr = t.trigger;
      if (h.pos.x >= tr.x0 && h.pos.x <= tr.x1 && h.pos.z >= tr.z0 && h.pos.z <= tr.z1) {
        void this.playDepartHatCeremony({ route: t.route, region: t.region, mode: t.mode, fromTrail: t });
        return;
      }
    }
  }
  /** the training yard: dummies, summon slabs, the costume rack, the way out to a run */
  enterYard(atmo?: { time: HideoutTime; weather: HideoutWeather }) {
    this.clearHideoutTrails();
    clearRunSave(); this.runEntrySave = null; this.currentShopSpecial = null; this.startManualDone = false;
    this.donningHat = false; this.departAnim = null; this.camOverride = null;
    if (atmo) {
      this.yardAtmo = atmo;
    } else {
      const p = profile();
      const mood = activeHideoutMood(p, this.dbgAllWeapons);
      if (p.hideoutMood && mood.id !== 'default') {
        this.yardAtmo = { time: mood.time as HideoutTime, weather: mood.weather as HideoutWeather };
      } else {
        const runs = p.runs;
        if (runs <= 0 && this.yardVisit === 0) this.yardAtmo = HIDEOUT_ATMOS[0];
        else this.yardAtmo = HIDEOUT_ATMOS[(runs + this.yardVisit) % HIDEOUT_ATMOS.length];
      }
      this.yardVisit++;
    }
    this.syncCollectorVisuals();
    this.unscaleFoes();
    TUNE.dartCharges = 3; TUNE.aggression = 0.85;
    this.mods = { dmgMul: 1, critBonus: 0, dartBonus: 0, startCoins: 0, hpBonus: 0, deathDefy: 0, startIntent: 0, windupMul: 1, startManual: false, poiseHeal: 0, firstStrikeBonus: 0, styleBonus: 0, dashCdMul: 1, counterBonus: 0, markedDmgBonus: 0, poiseDmgMul: 1, rareOddsBonus: 0, interestRate: 0 };
    this.resetCombo(); this.hud.synergies = [];
    if (this.banked) {
      const b = this.banked, alive = this.lastWon; this.banked = null;
      const [title, sub] = HAUL[alive ? 0 : 1], prof = profile();
      const hint = this.campNextHint(prof);
      const line = hint ? msg`${format(sub, { iron: b.iron, herb: b.herb })} · ${hint}` : format(sub, { iron: b.iron, herb: b.herb });
      after(0.6, () => this.banner.show(title, line, 3.4, '#ffd27a'));
    }
    this.musicHold = null;
    if (this.justDied) { this.justDied = false; this.pendingDeathTalk = true; after(0.3, () => cue('stingRevive', 1)); }
    this.intent = 0; this.intentVal = 0; this.hud.intent = 0; this.fragileShield = 0; this.wardShield = 0; this.wardCd = 0; this.swiftStacks = 0; this.swiftT = 0; this.counterEdgeReady = false; this.burstDmg = 0; this.waveQueue = [];
    this.perks = newPerks(); this.room = -1; this.kills = 0; this.locale = 'ninja_wilds'; this.recent = []; this.plan = null; this.demo.stop(); this.syncMarks();
    TUNE.heroHp = 100; return this.buildRoom(true);
  }
  /** 11-18 一局五关 (用户：「你帮我在调试面板加一个快速切关，我好测试关卡」): a new run that starts in region n's room `room` (0 = its
   *  first room; REGIONS[n].rooms = its boss room) of the given kind — from the title, the hideout or mid-run (the tune panel's 快速切关,
   *  __dh.region / __dh.boss). Not while a cutscene or a talk is playing (they go on awaiting their own next steps) */
  private benchmarking = false;
  private async bench(tiers: Tier[] = ['high', 'mid', 'low']) {
    if (this.benchmarking || this.pause.on || this.timeline.on || this.dialogue.on || this.cards.on) throw Error('Finish the current scene before benchmarking');
    this.benchmarking = true;
    const random = Math.random, oldQuality = { ...QUALITY }, choice = QUALITY.choice, god = this.god, bot = this.botOn, result: Partial<Record<Tier, unknown>> = {};
    try {
      if (this.phase === 'title') stopTitle();
      this.hud.on = true; this.prologue = 0; this.god = true; this.botOn = false;
      for (const tier of tiers) {
        let seed = 4101;
        Math.random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
        setQuality(tier, false);
        this.region = 0; this.room = 1; this.locale = 'hj_village'; this.forceMap = 'crossroads'; this.forceSeed = 4101;
        this.forceSpec = this.viewSpec = null; this.noArena = false;
        this.plan = { type: 'fight', locale: this.locale, reward: null, waves: [['hj_blade','hj_blade','hj_blade','hj_blade','hj_archer','hj_archer','hj_brute','hj_brute']] };
        await this.buildRoom(true);
        const deadline = performance.now() + 90000;
        while (this.foes.length !== 8 || this.entering.length || this.phase !== 'fight') {
          if (performance.now() > deadline) throw Error('Eight benchmark enemies did not enter');
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        }
        const entry = this.arena!.shape!.enter, x = entry[0], z = entry[1];
        this.hero.pos.set(x, 0, z); this.hero.vel.set(0,0,0);
        this.foes.forEach((foe, i) => {
          const a = Math.PI * (i + 0.5) / 8, pos = this.grid!.nearestFloor(x + 4 * Math.cos(a), z - 4 * Math.sin(a));
          foe.pos.set(pos[0], 0, pos[1]); foe.vel.set(0,0,0);
        });
        this.camOverride = { base: V3(x, 12, z + 12), look: V3(x, 0, z), fov: 36 };
        for (const foe of this.foes) foe.hp = foe.maxHp = 100000;
        let nextSwing = 0;
        result[tier] = await measureFight(seconds => {
          const offset = 2.5 * Math.sin(seconds * Math.PI / 10);
          this.camOverride!.base.x = x + offset;
          this.camOverride!.look.x = x + offset;
          if (seconds >= nextSwing) { this.inp.hold('attack', 0.10); nextSwing += 0.8; }
        });
      }
      return result;
    } finally {
      Math.random = random; this.forceMap = this.forceSeed = null; this.camOverride = null;
      this.god = god; this.botOn = bot; this.benchmarking = false;
      QUALITY.auto = oldQuality.auto; QUALITY.reducedWorld = oldQuality.reducedWorld; setQuality(choice, false); QUALITY.drops = oldQuality.drops;
      await this.enterYard();
    }
  }
  jumpRegion(n: number, room = 0, type: RoomType = 'fight', route: RouteId = 'south') {
    if (this.phase === 'cine' || this.phase === 'talk' || this.phase === 'opening' || this.timeline.on || this.dialogue.on) return { why: '演出 / 对话还在放，放完再切' };
    if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
    if (this.cards.on) void this.cards.close?.();
    this.prologue = 0; this.forceSpec = null; this.viewSpec = null; this.skipRoomIntro = false; this.noArena = false; this.musicHold = null;
    const list = regionsFor(route);
    const ri = Math.max(0, Math.min(list.length - 1, n));
    this.startRun(false, route, ri, 'chapter');
    const boss = type === 'boss' || room >= list[ri].rooms; room = boss ? list[ri].rooms : room;
    this.plan = boss ? roomOf('boss', room, Math.random, ri, undefined, route) : room === 0 && type === 'fight' ? regionFirstRoom(ri, Math.random, route, 'chapter') : roomOf(type, room, Math.random, ri, undefined, route);
    this.locale = this.plan.locale; this.room = room; this.regionIn = room === 0; this.buildRoom(false);
    return { route, region: list[ri].id, room: this.room, locale: this.locale, waves: this.plan.waves };
  }
  startRun(build = true, route: RouteId = 'south', startRegion = 0, mode: RunMode = 'chapter') {
    this.clearHideoutTrails();
    this.route = route;
    this.runMode = mode;
    this.firstChapterClearBonus = null;
    const list = regionsFor(route);
    const ri = mode === 'gauntlet' ? 0 : Math.max(0, Math.min(list.length - 1, startRegion));
    this.donningHat = false; this.departAnim = null; this.departZoom = 0; this.releaseCutCam(true);
    this.runEntrySave = null; this.currentShopSpecial = null; this.startManualDone = false; this.pendingResume = null;
    this.hud.on = true;
    if (this.hero) this.hero.scriptPose = null;
    const fromYard = this.room < 0 && OPT.roomAhead && route === 'south' && ri === 0 && mode === 'chapter';
    this.maps = [];
    this.intent = 0; this.intentVal = 0; this.lastIntentAt = -9; this.poiseHealAt = -9; this.bloodHealAt = -9; this.roomDrinkHeal = 0; this.shadowEchoAt = -9; this.hud.intent = 0;
    this.perks = newPerks(); this.room = 0; this.kills = 0; this.recent = []; this.demo.stop(); this.syncMarks();
    this.plan = (build && fromYard ? this.ahead[0]?.plan : null) ?? firstRoom(Math.random, route, ri); this.visited = []; this.coins = 0; this.locale = this.plan.locale;
    // feat/chapter-crossroads: single-chapter expedition starts directly at `ri` (or 0 in gauntlet); TUNE base values saved before scaling
    this.region = ri; this.bosses = 0; this.regionIn = true; this.baseFoe = { hp: TUNE.enemyHp, dmg: TUNE.enemyDmg, aggression: 0.95, calm: TUNE.atkCalm, attackers: TUNE.maxAttackers };
    // act-20 / act-118: the hideout's upgrades & 碑铭潜能 (meta.ts) for this run
    this.fightLog = { t0: clock.time, dmg: {}, bosses: [], taken: { n: 0, sum: 0, byBoss: 0 }, healed: 0 };
    this.mods = runMods(profile()); this.defy = this.mods.deathDefy; this.usedRevive = false; this.eliteKills = 0; this.bossKilled = false; this.usedPoolBosses.clear();
    this.genBlessings.clear(); this.ksShield = 0; this.ksRevenge = false; this.intentBonusAcc = 0;
    this.fragileShield = 0; this.wardShield = 0; this.wardCd = 0; this.swiftStacks = 0; this.swiftT = 0; this.counterEdgeReady = false; this.burstDmg = 0; this.burstLastAt = -9; this.lastHitstopAt = -9; this.poisePopAt = -9;
    this.rewardBag = freshRewardBag(mode); this.waveQueue = []; this.waveDrainT = 0;
    this.resetCombo(); this.hud.synergies = [];
    // 杜五's provisions (one run): 炙肉胡饼 +15 血上限, 五铢钱囊 40 铜钱, 瓦壶烈酒 the first blow costs nothing
    // + 竹溪药圃 harvested elixir buff (温脉药汤 / 玄芝丹气) + B3 杜五再温老酒 + B4 问卦定向流派
    { const p = profile(), meal = p.meal, gBuff = p.garden?.buff, a = ensureAds(p);
      const mealUp = !!a.mealUpgraded;
      this.divineSchoolRun = (a.divineSchool as Archetype | null) ?? null;
      p.meal = undefined; if (p.garden) p.garden.buff = null; a.mealUpgraded = false; a.divineSchool = null;
      saveProfile();
      this.wine = meal === 'wine' || mealUp;
      this.coins = this.mods.startCoins + (meal === 'purse' ? 40 : 0) + (mealUp ? 40 : 0);
      if (meal === 'feast') this.mods.hpBonus += 15;
      if (mealUp) this.feed.push('boon', () => '热茶豪华行囊 · 钱+40 攻速移速攒气', 0, 'ad:meal');
      else if (meal === 'wine') this.feed.push('boon', () => '姜枣热茶 · 攻速+8% 移速+6% 攒气+20%', 0, 'meal:tea');
      if (this.divineSchoolRun) {
        const ai = ARCH_INFO[this.divineSchoolRun];
        if (ai) this.feed.push('boon', () => msg`卦象定向 · 首战必出${ai.name}珍品`, 0, 'ad:divine');
      }
      if (gBuff === 'lotus') this.feed.push('boon', () => '温脉药汤 · 血+18 铜钱+35', 0, 'gd:lotus');
      else if (gBuff === 'xuanzhi') this.feed.push('boon', () => '玄芝丹气 · 绝品缘 满杀气', 0, 'gd:xuanzhi'); }
    TUNE.heroHp = 100 + this.mods.hpBonus; TUNE.dartCharges = 3 + this.mods.dartBonus; TUNE.aggression = 0.95 / this.mods.windupMul;
    this.baseFoe.aggression = TUNE.aggression; this.scaleFoes(ri);
    const loading = build ? this.buildRoom(true) : undefined;   // (11-18: a jump to another region's room builds that one instead)
    const pick = () => { if (this.mods.startManual) after(1.4, () => { if (this.room === 0 && !this.startManualDone) { this.startManualDone = true; void this.manualPick().then(() => this.saveRunCheckpoint(this.phase === 'doors', this.phase !== 'doors')); } }); };
    if (loading) return loading.then(pick);
    pick();
  }
  /** put on another costume (the rack, or __dh.wear) and remember it */
  private wear(d: ModelDef) {
    this.wearing = d; try { localStorage.setItem('act.hero7', d.id); } catch { /* storage blocked */ }
    if (this.hud.flask instanceof IronHp) this.hud.flask.setFace(d.id); else HP_FACE.id = d.id;
    if (this.hero) { this.hero.setModel(d); this.syncHeroHat(); }
  }
  /** Conical bamboo hat comes OFF while healing/resting in the kiln (PRO_WAKE, hideout yard & Ending C), and goes cleanly BACK ON when departing or fighting */
  private hatForcedOff = false;
  private donningHat = false;
  private syncHeroHat() {
    if (this.donningHat) return;
    const hat = this.hero?.a?.bones?.hat;
    const resting = this.hatForcedOff || (!this.labOn && (this.phase === 'yard' || (this.room < 0 && (this.phase === 'talk' || this.phase === 'pick'))));
    if (hat) hat.visible = !resting;
    if (this.dialogue) this.dialogue.heroHat = !resting && !!hat;
    // Keep top-left HUD portrait medallion in sync with whether Liu Bai's hat is currently on or off
    const unhatFace: Record<string, string> = {
      fine_hat: 'fine_white',
      fine_hat_classic: 'fine_white_classic',
      slim_hat: 'slim_white',
    };
    const faceId = (resting && unhatFace[this.wearing.id]) ? unhatFace[this.wearing.id] : this.wearing.id;
    if (HP_FACE.id !== faceId) {
      if (this.hud?.flask instanceof IronHp) this.hud.flask.setFace(faceId); else HP_FACE.id = faceId;
    }
  }
  private dropAhead(keep?: AheadRoom) {
    for (const job of this.ahead) {
      if (job === keep) continue;
      if (job.ready) job.ready.prep.drop(); else job.steps.return(undefined as never);
    }
    this.ahead = [];
  }
  private lastModelRegion = -2;
  private pruneChapterModels() {
    const isYard = this.room < 0;
    const southPre = ['hj_', 'ly_', 'xp_', 'wl_', 'cx_'][this.region] ?? 'hj_';
    const northPreList = [
      ['nr_jailer', 'nr_hound', 'nr_crossbow', 'nr1_'],
      ['nr_potter', 'nr_blowdart', 'nr_corpse', 'nr2_'],
      ['nr_baipi', 'nr_halberd', 'nr_shield', 'nr3_'],
      ['nr_chess_', 'nr4_'],
    ][this.region] ?? ['nr_'];
    const prefixes = isYard
      ? ['ho_', 'npc_', 'duwu', 'sun', 'feng', 'lu', 'huan']
      : (this.route === 'north' ? [...northPreList, 'ho_', 'duwu', 'merchant', 'gen_'] : [southPre, 'ho_', 'duwu', 'merchant', 'gen_']);
    pruneModelTemplates(prefixes, new Set([this.wearing.id, 'rogue', 'ronin_iai', 'hj_blade']));
  }
  private queueAhead(yard: boolean) {
    this.dropAhead();
    if (!OPT.roomAhead || this.prologue || this.viewSpec || this.forceShape || this.forceMap || this.forceSpec || this.noArena) return;
    const rt: RouteId = yard ? 'south' : this.route;
    // On mini-games (`__WX__`), pre-build at most 1 candidate room instead of 2 simultaneous XL voxel stages!
    const plans = yard ? [firstRoom(Math.random, 'south')] : (__WX__ ? this.nextRooms.slice(0, 1) : this.nextRooms);
    for (const plan of plans) {
      const region = yard ? 0 : plan.region ?? this.region;
      const first = yard || region !== this.region, room = first ? 0 : this.room + 1;
      const next = onward(room, [...(first ? [] : this.visited), plan.type], region, this.runCtx(), rt, this.runMode);
      const steps = prepRoomSteps({ isYard: false, locale: plan.locale, plan, room, region, route: rt, regionSpec: regionsFor(rt)[region]?.spec,
        recent: yard ? [] : this.recent.slice(), shapes: yard ? [] : this.shapes.slice(), maps: yard ? [] : this.maps.slice(),
        seed: Date.now() % 100000 + room * 977, nextRooms: next, noArena: false, forceSpec: null, viewSpec: null }, true);
      this.ahead.push({ plan, region, room, next, steps });
    }
  }
  private workAhead() {
    if (!OPT.roomAhead) { this.dropAhead(); return; }
    // Once she has stepped through, the selected room has the whole budget until the blade takes over.
    const until = performance.now() + (this.phase === 'leaving' ? 8 : 4);
    let nearer = -1;
    if (this.phase === 'doors' && this.doors.length === 2 && this.ahead.length === 2) {
      const p = this.hero.pos, left = this.doors[0].ex.sign, right = this.doors[1].ex.sign;
      const dl = Math.hypot(left.x - p.x, left.z - p.z), dr = Math.hypot(right.x - p.x, right.z - p.z);
      if (Math.abs(dl - dr) > 1.5) nearer = dl < dr ? 0 : 1;
    }
    do {
      // Keep both roads moving. When she approaches one sign, give it three slices for each slice on the other.
      const turn = this.aheadTurn++;
      const index = nearer < 0 ? turn % this.ahead.length : turn % 4 === 3 ? 1 - nearer : nearer;
      let job: AheadRoom | undefined = this.ahead[index];
      if (job.ready || job.wait) job = this.ahead.find(j => !j.ready && !j.wait);
      if (!job) break;
      try { advanceAhead(job, until); }
      catch (error) {
        console.warn('[stage] background build failed', error);
        this.dropAhead(); break;
      }
    } while (performance.now() < until && this.ahead.some(j => !j.ready && !j.wait));
  }
  private buildRoom(first: boolean) {
    return isSteamEdition() && !bladeWorking()
      ? loadInFrames(this.roomSteps(first), titleRunning() ? 80 : 24)
      : runRoomBuild(this.roomSteps(first));
  }
  private *roomSteps(first: boolean): Generator<void | Promise<void>, void> {
    this.clearHideoutTrails();
    if (this.dialogue.on) this.dialogue.skipAll();
    this.camOverride = null;
    this.hideWorldPlates();
    blood.clear();
    slashArc.clear();
    this.cancelQte();
    this.splitK = 0; this.impactK = 0; GRADE.split = 0; GRADE.impact = 0; GRADE.bloodVig = 0;
    this.cuiInspect.stop(); this.talkTick = null;
    this.heard?.dispose(); this.heard = null; this.heardWalk = false; this.heardArrive = null;
    this.giantHand?.dispose(); this.giantHand = null; this.giantHandCam = null;
    this.giantHandModel?.dispose(); this.giantHandModel = null;
    this.mintSetpiece?.dispose(); this.mintSetpiece = null; setTeleHighContrast(false);
    this.pendingMintPoiseBreak = false;
    resetCineUi();
    this.templeSetpiece?.dispose(); this.templeSetpiece = null;
    this.pendingTemplePoiseBreak = false;
    this.setpieceSkipPtrId = null;
    this.setpieceSkipKey = false;
    this.padSetpieceSkip = false;
    this.hud.setSetpieceQte(null);
    if (this.demoFireRig) { this.demoFireRig.front.dispose(); this.demoFireRig.sparks.dispose(); this.demoFireRig.smoke.dispose(); this.demoFireRig = null; }
    this.baimenSetpiece?.dispose(); this.baimenSetpiece = null;
    this.flagshipSetpiece?.dispose(); this.flagshipSetpiece = null;
    this.cxHallSetpiece?.dispose(); this.cxHallSetpiece = null;
    this.kilnSetpiece?.dispose(); this.kilnSetpiece = null;
    this.kilnIntroBoss?.dispose(); this.kilnIntroBoss = null;
    this.yardSetpiece?.dispose(); this.yardSetpiece = null;
    this.yardIntroBoss?.dispose(); this.yardIntroBoss = null;
    if (this.cxIntroCui) { this.cxIntroCui.dispose(); this.cxIntroCui = null; }
    if (this.allyGen) { this.allyGen.dispose(); this.allyGen = null; }
    if (this.generalEvent) { this.generalEvent.dispose(); this.generalEvent = null; }
    this.duelGen = null;
    if (this.endCui) { this.endCui.dispose(); this.endCui = null; }
    this.duel?.newRoom(); for (const f of this.foes) { dropTeles(f); f.a.dispose(); } this.foes.length = 0; for (const q of this.falling) q.f.a.dispose(); this.falling.length = 0; for (const d of this.drops) d.f.a.dispose(); this.drops.length = 0; for (const a of this.arrows) a.kill(); this.arrows.length = 0; for (const w of this.waves) w.kill(); this.waves = []; for (const d of this.darts) d.kill(); this.darts = []; this.entering.length = 0; this.clearBossDrops(); this.clearFleeing(); this.foeWorld.foes = this.foes; this.foeWorld.arrows = this.arrows; this.bossDefeated = false; this.poolBossRoom = false; this.kneelingBoss = null; this.waveQueue = []; this.wavePending = 0; this.waveGen++; this.bossIntroActive = false;
    this.gates?.dispose(); this.gates = null; this.pieces?.dispose(); this.pieces = null; this.leaves?.dispose(); this.leaves = null; this.clearNpcs(); this.clearRoadActors();
    for (const d of this.doors) d.g.parent?.remove(d.g); this.doors = []; this.stations?.dispose(); this.stations = null; this.coinsFx.clear();
    this.yard?.dispose(); this.yard = null;
    this.exitSign?.parent?.remove(this.exitSign); this.exitSign = null;
    this.northGateMesh?.parent?.remove(this.northGateMesh); this.northGateMesh = null;
    this.northExitSign?.parent?.remove(this.northExitSign); this.northExitSign = null;
    this.northExitGlow?.dispose(); this.northExitGlow = null;
    this.barks?.clear();
    // act-161: her max health carries from room to room like her health does (it was reset to the run's start here, so a +12 door, a chest, the wine were one small heal)
    const res = this.pendingResume; this.pendingResume = null;
    const hp = res ? res.hp : (first || !this.hero ? TUNE.heroHp : this.hero.hp);
    const maxHp = res ? res.maxHp : (first || !this.hero ? TUNE.heroHp : Math.max(TUNE.heroHp, this.hero.maxHp));
    const qi = res ? res.qi : (first || !this.hero ? 0 : this.hero.qi);
    this.hero?.a.dispose();
    const isYard = this.room < 0;
    const targetModelReg = isYard ? -1 : this.region + (this.route === 'north' ? 10 : 0);
    if (targetModelReg !== this.lastModelRegion) {
      this.lastModelRegion = targetModelReg;
      if (!isSteamEdition()) this.pruneChapterModels();
    }
    if (!isSteamEdition()) triggerMiniGC();
    if (isSteamEdition()) {
      const regName = isYard ? '断碑古窑' : (regionsFor(this.route)[this.region]?.name ?? '江湖路');
      steamSetRichPresence(regName);
    }
    this.bossDefeated = false; this.poolBossRoom = false; this.wardCd = 0; this.roomDrinkHeal = 0;
    if (!isYard && this.plan && !this.viewSpec && !res) this.visited.push(this.plan.type);
    const job = !res && OPT.roomAhead && !this.viewSpec && !this.forceSpec && !this.forceShape && !this.forceMap && !this.noArena
      && (!__WX__ || bladeWorking()) ? this.ahead.find(j => j.plan === this.plan && j.region === this.region && j.room === this.room) : undefined;
    this.dropAhead(job);
    if (!res && !isYard && !this.prologue && !this.skipRoomIntro && this.route === 'south' && this.plan?.type === 'boss' && isBossRoom(this.region, this.room, this.route)) {
      const resolved = resolveBossRoomWaves(this.plan.waves, this.region, profile().seen, this.usedPoolBosses);
      if (resolved.replaced) {
        this.plan = { ...this.plan, waves: resolved.waves };
        this.poolBossRoom = true;
      }
    }
    this.nextRooms = (res && res.nextRooms.length ? res.nextRooms : null) ?? job?.next ?? (!isYard && this.plan && !this.viewSpec ? onward(this.room, this.visited, this.region, this.runCtx(), this.route, this.runMode) : []);
    if (this.prologue === 1 && !this.viewSpec) this.nextRooms = [PRO_BRIDGE_A, PRO_BRIDGE_B];
    else if (this.prologue === 2 && !this.viewSpec) this.nextRooms = [PRO_OUTER_A, PRO_OUTER_B];
    else if (this.prologue === 3 && !this.viewSpec) this.nextRooms = [PRO_BOSS];
    else if (this.prologue === 4) this.nextRooms = [];
    // act-34: the place itself — built ahead of time when it can be (the title builds a new game's first room while it loads), else now
    // (11-18: a region's own look — 下邳 is always winter — unless the prologue or a view asks otherwise)
    const rspec = !isYard && !this.prologue ? regionsFor(this.route)[this.region]?.spec ?? null : null;
    const proPack = !isYard && !this.viewSpec
      ? (this.prologue === 1 ? 'pro-village'
        : this.prologue === 2 ? 'pro-bridge'
        : this.prologue === 3 ? 'pro-outer'
        : this.prologue === 4 ? 'pro-boss' : undefined)
      : undefined;
    const want: RoomIn = { isYard, room: this.room, recent: this.recent, locale: this.locale, plan: this.plan, nextRooms: this.nextRooms, viewSpec: this.viewSpec, forceSpec: this.forceSpec, noArena: this.noArena, shape: this.forceShape, shapes: this.shapes, seed: res?.roomSeed ?? this.forceSeed, map: res?.mapId ?? this.forceMap, maps: this.maps, region: this.prologue ? undefined : this.region, route: this.route, regionSpec: rspec, yardAtmo: isYard ? this.yardAtmo : undefined, pack: proPack, openFront: proPack === 'pro-village' };
    const ready = this.pre && !isYard && !this.viewSpec && this.prologue === 1 && this.room === 0 && this.pre.locale === this.locale ? this.pre : null;
    if (this.pre && this.pre !== ready) this.pre.prep.drop();
    this.pre = null;
    const t0 = performance.now();
    if (job) while (!job.ready) {
      if (job.wait) yield job.wait;
      advanceAhead(job);
      if (!job.ready) yield;
    }
    // (the prologue's places: the one built behind the scene before, when it is the one asked for)
    const proTag = this.proTag(isYard), pro = proTag && this.proAhead?.tag === proTag && (!__WX__ || bladeWorking() || this.proAhead.ready) ? this.proAhead : null;
    if (this.proAhead && this.proAhead !== pro) this.dropPro();
    this.proAhead = null;
    if (pro) while (!pro.ready) {
      if (pro.wait) yield pro.wait;
      advanceAhead(pro);
      if (!pro.ready) yield;
    }
    const P = job?.ready ?? pro?.ready ?? ready ?? (yield* prepRoomSteps(want, isSteamEdition() || bladeWorking())); this.buildMs = Math.round(performance.now() - t0);
    setStage(P.big, P.k);
    const spec = P.spec; this.recent.push(spec); this.spec = spec; this.pools = LOCALES[spec.locale]?.pools?.(spec.seed) ?? [];
    if (P.arena?.shape?.fixed) {
      this.locale = spec.locale;
      if (this.plan) this.plan = { ...this.plan, locale: spec.locale };
    }
    audio.setRoom(ROOM_VERB[this.locale] ?? (isYard ? ROOM_VERB.yard : [0.6, 0.12]));
    this.layout = P.layout; this.arena = P.arena; if (P.report) this.lastReport = P.report;
    // 11-18 屋子形态: the floor as a grid (the clamp, the foes' way round, the pits); the rectangle rooms have none
    this.grid = P.fixtures ? P.fixtures.grid : P.arena?.shape ? new FloorGrid(P.arena.shape) : null;
    { const g = this.grid; blood.skip = g ? (x, z) => g.at(x, z) === PIT : null; }
    if (P.arena?.shape && !this.viewSpec && !res) this.shapes.push(P.arena.shape.id);
    if (P.arena?.shape?.fixed && !this.viewSpec && !res) this.maps.push(P.arena.shape.fixed.id);
    if (isYard) { this.shapes = []; this.maps = []; }
    const big = P.big;
    this.stage = P.prep.attach();
    audio.setWeatherSound(spec.weather === 'storm' ? 'storm' : spec.weather === 'rain' ? 'rain' : 'none');
    setWaterWeather(spec.weather);
    yield;
    if (isYard) Object.assign(PLAY, HIDEOUT.floor);   // act-20: the hideout 断碑古窑 (hideout.ts) is the yard now — its own stage and floor
    this.solids.clear(); this.props?.dispose(); this.props = null; this.botWp = 0; this.blocks.reset();
    if (P.fixtures) this.solids = P.fixtures.solids;
    if (isYard) this.syncHideoutSolids();
    if (this.arena && this.stage) {
      // act-20: the cover pieces are breakable (Breakables builds them and their solids)
      if (P.fixtures) { this.props = P.fixtures.props; this.stage.root.add(this.props.root); batchActor(this.props.root); }
      else {
        this.props = new Breakables(this.stage.root, this.solids);
        if (this.grid) this.props.groundAt = (x, z) => this.grid!.groundAt(x, z);
        yield* this.props.buildSteps(this.arena.props, this.arena.covers);
      }
      if (this.props) {
        this.props.blocks = this.blocks;
        this.props.groundAt = this.grid ? (x, z) => this.grid!.groundAt(x, z) : null;
        this.props.slideBlocked = (x, z, rr) => {
          if (!this.grid) return x < PLAY.x0 + rr || x > PLAY.x1 - rr || z < PLAY.z0 + rr || z > PLAY.z1 - rr;
          if (this.grid.at(x, z) === OUT) return true;
          return !this.solids.free(x, z, rr * 0.5, 0, this.grid.groundAt(x, z) + 1.45);
        };
      }
      // act-37: the snowy night's braziers (the prologue's village and temple): four warm points round the floor, where it is free
      // 11-18 (用户：「场景要有差异」): 崔府各间的灯由场景摆，雪夜的通用火盆会盖住冰色和石灯。
      if (spec.weather === 'snow' && spec.time === 'night' && !spec.locale.startsWith('cx_') && !spec.locale.startsWith('nr')) for (const [x, z] of [[PLAY.x0 + 1.6, PLAY.z0 + 1.8], [PLAY.x1 - 1.6, PLAY.z0 + 1.8], [PLAY.x0 + 1.6, PLAY.z1 - 3.2], [PLAY.x1 - 1.6, PLAY.z1 - 3.2]]) {
        const ok = (px: number, pz: number) => this.solids.free(px, pz, 0.6, 0.3) && (!this.grid || this.grid.clear(px, pz, 0.7));
        let px = x, pz = z; for (let t = 0; t < 8 && !ok(px, pz); t++) { px += (x < 0 ? 0.7 : -0.7); pz += 0.4; }
        if (!ok(px, pz)) continue;
        this.stage.root.add(brazier(px, pz)); this.solids.add({ kind: 'prop', shape: 'circle', x: px, z: pz, r: 0.42 });
      }
      yield;
      if (P.fixtures) { this.gates = P.fixtures.gates; this.stage.root.add(this.gates.root); }
      else { this.gates = new Gates(this.stage.root); yield* this.gates.buildSteps(this.arena); }
      // 11-18 定死的屋子: the moving pieces, and the floor's pieces fought in turn (S's first, then on through its doors)
      this.pieces = null; this.stageZ = []; this.stageOf = []; this.waitZone = -1; this.rewardsGot = 0;
      this.oilRespawn.clear(); this.bellGateReplay = new WeakSet();
      yield;
      const fsh = this.arena.shape;
      if (fsh?.fixed && this.grid) {
        const built = P.fixtures?.pieces;
        if (built) this.stage.root.add(built.root);
        const pieces = this.pieces = built ?? new RoomPieces(this.stage.root, fsh, this.grid, this.arena.style, spec.seed, OPT.slicedRoom, Math.floor(Math.random() * 1e9));
        if (!built && OPT.slicedRoom) yield* pieces.buildSteps(this.arena.style, spec.seed);
        this.props.onStrike = s => this.pieces?.strike(s);
        // (the bell frames and the rope posts stand in the way like any post, on their own deck elevation)
        for (const m of fsh.fixed.marks) if (m.kind === 'bell' || m.kind === 'rope' || m.kind === 'wheel') {
          this.solids.add({ kind: 'prop', shape: 'circle', x: m.x, z: m.z, r: m.kind === 'rope' ? 0.3 : 0.42, maxY: 1.9, baseY: this.grid.groundAt(m.x, m.z) });
        }
        const seen = [pieces.zoneAt(fsh.enter[0], fsh.enter[1])];
        while (seen.length < fsh.fixed.stages) {
          const cur = seen[seen.length - 1], nx = pieces.pieces.filter(q => q.kind === 'door' && q.sides.includes(cur)).map(q => q.sides[0] === cur ? q.sides[1] : q.sides[0]).filter(z => z >= 0 && !seen.includes(z));
          if (!nx.length) break; seen.push(nx[0]);
        }
        this.stageZ = seen;
        // the plan's waves over the stages in order (a wave split in two when there are more stages than waves)
        if (this.plan && seen.length > 1) {
          const ws = this.plan.waves.map(w => w.slice());
          while (ws.length < seen.length) { let bi = -1; ws.forEach((w, i) => { if (w.length > 1 && (bi < 0 || w.length > ws[bi].length)) bi = i; }); if (bi < 0) break; const w = ws[bi]; ws.splice(bi, 1, w.slice(0, Math.ceil(w.length / 2)), w.slice(Math.ceil(w.length / 2))); }
          this.plan = { ...this.plan, waves: ws };
          this.stageOf = ws.map((_, i) => Math.min(seen.length - 1, Math.floor(i * seen.length / ws.length)));
        }
      }
      // 11-18 敌人绕路: the way round also goes round the cover and every prop standing (the clamp pushes bodies off them; without this a
      // foe walking round a block stalls against a pot or a cart in the way — the push-out is straight back along its walk). Their
      // solids, grown by a man's half-width
      if (this.grid) this.grid.block(this.solids.list.filter(s => s.on).map(s => ({ x0: s.x - s.hx - 0.3, x1: s.x + s.hx + 0.3, z0: s.z - s.hz - 0.3, z1: s.z + s.hz + 0.3 })));
    }
    // fallen leaves on the floor, a few drifting down (act-19); none in winter or in the rain (11-18: on the shape's floor only)
    const lg = this.grid;
    this.leaves = new Leaves(spec.weather === 'rain' || spec.weather === 'snow' || LOCALES[spec.locale]?.noLeaves ? 'winter' : spec.season, { rest: big ? 100 : 40, fall: big ? 1.4 : 0.8, where: lg ? (x, z) => lg.at(x, z) === FLOOR || !(x > PLAY.x0 && x < PLAY.x1 && z > PLAY.z0 && z < PLAY.z1) && lg.at(x, z) !== PIT : undefined });
    // (11-18 屋子形态: a shaped room has its own way in; PRO_BOSS in cx_court starts further forward clear of the south gatehouse beam!)
    const ent = this.arena?.shape?.enter[0] ?? 0;
    const entZ = this.arena?.shape?.fixed ? this.arena.shape.enter[1] : (this.prologue === 4 || spec.locale === 'cx_court') ? SZ(1.6) : SZ(5.0);
    yield;
    this.roomDrinkHeal = 0;
    // act-152: hideout uses the equipped weapon's true base moveset (no longer auto-granting run-only 刀谱 manuals unless dbgAllMoves is on)
    this.hero = new Hero(isYard ? V3(HIDEOUT.spawn[0], 0, HIDEOUT.spawn[1]) : V3(ent, 0, entZ), this.wearing); this.hero.moves = this.dbgAllMoves ? ALL_MOVES : this.perks.moves; this.hero.perks = this.perks; this.hero.hp = Math.min(hp, maxHp); this.hero.maxHp = maxHp;
    { const p = profile(), wid = this.currentWeaponId(p); this.hero.applyWeapon(wid, weaponLevel(p, wid)); }
    this.syncHeroHat();
    // (11-20: a new place starts still — a stick / key still held from the last one counts only once let go)
    this.inp.latch();
    this.hero.qi = isYard ? Hero.QI_MAX : Math.min(Hero.QI_MAX, Math.max(qi, TUNE.qiStart + (this.mods.startIntent > 0 ? 0.5 : 0)));   // (11-17 气: carried on; 出鞘杀气 also grants +0.5 starting qi)
    this.syncHeroMods(); this.resetCombo();
    this.hero.a.yaw = isYard ? -0.6 : Math.PI;
    // act-125: Keepsake room-entry triggers (孙媪百草香囊回血 / 杜五瓦壶老酒首战护盾 / 陆逊江东火折加火油坛)
    if (!isYard && !this.prologue) {
      const p = profile(), kid = equippedKeepsake(p, this.dbgAllWeapons);
      if (kid) {
        const star = keepsakeStar(p, kid), ks = KEEPSAKES[kid];
        if (!res && kid === 'sunao' && this.room > 0) {
          const heal = Math.round(this.hero.maxHp * ks.vals[star - 1] / 100);
          const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + heal);
          this.healFeed(was);
        }
        if (!res && kid === 'duwu' && this.room === 0) this.ksShield = ks.vals[star - 1];
        if (kid === 'luxun' && !res?.cleared && (this.plan?.type === 'fight' || this.plan?.type === 'elite') && this.props) {
          const count = ks.vals[star - 1];
          for (let j = 0; j < count; j++) {
            const ox = (j - (count - 1) / 2) * 3.8, oz = -1.5 + (j % 2) * 2.4;
            if (this.solids.free(ox, oz, 0.7, 0.3) && (!this.grid || this.grid.clear(ox, oz, 0.7))) this.props.add('oil', ox, oz);
          }
        }
      }
    }
    this.hud.flask.set({ hp: this.hero.hp, maxHp });
    // 12-05 首领场样板：洛阳铸钱场（高台远景 + 半熔铜人 + 进场亮相镜头 + 二阶段崩坏转场）
    if (this.arena?.shape?.fixed?.id === 'mint' && this.stage && this.grid) {
      setTeleHighContrast(true);
      this.mintSetpiece = new MintSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        heroActor: () => this.hero?.a ?? null,
        setHeroScriptPose: fn => { if (this.hero) this.hero.scriptPose = fn; },
        resetHeroMotion: () => { if (this.hero) { this.hero.y = 0; this.hero.vy = 0; this.hero.vel.set(0, 0, 0); if (this.hero.st !== 'free') this.hero.forceFree(); } },
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        bossActor: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.a ?? null,
        minions: () => this.foes
          .filter(f => !isBoss(f) && f.st !== 'dead' && f.kind !== 'totem_flag')
          .map(f => ({ id: f.uid, a: f.a, pos: f.pos })),
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
        flareCopper: s => this.pieces?.flareCopper(s),
        setCopperState: (r, c) => this.pieces?.setCopperState(r, c),
        uiLayer: this.L,
        onVibrate: lv => this.platform.vibrate(lv),
        onQteMissDamage: dmg => {
          const h = this.hero;
          if (!h || !h.alive) return;
          const loss = Math.min(dmg, Math.max(0, h.hp - 1));
          if (loss > 0) h.hp -= loss;
          this.hud.flask.hit(loss, { hp: h.hp, maxHp: h.maxHp });
        },
        onQteComplete: res => {
          if (res.skipped) return;
          if (res.hits >= res.total && res.total > 0) {
            this.addIntent(1, true);
            this.pendingMintPoiseBreak = true;
          } else if (res.hits >= 2 && this.hero) {
            this.hero.qi = Math.min(Hero.QI_MAX, this.hero.qi + 1);
            this.hud.btnKick('attack', 0.9, 0x9ef0dc);
            cue('exitChime', 0.55);
          }
        },
      }, !isYard && !this.skipRoomIntro && !this.viewSpec && !res);
      this.mintSetpiece.setQteMode(this.mintQteMode);
    }
    // 黄巾破庙首领场（残殿遮天 + 进场亮相镜头 + 二阶段天雷劈殿与燃烧麦田展开 + 大铜钟）
    if (this.arena?.shape?.fixed?.id === 'hj_boss_temple' && this.stage && this.grid) {
      this.templeSetpiece = new TempleSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        heroActor: () => this.hero?.a ?? null,
        setHeroScriptPose: fn => { if (this.hero) this.hero.scriptPose = fn; },
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        bossActor: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.a ?? null,
        minions: () => this.foes
          .filter(f => !isBoss(f) && f.st !== 'dead' && f.kind !== 'totem_flag')
          .map(f => ({ id: f.uid, a: f.a, pos: f.pos })),
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
        stageMood: () => this.stage?.def.mood ?? null,
        uiLayer: this.L,
        onVibrate: lv => this.platform.vibrate(lv),
        onQteMissDamage: dmg => {
          const h = this.hero;
          if (!h || !h.alive) return;
          const loss = Math.min(dmg, Math.max(0, h.hp - 1));
          if (loss > 0) h.hp -= loss;
          this.hud.flask.hit(loss, { hp: h.hp, maxHp: h.maxHp });
        },
        onQteComplete: res => {
          if (res.skipped) return;
          if (res.hits >= res.total && res.total > 0) {
            // 4/4 perfect: +1 杀意 & Phase-2 opening Poise Break (using existing POISE_BREAK_DUR, deferred past boss roar/reform!)
            this.addIntent(1, true);
            this.pendingTemplePoiseBreak = true;
          } else if (res.hits >= 2 && this.hero) {
            // 2-3 hits: +1 Qi bar
            this.hero.qi = Math.min(Hero.QI_MAX, this.hero.qi + 1);
            this.hud.btnKick('attack', 0.9, 0x9ef0dc);
            cue('exitChime', 0.55);
          }
        },
        onBossShout: (which, dur) => {
          // Reuse existing boss banner motto ("苍天已死 · 黄天当立") — zero new player-facing strings!
          const parts = (EDEFS.hj_boss.tag ?? '').split(' · ');
          const line = which === 'cangtian' ? (parts[0] ?? EDEFS.hj_boss.tag ?? '') : (parts[1] ?? EDEFS.hj_boss.tag ?? '');
          if (line) this.banner.show(line, EDEFS.hj_boss.name, dur, '#ffe078');
        },
        hideBossBanner: () => this.banner.hide(),
      }, !isYard && !this.skipRoomIntro && !this.viewSpec && !res);
      this.templeSetpiece.setQteMode(this.templeQteMode);
    }
    // 下邳白门楼首领场（高城墙外淹城远景 + 西北三层白门楼 + 进场亮相镜头 + 二阶段破闸涨水与一次性浮冰块）
    if (this.arena?.shape?.fixed?.id === 'baimen' && this.stage && this.grid) {
      this.baimenSetpiece = new BaimenSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        heroY: () => this.hero.y,
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        splashHeroToBank: (bankX, bankZ) => {
          const h = this.hero;
          if (!h) return;
          const at = V3(h.pos.x, -0.52, h.pos.z);
          fxRing(at.clone().setY(-0.48), 0xd8e8f0, 1.35, { life: 0.5 } as never);
          fxSparks(at.clone().setY(-0.32), 0xe8f4ff, 18, 4.5, { grav: 14, life: 0.55 } as never);
          cue('splash', 0.95);
          shake(0.16 * TUNE.shake);
          if (h.alive && this.phase === 'fight' && this.prologue !== 1 && h.inv <= 0) {
            const loss = Math.min(8, Math.max(0, h.hp - 1));
            if (loss > 0) {
              h.hp -= loss;
              this.hud.flask.hit(loss, { hp: h.hp, maxHp: h.maxHp });
              h.a.tint(0x9ac8e8, 0.65);
            }
          }
          h.pos.set(bankX, 0, bankZ);
          h.vel.set(0, 0, 0);
          h.y = 0; h.vy = 0;
          this.heroSafePos.set(bankX, 0, bankZ);
          h.a.place(h.pos, h.a.yaw);
        },
        ensureFoesDry: () => {
          const g = this.grid;
          if (!g) return;
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            if (g.pitAt(f.pos.x, f.pos.z) || g.at(f.pos.x, f.pos.z) !== FLOOR || this.baimenSetpiece?.onIceFloe(f.pos.x, f.pos.z)) {
              // Relocate any foe/cauldron stranded in newly flooded channels cleanly onto nearest permanent dry stone terrace
              const anchors: Array<[number, number]> = [
                [-2.0, 2.0], [1.0, 2.0], [-2.0, 5.0],
                [-2.0, -9.8], [2.0, -9.8], [-7.0, -9.8],
                [12.0, 2.0], [-17.5, 2.0], [0.0, 12.2],
              ];
              let best = anchors[0], bd = Infinity;
              for (const a of anchors) {
                if (g.pitAt(a[0], a[1]) || g.at(a[0], a[1]) !== FLOOR) continue;
                const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
                if (d < bd) { bd = d; best = a; }
              }
              f.pos.set(best[0], 0, best[1]);
              f.vel.set(0, 0, 0);
            }
          }
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
      }, !isYard && !this.skipRoomIntro && !this.viewSpec && !res);
    }
    // 乌林楼船首领场（双船连环铁索阵 + 像素火 Blaze 燃烧远景 + 进场亮相镜头 + 二阶段火烧沉船、倒桅、断舷、落跳板）
    if (this.arena?.shape?.fixed?.id === 'wl_flagship' && this.stage && this.grid) {
      this.flagshipSetpiece = new FlagshipSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        ensureFoesDry: () => {
          const g = this.grid, sp = this.arena?.shape;
          if (!g || !sp) return;
          const L = flagshipLayout(sp.box);
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            if (isBoss(f) && (g.pitAt(f.pos.x, f.pos.z) || f.pos.x < L.eastX0 + 0.5)) {
              // Zhou Mo withdraws across to the intact East Chained Warship for the Phase-2 two-ship showdown!
              f.pos.set(L.eastCX, 0, L.sternZ0 + 3.2);
              f.vel.set(0, 0, 0);
              continue;
            }
            if (g.pitAt(f.pos.x, f.pos.z) || g.at(f.pos.x, f.pos.z) !== FLOOR) {
              const anchors: Array<[number, number]> = [
                [L.eastCX - 1.2, L.sternZ0 + 6.4],
                [L.eastCX + 0.8, L.sternZ0 - 2.4],
                [L.mainCX + 1.8, L.sternZ0 + 7.2],
                [L.mainCX - 3.6, L.sternZ0 + 10.2],
              ];
              let best = anchors[0], bd = Infinity;
              for (const a of anchors) {
                const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
                if (d < bd) { bd = d; best = a; }
              }
              f.pos.set(best[0], 0, best[1]);
              f.vel.set(0, 0, 0);
            }
          }
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
      }, !isYard && !this.skipRoomIntro && !this.viewSpec && !res);
    }
    // 崔府藏刀阁终局首领场（三面二十六柄文家巨刀墙 + 亮相抬头扫过刀墙定格背立崔玄 + 二阶段万刀震落成阵、北墙屋顶塌开露雪夜许都与冷暖对撞）
    if (this.arena?.shape?.fixed?.id === 'cx_hall' && this.stage && this.grid) {
      const playCxIntro = !isYard && !this.skipRoomIntro && !this.viewSpec && !res && this.prologue !== 4;
      this.cxHallSetpiece = new CxHallSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        ensureFoesSafe: () => {
          const g = this.grid, sp = this.arena?.shape;
          if (!g || !sp) return;
          const L = cxHallLayout(sp.box);
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            if (!this.solids.free(f.pos.x, f.pos.z, 0.55, 0.25)) {
              const anchors: Array<[number, number]> = [
                [L.bossX, L.bossZ + 1.2],
                [L.cx, L.Z0 + 9.5 * L.C],
                [L.cx - 2.0, L.Z0 + 8.5 * L.C],
                [L.cx + 2.0, L.Z0 + 8.5 * L.C],
              ];
              let best = anchors[0], bd = Infinity;
              for (const a of anchors) {
                const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
                if (d < bd) { bd = d; best = a; }
              }
              f.pos.set(best[0], 0, best[1]);
              f.vel.set(0, 0, 0);
            }
          }
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
        setOutdoorSky: (on: boolean) => {
          if (!this.stage) return;
          const md = this.stage.def.mood;
          applyMood(on ? md : { ...md, sky: false, bg: 0x1a120f, fog: 0x261a15, fogD: 0.009 });
        },
      }, playCxIntro);
      if (playCxIntro) {
        const def = ROSTER.find(d => d.id === 'cx_boss');
        if (def) {
          const L = cxHallLayout(this.arena.shape.box);
          const a = new BattleActor(def);
          a.place(V3(L.bossX, 0, L.bossZ), Math.PI); // facing north (back turned toward Liu Bai!)
          a.yaw = Math.PI;
          trimShadows(a.root, 4);
          this.cxIntroCui = a;
        }
      }
    }
    // 北二 · 百草丹炉台首领场（三层高青铜大丹炉 + 药谷深渊远景 + 亮相镜头 + 二阶段炸炉散雾中央毒池环形场）
    if (this.arena?.shape?.fixed?.id === 'nr2_boss_kiln' && this.stage && this.grid) {
      const playKilnIntro = !isYard && !this.skipRoomIntro && !this.viewSpec && !res;
      this.kilnSetpiece = new KilnSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        blocks: this.blocks,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        ensureFoesSafe: () => {
          const g = this.grid;
          if (!g) return;
          const anchors: Array<[number, number]> = [
            [0.49, 6.2], [-11.2, 3.8], [11.6, 3.8], [-11.5, -4.8], [11.8, -4.8], [0.49, -11.5],
          ];
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            if (g.pitAt(f.pos.x, f.pos.z) || g.at(f.pos.x, f.pos.z) !== FLOOR || !this.solids.free(f.pos.x, f.pos.z, 0.55, 0.25)) {
              let best = anchors[0], bd = Infinity;
              for (const a of anchors) {
                const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
                if (d < bd) { bd = d; best = a; }
              }
              f.pos.set(best[0], 0, best[1]);
              f.vel.set(0, 0, 0);
            }
          }
        },
        bossPos: () => this.foes.find(f => isBoss(f) && f.st !== 'dead')?.pos ?? null,
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
      }, playKilnIntro);
      if (playKilnIntro) {
        const def = ROSTER.find(d => d.id === 'nr2_boss');
        const bp = this.arena.shape.fixed?.boss;
        if (def && bp) {
          const a = new BattleActor(def);
          a.place(V3(bp[0], 0, bp[1]), 0);
          a.yaw = 0;
          trimShadows(a.root, 4);
          this.kilnIntroBoss = a;
        }
      }
    }
    // 北一 · 捉夫囚营首领场（黄土塬边官道民夫长队 + 四层原木望楼 + 滚木垛 + 二阶段滚木撞笼放民夫与望楼横倒隔场）
    if (this.arena?.shape?.fixed?.id === 'nr1_boss_yard' && this.stage && this.grid) {
      const playYardIntro = !isYard && !this.skipRoomIntro && !this.viewSpec && !res;
      this.yardSetpiece = new YardSetpiece({
        root: this.stage.root,
        sp: this.arena.shape,
        grid: this.grid,
        solids: this.solids,
        refreshNav: () => this.refreshGridBlocks(),
        heroPos: () => this.hero.pos,
        heroY: () => this.hero.y,
        placeHeroSafe: (x, z) => {
          this.hero.pos.set(x, 0, z);
          this.hero.vel.set(0, 0, 0);
          this.hero.y = 0; this.hero.vy = 0;
          this.heroSafePos.set(x, 0, z);
          this.hero.a.place(this.hero.pos, this.hero.a.yaw);
        },
        ensureFoesSafe: () => {
          const g = this.grid;
          if (!g) return;
          const anchors: Array<[number, number]> = [
            [2.0, -6.5], [10.0, 2.5], [-10.0, 4.0], [0.0, 7.5], [-3.0, -7.5], [9.5, -7.5],
          ];
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            if (g.at(f.pos.x, f.pos.z) !== FLOOR || !this.solids.free(f.pos.x, f.pos.z, 0.55, 0.25)) {
              let best = anchors[0], bd = Infinity;
              for (const a of anchors) {
                const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
                if (d < bd) { bd = d; best = a; }
              }
              f.pos.set(best[0], 0, best[1]);
              f.vel.set(0, 0, 0);
            }
          }
        },
        hurtHero: (dmg, from) => this.hurtHero(dmg, from),
        setHeroInv: s => { if (this.hero) this.hero.inv = s; },
      }, playYardIntro);
      if (playYardIntro) {
        const def = ROSTER.find(d => d.id === 'nr1_boss');
        const bp = this.arena.shape.fixed?.boss;
        if (def && bp) {
          const a = new BattleActor(def);
          a.place(V3(bp[0], 0, bp[1]), 0);
          a.yaw = 0;
          trimShadows(a.root, 4);
          this.yardIntroBoss = a;
        }
      }
    }
    this.cam.set(this.hero.pos.x, 0, this.hero.pos.z); shot('act', () => this.camPose(), { cut: true, speed: 8 });
    after(0.05, () => this.music());
    if (isYard) { yield* this.openYard(); return; }
    if (this.viewSpec) { this.phase = 'yard'; this.log.push(`view ${spec.locale} ${spec.layout} ${spec.time}`); return; }
    if (this.skipRoomIntro) { this.skipRoomIntro = false; this.phase = 'doors'; this.log.push(`story-room ${this.room} ${spec.locale}`); return; }
    this.phase = 'intro'; this.wave = 0;
    if (this.mods.startIntent > 0 && this.intent < this.mods.startIntent) { this.intent = this.mods.startIntent; this.intentVal = Math.max(this.intentVal, this.intent); this.hud.intent = this.intent; }
    // act-118 聚财 (碑铭潜能) — act-161: paid once on stepping into a new region (10 / 18 / 25% of her purse, 80 / 140 / 200 at most);
    // it used to compound every room with no cap (25%: hundreds of thousands by the last region)
    if (!res && !this.prologue && this.room === 0 && this.region > 0 && this.mods.interestRate > 0 && this.coins > 0) {
      const top = this.mods.interestRate >= 0.24 ? 200 : this.mods.interestRate >= 0.17 ? 140 : 80;
      const gain = Math.max(1, Math.min(top, Math.round(this.coins * this.mods.interestRate)));
      this.coins += gain; this.feed.push('coins', n => msg`聚财 +${n}`, gain);
    }
    const name = LOCALES[this.locale]?.name ?? '';
    // the very first room: the controls once, in the banner (no key hints on screen afterwards)
    const dev = this.inp.lastDevice, hint = !this.hinted ? (isTouchLayout(dev) ? '左边拖动走 · 斩 / 按住蓄力 · 冲 · 跳 · 镖'
      : dev === 'pad' ? msg`左摇杆 走 · ${actPad('attack')} 斩（按住蓄力）· ${actPad('jump')} 跳 · ${actPad('dash')} 冲刺 · ${actPad('special')} 飞镖`
      : msg`WASD 走 · ${actKey('attack')} 斩（按住蓄力）· ${actKey('jump')} 跳 · ${actKey('dash')} 冲刺 · ${actKey('special')} 飞镖`) : '';
    this.hinted = true; void hint;   // (11-19 新手引导: the controls are taught in the prologue's fights, not in a banner)
    const info = roomInfo(this.plan?.type ?? 'fight', this.region, this.route);
    // 11-18 一局五关 / 双线: walking into a later region's first room (or North Route Act 1!), show its region banner first
    if (res) {
      this.banner.show('续战', runSaveLabel(res), 1.8, '#ffe2a8');
    } else if (!this.prologue && (this.regionIn || this.room === 0)) {
      this.regionIn = false; const rb = regionBanner(this.region, this.route);
      this.banner.show(rb.title, rb.sub, 2.6, '#ffe2b0');   // (act-50 用户：「获胜的时候会放一个短乐段，我不想要那个声音」: the old jingle is gone everywhere)
      after(2.7, () => { if (this.phase === 'intro' || this.phase === 'fight') this.banner.show(msg`第一间 · ${info.name}`, '', 1.6); });
    } else if (!this.prologue) this.banner.show(msg`第 ${language === 'en' ? this.room + 1 : '一二三四五六七八'[this.room] ?? this.room + 1} 间 · ${info.name}`, '', 1.6);   // (11-19 用户：「每次进房间横幅上都有个很小的字，看得眼睛疼」: the title only)
    // the rooms without a fight: the stations stand ready and the roads are open at once
    if (this.plan && (this.plan.type === 'shop' || this.plan.type === 'rest' || this.plan.type === 'boon')) {
      this.stations = new Stations(this.stage!.root, this.arena?.shape?.fixed?.stations);
      if (this.plan.type === 'shop') {
        const pm = shopPriceMul(this.region, this.runMode);
        const scaledPrices = {
          boon: Math.round(PRICES.boon * pm), heal: Math.round(PRICES.heal * pm), sharpen: Math.round(PRICES.sharpen * pm),
          vigor: Math.round(PRICES.vigor * pm), satchel: Math.round(PRICES.satchel * pm),
        };
        const sp = res?.shopSpecial ?? SHOP_SPECIALS[Math.floor(Math.random() * SHOP_SPECIALS.length)];
        this.currentShopSpecial = sp;
        this.stations.shop(scaledPrices, sp, !freshBoons(this.perks, this.hero?.weaponId).length);   // (act-163: no scroll stall for a full hand)
        const st = this.stations;
        after(0.65, () => {
          if (this.stations !== st || !st.merchant) return;
          const line = sayMerchant('greet');
          const m = st.merchant;
          (this.barks ??= new Barks(this.L)).say(() => m.head(), line);
        });
      }
      else if (this.plan.type === 'rest') {
        this.currentShopSpecial = null;
        this.stations.rest();
        if (this.route === 'north') {
          const keys = ['north_clue_1', 'north_clue_2', 'north_gen_3', 'north_gen_4'] as const;
          const cKey = keys[this.region] ?? '';
          if (cKey && !profile().seen[cKey]) {
            this.mountNorthTrailClue(this.region as 0 | 1 | 2 | 3);
          }
        } else {
          // South Route Acts 1 & 2: Du Wu roadside campfire companionship (while he is still alive and at the kiln!)
          const rKey = this.region === 0 ? 'duwu_road_1' : this.region === 1 ? 'duwu_road_2' : '';
          if (rKey && !isDuwuAbsent(profile()) && !profile().seen[rKey]) {
            this.mountDuwuRoad(this.region as 0 | 1);
          }
        }
      }
      else { this.currentShopSpecial = null; this.stations.scroll(); }
      if (res?.spentStations?.length) {
        const spent = new Set(res.spentStations);
        for (const s of this.stations.list) {
          if (spent.has(s.id) && !s.done) this.stations.spend(s, false, true);
        }
      }
      this.log.push(`room ${this.room} ${this.plan.type} ${spec.locale}`);
      this.openDoors(true); return;
    }
    this.currentShopSpecial = null;
    // Resuming an already-cleared combat / elite / boss / event room: open exits directly without re-fighting or re-granting rewards
    if (res?.cleared) {
      if (this.pieces) for (const q of this.pieces.pieces) if (q.kind === 'door') this.pieces.openPiece(q);
      this.openDoors(true);
      this.log.push(`room ${this.room} resumed-cleared ${spec.locale}`);
      return;
    }
    // Mid-run room-entry checkpoint: guarantees crash/backgrounding/save-quit resumes cleanly at the start of this room
    if (!this.prologue && !this.viewSpec) { this.scaleFoes(this.region); this.saveRunCheckpoint(false, true); }
    // act-125: Three Kingdoms Famous General Puzzle Encounter room ('event')
    if (this.plan && this.plan.type === 'event') {
      const h = this.hero; this.introT = 0;
      const runner = this.mountGeneralEvent(this.region);
      after(0.85, () => {
        if (!runner || this.hero !== h || this.phase !== 'intro' || this.generalEvent !== runner) return;
        this.phase = 'fight';
        void this.startGeneralEvent(runner);
      });
      this.log.push(`room ${this.room} event ${spec.locale}`);
      return;
    }
    if (!P.fixtures || !OPT.slicedRoom) yield* prepareFightModels(this.plan?.waves ?? []);
    yield;
    yield* prepareFight();
    // act-165: Prologue Cui Xuan forecourt (prologue === 4) opens DIRECTLY with the snowy west-wall vault on frame 0
    if (this.prologue === 4 && this.plan?.waves?.[0]?.some(k => kindOr(k).kind === 'cx_boss')) {
      this.phase = 'fight';
      this.spawnWave();
      this.log.push(`room ${this.room} ${spec.locale} ${spec.layout} ${spec.time} ${this.arena?.shape?.id ?? 'square'}`);
      return;
    }
    // act-219: Prologue Room 2 (pro_bridge) — zero entry popup! Go straight into broken-bridge combat; reward pays off immediately upon clearing!
    if (this.prologue === 2) {
      const h = this.hero; this.introT = 0;
      after(0.85, () => {
        if (this.hero !== h || this.phase !== 'intro') return;
        this.phase = 'fight';
        this.banner.show('荒村断桥', '跳 + 闪身 飞跃冰渠迎敌', 2.4, '#c8ecff');
        this.spawnWave();
      });
      this.log.push(`room ${this.room} ${spec.locale} pro_bridge`);
      return;
    }
    // walk in from the front of the room, then the first wave (mint uses its 2.25s over-the-shoulder reveal before wave 1)
    const h = this.hero; this.introT = 0;
    if (!this.mintSetpiece?.introActive && !this.templeSetpiece?.introActive && !this.baimenSetpiece?.introActive && !this.flagshipSetpiece?.introActive && !this.cxHallSetpiece?.introActive && !this.kilnSetpiece?.introActive && !this.yardSetpiece?.introActive) {
      after(1.1, () => {
        if (this.hero !== h || this.phase !== 'intro' || this.heardWalk) return;   // (12-05: the black walk is an 'intro' too — its ambushers are the first wave)
        this.phase = 'fight';
        if (!this.tryGeneralEncounter()) this.spawnWave();
      });
    }
    this.log.push(`room ${this.room} ${spec.locale} ${spec.layout} ${spec.time} ${this.arena?.shape?.id ?? 'square'}`);
  }
  private eventChaseBackup: boolean | null = null;
  private mountGeneralEvent(ri: number): GeneralEventRunner | null {
    if (!this.stage) return null;
    const idx = Math.max(0, Math.min(GENERAL_EVENTS.length - 1, ri));
    const runner = new GeneralEventRunner(this.stage.root, idx, {
      heroPos: () => this.hero.pos,
      hurtHero: (dmg, from) => this.hurtHero(dmg, from),
      bark: (at, text) => { (this.barks ??= new Barks(this.L)).say(at, text); },
      banner: (title, sub, dur, col) => this.banner.show(title, sub, dur, col),
      pop: (text, at, col, accent) => { popPix(text, at, { tier: 'highlight', color: col ?? '#ffe8a8', accent: accent ?? '#ff8832', h: 0.84, life: 1.0 }); },
      spawnFoe: (kind, x, z, elite = false) => {
        const ko = kindOr(kind);
        const f = spawnFoe(ko.kind, V3(x, 0, z), this.hero.pos.clone(), elite || ko.elite);
        f.st = 'move';
        this.foes.push(f);
        return f;
      },
      spawnApproachFoe: (kind, fromX, fromZ, toX, toZ, elite = false) => {
        const ko = kindOr(kind);
        const from = V3(fromX, 0, fromZ), to = V3(toX, 0, toZ);
        const f = spawnFoe(ko.kind, from, to, elite || ko.elite);
        f.st = 'enter';
        this.foes.push(f);
        const dist = Math.max(1.2, from.distanceTo(to));
        this.entering.push({ f, from, crest: from.clone(), land: to.clone(), to, wall: 0, t: 0, perched: true, landed: true, posePhase: null, poseU: 0, rush: true, rushDur: Math.max(0.75, Math.min(1.8, dist / 4.8)) });
        return f;
      },
      addSolid: (x, z, hx, hz) => this.solids.add({ kind: 'cover', shape: 'box', x, z, hx, hz, slam: true }),
      removeSolid: s => { s.on = false; },
      foes: () => this.foes,
      hitFoe: (f, dmg, from, col) => {
        this.hitFoe(f, dmg, from, { knock: 0.9, heavy: dmg >= 16, kind: 'ally' });
        fxSparks(f.a.chest(), col, 8, 4);
      },
      clamp: (p, r) => this.clamp(p, r),
      addOilJar: (x, z) => { this.props?.add('oil', x, z); },
      grantChaseMove: on => {
        if (!this.hero) return;
        if (on) {
          if (this.eventChaseBackup === null) this.eventChaseBackup = !!this.hero.moves.fr_chase;
          this.hero.moves.fr_chase = true;
        } else if (this.eventChaseBackup !== null) {
          this.hero.moves.fr_chase = this.eventChaseBackup;
          this.eventChaseBackup = null;
        }
      },
      onSolved: (meta, outcome) => { void this.finishGeneralEvent(meta, outcome); },
    });
    this.generalEvent = runner;
    warmLines(runner.meta.intro); warmLines(runner.meta.outro);
    return runner;
  }
  /** act-132: Launch the Three Kingdoms Famous General Trial (守 × 斗 × 猎 × 谋) */
  private async startGeneralEvent(arg: number | GeneralEventRunner) {
    const runner = typeof arg === 'number' ? this.mountGeneralEvent(arg) : arg;
    if (!runner || !this.stage || this.generalEvent !== runner) return;
    await this.cine(generalIntroShots(this.cineHost, runner.actor.home, runner.actor, runner.meta.eventTitle, runner.meta.id));
    if (this.generalEvent !== runner) return;
    await this.talk(runner.meta.intro);
    if (this.generalEvent !== runner) return;
    runner.begin();
  }
  private async finishGeneralEvent(meta: GeneralEventMeta, outcome: EventOutcome) {
    const runner = this.generalEvent; if (!runner) return;
    this.phase = 'pick';
    for (const a of this.arrows) a.kill(); this.arrows.length = 0;
    for (const f of this.foes) dropTeles(f);
    this.hitArcs.clear();
    runner.actor.play(new Action('salute', 1.0, 0.5));
    await this.talk(outcome.customOutro ?? meta.outro);
    if (this.generalEvent === runner) {
      fxSmoke(runner.actor.home.clone().setY(0.7), 0xd8d0c0, 12, { r: 0.7, spd: 1.2, up: 0.9, s: 0.4, life: 0.6 });
      runner.dispose();
      this.generalEvent = null;
    }
    for (let i = this.foes.length - 1; i >= 0; i--) if (this.foes[i].st === 'dead') this.foes.splice(i, 1);
    if (!outcome.won) {
      this.openDoors();
      return;
    }
    const p = profile();
    if (!p.genCleared) p.genCleared = {};
    p.genCleared[meta.id] = (p.genCleared[meta.id] ?? 0) + 1;
    const newlyUnlocked = unlockKeepsake(p, meta.keepsake);
    if (!newlyUnlocked && p.keepsakes) p.keepsakes[meta.keepsake] = (p.keepsakes[meta.keepsake] ?? 0) + 4;
    saveProfile();
    this.genBlessings.add(meta.id);
    if (outcome.bonusCoins && outcome.bonusCoins > 0) {
      this.coins += outcome.bonusCoins;
      this.feed.push('coins', n => msg`完美护民 +${n}`, outcome.bonusCoins);
    }
    const was = this.hero.hp;
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.28));
    this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
    this.addIntent();
    const ks = KEEPSAKES[meta.keepsake];
    if (newlyUnlocked) {
      this.banner.show(msg`获赠信物 · ${ks.name}`, msg`附得【${meta.blessingName}】：${meta.blessingDesc}`, 2.6, ks.col);
      this.feed.push('boon', () => msg`信物 · ${ks.name}`, 0, 'ks:' + meta.keepsake);
    } else {
      this.banner.show(msg`名将加护 · ${meta.blessingName}`, msg`${meta.blessingDesc} · ${ks.name}历练+4`, 2.4, ks.col);
    }
    this.feed.push('boon', () => msg`加护 · ${meta.blessingName}`, 0, 'gb:' + meta.id);
    await new Promise(r => after(0.9, () => r(null)));
    await this.boonPick(outcome.bonusCoins ? [0.05, 0.50, 0.45] : [0.15, 0.60, 0.25]);
    this.openDoors();
  }
  /** act-147: Four Generals encounters removed from gameplay */
  private tryGeneralEncounter(): boolean {
    this.forceGeneral = null;
    return false;
  }
  /** act-114 交锋名将（吕布 / 夏侯惇）收招结算：绝不强杀历史名将，弹反两次/削血 25%/满 22 秒即收招对话 + 馈赠 */
  private async finishDuelGeneral() {
    const dg = this.duelGen; if (!dg || dg.done) return;
    dg.done = true;
    const f = dg.f, ri = dg.region, g = GENERAL_REGIONS[ri];
    dropTeles(f); f.attacking = false; f.lunge = null; f.vel.set(0, 0, 0); f.inv = 99;
    for (const a of this.arrows) a.kill(); this.arrows.length = 0;
    this.hitArcs.clear();
    hitstop(0.14); shake(0.32 * TUNE.shake); cue('parry', 1); cue('bladeRing', 0.9);
    fxRing(f.pos.clone().setY(0.9), 0xffe4a0, 2.4, { life: 0.45 } as never);
    fxSparks(f.a.chest(), 0xffffff, 22, 6);
    this.phase = 'pick';
    await new Promise(r => after(0.55, () => r(null)));
    f.a.yaw = Math.atan2(this.hero.pos.x - f.pos.x, this.hero.pos.z - f.pos.z);
    f.a.play(new Action('salute', 1.0, 0.5));
    await this.talk(GEN_AFTER[ri]);
    // Departure smoke puff & dispose
    fxSmoke(f.pos.clone().setY(0.6), g.id === 'lubu' ? 0xd83a28 : 0x585c68, 12, { r: 0.7, spd: 1.2, up: 0.9, s: 0.4, life: 0.6 });
    cue('whoosh', 0.7);
    f.a.dispose();
    const fi = this.foes.indexOf(f); if (fi >= 0) this.foes.splice(fi, 1);
    this.duelGen = null;
    // Reward: heal 30% HP + full intent + boon pick
    const was = this.hero.hp;
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.3));
    this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
    this.addIntent();
    this.banner.show(g.name, '交锋已罢 · 得其所赠', 1.6, '#ffe2a0');
    await this.boonPick();
    this.openDoors();
  }
  /** act-154 / act-181: spawn Du Wu & his grey donkey beside the Act 1/2 rest-room campfire as a non-blocking interactive companion
   *  (no forced 0.85s modal hijack that can collide with stations/doors/pause or interrupt the run's camp flow) */
  private mountDuwuRoad(ri: 0 | 1) {
    if (!this.stage) return;
    const c = this.arena?.shape?.fixed?.stations ?? [0, 0];
    // Stand clearly to the left of the campfire & clear of 裹伤调息's mat and wooden sign
    const dp = V3(c[0] - 2.95, 0, c[1] - 3.05);
    const ap = V3(c[0] - 4.15, 0, c[1] - 3.25);
    this.clamp(dp, 0.55); this.clamp(ap, 0.65);
    const dwYaw = Math.atan2(c[0] - dp.x, c[1] - dp.z);
    const dw = new BattleActor(HIDEOUT_PEOPLE.duwu);
    dw.place(dp, dwYaw); dw.yaw = dwYaw; trimShadows(dw.root, 4);
    this.stage.root.add(dw.root);
    const dsh = contactShadow(); dsh.scale.setScalar(0.45); dsh.position.set(dp.x, 0.025, dp.z);
    this.stage.root.add(dsh);

    const dkYaw = Math.atan2(dp.x - ap.x, dp.z - ap.z);
    const dk = new BattleActor(HIDEOUT_DONKEY);
    dk.place(ap, dkYaw); dk.yaw = dkYaw; trimShadows(dk.root, 3);
    this.stage.root.add(dk.root);
    const ash = contactShadow(); ash.scale.set(0.95, 1, 0.55); ash.position.set(ap.x, 0.025, ap.z);
    this.stage.root.add(ash);

    const exclaim = new THREE.Group();
    exclaim.add(npcExclaim());
    exclaim.position.set(dp.x, 2.25, dp.z);
    this.stage.root.add(exclaim);

    this.roadActors.push(dw, dk);
    this.roadShadows.push(dsh, ash);

    const rKey = ri === 0 ? 'duwu_road_1' : 'duwu_road_2';
    const lines = ri === 0 ? DUWU_ROAD_1 : DUWU_ROAD_2;
    warmLines(lines, 4);
    const rd = { ri, rKey, actor: dw, pos: dp.clone(), talked: false, talking: false, exclaim };
    this.roadDuwu = rd;
    const h = this.hero;
    // act-188: rest rooms have zero enemies — auto-play Du Wu's roadside story cleanly once the room wipe settles (no manual click required!)
    const tryAutoTalk = (tries: number) => {
      after(tries === 0 ? 0.85 : 0.35, () => {
        if (this.hero !== h || this.roadDuwu !== rd || rd.talked || rd.talking) return;
        if (this.phase !== 'doors' || this.inCombat()) return;
        if (bladeBusy() || this.isUiModalOpen()) {
          if (tries < 14) tryAutoTalk(tries + 1);
          return;
        }
        void this.talkRoadDuwu();
      });
    };
    tryAutoTalk(0);
  }
  /** act-181 / act-255: De-narrated roadside campfire talk with Du Wu — live shot-reverse-shot framing + tactile 「接过胡饼」 swipe in Road 2 */
  private async talkRoadDuwu() {
    const rd = this.roadDuwu, h = this.hero;
    if (!rd || !h || rd.talked || rd.talking) return;
    if (this.phase !== 'doors' || this.isUiModalOpen() || this.inCombat() || bladeBusy()) return;
    rd.talking = true;
    this.musicHold = 'bgm_kiln';
    void audio.playMusic('bgm_kiln', 1.1);
    try {
      const lines = rd.ri === 0 ? DUWU_ROAD_1 : DUWU_ROAD_2;
      const dp = rd.pos;
      const hp = V3(dp.x + 1.85, 0, dp.z + 0.65);
      this.clamp(hp, 0.55);
      h.pos.copy(hp);
      h.a.place(hp, Math.atan2(dp.x - hp.x, dp.z - hp.z));
      rd.actor.yaw = Math.atan2(hp.x - dp.x, hp.z - dp.z);
      const mx = (dp.x + hp.x) * 0.5, mz = (dp.z + hp.z) * 0.5;
      this.cutCam([mx + 0.55, 2.28, mz + 3.95], [mx - 0.1, 0.96, mz], 35, { drift: [-0.14, -0.02, -0.16], fovDrift: -0.9 });
      let rt = 0;
      this.talkTick = (dt: number) => {
        rt += dt;
        rd.actor.update(dt);
        npcWarmPose(rd.actor, rt, 0.52);
      };
      await this.talk(lines, (_idx, l) => {
        if (l.action) {
          this.cutCam([mx + 0.25, 1.98, mz + 2.85], [mx, 0.92, mz], 32, { drift: [-0.10, -0.02, -0.14], fovDrift: -1.1 });
        } else if (l.who === 'jiangjin') {
          this.cutCam([hp.x - 1.25, 2.10, hp.z + 2.95], [hp.x - 0.1, 1.05, hp.z], 34, { drift: [0.10, -0.02, -0.14], fovDrift: -0.9 });
        } else {
          this.cutCam([dp.x + 1.45, 2.12, dp.z + 3.05], [dp.x, 1.02, dp.z], 34, { drift: [-0.12, -0.02, -0.15], fovDrift: -0.9 });
        }
      }, undefined, {
        onActionDone: () => {
          const mid = V3(mx, 0.88, mz);
          cue('reveal', 0.45);
          fxSmoke(mid, 0xf8eed8, 7, { r: 0.25, spd: 0.35, up: 0.8, s: 0.20, life: 0.85, alpha: 0.55 });
          fxGlow(mid, 0xffbe64, 1.5, 0.65, 2.6);
        },
      });
      this.talkTick = null;
      this.releaseCutCam();
      if (this.hero !== h || this.roadDuwu !== rd) return;
      rd.talked = true;
      if (rd.exclaim) rd.exclaim.visible = false;
      seeOnce(rd.rKey);
      saveProfile();
      const was = h.hp;
      h.hp = Math.min(h.maxHp, h.hp + Math.round(h.maxHp * 0.25));
      this.healFeed(was); this.hud.flask.heal({ hp: h.hp, maxHp: h.maxHp });
      cue('reveal', 0.65);
      if (rd.ri === 0) {
        this.coins += 25;
        this.feed.push('coins', n => msg`杜五的热汤 +${n}`, 25);
        this.banner.show('杜五的热汤', '恢复气血 · 另塞来 25 枚五铢钱', 2.2, '#ffd27a');
      } else {
        this.addIntent(1, true);
        this.banner.show('杜五的热胡饼', '恢复气血 · 杀气 +1', 2.2, '#ffd27a');
      }
    } finally {
      this.talkTick = null;
      this.releaseCutCam();
      rd.talking = false;
      this.musicHold = null;
      void audio.playMusic(this.musicName(), 1.6);
    }
  }
  /** North Route Acts 1–4 mandatory Three Kingdoms General main-story rest scenes (赵云 / 华佗 / 张辽 / 夏侯惇) */
  private mountNorthTrailClue(ri: 0 | 1 | 2 | 3) {
    if (!this.stage) return;
    const c = this.arena?.shape?.fixed?.stations ?? [0, 0];
    // Place in the open foreground courtyard well south of the 3 rest-station signposts so no sign ever obstructs the close-up two-shot!
    const cp = V3(c[0] - 2.2, 0, c[1] + 2.4);
    this.clamp(cp, 0.7);
    const meta = [
      { key: 'north_clue_1', lines: NORTH_CLUE_1, model: 'gen_zhaoyun',  prop: 'jar'    as const, bgm: 'bgm_fall',  title: '常山赵云 · 荒驿寻踪', sub: '赵云救下发烧孩童 · 杜五被押往毒雾药坞', col: '#ffd27a', heal: false, intent: 0 },
      { key: 'north_clue_2', lines: NORTH_CLUE_2, model: 'gen_huatuo',   prop: 'sleeve' as const, bgm: 'bgm_fall',  title: '神医华佗 · 青囊辟毒', sub: '气血回满 · 杀气 +1 · 丹炉高台就在前方', col: '#7ef2a6', heal: true,  intent: 1 },
      { key: 'north_gen_3',  lines: NORTH_GEN_3,  model: 'gen_zhangliao', prop: 'none'  as const, bgm: 'bgm_coldopen', title: '雁门张辽 · 引开外营', sub: '杀气 +1 · 虎贲点将台门户已开',         col: '#ffd27a', heal: false, intent: 1 },
      { key: 'north_gen_4',  lines: NORTH_GEN_4,  model: 'gen_xiahoudun', prop: 'none'  as const, bgm: 'bgm_coldopen', title: '独眼夏侯 · 守关断后', sub: '气血回满 · 杀气 +1 · 孤身登函谷玄台',   col: '#ff9c78', heal: true,  intent: 1 },
    ][ri];
    // Mount 3D trail prop beside the general for Acts 1 & 2 (broken 600-coin clay jar / torn toxic cotton sleeve)
    let propPos: THREE.Vector3 | null = null;
    if (meta.prop === 'jar' || meta.prop === 'sleeve') {
      const pp = V3(cp.x - 1.05, 0, cp.z + 0.35);
      this.clamp(pp, 0.5);
      propPos = pp.clone();
      const prop = meta.prop === 'jar' ? buildBrokenJarProp() : buildTornSleeveProp();
      prop.position.copy(pp);
      this.stage.root.add(prop);
      this.roadExtras.push(prop);
    }
    // Mount 3D Three Kingdoms General actor right in the open courtyard facing Liu Bai!
    const gDef = ROSTER.find(d => d.id === meta.model);
    let genActor: BattleActor | null = null;
    if (gDef) {
      genActor = new BattleActor(gDef);
      genActor.place(cp.clone(), 0.25);
      genActor.yaw = 0.25;
      trimShadows(genActor.root, 4);
      this.stage.root.add(genActor.root);
      this.roadActors.push(genActor);
      const gsh = contactShadow();
      gsh.scale.set(0.92, 1, 0.92);
      gsh.position.set(cp.x, 0.025, cp.z);
      this.stage.root.add(gsh);
      this.roadShadows.push(gsh);
    }
    warmLines(meta.lines, 6);
    const h = this.hero;
    let played = false;
    const tryPlay = (tries: number) => {
      after(tries === 0 ? 0.85 : 0.35, () => {
        if (played || this.hero !== h || this.phase !== 'doors' || this.inCombat()) return;
        if (bladeBusy() || this.isUiModalOpen()) { if (tries < 14) tryPlay(tries + 1); return; }
        played = true;
        void (async () => {
          this.musicHold = meta.bgm; void audio.playMusic(meta.bgm, 1.1);
          // Hide rest-station signposts during the Three Kingdoms General story two-shot so the biome architecture shines cleanly behind them!
          if (this.stations) this.stations.root.visible = false;
          try {
            // Position Liu Bai face-to-face with the Three Kingdoms general in a crisp open two-shot
            const hp = V3(cp.x + 1.95, 0, cp.z + 0.55);
            this.clamp(hp, 0.55);
            this.hero.pos.copy(hp);
            const yawH = Math.atan2(cp.x - hp.x, cp.z - hp.z);
            this.hero.a.place(hp, yawH);
            if (genActor) {
              const yawG = Math.atan2(hp.x - cp.x, hp.z - cp.z);
              genActor.yaw = yawG;
              genActor.place(cp.clone(), yawG);
            }
            const mx = (cp.x + hp.x) * 0.5, mz = (cp.z + hp.z) * 0.5;
            // act-255: De-narrated 3D opening establish shot (pans from broken clay jar / torn sleeve up to the Three Kingdoms general!)
            await this.cine([{
              dur: 1.45, ease: 'out',
              from: propPos
                ? safeCam([propPos.x - 0.55, 1.45, propPos.z + 2.35], [propPos.x, 0.42, propPos.z], 34)
                : safeCam([cp.x + 0.85, 1.85, cp.z + 3.95], [cp.x, 1.25, cp.z], 37),
              to: safeCam([mx + 0.65, 2.35, mz + 4.35], [mx - 0.15, 1.05, mz], 35),
              at: [[0, () => { cue('snowWind', 0.45); }]],
              tick: (_t, dt) => { h.a.update(dt); genActor?.update(dt); },
            }]);
            let ct = 0, grip = 0;
            this.talkTick = (dt: number) => {
              ct += dt;
              genActor?.update(dt);
              if (grip > 0.01) heroHandOnHiltPose(h.a, ct, grip);
            };
            this.cutCam([mx + 0.65, 2.35, mz + 4.35], [mx - 0.15, 1.05, mz], 35, { drift: [-0.14, -0.03, -0.18], fovDrift: -1.0 });
            await this.talk(meta.lines, (_idx, l) => {
              if (l.action) {
                this.cutCam([hp.x - 1.05, 2.02, hp.z + 2.75], [hp.x - 0.1, 1.04, hp.z], 32, { drift: [0.10, -0.02, -0.14], fovDrift: -1.1 });
              } else if (l.who === 'jiangjin') {
                this.cutCam([hp.x - 1.35, 2.15, hp.z + 3.15], [hp.x - 0.15, 1.08, hp.z], 34, { drift: [0.12, -0.02, -0.15], fovDrift: -0.9 });
              } else {
                this.cutCam([cp.x + 1.55, 2.18, cp.z + 3.25], [cp.x, 1.12, cp.z], 34, { drift: [-0.14, -0.02, -0.16], fovDrift: -0.9 });
              }
            }, undefined, {
              onActionProgress: (frac) => {
                grip = frac;
                if (frac > 0.05 && !h.scriptPose) h.scriptPose = () => heroHandOnHiltPose(h.a, ct, grip);
              },
              onActionDone: () => {
                grip = 1;
                h.scriptPose = () => heroHandOnHiltPose(h.a, ct, 1);
                cue('reveal', 0.72); cue('draw', 0.45);
                fxRing(hp.clone().setY(0.08), 0x8ef2a8, 2.1, { life: 0.75, width: 0.09, bright: 1.4 } as never);
                fxSparks(hp.clone().setY(1.0), 0x9cf8b6, 16, 3.4);
              },
            });
          } finally {
            h.scriptPose = null;
            this.talkTick = null;
            if (this.stations) this.stations.root.visible = true;
            this.releaseCutCam();
            this.musicHold = null;
          }
          void audio.playMusic(this.musicName(), 1.5);
          seeOnce(meta.key); saveProfile();
          if (meta.heal) {
            const was = this.hero.hp;
            this.hero.hp = this.hero.maxHp;
            this.healFeed(was);
            this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
          }
          if (meta.intent > 0) this.addIntent(meta.intent, true);
          this.banner.show(meta.title, meta.sub, 2.6, meta.col);
        })();
      });
    };
    tryPlay(0);
  }
  /** act-255: Full cinema-grade Act II "灶冷空车 · 斩链开北道" —
   *  3-shot silent film establishing empty hearth & stained cart → live 「俯身验车」 swipe →
   *  stride to chained West-North stone pass → live 「斩断铁链」 swipe → bespoke 3D chain-shatter climax + closing vow! */
  private async playDuwuMissingEvent(force = false) {
    const p = profile();
    if (!force && (p.seen['north_unlocked'] || isDuwuDead(p))) return;
    if (this.phase !== 'yard' || !this.hero) return;
    const h = this.hero;
    this.noTalk = true;
    const prevHud = this.hud.on;
    this.hud.on = false;
    if (this.northExitSign) this.northExitSign.visible = false;
    // Remove Du Wu from the yard IMMEDIATELY so the hearth & donkey cart are genuinely empty during "灶冷空车"!
    const dwPreIdx = this.npcs.findIndex(n => n.id === 'duwu');
    if (dwPreIdx >= 0) {
      const dw = this.npcs[dwPreIdx];
      dw.a.dispose(); dw.sh.parent?.remove(dw.sh);
      this.npcs.splice(dwPreIdx, 1);
    }
    this.musicHold = 'bgm_fall'; void audio.playMusic('bgm_fall', 1.0);
    warmLines(DUWU_MISSING, 6);

    const hOrig = h.pos.clone();
    const sa = this.npcs.find(n => n.id === 'sunao') ?? null;
    const saOrig = sa ? { x: sa.x, z: sa.z, yaw: sa.yaw } : null;
    const clueAt: [number, number] = [10.65, 6.65];
    const heroFrom: [number, number] = [8.15, 6.85];
    const heroTo: [number, number] = [10.15, 7.22];
    const faceCartYaw = Math.atan2(clueAt[0] - heroTo[0], clueAt[1] - heroTo[1]);
    if (sa) {
      sa.x = 8.35; sa.z = 7.65; sa.yaw = Math.atan2(heroTo[0] - sa.x, heroTo[1] - sa.z);
      sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z);
    }

    // Mount 3D charcoal arrow & spilled dark herb-dreg stain flush onto Du Wu's cart at (11.6, 0, 6.0)
    let cartClue: THREE.Group | null = null;
    if (this.stage) {
      cartClue = buildCartClueProp();
      cartClue.position.set(11.6, 0, 6.0);
      this.stage.root.add(cartClue);
    }

    let skipped = false;
    try {
      // 1) Opening 3-shot silent cinema (cold hearth -> empty donkey cart & charcoal arrow -> Liu Bai walking up to cart)
      await this.cine(duwuMissingOpenShots(this.cineHost, sa, heroFrom, heroTo, [6.4, 5.4], clueAt));
      if (this.hero !== h) return;

      // 2) Part A at the cart: Sun Ao speaks -> player swipes DOWN 「俯身验车」 -> Liu Bai rises & turns west-north -> Sun Ao warns of North Road
      h.pos.set(heroTo[0], 0, heroTo[1]);
      h.a.place(h.pos, faceCartYaw);
      let cartT = 0, kneelWant = 0, kneelBlend = 0, clueSparked = false;
      h.scriptPose = () => {
        if (kneelBlend > 0.01) heroKneelBesidePose(h.a, cartT, kneelBlend);
      };
      this.talkTick = (dt: number) => {
        cartT += dt;
        kneelBlend += (kneelWant - kneelBlend) * Math.min(1, dt * 7.0);
        if (sa) sa.a.update(dt);
      };
      this.cutCam([8.1, 2.25, 9.65], [9.65, 0.96, 7.25], 35, { drift: [0.16, -0.03, -0.20], fovDrift: -1.0 });
      await this.talk(DUWU_MISSING_CART, (idx, l) => {
        if (l.action) {
          // Clean SE->NW 3/4 side-profile close-up: unobstructed view of BOTH Liu Bai crouching (left) AND the charcoal arrow & dark herb stain on the cart sideboard (right)!
          this.cutCam([12.15, 1.78, 8.55], [10.35, 0.85, 6.86], 34, { drift: [-0.14, -0.03, -0.14], fovDrift: -1.1 });
        } else if (idx === 0) {
          // Reverse shot on worried Sun Ao with lonely donkey behind
          this.cutCam([10.55, 2.15, 9.15], [8.55, 1.05, 7.65], 34, { drift: [-0.14, -0.02, -0.16], fovDrift: -0.9 });
        } else if (l.who === 'jiangjin') {
          // Rise & glance westward toward the chained North Pass
          kneelWant = 0;
          h.a.yaw = -Math.PI * 0.42;
          this.cutCam([8.45, 2.05, 8.65], [10.15, 1.08, 7.20], 33, { drift: [-0.15, -0.02, -0.14], fovDrift: -1.0 });
        } else {
          // Intense reverse close-up on Sun Ao
          this.cutCam([10.45, 2.12, 8.95], [8.45, 1.08, 7.62], 33, { drift: [-0.12, -0.02, -0.16], fovDrift: -1.1 });
        }
      }, undefined, {
        onActionProgress: (frac) => {
          kneelWant = frac;
          if (!clueSparked && frac >= 0.55) {
            clueSparked = true;
            fxSmoke(V3(clueAt[0], 0.92, clueAt[1] + 0.08), 0x4c5442, 6, { r: 0.28, spd: 0.45, up: 0.55, s: 0.22, life: 0.72, alpha: 0.55 });
            fxRing(V3(clueAt[0], 0.94, clueAt[1] + 0.08), 0xe6dcc8, 1.35, { life: 0.72, width: 0.07, bright: 1.3 } as never);
          } else if (frac < 0.15) {
            clueSparked = false;
          }
        },
        onActionDone: () => {
          kneelWant = 1;
          cue('snowWind', 0.55);
          fxRing(V3(clueAt[0], 0.94, clueAt[1] + 0.08), 0xffe4a8, 1.65, { life: 0.85, width: 0.08, bright: 1.45 } as never);
        },
      });
      h.scriptPose = null;
      this.talkTick = null;
      skipped = this.dialogue.wasSkipped;

      // 3) Hard cut to the sealed West-North stone pass -> Liu Bai strides up to the heavy crossed iron chains!
      const ne = HIDEOUT.northExit, nz = (ne.z0 + ne.z1) * 0.5;
      if (this.northExitSign) this.northExitSign.visible = false;
      if (!skipped && this.hero === h) {
        await this.cine(duwuMissingGateApproachShots(this.cineHost, ne.x, nz));
      }
      if (!skipped && this.hero === h) {
        // 4) Interactive Detroit Climax: slide RIGHT 「斩断铁链」 with live blade-draw coil!
        this.hud.on = false;
        h.pos.set(ne.x + 1.75, 0, nz + 0.08);
        h.a.place(h.pos, -Math.PI * 0.5);
        let cutT = 0, cutCoil = 0.18, hiltSparked = false;
        h.scriptPose = () => heroHandOnHiltPose(h.a, cutT, cutCoil);
        this.talkTick = (dt: number) => { cutT += dt; };
        // Low heroic OTS angle along the clear stone pass lane (zero foreground training-block occlusion!) framing BOTH Liu Bai (right) & chained stone pass (left)
        this.cutCam([ne.x + 4.05, 2.08, nz + 1.65], [ne.x + 0.15, 1.05, nz - 0.10], 37, { drift: [-0.16, -0.02, -0.14], fovDrift: -1.1 });
        await this.talk(DUWU_MISSING_GATE_CUT, undefined, undefined, {
          onActionProgress: (frac) => {
            cutCoil = 0.18 + frac * 0.82;
            if (!hiltSparked && frac >= 0.45) {
              hiltSparked = true;
              cue('parry', 0.42);
              fxSparks(h.pos.clone().setY(0.92), 0xffe8a0, 10, 3.0);
              fxRing(h.pos.clone().setY(0.06), 0xffe4a0, 1.9, { life: 0.48, width: 0.08, bright: 1.45 } as never);
            } else if (frac < 0.15) {
              hiltSparked = false;
            }
          },
        });
        h.scriptPose = null;
        this.talkTick = null;
        skipped = this.dialogue.wasSkipped;
      }

      if (!skipped && this.hero === h) {
        // 5) Bespoke 3D Iai Chain-Shatter Climax: explosive draw-slash + hitstop + flying iron links + live gate unseal!
        await this.playChainCutClimax(ne.x, nz);
        // 6) Closing vow as Liu Bai slowly sheathes her blade facing the freshly opened Mount Song north pass
        if (this.hero === h) {
          this.hud.on = false;
          h.a.play(new Action('noto', 0.68, 0.48));
          after(0.28, () => cue('sheathe', 0.78));
          this.cutCam([ne.x + 3.85, 2.08, nz + 1.65], [ne.x + 0.35, 1.06, nz], 35, { drift: [-0.14, -0.02, -0.12], fovDrift: -0.8 });
          await this.talk(DUWU_MISSING_GATE_VOW);
        }
      } else {
        // Skipped cleanly: still unseal gate & place Liu Bai facing north pass
        h.pos.set(ne.x + 1.45, 0, nz + 0.12);
        h.a.place(h.pos, -Math.PI * 0.5);
        seeOnce('duwu_missing'); seeOnce('north_unlocked'); saveProfile();
        this.refreshHideoutProps();
      }
    } finally {
      if (cartClue) cartClue.parent?.remove(cartClue);
      h.scriptPose = null;
      this.talkTick = null;
      seeOnce('duwu_missing'); seeOnce('north_unlocked'); saveProfile();
      this.releaseCutCam();
      if (!this.northGateMesh) { h.pos.copy(hOrig); h.a.place(hOrig, 0); }
      if (sa && saOrig) {
        sa.x = saOrig.x; sa.z = saOrig.z; sa.yaw = saOrig.yaw;
        sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z);
      }
      const dwIdx = this.npcs.findIndex(n => n.id === 'duwu');
      if (dwIdx >= 0) {
        const dw = this.npcs[dwIdx];
        dw.a.dispose(); dw.sh.parent?.remove(dw.sh);
        this.npcs.splice(dwIdx, 1);
      }
      this.refreshHideoutProps();
      if (this.northExitSign) this.northExitSign.visible = true;
      this.hud.on = prevHud;
      this.musicHold = null; void audio.playMusic('bgm_yard', 1.6);
      this.noTalk = false;
    }
    cue('reveal', 0.9);
    this.banner.show('北出官道 · 已解封', '走西翼石道追查杜五下落与百辟刀黑幕', 3.2, '#ffe280');
  }
  /** act-255: Bespoke UI-free 3D iai draw-slash shattering the West-North Gate's iron chains & crimson seal barricade */
  private playChainCutClimax(gateX: number, gateZ: number): Promise<void> {
    const h = this.hero;
    if (!h) return Promise.resolve();
    return new Promise<void>(resolve => {
      const prevPhase = this.phase;
      this.phase = 'talk';
      this.hud.on = false;
      const startPos = h.pos.clone().setY(0);
      const endPos = V3(gateX + 1.22, 0, gateZ + 0.08);
      h.scriptPose = null;
      const m = motionOf(h.a); m.run = 0; m.charge = 0;
      h.a.yaw = -Math.PI * 0.5;
      // Dynamic low side-angle along the open pass lane framing the lunge & iron chains exploding apart
      this.cutCam([gateX + 3.85, 2.02, gateZ + 1.85], [gateX + 0.15, 1.05, gateZ], 37, { drift: [-0.24, -0.02, -0.14], fovDrift: -1.3 });
      h.a.play(new Action('rel', 0.72, 0.24));
      cue('draw', 0.95); cue('swishHeavy', 0.82);
      fxAfterimage(startPos.clone(), 1.85, 0xd4e6ff, { life: 0.28, glow: 0.42 });
      fxSmoke(startPos.clone().setY(0.10), 0xe8eef8, 6, { r: 0.42, spd: 1.1, up: 0.4, s: 0.32, life: 0.52, alpha: 0.6 });

      const shards: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; rot: THREE.Vector3 }> = [];
      const IMPACT_T = 0.16;
      const TOTAL_T = 1.28;
      let t = 0, impacted = false, pulled = false, finished = false;

      const finish = () => {
        if (finished) return;
        finished = true;
        this.talkTick = null;
        this.phase = prevPhase;
        for (const s of shards) {
          s.mesh.parent?.remove(s.mesh);
          s.mesh.geometry.dispose();
          (s.mesh.material as THREE.Material).dispose();
        }
        shards.length = 0;
        resolve();
      };

      this.talkTick = (dt: number) => {
        t += dt;
        const lungeU = Math.min(1, t / IMPACT_T);
        const lungeEase = 1 - Math.pow(1 - lungeU, 3);
        h.pos.lerpVectors(startPos, endPos, lungeEase);
        h.a.home.copy(h.pos); h.a.root.position.copy(h.pos); h.a.yaw = -Math.PI * 0.5;
        if (!impacted && t >= IMPACT_T) {
          impacted = true;
          this.flashScreen(0.26, 0xfff4d0);
          hitstop(0.11); shake(0.36 * TUNE.shake); this.splitScreen(0.58);
          cue('cutHeavy', 1.0); cue('bladeRing', 0.95); cue('parry', 0.88);
          const hitAt = V3(gateX + 0.05, 1.02, gateZ);
          fxSparks(hitAt, 0xffe49c, 36, 6.2);
          fxRing(hitAt.clone().setY(0.95), 0xffe49c, 2.8, { life: 0.55, width: 0.10, bright: 1.6 } as never);
          fxRing(V3(gateX + 0.3, 0.08, gateZ), 0xfff0c0, 3.2, { life: 0.65, width: 0.09, bright: 1.4 } as never);
          // Spawn 12 physical flying iron chain links & crimson-sealed barricade wood chunks!
          if (this.stage) {
            for (let i = 0; i < 12; i++) {
              const kind: 'iron' | 'wood' | 'seal' = i < 7 ? 'iron' : i < 10 ? 'wood' : 'seal';
              const mesh = buildChainShardMesh(kind);
              mesh.position.set(gateX + (Math.random() - 0.5) * 0.25, 0.72 + Math.random() * 0.62, gateZ + (Math.random() - 0.5) * 1.45);
              this.stage.root.add(mesh);
              shards.push({
                mesh,
                vel: V3(-2.6 - Math.random() * 3.4, 2.1 + Math.random() * 2.8, (Math.random() - 0.5) * 4.4),
                rot: V3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
              });
            }
          }
          // Swap sealed iron barricade to open pass with dangling severed chain stubs & lit golden wayfinder lanterns!
          seeOnce('duwu_missing'); seeOnce('north_unlocked'); saveProfile();
          this.refreshHideoutProps(true);
          if (this.northExitSign) this.northExitSign.visible = false;
        }
        if (impacted && !pulled && t >= IMPACT_T + 0.24) {
          pulled = true;
          cue('snowWind', 0.72);
          // Heroic wide silhouette framing Liu Bai standing before the freshly unsealed Mount Song northern pass (clear of SW training block!)
          this.cutCam([gateX + 4.55, 2.28, gateZ + 1.75], [gateX - 0.65, 1.08, gateZ - 0.05], 38, { drift: [-0.22, 0.03, -0.14], fovDrift: -1.0 });
        }
        for (const s of shards) {
          s.vel.y -= 13.5 * dt;
          s.mesh.position.addScaledVector(s.vel, dt);
          if (s.mesh.position.y < 0.05) {
            s.mesh.position.y = 0.05;
            s.vel.y = Math.abs(s.vel.y) * 0.34;
            s.vel.x *= 0.62; s.vel.z *= 0.62;
          }
          s.mesh.rotation.x += s.rot.x * dt;
          s.mesh.rotation.y += s.rot.y * dt;
          s.mesh.rotation.z += s.rot.z * dt;
        }
        if (t >= TOTAL_T) finish();
      };
    });
  }
  /** act-114 据点归来统一事件队列（断碑划名优先 -> 北道解封「灶冷空车」 -> 杜五遗灶移交 -> 战败安慰对白） */
  private async hideoutArrive(cut: number, down: number) {
    if (this.phase !== 'yard' || this.inCombat() || this.isUiModalOpen() || this.donningHat || this.departAnim || bladeBusy() || this.prologue) return;
    const st = this.stele, h = this.hero, prof = profile();
    if (cut < down && st && h) {
      this.pendingDeathTalk = false;
      this.noTalk = true;
      for (let i = cut; i < down; i++) seeOnce(STRIKE_FLAG[i]);
      saveProfile();
      await this.cine(steleStrikeShots(this.cineHost, HIDEOUT.stele, () => {
        for (let i = cut; i < down; i++) st.strike(i);
      }), () => {
        for (let i = cut; i < down; i++) st.strike(i);
      });
      this.noTalk = false;
      if (this.hero === h && this.phase === 'yard' && !this.inCombat()) {
        await this.talk([{ who: 'jiangjin', text: STELE_TALK.strike[down - 1] ?? STELE_TALK.strike[0] }]);
      }
      if (!isDuwuDead(prof) || prof.seen['duwu_memorial_intro']) {
        if (isNorthReady(prof) && !prof.seen['north_unlocked'] && !isDuwuDead(prof)) {
          await this.playDuwuMissingEvent();
        }
        return;
      }
    }
    // Act II Inciting Event: once South progress & Du Wu bond are ready, trigger "Empty Donkey Cart" & unseal West-North Gate!
    if (isNorthReady(prof) && !prof.seen['north_unlocked'] && !isDuwuDead(prof) && this.hero === h && this.phase === 'yard' && !this.inCombat()) {
      this.pendingDeathTalk = false;
      await this.playDuwuMissingEvent();
      return;
    }
    // act-154 / act-255: First kiln return after Du Wu dies — silent 3D memorial hearth dolly -> Sun Ao gently hands over his SE ration hearth (zero narration!)
    if (isDuwuDead(prof) && !prof.seen['duwu_memorial_intro'] && this.hero === h && this.phase === 'yard' && !this.inCombat()) {
      this.pendingDeathTalk = false;
      seeOnce('duwu_memorial_intro'); saveProfile();
      this.noTalk = true;
      this.musicHold = 'bgm_afterkill';
      void audio.playMusic('bgm_afterkill', 1.0);
      const dwP = HIDEOUT.people.duwu;
      const sa = this.npcs.find(n => n.id === 'sunao') ?? null;
      const saOrig = sa ? { x: sa.x, z: sa.z, yaw: sa.yaw } : null;
      if (sa) {
        sa.x = 7.05; sa.z = 6.95; sa.yaw = Math.atan2(dwP.x - sa.x, dwP.z - sa.z);
        sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z);
      }
      await this.cine(duwuMemorialOpenShots(this.cineHost, [dwP.x, dwP.z], sa));
      if (this.hero === h && this.phase === 'yard' && !this.inCombat()) {
        this.cutCam([5.3, 2.55, 9.85], [7.45, 0.88, 7.25], 34, { drift: [0.16, -0.03, -0.18], fovDrift: -0.9 });
        await this.talk(DUWU_MEMORIAL_INTRO, (_idx, l) => {
          if (l.who === 'jiangjin') {
            this.cutCam([h.pos.x + 2.2, 2.15, h.pos.z + 2.6], [h.pos.x, 1.05, h.pos.z], 34, { drift: [-0.14, -0.02, -0.16], fovDrift: -0.9 });
          } else {
            this.cutCam([5.35, 2.35, 9.35], [7.25, 0.92, 7.15], 33, { drift: [0.14, -0.03, -0.16], fovDrift: -1.0 });
          }
        });
      }
      this.releaseCutCam();
      if (sa && saOrig) {
        sa.x = saOrig.x; sa.z = saOrig.z; sa.yaw = saOrig.yaw;
        sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z);
      }
      this.musicHold = null;
      this.music();
      this.noTalk = false;
      return;
    }
    if (this.pendingDeathTalk && this.hero === h && this.phase === 'yard' && !this.inCombat()) {
      this.pendingDeathTalk = false;
      const prog = hideoutProgress(prof, this.dbgAllWeapons);
      if (isDuwuDead(prof)) {
        const speakers = prog.forgeBuilt ? (['sunao', 'fengtiebi'] as const) : (['sunao'] as const);
        const who = speakers[Math.floor(Math.random() * speakers.length)];
        if (this.phase === 'yard') {
          if (who === 'sunao' && DEATH_SUNAO_AFTER_DUWU.length && Math.random() < 0.65) {
            await this.talk([{ who: 'sunao', text: DEATH_SUNAO_AFTER_DUWU[Math.floor(Math.random() * DEATH_SUNAO_AFTER_DUWU.length)] }]);
          } else {
            await this.talk(deathLine(who));
          }
        }
      } else {
        const speakers = prog.forgeBuilt ? (['duwu', 'sunao', 'fengtiebi'] as const) : (['duwu', 'sunao'] as const);
        const who = speakers[Math.floor(Math.random() * speakers.length)];
        if (this.phase === 'yard') await this.talk(deathLine(who));
      }
    }
  }
  private async debugSteleCut(n: number) {
    if (this.phase !== 'yard') await this.enterYard();
    const st = this.stele; if (!st) return;
    this.noTalk = true;
    await this.cine(steleStrikeShots(this.cineHost, HIDEOUT.stele, () => st.strike(n)), () => st.strike(n));
    this.noTalk = false;
    await this.talk([{ who: 'jiangjin', text: STELE_TALK.strike[n] ?? STELE_TALK.strike[0] }]);
  }
  private *openYard() {
    this.duwuBondedThisVisit = false;
    this.phase = 'yard'; this.wave = 0;
    // act-20: the hideout's 试剑坪 — four slabs call sparring partners, three dummies; no costume rack (her look is in 设置)
    const pk: Array<[EKind, string]> = [['hj_blade', '刀手'], ['hj_brute', '力士'], ['hj_archer', '弓手'], ['hj_boss', '渠帅']];
    const ring = HIDEOUT.dummies.reduce((a, d) => [a[0] + d[0] / HIDEOUT.dummies.length, a[1] + d[1] / HIDEOUT.dummies.length], [0, 0]);
    this.yard = new Yard(this.stage!.root, [], this.wearing, [0, 0], { pads: HIDEOUT.slabs.map(([x, z], i) => ({ x, z, kind: pk[i % pk.length][0], name: pk[i % pk.length][1] })), spawn: () => V3(ring[0] + (Math.random() - 0.5) * 2, 0, ring[1] - 1.2) });
    for (const [x, z] of HIDEOUT.dummies) { yield; const p = V3(x, 0, z), f = spawnFoe('dummy', p, V3(x, 0, z + 4)); f.st = 'move'; this.foes.push(f); }
    // act-135: progressive hideout companions & wings — runs=0 shows only 杜五 & 孙媪; 冯铁臂/卢昭/韩越 & new zones arrive via 落成工碑!
    const prog = hideoutProgress(profile(), this.dbgAllWeapons);
    yield* this.placeNpcs(prog.visibleNpcs.map(id => ({ id, ...HIDEOUT.people[id] })));
    // act-132 / act-135: only grant daily garden seeds once 竹溪药圃 has been constructed
    if (prog.gardenBuilt) {
      const { dailyGift } = ensureGarden(profile());
      if (dailyGift.length) { saveProfile(); this.feed.push('boon', () => '孙媪每日赠种 · 东桥药圃可栽', 0, 'gd:daily'); }
    }
    this.refreshHideoutProps();
    // the stele of names: a cut down each name she has killed; unified hideout arrival queue handles fresh cuts & defeat talks cleanly
    { const p = profile(), down = bossesDown(p.seen), cut = struckOnStele(p.seen);
      this.stele = new Stele(cut); this.stele.g.position.set(HIDEOUT.stele.x, 0, HIDEOUT.stele.z); this.stele.g.rotation.y = HIDEOUT.stele.yaw; this.stage!.root.add(this.stele.g);
      const needNorthUnlock = isNorthReady(p) && !p.seen['north_unlocked'] && !isDuwuDead(p);
      if (cut < down || needNorthUnlock || this.pendingDeathTalk || (isDuwuDead(p) && !p.seen['duwu_memorial_intro'])) after(0.85, () => { void this.hideoutArrive(cut, down); }); }
    // act-37: the rack of thirty blades — one hangs for each taken back (a boss each; ending C hangs them all)
    { const p = profile(); this.stage!.root.add(rackBlades(p.seen['ending_c'] ? 30 : bossesDown(p.seen))); }
    // Seamless outdoor mountain-road departure signpost beside South Gate exit & real-time trail atmosphere controller
    const gx = (HIDEOUT.exit.x0 + HIDEOUT.exit.x1) / 2;
    this.exitSign = makeSign('嵩南古道', { w: 1.5, h: 0.6, post: 0.95 }); this.exitSign.position.set(2.9, 0, 12.1); this.stage!.root.add(this.exitSign);
    this.trailAtmo = new HideoutTrailAtmosphere(this.stage!.def.mood, this.yardAtmo.weather === 'rain' ? 'rain' : 'none');
    this.trailGustT = 1.2;
    const ex = { ...exitInfo(this.layout!, 'back'), id: 'left' as const, dir: [0, 1] as [number, number], lane: { x0: HIDEOUT.exit.x0, x1: HIDEOUT.exit.x1, z0: PLAY.z1 - 0.8, z1: PLAY.z1 + 3.0 }, walk: [[gx, 11.4], [gx, 15.8], [-20.0, 15.8]] as Array<[number, number]> };
    this.doors = [{ ex, g: new THREE.Group(), lift: 1 }];
    this.banner.show('断碑古窑', '', 1.6);
    this.log.push('yard');
    this.queueAhead(true);
  }
  /** act-114 helper: spawn a single wave entry cleanly (used by spawnWave and deferred boss-wave escort spawns) */
  private spawnEntry(k: string, i: number, deferredBoss = false): Foe | null {
    if (this.phase !== 'fight' || this.bossDefeated) return null;
    const hp = this.hero.pos;
    let p = V3();
    const gd = this.grid;
    const ko = kindOr(k), bs = !!EDEFS[ko.kind].boss;
    // act-218 / brokenBridge fix: split Wave 0 across BOTH banks (vanguard melee on hero's bank so combat starts right away;
    // elite/ranged guard the North Bank across the broken bridge), and spawn Wave 1+ on whichever bank the hero currently stands on!
    let sz = this.stageZ.length ? this.stageZ[this.stageOf[this.wave] ?? 0] : -1;
    if (gd?.sp.fixed?.brokenBridge && this.pieces && sz >= 0) {
      const heroZone = this.pieces.zoneAt(hp.x, hp.z);
      const northZ = this.pieces.zoneAt(0, (PLAY.z0 + PLAY.z1) * 0.5 - 3.5);
      if (this.wave >= 1 && heroZone >= 0) {
        sz = heroZone;
      } else if (northZ >= 0 && heroZone >= 0 && northZ !== heroZone) {
        const ranged = isRangedFoe({ kind: ko.kind, role: EDEFS[ko.kind].role });
        const wave = this.plan?.waves?.[this.wave] ?? [];
        const meleeIdx = wave.slice(0, i).filter(x => { const kx = kindOr(x); return !kx.elite && !isRangedFoe({ kind: kx.kind, role: EDEFS[kx.kind].role }); }).length;
        const putNearBank = !bs && !ko.elite && !ranged && (meleeIdx === 0 || ko.kind === 'hj_mob');
        sz = putNearBank ? heroZone : northZ;
      }
    }
    const shipP1Box = (this.flagshipSetpiece && !this.flagshipSetpiece.shifted && this.arena?.shape)
      ? (() => { const L = flagshipLayout(this.arena!.shape!.box); return { x0: L.mainX0, x1: L.mainX1, z0: L.bowZ0, z1: L.sternZ1 }; })()
      : null;
    const zb = sz >= 0 ? this.pieces?.zoneBox(sz) : shipP1Box;
    const preferHigh = !!gd?.sp.platforms?.length && !bs && isRangedFoe({ kind: ko.kind, role: EDEFS[ko.kind].role }) && Math.random() < 0.78;
    let placedHigh = false;
    if (preferHigh && gd?.sp.platforms) {
      for (let t = 0; t < 24; t++) {
        const pl = gd.sp.platforms[(i + t) % gd.sp.platforms.length];
        if (pl.x1 - pl.x0 < 1.5 || pl.z1 - pl.z0 < 1.5) continue;
        const plY = pl.h ?? PLAT_H;
        const cand = V3(R(pl.x0 + 0.65, pl.x1 - 0.65), plY, R(pl.z0 + 0.65, pl.z1 - 0.65));
        const d = Math.hypot(cand.x - hp.x, cand.z - hp.z);
        if (d > 3.8 && gd.clear(cand.x, cand.z, 0.55) && (sz < 0 || this.pieces!.zoneAt(cand.x, cand.z) === sz)
          && this.foes.every(f => Math.hypot(f.pos.x - cand.x, f.pos.z - cand.z) > 1.35)
          && this.solids.free(cand.x, cand.z, 0.55, 0.25, plY)) {
          p.copy(cand);
          placedHigh = true;
          break;
        }
      }
    }
    if (!placedHigh) {
      for (let t = 0; t < 40; t++) {
        p = zb ? V3(R(zb.x0 + 0.8, zb.x1 - 0.8), 0, R(zb.z0 + 0.8, zb.z1 - 0.8)) : V3(R(PLAY.x0 + 1.5, PLAY.x1 - 1.5), 0, R(PLAY.z0 + 1.5, PLAY.z1 - 2.5));
        if (ko.kind === 'xp_diver' && this.pools.length) { const pl = this.pools[Math.floor(Math.random() * this.pools.length)]; p = V3(R(pl.x0 + 0.6, pl.x1 - 0.6), 0, R(pl.z0 + 0.6, pl.z1 - 0.6)); }
        if (bs) { const bm = gd?.sp.fixed?.boss; p = bm ? V3(bm[0], 0, bm[1]) : V3(0, 0, SZ(-4.6)); }
        const d = p.distanceTo(hp), onFloor = !gd || (gd.clear(p.x, p.z, 0.7) && !gd.sp.bridges.some(b => p.x > b.x0 - 1 && p.x < b.x1 + 1 && p.z > b.z0 - 1 && p.z < b.z1 + 1));
        if ((sz < 0 ? d > 5 && d < 12 : t > 25 ? d > 3 : d > 5 && d < 12) && onFloor && (sz < 0 || this.pieces!.zoneAt(p.x, p.z) === sz) && this.foes.every(f => f.pos.distanceTo(p) > 1.4) && this.solids.free(p.x, p.z, 0.6, 0.3, gd ? gd.groundAt(p.x, p.z) : 0) && (!gd || t > 30 || gd.steps(p.x, p.z, hp.x, hp.z) >= 0)) break;
      }
      if (sz >= 0 && this.pieces && this.pieces.zoneAt(p.x, p.z) !== sz) {
        const [x, z] = this.pieces.spawnInZone(sz, p.x, p.z); p.set(x, 0, z);
      } else if (gd && gd.at(p.x, p.z) !== FLOOR) { const q = gd.nearestFloor(p.x, p.z); p.set(q[0], 0, q[1]); }
    }
    if (gd) p.y = gd.groundAt(p.x, p.z);
    const way = bs || ko.kind === 'xp_diver' ? null : this.entryFromGuaranteed(p, hp, i, zb ?? null, sz);
    const f = spawnFoe(ko.kind, way ? way.from : p, hp.clone(), ko.elite); this.foes.push(f);
    // Prologue Cui Xuan (prologue === 4): fair 1v1 beginner-tuned sparring stats (380 HP, 64 poise, no minion summons) instead of raw Region-5 1260 HP boss!
    if (this.prologue === 4 && ko.kind === 'cx_boss') {
      f.mem.prologueBoss = true;
      f.mem.noHide = true;
      f.maxHp = 380;
      f.hp = 380;
      f.d = { ...f.d, poise: 64 };
      f.poise = 64;
    }
    // act-125: Bosses NEVER pop out of thin air mid-room — they descend with a ground-warning vortex & heavy landing shockwave!
    if (bs && this.prologue !== 4) {
      f.pos.set(p.x, p.y + 11.5, p.z); f.a.root.position.copy(f.pos); f.a.root.visible = false;
      f.st = 'enter'; f.t = 0; f.dur = 1.2; f.inv = 1.4; f.cd = 1.4;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 2.2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a2c, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.position.set(p.x, p.y + 0.08, p.z); ring.renderOrder = 4; this.stage?.root.add(ring);
      this.bossDrops.push({ f, at: p.clone(), t: 0, ring, deferred: deferredBoss, onLand: null });
      this.bossLookT = Math.max(this.bossLookT, 3.0);
      cue('whoosh', 0.85);
      return f;
    }
    if (way) this.entering.push({ f, from: way.from, crest: way.crest, land: way.land, to: way.to, wall: way.wall, t: 0, perched: false, landed: false, posePhase: null, poseU: 0 });
    else if (!(bs && this.prologue === 4 && deferredBoss)) {
      fxSmoke(p.clone().add(V3(0, 0.3, 0)), 0x6a6a74, bs ? 14 : 8, { r: 0.7, spd: 1.2, up: 0.6, s: 0.4, life: 0.7 });
      fxRing(p.clone().setY(0.05), bs && ko.kind === 'cx_boss' ? 0xe0e8f4 : 0xff7a4a, 1.2, { life: 0.4 } as never);
    }
    if (bs && !(this.prologue === 4 && deferredBoss)) this.bossEnterSound(ko.kind);
    else if (!bs) cue(way ? 'foeCry' : 'summon', way ? 0.25 : 0.4);
    if (bs && !deferredBoss && EDEFS[ko.kind].intro) { this.bossLookT = 3.2; this.bossEnterPose(f); shake(0.24 * TUNE.shake); this.banner.show(EDEFS[ko.kind].name, EDEFS[ko.kind].tag ?? '', 2.2, '#ff8a6a'); after(0.9, () => { if (f.st !== 'dead') this.barks?.say(() => f.a.head(), EDEFS[ko.kind].intro!); }); }
    else if (bs && !deferredBoss) { this.bossEnterPose(f); shake(0.24 * TUNE.shake); this.banner.show(EDEFS[ko.kind].name, EDEFS[ko.kind].tag ?? '', 1.6, '#ff8a6a'); }
    return f;
  }
  /** Per-boss signature entrance audio (Cui Xuan gets howling snow wind + blade chorus, NEVER a beast roar!) */
  private bossEnterSound(kind: EKind) {
    if (kind === 'cx_boss') { cue('snowWind', 0.95); cue('bladeChorus', 0.72); }
    else if (kind === 'xp_boss' || kind === 'pb_yingge') { cue('freeze', 0.8); cue('needleZing', 0.78); }
    else if (kind === 'wl_boss' || kind === 'pb_tiebi') { cue('warHorn', 0.82); cue('fire', 0.65); }
    else if (kind === 'pb_daowei') { cue('bladeChorus', 0.82); cue('draw', 0.8); }
    else cue('roar', 0.88);
  }
  private bossEnterPose(f: Foe) {
    if (f.kind === 'cx_boss' || f.kind === 'xp_boss' || f.kind === 'wl_boss') f.a.play(new Action('cast', 0.9, 0.45));
    else f.a.roar();
  }
  /** act-125: physical sky-slam entrance choreography for bosses (ground vortex buildup -> high plunge -> landing shockwave & signature audio) */
  private bossDrops: Array<{ f: Foe; at: THREE.Vector3; t: number; ring: THREE.Mesh; deferred: boolean; onLand: (() => void) | null }> = [];
  private clearBossDrops() { for (const d of this.bossDrops) { d.ring.parent?.remove(d.ring); d.ring.geometry.dispose(); (d.ring.material as THREE.Material).dispose(); } this.bossDrops.length = 0; }
  private bossDropStep(dt: number) {
    const WARN = 0.62, DROP = 0.24, TOTAL = WARN + DROP;
    for (let i = this.bossDrops.length - 1; i >= 0; i--) {
      const d = this.bossDrops[i], f = d.f;
      if (f.st === 'dead') { d.ring.parent?.remove(d.ring); this.bossDrops.splice(i, 1); continue; }
      d.t += dt;
      f.st = 'enter'; f.t = 0; f.dur = 0.35; f.inv = 0.4; f.vel.set(0, 0, 0);
      const rm = d.ring.material as THREE.MeshBasicMaterial;
      const baseY = d.at.y;
      if (d.t < WARN) {
        const k = d.t / WARN;
        f.a.root.visible = false;
        d.ring.scale.setScalar(1.35 - 0.55 * k);
        rm.opacity = 0.35 + 0.55 * k;
        if (Math.random() < dt * 26) fxEmbers(d.at.clone().add(V3((Math.random() - 0.5) * 2.2, 0.12, (Math.random() - 0.5) * 2.2)), f.kind === 'cx_boss' ? 0xdce8ff : 0xff8a3a, 1, { r: 0.2, up: 2.2, life: 0.45 });
      } else if (d.t < TOTAL) {
        const k = (d.t - WARN) / DROP;
        f.a.root.visible = true;
        f.pos.set(d.at.x, baseY + 11.5 * (1 - k * k), d.at.z);
        f.a.root.position.copy(f.pos);
        f.yaw = Math.atan2(this.hero.pos.x - d.at.x, this.hero.pos.z - d.at.z); f.a.yaw = f.yaw;
        d.ring.scale.setScalar(0.8 + 0.4 * k); rm.opacity = 0.9;
      } else {
        // Poised snow-wind arrival for Cui Xuan vs thunderous heavy landing for brute bosses
        f.a.root.visible = true;
        f.pos.set(d.at.x, baseY, d.at.z); f.a.root.position.copy(f.pos); f.inv = 0.2; f.cd = 0.7;
        d.ring.parent?.remove(d.ring); d.ring.geometry.dispose(); rm.dispose();
        this.bossDrops.splice(i, 1);
        if (f.kind === 'cx_boss') {
          cue('snowWind', 0.95); cue('bladeChorus', 0.8); cue('land', 0.7);
          shake(0.24 * TUNE.shake); this.camPunch(0.04);
          fxRing(d.at.clone().setY(baseY + 0.1), 0xe6f0ff, 3.8, { life: 0.55 } as never);
          fxSmoke(d.at.clone().setY(baseY + 0.35), 0xdce6f4, 14, { r: 1.4, spd: 2.4, up: 0.8, s: 0.5, life: 0.8 });
          fxSparks(d.at.clone().setY(baseY + 0.4), 0xfff0c0, 16, 5.2);
        } else {
          cue('pillarFall', 0.9); cue('boom', 0.65); this.bossEnterSound(f.kind);
          shake(0.48 * TUNE.shake); this.camPunch(0.06);
          fxShock(d.at.clone().setY(baseY + 0.08), 0xff9a4a, 3.6, { life: 0.45 });
          fxRing(d.at.clone().setY(baseY + 0.1), 0xffe2a0, 4.2, { life: 0.5 } as never);
          fxSmoke(d.at.clone().setY(baseY + 0.4), 0x7a6a5a, 16, { r: 1.4, spd: 2.8, up: 1.0, s: 0.55, life: 0.85 });
          fxSparks(d.at.clone().setY(baseY + 0.35), 0xffd078, 22, 6.5);
        }
        if (d.onLand) d.onLand();
        else if (!d.deferred) {
          this.bossLookT = 2.6; this.bossEnterPose(f);
          this.banner.show(EDEFS[f.kind].name, EDEFS[f.kind].tag ?? '', 2.2, '#ff8a6a');
          if (EDEFS[f.kind].intro) after(0.8, () => { if (f.st !== 'dead') this.barks?.say(() => f.a.head(), EDEFS[f.kind].intro!); });
        }
      }
    }
  }
  private setpieceUiHidden = false;
  /** True while any dramatic boss setpiece (intro reveal or phase-2 shift) is playing — hides combat HUD, barks, HP bars, damage numbers & occluded outlines! */
  private isSetpieceActive(): boolean {
    return !!(
      cineUiHeld() ||
      this.templeSetpiece?.active ||
      this.mintSetpiece?.active ||
      this.baimenSetpiece?.active ||
      this.flagshipSetpiece?.active ||
      this.cxHallSetpiece?.active ||
      this.giantHand?.active
    );
  }
  private scheduleWaveBarks(count: number) {
    after(count * 0.28 + 0.45, () => {
      if (this.phase !== 'fight' || this.isSetpieceActive()) return;
      const can = this.foes.filter(f => f.st !== 'dead' && !isBoss(f) && f.kind !== 'dummy' && f.role !== 'totem' && !String(f.kind).includes('hound') && (!!f.d.barks || !/^(ly|xp|wl|cx)_/.test(String(f.kind))));
      for (let n = Math.min(can.length, Math.random() < 0.5 ? 1 : 2), k = 0; k < n; k++) {
        const f = can.splice(Math.floor(Math.random() * can.length), 1)[0];
        after(k * 0.7, () => { if (f.st !== 'dead' && this.phase === 'fight' && !this.isSetpieceActive()) { const ls = f.d.barks; this.barks?.say(() => f.a.head(), ls?.length ? ls[Math.floor(Math.random() * ls.length)] : undefined); } });
      }
    });
  }
  /** Hades-2 camp payoff: surface the single clearest thing the player can do immediately upon returning to 断碑古窑. */
  private campNextHint(p: ReturnType<typeof profile>): string | null {
    const ripe = hideoutProgress(p, this.dbgAllWeapons).gardenBuilt ? ripePlotIndices(p) : [];
    if (ripe.length > 0) return '药圃灵植已熟可采';
    return firstAffordableHint(p);
  }
  /** Hades-2 concurrent enemy weight cap & staggered spawn queue (keeps room totals rich while preventing 3s entrance dogpiles). */
  private waveQueue: Array<{ k: string; idx: number; gen: number }> = [];
  private waveDrainT = 0;
  private rewardBag: BagRewardKind[] = freshRewardBag();
  private fragileShield = 0;
  private wardShield = 0;
  private wardCd = 0;
  private swiftStacks = 0;
  private swiftT = 0;
  private counterEdgeReady = false;
  private shadowEchoProcAt = -9;
  private burstDmg = 0;
  private burstLastAt = -9;
  private lastHitstopAt = -9;
  private poisePopAt = -9;
  private foeWeight(kind: EKind, elite: boolean): number {
    if (EDEFS[kind]?.boss) return 3.0;
    if (elite) return 1.5;
    if (kind === 'hj_brute' || kind === 'ly_shield' || kind === 'ly_rider' || kind === 'xp_chain' || kind === 'wl_shield' || kind === 'cx_guard') return 1.15;
    if (kind === 'hj_mob' || kind === 'hj_hound' || kind === 'ly_looter' || kind === 'xp_conscript' || kind === 'wl_spear' || kind === 'cx_club' || kind === 'dog') return 0.65;
    return 0.95;
  }
  private concCap(): number {
    return 3.8 + this.region * 0.45 + Math.min(1.0, Math.max(0, this.room) * 0.18);
  }
  private drainWaveQueue(dt: number) {
    if (!this.waveQueue.length || this.phase !== 'fight' || this.bossDefeated) return;
    this.waveDrainT -= dt;
    if (this.waveDrainT > 0) return;
    const next = this.waveQueue[0];
    if (next.gen !== this.waveGen) { this.waveQueue.length = 0; this.wavePending = 0; return; }
    let liveWeight = 0, liveCount = 0;
    for (const f of this.foes) if (f.st !== 'dead' && f.kind !== 'dummy') { liveCount++; liveWeight += this.foeWeight(f.kind, !!f.elite); }
    const ko = kindOr(next.k);
    const nextW = this.foeWeight(ko.kind, ko.elite);
    if (this.benchmarking || liveCount <= 1 || liveWeight + nextW <= this.concCap()) {
      this.waveQueue.shift();
      this.wavePending = Math.max(0, this.wavePending - 1);
      this.spawnEntry(next.k, next.idx);
      this.waveDrainT = this.benchmarking ? 0 : 0.36;
    } else {
      this.waveDrainT = 0.22;
    }
  }
  private spawnWave() {
    const kinds = this.plan?.waves[this.wave] ?? [];
    const gen = ++this.waveGen;
    this.waveQueue = [];
    this.waveDrainT = 0;
    this.wavePending = 0;
    // act-114 / act-146 P0 fix: if this wave contains a boss, spawn ONLY the boss right away (sky-drop -> intro cutscene -> escorts),
    // and track every deferred/staggered spawn in wavePending so killing early enemies can NEVER skip the boss or clear the room early!
    const bossIdx = kinds.findIndex(k => !!EDEFS[kindOr(k).kind].boss);
    if (bossIdx >= 0) {
      const bk = kindOr(kinds[bossIdx]).kind;
      const bi = BOSS_ORDER.indexOf(bk);
      const nbi = (NORTH_BOSS_ORDER as readonly string[]).indexOf(bk);
      const willIntro = this.prologue === 4
        || (bi >= 0 && CH_BEFORE[bi].length > 0 && !profile().seen[`ch${bi + 1}_boss`])
        || (nbi >= 0 && NORTH_BEFORE[nbi]?.length > 0 && !profile().seen[`north_boss_${nbi + 1}`])
        || (nbi === 1 && !isDuwuDead(profile()) && !profile().seen['duwu_die_north']);
      const rest = kinds.filter((_, idx) => idx !== bossIdx);
      const spawnEscorts = () => {
        if (gen !== this.waveGen || this.bossDefeated) return;
        this.wavePending += rest.length;
        rest.forEach((k, i) => after(i * 0.28 + 0.35, () => {
          if (gen !== this.waveGen) return;
          this.wavePending = Math.max(0, this.wavePending - 1);
          this.spawnEntry(k, i + 1);
        }));
        if (rest.length) this.scheduleWaveBarks(rest.length);
      };
      const f = this.spawnEntry(kinds[bossIdx], 0, willIntro);
      if (f) {
        const drop = this.bossDrops.find(d => d.f === f);
        if (drop) {
          drop.onLand = () => {
            if (gen !== this.waveGen || f.st === 'dead') return;
            if (willIntro && this.bossArrived(f, spawnEscorts)) return;
            this.bossLookT = 2.6; this.bossEnterPose(f);
            this.banner.show(EDEFS[f.kind].name, EDEFS[f.kind].tag ?? '', 2.2, '#ff8a6a');
            if (EDEFS[f.kind].intro) after(0.8, () => { if (f.st !== 'dead') this.barks?.say(() => f.a.head(), EDEFS[f.kind].intro!); });
            spawnEscorts();
          };
          return;
        }
        if (willIntro && this.bossArrived(f, spawnEscorts)) return;
      }
      spawnEscorts();
      return;
    }
    this.scheduleWaveBarks(kinds.length);
    this.wavePending += kinds.length;
    kinds.forEach((k, i) => this.waveQueue.push({ k, idx: i, gen }));
    this.drainWaveQueue(0);
  }
  /** 11-19 / act-137 敌人入场: articulated wall-vault (climb -> crest mantle -> parkour leap -> landing crouch -> sprint-in) */
  private entering: Array<{
    f: Foe; from: THREE.Vector3; crest: THREE.Vector3; land: THREE.Vector3; to: THREE.Vector3;
    wall: number; t: number; perched: boolean; landed: boolean; posePhase: VaultPhase | null; poseU: number;
    rush?: boolean; rushDur?: number;
  }> = [];
  /** where a foe comes in from: the room's edge level with its spot p (the back and the two sides first, the side away from her
   *  first; the camera's side last), vaulting over the wall onto a realistic landing spot 1.6–2.4 m inside the edge, then sprinting
   *  to its target if further inside. Front open edge uses a crisp low hurdle + sprint-in (no invisible wall climb). */
  private entryFrom(p: THREE.Vector3, hp: THREE.Vector3, i: number, zb: { x0: number; x1: number; z0: number; z1: number } | null, sz: number): { from: THREE.Vector3; crest: THREE.Vector3; land: THREE.Vector3; to: THREE.Vector3; wall: number } | null {
    const g = this.grid, b = zb ?? (g ? g.sp.box : { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0, z1: PLAY.z1 });
    const sides: Array<[number, number]> = [[0, -1], [-1, 0], [1, 0], [0, 1]];
    // act-118: rotate entry edges across wave indices so enemies arrive in multi-directional pincers instead of single-file clumping
    const pref = (i + this.wave) % 3;
    const order = sides.map((d, k) => ({
      d, k,
      score: (k === 3 ? -50 : k === pref ? 40 : 0) + (d[0] ? (d[0] < 0 ? hp.x - b.x0 : b.x1 - hp.x) : (d[1] < 0 ? hp.z - b.z0 : b.z1 - hp.z)) * 0.35 + ((i * 5 + k * 7) % 5),
    })).sort((x, y) => y.score - x.score);
    const okAt = (x: number, z: number) => (!g || g.clear(x, z, 0.5)) && this.solids.free(x, z, 0.5, 0.3) && (sz < 0 || this.pieces?.zoneAt(x, z) === sz)
      && this.foes.every(f => f.pos.distanceTo(V3(x, 0, z)) > 1.8) && this.entering.every(e => e.to.distanceTo(V3(x, 0, z)) > 2.2) && hp.distanceTo(V3(x, 0, z)) > 3.6;
    for (const { d, k } of order) {
      const ex = d[0] ? (d[0] < 0 ? b.x0 : b.x1) : p.x, ez = d[1] ? (d[1] < 0 ? b.z0 : b.z1) : p.z;
      // Never vault from an open water/lava/ditch edge (e.g. brokenBridge canal edge); require a real dry perimeter wall!
      if (g && (g.pitAt(ex, ez) || g.pitAt(ex + d[0] * 0.9, ez + d[1] * 0.9))) continue;
      const len = Math.hypot(p.x - ex, p.z - ez); if (len < 1.6) continue;
      const ux = (p.x - ex) / len, uz = (p.z - ez) / len;
      let dist = -1; for (let t = 1.4 + (i % 3) * 0.55; t < Math.min(len, 6); t += 0.3) if (okAt(ex + ux * t, ez + uz * t)) { dist = t; break; }
      if (dist < 0) continue;
      const front = k === 3, wall = front ? (this.arena?.openFront ? 1.05 : SOUTH_WALL_H + 0.14) : wallHOf(styleOf(this.locale)) + 0.18;
      const crest = V3(ex, 0, ez);
      const from = V3(ex - ux * 0.9, 0, ez - uz * 0.9);
      const to = V3(ex + ux * dist, 0, ez + uz * dist);
      const landDist = Math.min(dist, 2.2);
      const land = V3(ex + ux * landDist, 0, ez + uz * landDist);
      if (g && g.at(land.x, land.z) !== FLOOR) land.copy(to);
      return { from, crest, land, to, wall };
    }
    return null;
  }
  /** act-135 / act-137: guaranteed perimeter wall-vault / edge-rush entry so NO regular wave foe or boss reinforcement ever pops out of thin air */
  private entryFromGuaranteed(p: THREE.Vector3, hp: THREE.Vector3, i: number, zb: { x0: number; x1: number; z0: number; z1: number } | null, sz: number): { from: THREE.Vector3; crest: THREE.Vector3; land: THREE.Vector3; to: THREE.Vector3; wall: number } {
    const strict = this.entryFrom(p, hp, i, zb, sz);
    if (strict) return strict;
    const g = this.grid, b = zb ?? (g ? g.sp.box : { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0, z1: PLAY.z1 });
    const sides: Array<[number, number]> = [[0, -1], [-1, 0], [1, 0], [0, 1]];
    const pref = (i + this.wave) % 3;
    const order = sides.map((d, k) => ({
      d, k,
      score: (k === 3 ? -50 : k === pref ? 40 : 0) + (d[0] ? (d[0] < 0 ? hp.x - b.x0 : b.x1 - hp.x) : (d[1] < 0 ? hp.z - b.z0 : b.z1 - hp.z)) * 0.35 + ((i * 5 + k * 7) % 5),
    })).sort((x, y) => y.score - x.score);
    const to = p.clone().setY(0);
    if (g && g.at(to.x, to.z) !== FLOOR) { const q = g.nearestFloor(to.x, to.z); to.set(q[0], 0, q[1]); }
    this.clamp(to, 0.55);
    const chosen = order.find(({ d }) => {
      const ex0 = d[0] ? (d[0] < 0 ? b.x0 : b.x1) : to.x, ez0 = d[1] ? (d[1] < 0 ? b.z0 : b.z1) : to.z;
      return !g || (!g.pitAt(ex0, ez0) && !g.pitAt(ex0 + d[0] * 0.95, ez0 + d[1] * 0.95));
    }) ?? order[0];
    const [dx, dz] = chosen.d, front = chosen.k === 3;
    const ex = dx ? (dx < 0 ? b.x0 : b.x1) : to.x, ez = dz ? (dz < 0 ? b.z0 : b.z1) : to.z;
    const crest = V3(ex, 0, ez);
    const from = V3(ex + dx * 0.95, 0, ez + dz * 0.95);
    const inDx = to.x - ex, inDz = to.z - ez, dist = Math.hypot(inDx, inDz);
    const land = dist > 2.3 ? V3(ex + (inDx / dist) * 2.1, 0, ez + (inDz / dist) * 2.1) : to.clone();
    if (g && g.at(land.x, land.z) !== FLOOR) land.copy(to);
    return { from, crest, land, to, wall: front ? (this.arena?.openFront ? 1.05 : SOUTH_WALL_H + 0.14) : wallHOf(styleOf(this.locale)) + 0.18 };
  }
  /** act-135 / act-137: boss-summoned reinforcements climb over the arena perimeter walls / rush in from outside, staggered cleanly */
  private spawnReinforce(kind: EKind, idx = 0): Foe | null {
    if (this.phase !== 'fight' || this.bossDefeated) return null;
    const hp = this.hero.pos, gd = this.grid;
    const sz = this.stageZ.length ? this.stageZ[this.stageOf[this.wave] ?? 0] : -1;
    const shipP1Box = (this.flagshipSetpiece && !this.flagshipSetpiece.shifted && this.arena?.shape)
      ? (() => { const L = flagshipLayout(this.arena!.shape!.box); return { x0: L.mainX0, x1: L.mainX1, z0: L.bowZ0, z1: L.sternZ1 }; })()
      : null;
    const zb = sz >= 0 ? (this.pieces?.zoneBox(sz) ?? null) : shipP1Box;
    let p = V3();
    for (let t = 0; t < 24; t++) {
      p = zb ? V3(R(zb.x0 + 0.9, zb.x1 - 0.9), 0, R(zb.z0 + 0.9, zb.z1 - 0.9)) : V3(R(PLAY.x0 + 1.4, PLAY.x1 - 1.4), 0, R(PLAY.z0 + 1.4, PLAY.z1 - 2.2));
      const d = p.distanceTo(hp), onFloor = !gd || gd.clear(p.x, p.z, 0.65);
      if (d > 3.5 && onFloor && this.solids.free(p.x, p.z, 0.55, 0.3) && this.foes.every(f => f.pos.distanceTo(p) > 1.3)) break;
    }
    if (gd && gd.at(p.x, p.z) !== FLOOR) { const q = gd.nearestFloor(p.x, p.z); p.set(q[0], 0, q[1]); }
    const way = this.entryFromGuaranteed(p, hp, idx + this.entering.length, zb, sz);
    const f = spawnFoe(kind, way.from, hp.clone());
    f.st = 'enter'; f.cd = R(0.7, 1.3); f.inv = 0.35;
    const delay = idx * 0.18;
    if (delay > 0) f.a.root.visible = false;
    this.foes.push(f);
    this.entering.push({ f, from: way.from, crest: way.crest, land: way.land, to: way.to, wall: way.wall, t: -delay, perched: false, landed: false, posePhase: null, poseU: 0 });
    cue('foeCry', 0.28);
    return f;
  }
  /** act-137 per frame: 5-stage martial parkour entry — wall climb -> crest mantle crouch (with dust) -> scissor-tucked ballistic leap ->
   *  shock-absorbing landing crouch -> articulated sprint-in to combat position (open front edges use an agile low hurdle + sprint). */
  private enterStep(dt: number) {
    for (let n = this.entering.length - 1; n >= 0; n--) {
      const e = this.entering[n], f = e.f;
      if (f.st === 'dead') { f.a.body.rotation.set(0, 0, 0); this.entering.splice(n, 1); continue; }
      e.t += dt;
      if (e.t < 0) {
        f.a.root.visible = false; f.pos.copy(e.from); f.vel.set(0, 0, 0); e.posePhase = null;
        f.st = 'enter'; f.t = 0; f.dur = 0.35; f.inv = Math.max(f.inv, 0.25);
        continue;
      }
      if (e.rush) {
        // act-138: ground sprint-in from distant off-stage approach roads (kicks up dust, never pops out of thin air!)
        f.a.root.visible = true;
        const dur = Math.max(0.05, e.rushDur ?? 1.2);
        const h = Math.min(1, e.t / dur);
        f.vel.set(0, 0, 0); f.yaw = Math.atan2(e.to.x - e.from.x, e.to.z - e.from.z); f.a.yaw = f.yaw;
        f.pos.lerpVectors(e.from, e.to, h); f.pos.y = 0;
        f.a.home.copy(f.pos);
        f.a.setRunning(true, 5.0);
        f.st = 'enter'; f.t = 0; f.dur = 0.25; f.cd = Math.max(f.cd, 0.35); f.inv = Math.max(f.inv, 0.12);
        if (Math.random() < dt * 7) fxSmoke(f.pos.clone().setY(0.1), 0x9c8c72, 2, { r: 0.35, spd: 0.7, up: 0.35, s: 0.3, life: 0.45 });
        if (e.t >= dur) {
          f.pos.copy(e.to); f.pos.y = 0; f.a.home.copy(f.pos); f.st = 'move'; f.inv = 0;
          this.entering.splice(n, 1);
        }
        continue;
      }
      f.a.root.visible = true;
      const landY = this.grid ? this.grid.groundAt(e.land.x, e.land.z) : 0;
      const toY = this.grid ? this.grid.groundAt(e.to.x, e.to.z) : 0;
      const T = e.t, W = e.wall + landY;
      const runDist = Math.hypot(e.to.x - e.land.x, e.to.z - e.land.z), runDur = runDist > 0.35 ? Math.min(0.85, runDist / 4.8) : 0;
      f.vel.set(0, 0, 0);
      f.st = 'enter'; f.t = 0; f.dur = 0.35; f.cd = Math.max(f.cd, 0.65); f.inv = Math.max(f.inv, 0.18);
      if (e.wall > 1.2) {
        const CLIMB = 0.26, PERCH = 0.11, LEAP = 0.42 + 0.05 * Math.min(2.5, Math.hypot(e.land.x - e.crest.x, e.land.z - e.crest.z)), LAND = 0.18;
        const tP = CLIMB, tL = tP + PERCH, tD = tL + LEAP, tR = tD + LAND, total = tR + runDur;
        if (T < tP) {
          const u = T / CLIMB; e.posePhase = 'climb'; e.poseU = u;
          f.pos.lerpVectors(e.from, e.crest, u * 0.38); f.pos.y = (W - 0.12) * (1 - (1 - u) * (1 - u));
          f.yaw = Math.atan2(e.crest.x - e.from.x, e.crest.z - e.from.z); f.a.setRunning(false);
        } else if (T < tL) {
          const u = (T - tP) / PERCH; e.posePhase = 'perch'; e.poseU = u;
          if (!e.perched) { e.perched = true; fxSmoke(e.crest.clone().setY(W), 0x8a7d6d, 4, { r: 0.35, spd: 0.7, up: 0.25, s: 0.26, life: 0.4 }); }
          f.pos.lerpVectors(e.from, e.crest, 0.38 + 0.62 * u); f.pos.y = W;
          f.yaw = Math.atan2(e.land.x - e.crest.x, e.land.z - e.crest.z); f.a.setRunning(false);
        } else if (T < tD) {
          const u = (T - tL) / LEAP; e.posePhase = 'leap'; e.poseU = u;
          f.pos.lerpVectors(e.crest, e.land, u); f.pos.y = landY + (W - landY) * (1 - u * u) + 0.58 * 4 * u * (1 - u);
          f.yaw = Math.atan2(e.land.x - e.crest.x, e.land.z - e.crest.z); f.a.setRunning(false);
        } else if (T < tR) {
          const u = (T - tD) / LAND; e.posePhase = 'land'; e.poseU = u;
          if (!e.landed) { e.landed = true; cue('land', 0.45); fxSmoke(e.land.clone().setY(landY + 0.1), 0x8a7a6a, 6, { r: 0.6, spd: 1.2, up: 0.4, s: 0.38, life: 0.55 }); shake(0.035 * TUNE.shake); }
          f.pos.copy(e.land); f.pos.y = landY;
          f.yaw = Math.atan2(this.hero.pos.x - f.pos.x, this.hero.pos.z - f.pos.z); f.a.setRunning(false);
        } else if (T < total) {
          const u = (T - tR) / Math.max(0.05, runDur); e.posePhase = null; f.a.body.rotation.set(0, 0, 0);
          f.pos.lerpVectors(e.land, e.to, u); f.pos.y = this.grid ? this.grid.groundAt(f.pos.x, f.pos.z) : 0;
          f.yaw = Math.atan2(e.to.x - e.land.x, e.to.z - e.land.z); f.a.setRunning(true, 4.8, f.yaw);
        } else {
          if (!e.landed) { e.landed = true; cue('land', 0.45); }
          f.pos.copy(e.to); f.pos.y = toY; f.inv = 0.12; f.a.body.rotation.set(0, 0, 0); f.a.setRunning(false);
          this.entering.splice(n, 1); continue;
        }
      } else {
        const HURDLE = 0.34, LAND = 0.14, tD = HURDLE, tR = tD + LAND, total = tR + runDur;
        if (T < tD) {
          const u = T / HURDLE; e.posePhase = 'hurdle'; e.poseU = u;
          f.pos.lerpVectors(e.from, e.land, u); f.pos.y = landY * u + 0.52 * 4 * u * (1 - u);
          f.yaw = Math.atan2(e.land.x - e.from.x, e.land.z - e.from.z); f.a.setRunning(false);
        } else if (T < tR) {
          const u = (T - tD) / LAND; e.posePhase = 'land'; e.poseU = u;
          if (!e.landed) { e.landed = true; cue('land', 0.35); fxSmoke(e.land.clone().setY(landY + 0.1), 0x8a7a6a, 5, { r: 0.5, spd: 1.0, up: 0.35, s: 0.32, life: 0.48 }); }
          f.pos.copy(e.land); f.pos.y = landY;
          f.yaw = Math.atan2(this.hero.pos.x - f.pos.x, this.hero.pos.z - f.pos.z); f.a.setRunning(false);
        } else if (T < total) {
          const u = (T - tR) / Math.max(0.05, runDur); e.posePhase = null; f.a.body.rotation.set(0, 0, 0);
          f.pos.lerpVectors(e.land, e.to, u); f.pos.y = this.grid ? this.grid.groundAt(f.pos.x, f.pos.z) : 0;
          f.yaw = Math.atan2(e.to.x - e.land.x, e.to.z - e.land.z); f.a.setRunning(true, 4.8, f.yaw);
        } else {
          if (!e.landed) { e.landed = true; cue('land', 0.35); }
          f.pos.copy(e.to); f.pos.y = toY; f.inv = 0.12; f.a.body.rotation.set(0, 0, 0); f.a.setRunning(false);
          this.entering.splice(n, 1); continue;
        }
      }
      f.a.yaw = f.yaw;
      f.a.home.copy(f.pos);
    }
  }
  /** Broken-bridge melee leap: on brokenBridge maps (pro_bridge / hj_broken_bridge), melee foes stranded on the opposite bank
   *  sprint up to their bridge pier and vault across the 2-cell gap to engage the hero instead of standing frozen across the water! */
  private bridgeLeapStep(dt: number) {
    const g = this.grid, pieces = this.pieces, h = this.hero;
    if (!g?.sp.fixed?.brokenBridge || !pieces || !h || !h.alive || this.phase !== 'fight' || this.ultOn) return;
    const heroZone = pieces.zoneAt(h.pos.x, h.pos.z);
    if (heroZone < 0) return;
    const midZ = (PLAY.z0 + PLAY.z1) * 0.5;
    const heroNorth = h.pos.z < midZ;
    // Find actual bridge pier centers on the north and south sides of the broken water gap
    const bridges = g.sp.bridges;
    let northPierZ = midZ - 2.6, southPierZ = midZ + 2.6, pierX = 0;
    if (bridges.length) {
      let bestN = -1e9, bestS = 1e9;
      for (const b of bridges) {
        const cz = (b.z0 + b.z1) * 0.5, cx = (b.x0 + b.x1) * 0.5;
        if (cz < midZ && cz > bestN) { bestN = cz; pierX = cx; }
        if (cz >= midZ && cz < bestS) { bestS = cz; pierX = cx; }
      }
      if (bestN > -1e8) northPierZ = bestN;
      if (bestS < 1e8) southPierZ = bestS;
    }
    const waitGoal = this.prologue === 2 ? 3.8 : 1.8;
    for (const f of this.foes) {
      if (f.st !== 'move' || isRangedFoe(f) || isBoss(f) || f.kind === 'dummy' || f.airV != null) continue;
      if (this.entering.some(e => e.f === f)) continue;
      const fz = pieces.zoneAt(f.pos.x, f.pos.z);
      if (fz < 0 || fz === heroZone) { f.mem.bridgeWaitT = 0; continue; }
      const wt = (f.mem.bridgeWaitT ?? 0) + dt;
      f.mem.bridgeWaitT = wt;
      const takeOffZ = heroNorth ? southPierZ : northPierZ;
      const landZ = heroNorth ? northPierZ - 0.85 : southPierZ + 0.85;
      const dx = pierX - f.pos.x, dz = takeOffZ - f.pos.z, distPier = Math.hypot(dx, dz);
      // Steer stranded melee foe toward its own bridge pier edge so it actively approaches the crossing
      if (distPier > 0.95 && wt < waitGoal + 2.2) {
        const sp = f.d.speed * 0.95;
        f.vel.set((dx / distPier) * sp, 0, (dz / distPier) * sp);
        f.yaw = Math.atan2(dx, dz);
        f.a.yaw = f.yaw;
        f.a.setRunning(true, sp, f.yaw, f.vel);
      } else if (wt >= waitGoal) {
        // Launch ballistic hurdle leap across the broken bridge onto the hero's bank!
        f.mem.bridgeWaitT = 0;
        const land = V3(pierX + R(-0.65, 0.65), 0, landZ);
        const nf = g.nearestFloor(land.x, land.z);
        land.set(nf[0], g.groundAt(nf[0], nf[1]), nf[1]);
        const crest = f.pos.clone().lerp(land, 0.5);
        fxSmoke(f.pos.clone().setY(0.1), 0x8a7a6a, 5, { r: 0.45, spd: 1.0, up: 0.4, s: 0.3, life: 0.45 });
        cue('foeCry', 0.4); cue('jump', 0.55);
        this.entering.push({ f, from: f.pos.clone(), crest, land, to: land.clone(), wall: 0.85, t: 0, perched: false, landed: false, posePhase: null, poseU: 0 });
      }
    }
  }
  // ------------------------------------------------------------ the world the hero / foes see
  /** act-37 (用户：「碰撞必须要做，不然这游戏太多穿模了」): every body pushes the others out by their radii and weights — foe from foe,
   *  the hero from a foe (a boss barely gives, a dummy and the hideout's people not at all); a dashing or airborne hero passes
   *  (the dash-cut goes through by design); whatever moved is held by the walls and the solids again */
  private separate() {
    const h = this.hero, B: Array<{ p: THREE.Vector3; r: number; m: number; moved: boolean; f?: Foe; isHero?: boolean }> = [];
    // act-125 / act-137 (Hades-style clean dash pass-through): hero NEVER collides with or shoves foes during dash / dodgeWin / dcut / swoop / rel / reel / airborne
    const heroPhasing = !h || h.hp <= 0 || h.st === 'dash' || h.st === 'dcut' || h.st === 'swoop' || h.st === 'rel' || h.st === 'reel' || h.airborne || h.dodgeWin;
    if (!heroPhasing) B.push({ p: h.pos, r: h.r, m: 1, moved: false, isHero: true });
    for (const f of this.foes) if (f.st !== 'dead' && !this.bossDrops.some(d => d.f === f) && !this.entering.some(e => e.f === f)) B.push({ p: f.pos, r: f.d.r * 0.9, m: f.kind === 'dummy' ? 1e6 : isBoss(f) ? 8 : f.d.mass, moved: false, f });
    for (const n of this.npcs) B.push({ p: V3(n.x, 0, n.z), r: 0.42, m: 1e6, moved: false });
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j], dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, min = a.r + b.r, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || a.m >= 1e6 && b.m >= 1e6) continue;
      const d = Math.sqrt(d2) || 1e-3, nx = d2 > 1e-8 ? dx / d : 1, nz = d2 > 1e-8 ? dz / d : 0, over = min - d;
      let wa = b.m / (a.m + b.m), wb = a.m / (a.m + b.m);
      // act-137: hero body contact NEVER shoves enemies away (ONLY blade hits/knock move enemies; hero slides cleanly round foes)
      if (a.isHero && b.f) { wa = 1; wb = 0; }
      else if (b.isHero && a.f) { wa = 0; wb = 1; }
      if (a.m < 1e6 && wa > 0) { a.p.x -= nx * over * wa; a.p.z -= nz * over * wa; a.moved = true; }
      if (b.m < 1e6 && wb > 0) { b.p.x += nx * over * wb; b.p.z += nz * over * wb; b.moved = true; }
    }
    const keep = this.lastPush;
    // (a foe knocked over a pit's edge stays loose there: the crowd's push must not hold it back on the floor)
    for (const o of B) if (o.moved) { if (o.f) this.foeClamp(o.f); else this.clamp(o.p, o.r); }
    this.lastPush = keep;
  }
  private heroSafePos = V3();
  private clampFootY = 0;
  private clampFromY = 0;
  private clampStepUp = 0;
  private clampHoldHigh = false;
  private refreshGridBlocks() {
    if (!this.grid) return;
    this.grid.reblock(this.solids.list.filter(s => s.on).map(s => ({ x0: s.x - s.hx - 0.3, x1: s.x + s.hx + 0.3, z0: s.z - s.hz - 0.3, z1: s.z + s.hz + 0.3 })));
  }
  private heroGroundAt = (x: number, z: number, curY?: number): number => {
    const base = this.grid ? this.grid.groundAt(x, z) : 0;
    const refY = curY ?? (this.hero ? this.hero.pos.y + this.hero.y : base);
    const top = this.solids.topAt(x, z, 0.16, refY + 0.38);
    return top != null && top > base ? top : base;
  };
  private clamp = (p: THREE.Vector3, r: number, o?: { overPit?: boolean; footY?: number; fromY?: number; stepUp?: number }) => {
    const yard = this.phase === 'yard' || (this.phase === 'leaving' && this.room < 0);
    const activeDoors = (this.phase === 'doors' || this.phase === 'leaving' || this.phase === 'yard')
      ? this.doors.map(d => d.ex)
      : [];
    const footY = o?.footY ?? this.clampFootY;
    const fromY = o?.fromY ?? this.clampFromY;
    const stepUp = o?.stepUp ?? this.clampStepUp;
    this.lastPush = clampWithDoors(p, r, {
      play: PLAY,
      pad: yard ? { x: 0, z0: 0, z1: 0 } : { x: 0.02, z0: 0.02, z1: 0.02 },
      doors: activeDoors,
      grid: this.grid,
      overPit: o?.overPit ?? this.overPit,
      footY,
      fromY,
      holdHigh: this.clampHoldHigh,
      stepUp,
      solids: this.solids,
      wallSolid: WALL_SOLID,
    });
  };
  /** 11-18 屋子形态: the clamp lets this body over a pit (a foe knocked off its feet, a dart in flight); off again after each call */
  private overPit = false;
  /** a projectile's clamp: walls stop it, a pit or low cover does not (darts and arrows fly over water & low obstacles) */
  private clampAir = (p: THREE.Vector3, r: number) => {
    this.overPit = true; this.clampFootY = Math.max(p.y, 1.5); this.clampFromY = this.clampFootY;
    try { this.clamp(p, r); } finally { this.overPit = false; this.clampFootY = 0; this.clampFromY = 0; }
  };
  /** a foe's own clamp (enemy.ts integrate): knocked back hard or thrown into the air it can go over a pit's edge or off a platform;
   *  charging foes smash right through small breakable props (pots, crates, hay, baskets, sacks, fences, racks, banners, lamps) without getting stuck! */
  private foeClamp = (f: Foe) => {
    if (f.st === 'strike' && f.lunge && this.props) {
      const lx = f.lunge.x, lz = f.lunge.z, ll = Math.hypot(lx, lz) || 1;
      const smashed = this.props.hitCircle(f.pos.x, f.pos.z, f.d.r + 0.28, {
        src: 'slam', heavy: true, crush: true, skipHeavy: true, dir: [lx / ll, lz / ll],
      }, this.targets());
      if (smashed.events.length || smashed.damage.length) this.applyProps(smashed);
    }
    const g = this.grid, sp = Math.hypot(f.vel.x, f.vel.z), can = !!g && !isBoss(f) && f.kind !== 'dummy';
    const bossMolten = !!g && f.kind === 'ly_boss' && f.phase >= 2;
    const loose = bossMolten || (can && ((f.st === 'stagger' && sp > PIT_SPEED) || (f.airV != null && f.pos.y > (g ? g.groundAt(f.pos.x, f.pos.z) : 0) + 0.08) || !!g!.pitAt(f.pos.x, f.pos.z)));
    const wasY = f.pos.y;
    this.overPit = loose;
    this.clampFootY = wasY;
    this.clampFromY = wasY;
    this.clampHoldHigh = !!g && isRangedFoe(f) && f.st !== 'stagger' && f.airV == null && wasY >= PLAT_H - 0.15;
    try { this.clamp(f.pos, f.d.r); } finally { this.overPit = false; this.clampFootY = 0; this.clampFromY = 0; this.clampHoldHigh = false; }
    if (bossMolten && g.pitAt(f.pos.x, f.pos.z) === 'molten' && Math.random() < 0.25) {
      fxEmbers(f.pos.clone().setY(0.12), 0xff8a2a, 1, { r: 0.35, up: 1.4, life: 0.45 });
    }
    // Heavy chargers (warhorse / Yan Hu / Chu Lei) colliding into a standing wooden pillar crack or topple it on impact!
    if (f.st === 'strike' && f.lunge && f.d.mass >= 2.0 && this.lastPush?.s.kind === 'prop' && this.props) {
      const tag = this.lastPush.s.tag as { kind?: string; state?: string } | undefined;
      if (tag?.kind === 'pillar' && tag.state === 'idle') {
        const lx = f.lunge.x, lz = f.lunge.z, ll = Math.hypot(lx, lz) || 1;
        const hit = this.props.hitCircle(this.lastPush.s.x, this.lastPush.s.z, 0.45, { src: 'blast', heavy: true, dir: [lx / ll, lz / ll] }, this.targets());
        if (hit.events.length || hit.damage.length) this.applyProps(hit);
      }
    }
    if (g && f.airV == null && !g.pitAt(f.pos.x, f.pos.z)) {
      const gy = g.groundAt(f.pos.x, f.pos.z);
      if (wasY > gy + 0.25) f.airV = -0.6;
      else f.pos.y = gy;
    }
  };
  /** Resolve hero landing: stand cleanly atop steppable small platforms/crates/covers, slide off thin non-steppable props, grab nearby shores, or splash & recover from deep pits! */
  private onHeroLand = (p: THREE.Vector3, r: number) => {
    const g = this.grid;
    p.y = this.heroGroundAt(p.x, p.z, p.y);
    this.solids.pushOut(p, r, p.y, 0.38);
    p.y = this.heroGroundAt(p.x, p.z, p.y);
    if (!g) return;
    const baseY = g.groundAt(p.x, p.z);
    const pitKind = p.y > baseY + 0.2 ? null : g.pitAt(p.x, p.z);
    if (!pitKind) {
      this.heroSafePos.copy(p);
      return;
    }
    const [fx, fz] = g.nearestFloor(p.x, p.z);
    const dist = Math.hypot(fx - p.x, fz - p.z);
    if (dist <= 0.58) {
      // Generous ledge-grab onto shore / stepping-stone pier: zero damage!
      p.x = fx; p.z = fz;
      const fy = g.groundAt(fx, fz);
      this.clamp(p, r, { overPit: false, footY: fy, fromY: fy, stepUp: 0.38 });
      p.y = this.heroGroundAt(p.x, p.z, fy);
      this.heroSafePos.copy(p);
      dustBlocks(p.clone(), 4);
      return;
    }
    // Deep water / poison mire / gully / molten pit splash -> mild non-lethal 8 HP penalty (never kills!) + crisp blink back to takeoff shore!
    const splashY = pitKind === 'molten' ? COPPER_Y : (pitKind === 'water' || pitKind === 'poison') ? -0.52 : -1.1;
    const at = V3(p.x, splashY, p.z);
    if (pitKind === 'molten') {
      fxEmbers(at, 0xff7422, 16, { up: 1.8 }); fxFlare(at, 0xffaa44, 1.6, 0.35); cue('fire', 0.9);
    } else if (pitKind === 'poison') {
      fxRing(at.clone().setY(splashY + 0.04), 0x4ef284, 1.45, { life: 0.5 } as never);
      fxSmoke(at.clone().setY(splashY + 0.2), 0x38d86c, 12, { r: 0.65, spd: 1.3, up: 1.3, s: 0.45, life: 0.85, alpha: 0.72 });
      cue('splash', 0.92);
    } else if (pitKind === 'water') {
      fxRing(at.clone().setY(splashY + 0.04), 0xd8e8f0, 1.35, { life: 0.5 } as never);
      fxSparks(at.clone().setY(splashY + 0.2), 0xe8f4ff, 20, 4.5, { grav: 14, life: 0.55 } as never);
      cue('splash', 0.95);
    } else {
      fxSmoke(at, 0x8a7a62, 8, { r: 0.6, spd: 1.3, up: 1.0, s: 0.4, life: 0.75, alpha: 0.6 });
      cue('dropFar', 0.9);
    }
    shake(0.16 * TUNE.shake);
    const h = this.hero;
    if (h?.alive && this.phase === 'fight' && this.prologue !== 1 && h.inv <= 0) {
      const loss = Math.min(8, Math.max(0, h.hp - 1));
      if (loss > 0) {
        h.hp -= loss;
        this.hud.flask.hit(loss, { hp: h.hp, maxHp: h.maxHp });
        h.a.tint(pitKind === 'molten' ? 0xff7a2a : pitKind === 'poison' ? 0x52e884 : 0x9ac8e8, 0.65);
      }
    }
    p.copy(this.heroSafePos);
    if (h) {
      h.vel.set(0, 0, 0);
      h.inv = Math.max(h.inv, 0.85);
      fxRing(p.clone().setY(p.y + 0.06), 0xdceeff, 1.15, { life: 0.45, width: 0.08 } as never);
      fxSmoke(p.clone().setY(p.y + 0.25), 0xd0dce8, 6, { r: 0.45, spd: 0.9, up: 0.5, s: 0.3, life: 0.45 });
    }
  };
  /** 11-18 敌人绕路: the way round for a foe walking to the hero — null = straight at her; re-asked every 0.15 s */
  private wayMemo = new WeakMap<Foe, { t: number; d: THREE.Vector3 | null }>();
  private foeWay = (f: Foe): THREE.Vector3 | null => {
    const g = this.grid, h = this.hero; if (!g || !h) return null;
    if (f.kind === 'ly_boss' && f.phase >= 2) return null;   // Yan Hu strides straight across molten copper in Phase 2!
    const m = this.wayMemo.get(f); if (m && clock.time - m.t < 0.15) return m.d;
    const w = g.way(f.pos.x, f.pos.z, h.pos.x, h.pos.z, f.d.r);
    // (11-19 用户：「敌人经常会被卡在场景可破坏建筑里原地跑」: with no way to her at all — she is past a shut door, a barricade or a
    //  hollow wall it can't get through — it used to walk straight at her and run on the spot against it; now it stands and waits)
    const d = w ? V3(w[0], 0, w[1]) : !g.lineOpen(f.pos.x, f.pos.z, h.pos.x, h.pos.z, f.d.r) && g.steps(f.pos.x, f.pos.z, h.pos.x, h.pos.z) < 0 ? V3(0, 0, 0) : null;
    this.wayMemo.set(f, { t: clock.time, d }); return d;
  };
  /** can this foe see her over the floor (no wall, no walled-off block between)? the water and the gullies are low: they see across */
  private foeSees = (f: Foe) => { const g = this.grid, h = this.hero; if (!g || !h) return true; return g.sightOpen(f.pos.x, f.pos.z, h.pos.x, h.pos.z); };
  /** can a charging foe / warhorse gallop straight at the hero without running into a building, pit, sheer cliff, or heavy cover? */
  private foeCanCharge = (f: Foe) => {
    const g = this.grid, h = this.hero;
    if (!h) return true;
    const heroDeckY = g ? g.groundAt(h.pos.x, h.pos.z) : 0;
    if (Math.abs(f.pos.y - heroDeckY) > 0.45) return false;
    const laneR = Math.min(0.42, f.d.r * 0.65);
    if (g && !(f.kind === 'ly_boss' && f.phase >= 2) && !g.chargeOpen(f.pos.x, f.pos.z, h.pos.x, h.pos.z, laneR)) return false;
    if (g && f.kind === 'ly_boss' && f.phase >= 2 && !g.sightOpen(f.pos.x, f.pos.z, h.pos.x, h.pos.z)) return false;
    const hit = this.solids.sweep(
      f.pos.x, f.pos.z, h.pos.x, h.pos.z, Math.min(0.4, f.d.r * 0.6), f.pos.y,
      s => !(s.kind === 'prop' && !!s.tag && (s.tag as { kind?: string }).kind !== 'pillar'),
    );
    return !hit;
  };
  private heroWorld: HeroWorld = {
    foes: this.foes,
    swing: o => this.swing(o), sweep: o => this.sweep(o), slam: o => this.slam(o), clamp: this.clamp,
    groundAt: (x, z, curY) => this.heroGroundAt(x, z, curY),
    onLand: (p, r) => this.onHeroLand(p, r),
    thunderCleave: o => this.thunderCleave(o), frostDetonate: o => this.frostDetonate(o), bluntFlash: o => this.bluntFlash(o),
    passing: o => this.passing(o), overhead: o => this.overhead(o), dashed: o => this.dashed(o),
    launch: o => this.launchCut(o), kick: o => this.kickHit(o),
    // 11-18 四本新刀谱
    airFoe: (p, y, r) => this.airFoe(p, y, r), airHold: (f, y) => this.airHold(f, y), airCut: o => this.airCut(o), airSlam: o => this.airSlam(o),
    swoop: o => this.swoopCut(o), reelTarget: (p, min) => this.reelTarget(p, min), reel: o => this.reelIn(o),
    stompable: (p, y) => this.stompable(p, y), stomp: o => this.stompOn(o),
    dart: o => { this.dartsThrown++; const dmg = Math.max(1, Math.round(TUNE.dartDmg * (o.dmgMul ?? 1))); const d = new Dart(o.from.clone(), o.dir.clone().multiplyScalar(TUNE.dartSpeed), dmg, TUNE.dartRange); d.link = o.link ?? 0; d.back = this.hero?.moves.fr_return ? 1.5 : 0; d.aimTarget = o.target ?? null; this.darts.push(d); },
    chaseTarget: () => this.chaseTarget(), chase: o => this.chaseFx(o),
    stickWorld: () => V3(this.inp.move.x, 0, -this.inp.move.y),
    // act-27: the dart's aim — the finger dragged off the dart button, else the stick (keys / pad)
    aimWorld: () => {
      const a = this.inp.aimScreen(); if (a) return V3(a.x, 0, -a.y);
      const r = this.inp.rstick; if (Math.hypot(r.x, r.y) > 0.3) return V3(r.x, 0, -r.y);
      if (this.inp.mouseAimActive()) {
        const ma = this.mouseAimWorld();
        if (ma) return ma;
      }
      const m = this.inp.move; return Math.hypot(m.x, m.y) > 0.2 ? V3(m.x, 0, -m.y) : null;
    },
    guard: o => this.guard(o), incoming: r => this.incoming(r), iaiCatch: win => this.iaiCatch(win),
    iaiGo: o => this.iaiGo(o), iaiCut: o => this.iaiCut(o), iaiBusy: () => this.iaiHeld,
    spentQi: bars => { if ((this.phase === 'fight' || this.phase === 'yard') && !this.ultOn && bars > 0) this.addIntent(0.35 * bars, true); },
  };
  /** 11-18 QTE（用户：「QTE我还希望再多几种情况，打起来刺激一下肾上腺素」）: 拼刀 and 连环破势, act/qte.ts — what it reaches here */
  duel!: Duel;
  private duelHost: DuelHost = {
    L: this.L, hud: () => this.hud, inp: this.inp,
    hero: () => this.hero, foes: () => this.foes, grid: () => this.grid,
    arrows: () => this.arrows,
    spawnArrow: (p, yaw, dmg, speed = 14) => { const a = new Arrow(p, yaw, dmg, speed); this.arrows.push(a); return a; },
    deflectArrow: (a, yaw, boosted = false) => {
      if (!boosted) { a.kill(); return; }
      let ang = yaw, best = 0.72;
      for (const f of this.foes) {
        if (f.st === 'dead') continue;
        const dx = f.pos.x - a.p.x, dz = f.pos.z - a.p.z, l = Math.hypot(dx, dz); if (l > 16 || l < 0.5) continue;
        let d = Math.atan2(dx, dz) - ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) < best) { best = Math.abs(d); ang = Math.atan2(dx, dz); }
      }
      const dir = V3(Math.sin(ang), 0, Math.cos(ang));
      a.dmg = 99;
      a.deflect(dir);
      a.v.multiplyScalar(1.32);
    },
    // act-218: enable Clash / Dual-Blade Collide QTE starting in Prologue Room 2 (Elite) & Room 3 (Cui Xuan)!
    canRun: forced => (this.phase === 'fight' || this.phase === 'yard') && (this.prologue !== 1 || !!forced) && !this.proFalling && this.qteT < 0 && !this.ultOn && !this.cards.on && !this.demo.on && !this.dialogue.on && !this.timeline.on && !PAUSE.on,
    clamp: (p, r) => this.clamp(p, r), solids: () => this.solids.list, bannerY: () => this.banner.bottomY, log: s => this.log.push(s),
    hitFoe: (f, dmg, from, o) => this.hitFoe(f, dmg, from, o),
    feel: dir => this.feel('rel', true, 1, dir),
    hurtHero: (dmg, from, f) => this.hurtHero(dmg, from, f),
    addIntent: () => { if (this.intent >= 3) this.startQte(); else this.addIntent(); },
    camKick: (d, m) => this.camKick(d, m), camPunch: m => this.camPunch(m),
    splitScreen: k => { this.splitScreen(k); if (k >= 0.65) this.impactScreen(0.85); },
    vibrate: l => this.platform.vibrate(l),
  };
  private foeWorld: FoeWorld = {
    pushed: (f, dx, dz) => this.pushed(f, dx, dz),
    heroPos: V3(), heroR: 0.38, heroAlive: true, heroY: 0, heroBaseY: 0, heroDodge: false, foes: this.foes, arrows: this.arrows, clamp: this.clamp,
    groundAt: (x, z) => this.grid ? this.grid.groundAt(x, z) : 0,
    clampAir: this.clampAir, clampFoe: this.foeClamp, way: this.foeWay, sees: this.foeSees, canCharge: this.foeCanCharge,
    hurtHero: (dmg, from, attacker) => this.hurtHero(dmg, from, attacker), // wp/boons: exact melee attacker; arrows omit it
    killFoe: (f, from) => this.killFoe(f, from), // wp/boons: lethal burn ticks use the death hook too
    bleedDamage: f => {
      let dmg = f.bleed * v(this.perks, 'bleed');
      if (this.prologue === 4 && isBoss(f)) {
        const floor = Math.ceil(f.maxHp * 0.25);
        if (f.hp - dmg <= floor) { dmg = Math.max(0, f.hp - floor); if (!this.proFalling) after(0.25, () => void this.prologueFall()); }
      }
      if (this.duelGen && !this.duelGen.done && this.duelGen.f === f) {
        const floor = Math.ceil(f.maxHp * 0.72);
        dmg = Math.min(dmg, Math.max(0, f.hp - floor));
      }
      if (__DEBUG_UI__) this.tally('bleed', dmg, f);
      return dmg;
    },
    bleedSpill: f => this.bleedDrip(f),
    arrowHit: (f, a) => this.arrowHit(f, a),
    dodged: from => this.perfectDodge(from),
    // 11-18 (一局五关): the later regions' foes reach into the world through these
    say: (f, line) => { if ((this.phase === 'fight' || this.phase === 'intro') && !this.isSetpieceActive()) this.barks?.say(() => f.a.head(), line); },
    ignite: (x, z, r, t) => { this.props?.ignite(x, z, r, t); },
    chill: (t, k) => { this.chillK = this.chillT > 0 ? Math.min(this.chillK, k) : k; this.chillT = Math.max(this.chillT, t); },
    freeze: t => { this.frozenT = Math.max(this.frozenT, t); this.hero?.vel.set(0, 0, 0); cue('parry', 0.5); },
    wet: (x, z) => this.pools.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1),
    spawnReinforce: (kind, idx) => this.spawnReinforce(kind, idx),
    onBossPhase2: f => {
      const clearShiftConflict = () => {
        this.duel.abort();
        for (const ar of this.arrows.slice()) if (!ar.friendly) ar.kill();
      };
      if (f.kind === 'ly_boss' && this.mintSetpiece && !this.mintSetpiece.shifted) { clearShiftConflict(); this.mintSetpiece.startShift(); }
      if (f.kind === 'hj_boss' && this.templeSetpiece && !this.templeSetpiece.shifted) { clearShiftConflict(); this.templeSetpiece.startShift(); }
      if (f.kind === 'xp_boss' && this.baimenSetpiece && !this.baimenSetpiece.shifted) { clearShiftConflict(); this.baimenSetpiece.startShift(); }
      if (f.kind === 'wl_boss' && this.flagshipSetpiece && !this.flagshipSetpiece.shifted) { clearShiftConflict(); this.flagshipSetpiece.startShift(); }
      if (f.kind === 'cx_boss' && this.cxHallSetpiece && !this.cxHallSetpiece.shifted) { clearShiftConflict(); this.cxHallSetpiece.startShift(); }
      if (f.kind === 'nr2_boss' && this.kilnSetpiece && !this.kilnSetpiece.shifted) { clearShiftConflict(); this.kilnSetpiece.startShift(); }
      if (f.kind === 'nr1_boss' && this.yardSetpiece && !this.yardSetpiece.shifted) { clearShiftConflict(); this.yardSetpiece.startShift(); }
    },
    onThunder: (x, z) => { this.templeSetpiece?.pingBell(x, z); },
  };
  /** act-23: did the swing being felt cut flesh (not only the wooden dummies)? picks the hit sound's flesh layers */
  private fleshHit = false;
  private dmgMul(kind: string) { void kind; return 1; }   // (11-18: 搏命 — a number you never saw — went with the other plain-number boons)
  /** 11-18 打击感分档 (用户：「一招一式节奏都差不多」「3C总之都要再加强」): a blow's hit-stop (× TUNE.hitstop), the camera pushed along it,
   *  the rumble, the push-in, its sound; a kill in it holds a little longer and slows a moment */
  /** Hades-2 distance-gated camera shake: skips minor shakes from far-off impacts (>5.5m) so close-range dodging stays razor clear. */
  private shakeAt(amount: number, at?: THREE.Vector3, maxDist = 5.5) {
    if (amount <= 0) return;
    if (at && this.hero) {
      const dist = Math.hypot(at.x - this.hero.pos.x, at.z - this.hero.pos.z);
      if (dist > maxDist) return;
      const att = dist <= 2.4 ? 1 : 1 - (dist - 2.4) / Math.max(0.5, maxDist - 2.4) * 0.65;
      shake(amount * att);
      return;
    }
    shake(amount);
  }
  private killBeat = false; private bigKill = false;
  private feel(kind: string, heavy: boolean, n: number, dir?: THREE.Vector3, at?: THREE.Vector3) {
    if (!n) { this.killBeat = false; this.bigKill = false; return; }
    const b = BEAT[heavy && /^k[1-4]$/.test(kind) ? 'heavy' : kind] ?? (heavy ? BEAT.heavy : BEAT.k1), more = Math.min(3, n - 1), sh = TUNE.shake / 2;
    // Hades-2 hitstop cooldown (0.24s) on ordinary multi-hits prevents AOE slideshow stutter while preserving kill & finisher peaks!
    const peak = this.killBeat || this.bigKill || heavy || kind === 'k5' || kind === 'rel' || kind === 'parry' || kind === 'plunge';
    if (peak || clock.rtime - this.lastHitstopAt >= 0.24) {
      this.lastHitstopAt = clock.rtime;
      hitstop((b[0] * (1 + 0.10 * more) + (this.killBeat ? 0.028 : 0)) * TUNE.hitstop);
    }
    if (dir) this.camKick(dir, b[1] * (1 + 0.1 * more) * sh);
    if (b[2]) this.shakeAt(b[2] * (1 + 0.12 * more) * TUNE.shake, at);
    if (b[3]) this.camPunch(b[3] * sh);
    // act-109 去黏手: plain mob kills stay snappy (hitstop + split, no 0.14s molasses slowmo); slowmo reserved for elites/bosses/heavy finishers
    if (this.killBeat) { if (this.bigKill || heavy) slowmo(0.14, 0.4); this.splitScreen(0.32); }
    else if (kind === 'k5' || kind === 'rel' || kind === 'acutS') this.splitScreen(kind === 'rel' ? 0.6 : 0.35);
    const step = kind === 'k2' ? 2 : kind === 'k3' ? 3 : kind === 'k4' ? 4 : 1;
    cue(b[4], (heavy ? 1.0 : 0.7) + 0.1 * more, this.fleshHit ? step : 0); this.fleshHit = false; this.killBeat = false; this.bigKill = false;
    this.platform.vibrate(heavy ? 'medium' : 'light');
    this.hud.btnKick('attack', heavy ? 1 : 0.55, heavy ? 0xffb060 : 0xfff2d0);   // act-29: the cut button answers the hit
  }
  /** 11-18 镜头: a push of the view along a blow, springing back (peak ≈ m metres); a push-in (peak ≈ share of the distance) */
  private kick = V3(); private kickV = V3(); private punch = 0; private punchV = 0; private frameLean = V3(); private camLeadV = V3(); private crowd = 0;
  /** 11-18: the boss's entrance look (0..1, eased) and how long it is held */ private bossLook = 0; private bossLookT = 0;
  /** 11-19 / act-114 剧情改版: a boss comes in — zero-delay cutscene + lines before the fight, then spawns any deferred wave minions */
  bossArrived(f: Foe, afterIntro?: () => void): boolean {
    const name = EDEFS[f.kind]?.name ?? '';
    if (this.prologue === 4) {
      f.mem.noHide = true;   // prologue forecourt duel stays in Phase 1-2 (never vanishes into Phase 3 dark before the climax trigger)
      f.mem.prologueBoss = true;
      this.proSecondWind = false;
      this.proUltDone = false;
      this.bossIntroActive = true;
      void (async () => {
        try {
          const b = f.pos.clone();
          const landZ = Math.max(PLAY.z0 + 5.6, Math.min(PLAY.z1 - 3.0, b.z + 6.0));
          const landPos = V3(Math.max(PLAY.x0 + 2.8, Math.min(b.x - 4.8, PLAY.x0 + 3.35)), 0, landZ);
          this.clamp(landPos, 0.72);
          const standPos = V3(
            Math.min(b.x - 3.6, landPos.x + 2.35),
            0,
            Math.max(PLAY.z0 + 3.6, Math.min(PLAY.z1 - 2.6, landPos.z - 0.75)),
          );
          this.clamp(standPos, 0.55);
          await this.cine(bossIntroShots(this.cineHost, f, name, { prologue: true }), () => {
            // Skip-safety: ensure Liu Bai is cleanly grounded facing Cui Xuan and Cui Xuan faces her unarmed until draw cue
            this.hero.pos.copy(standPos);
            this.hero.a.home.copy(standPos);
            this.hero.a.off.set(0, 0, 0);
            this.hero.a.body.rotation.set(0, 0, 0);
            this.hero.a.root.position.copy(standPos);
            this.hero.a.yaw = Math.atan2(b.x - standPos.x, b.z - standPos.z);
            motionOf(this.hero.a).run = 0;
            f.a.yaw = Math.atan2(standPos.x - b.x, standPos.z - b.z);
            if (f.a.bones.blade) f.a.bones.blade.visible = false;
            if (f.a.bones.fan) f.a.bones.fan.visible = false;
          });
          // act-157 / act-165 / act-218: Crisp 0-frame hard-cut cinema coverage for interactive PRO_CUIXUAN
          const hp = this.hero.pos, bp = f.pos;
          const mx = (hp.x + bp.x) * 0.5, mz = (hp.z + bp.z) * 0.5;
          this.cutCam([bp.x + 3.6, 2.50, bp.z + 4.6], [bp.x - 0.1, 1.15, bp.z + 0.1], 36, { drift: [-0.24, -0.04, -0.28], fovDrift: -1.2 });
          let proT = 0, hiltReady = false, cuiCoil = 0;
          this.talkTick = (dt: number) => {
            proT += dt;
          };
          await this.talk(PRO_CUIXUAN, (idx, l) => {
            if (idx === 1 || l.who === 'jiangjin') {
              this.cutCam([hp.x + 3.4, 2.40, hp.z + 4.1], [hp.x + 0.1, 1.10, hp.z - 0.1], 36, { drift: [-0.22, -0.04, -0.26], fovDrift: -1.2 });
            } else if (idx === 2) {
              cue('click', 0.24);
              this.cutCam([bp.x + 3.2, 2.42, bp.z + 4.2], [bp.x - 0.1, 1.15, bp.z + 0.1], 35, { drift: [-0.22, -0.03, -0.26], fovDrift: -1.3 });
            } else if (/好灵的耳朵|能活过这三招|口气不小/.test(l.text)) {
              if (f.a.bones.blade) f.a.bones.blade.visible = true;
              f.a.play(new Action('atk1', 0.55, 0.25));
              cue('draw', 0.95); cue('bladeRing', 0.8); shake(0.14);
              fxSparks(bp.clone().setY(1.32), 0xfff2c4, 16, 4.2);
              fxRing(bp.clone().setY(0.08), 0xffe4a0, 2.8, { life: 0.85, width: 0.1, bright: 1.5 } as never);
              for (let k = 0; k < 10; k++) {
                addBlock(V3(mx + (Math.random() - 0.5) * 6, 3.8 + Math.random() * 1.4, mz + (Math.random() - 0.5) * 4), {
                  size: 0.08 + Math.random() * 0.05, col: 0xf0f6ff, bright: 1.1, life: 1.1, shrink: 0.3, grav: 3.4, floor: 0.04,
                  v: V3((Math.random() - 0.5) * 0.6, -0.4, (Math.random() - 0.5) * 0.6),
                });
              }
              this.cutCam([mx + 4.4, 2.65, mz + 4.8], [mx, 1.1, mz], 36, { drift: [-0.30, -0.05, -0.32], fovDrift: -1.2 });
            }
          }, (opt) => {
            if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
            cuiCoil = opt.id === 'cx_silent' ? 0.62 : opt.id === 'cx_blood' ? 0.28 : 0.14;
            if (!hiltReady) {
              hiltReady = true;
              this.hero.scriptPose = () => heroHandOnHiltPose(this.hero.a, proT, cuiCoil);
            }
            if (opt.id === 'cx_silent') {
              // act-246: Cause-and-effect! Cui Xuan taps his scabbard first -> crisp silver sound ring -> 0.24s later Liu Bai snaps into iai coil -> EARNS 「好灵的耳朵」!
              cue('click', 0.58);
              fxRing(bp.clone().setY(0.95), 0xdceeff, 1.85, { life: 0.62, width: 0.07, bright: 1.5 } as never);
              this.cutCam([bp.x + 2.8, 2.18, bp.z + 3.5], [bp.x, 1.05, bp.z], 34, { drift: [-0.16, -0.02, -0.18], fovDrift: -1.2 });
              after(0.24, () => {
                if (!this.bossIntroActive) return;
                cue('parry', 0.48);
                fxSparks(hp.clone().setY(0.95), 0xfff0c0, 12, 3.0);
                fxRing(hp.clone().setY(0.06), 0xeef4ff, 2.2, { life: 0.78, width: 0.08, bright: 1.5 } as never);
                this.cutCam([hp.x + 2.85, 2.20, hp.z + 3.45], [hp.x + 0.08, 1.04, hp.z - 0.05], 34, { drift: [-0.18, -0.03, -0.22], fovDrift: -1.4 });
              });
            } else {
              cue('snowWind', 0.45);
              fxRing(hp.clone().setY(0.06), 0xeef4ff, 2.1, { life: 0.78, width: 0.08, bright: 1.45 } as never);
              this.cutCam([hp.x + 3.3, 2.38, hp.z + 3.9], [hp.x + 0.1, 1.08, hp.z - 0.1], 35, { drift: [-0.20, -0.04, -0.24], fovDrift: -1.2 });
            }
          });
          this.hero.scriptPose = null; this.talkTick = null; this.releaseCutCam();
          if (f.a.bones.blade) f.a.bones.blade.visible = true;
          this.bossEnterPose(f); this.proFightT = 0;
        } finally { this.bossIntroActive = false; }
        afterIntro?.();
      })();
      return true;
    }
    const i = BOSS_ORDER.indexOf(f.kind);
    const nbi = (NORTH_BOSS_ORDER as readonly string[]).indexOf(f.kind);
    // Rebuilt 4-Act Du Wu Arc: NEVER kill Du Wu abruptly in South Act 3 (Xiapi); his true climax happens in North Act 2 (Poison Mist Apothecary · nr2_boss) with dedicated 3-stage soundstage!
    const doDuwuDie = nbi === 1 && !isDuwuDead(profile()) && !profile().seen['duwu_die_north'];
    const chSeen = i >= 0 && CH_BEFORE[i].length > 0 && seeOnce(`ch${i + 1}_boss`);
    const northSeen = nbi >= 0 && NORTH_BEFORE[nbi]?.length > 0 && seeOnce(`north_boss_${nbi + 1}`);
    if ((i < 0 && nbi < 0) || (!chSeen && !northSeen && !doDuwuDie)) return false;
    saveProfile();
    this.bossIntroActive = true;
    void (async () => {
      try {
        if ((f.st as string) === 'dead') return;
        if (doDuwuDie && this.stage) {
          // Stage 1 — Discovery Soundstage: cut battle music IMMEDIATELY to howling winter wind silence!
          this.musicHold = null;
          audio.stopMusic(0.55);
          cue('snowWind', 0.85);
          const rx = Math.max(PLAY.x0 + 2.4, Math.min(PLAY.x1 - 2.4, -3.2));
          const rz = Math.max(PLAY.z0 + 2.4, Math.min(PLAY.z1 - 2.8, 0.8));
          const dPos = this.grid ? V3(...this.grid.nearestFloor(rx, rz)) : V3(rx, 0, rz);
          this.clamp(dPos, 0.7);
          const aPos = V3(dPos.x - 1.55, 0, dPos.z - 0.95);
          this.clamp(aPos, 0.6);

          const duwu = new BattleActor(HIDEOUT_PEOPLE.duwu);
          duwu.place(dPos, 0.4); duwu.yaw = 0.4; trimShadows(duwu.root, 4);
          this.stage.root.add(duwu.root);
          const dsh = contactShadow(); dsh.scale.set(0.85, 1, 0.55); dsh.position.set(dPos.x + 0.1, 0.025, dPos.z);
          this.stage.root.add(dsh);

          const dkYaw = Math.atan2(dPos.x - aPos.x, dPos.z - aPos.z);
          const donkey = new BattleActor(HIDEOUT_DONKEY);
          donkey.place(aPos, dkYaw); donkey.yaw = dkYaw; trimShadows(donkey.root, 3);
          this.stage.root.add(donkey.root);
          const ash = contactShadow(); ash.scale.set(0.95, 1, 0.55); ash.position.set(aPos.x, 0.025, aPos.z);
          this.stage.root.add(ash);

          // Dark spilled toxic herb dregs stain beside Du Wu in the snow
          const dregs = new THREE.Mesh(
            new THREE.CircleGeometry(0.68, 12).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x1a2618, transparent: true, opacity: 0.78, depthWrite: false }),
          );
          dregs.position.set(dPos.x - 0.35, 0.032, dPos.z + 0.32); dregs.renderOrder = 2;
          this.stage.root.add(dregs);

          this.roadActors.push(duwu);
          this.roadShadows.push(dsh);
          this.roadExtras.push(dregs);

          warmLines(DUWU_DIE_NORTH, 5);
          await this.cine(duwuDieShots(this.cineHost, duwu, donkey, f, dPos));
          let dieT = 0, deadPose = false, kneelWant = 0, kneelBlend = 0, hiltReady = false, hiltCoil = 0;
          let bread: THREE.Group | null = null, breadT = 0;
          const breadStart = V3(dPos.x + 0.16, 0.26, dPos.z + 0.18);
          const breadEnd = V3(dPos.x + 0.36, 0.02, dPos.z + 0.62);
          this.cutCam([f.pos.x + 2.8, 2.55, f.pos.z + 3.8], [f.pos.x, 1.12, f.pos.z], 34, { drift: [-0.20, -0.04, -0.24], fovDrift: -1.2 });
          this.hero.scriptPose = () => {
            if (hiltReady || hiltCoil > 0.01) heroHandOnHiltPose(this.hero.a, dieT, hiltReady ? 1 : hiltCoil);
            else if (kneelBlend > 0.01) heroKneelBesidePose(this.hero.a, dieT, kneelBlend);
          };
          this.talkTick = (dt: number) => {
            dieT += dt;
            kneelBlend += (kneelWant - kneelBlend) * Math.min(1, dt * 6.5);
            duwu.update(dt); duwuPoisonPose(duwu, dieT, deadPose);
            donkey.update(dt);
            f.a.update(dt);
            if (bread && breadT < 1) {
              breadT = Math.min(1, breadT + dt / 0.55);
              const u = breadT, ease = 1 - (1 - u) * (1 - u);
              bread.position.lerpVectors(breadStart, breadEnd, ease);
              bread.position.y += 0.14 * 4 * u * (1 - u);
              bread.rotation.set(ease * 3.2, ease * 1.4, ease * 2.1);
            }
          };
          // Stage 2 — De-narrated Part A: Yin Du mocks -> player swipes DOWN 「扑雪扶住他」 -> heartbreaking final words!
          let elegyStarted = false;
          const startKneelElegy = () => {
            if (elegyStarted) return;
            elegyStarted = true;
            this.musicHold = 'bgm_afterkill';
            void audio.playMusic('bgm_afterkill', 0.9);
            kneelWant = 1;
            cue('land', 0.38);
            fxSmoke(this.hero.pos.clone().setY(0.12), 0xe8eef8, 6, { r: 0.45, spd: 0.8, up: 0.35, s: 0.32, life: 0.55, alpha: 0.6 });
          };
          await this.talk(DUWU_DIE_NORTH_A, (idx, l) => {
            if (idx === 0) {
              this.cutCam([f.pos.x + 2.8, 2.55, f.pos.z + 3.8], [f.pos.x, 1.12, f.pos.z], 34, { drift: [-0.20, -0.04, -0.24], fovDrift: -1.2 });
            } else if (l.action) {
              this.cutCam([dPos.x + 2.95, 2.55, dPos.z + 3.85], [dPos.x + 0.35, 0.52, dPos.z + 0.1], 35, { drift: [-0.20, -0.06, -0.24], fovDrift: -1.4 });
            } else if (l.who === 'jiangjin') {
              startKneelElegy();
              this.cutCam([dPos.x + 2.35, 2.05, dPos.z + 2.95], [dPos.x + 0.42, 0.56, dPos.z + 0.16], 33, { drift: [-0.14, -0.03, -0.18], fovDrift: -1.1 });
            } else {
              startKneelElegy();
              this.cutCam([dPos.x + 2.65, 2.15, dPos.z + 3.35], [dPos.x + 0.28, 0.48, dPos.z + 0.10], 33, { drift: [-0.16, -0.03, -0.20], fovDrift: -1.3 });
            }
          }, undefined, {
            onActionProgress: (frac) => { kneelWant = frac; },
            onActionDone: () => { startKneelElegy(); },
          });
          let dieSkipped = this.dialogue.wasSkipped;
          // Stage 3A — UI-free 1.75s silent cinema beat: Du Wu's hand slips limp -> abrupt icy music cut -> warm flatbread tumbles into snow!
          deadPose = true;
          if (!dieSkipped) {
            cue('bodyFall', 0.55);
            this.musicHold = null;
            audio.stopMusic(0.28);
            if (this.stage) {
              bread = buildFlatbreadProp();
              bread.position.copy(breadStart);
              this.stage.root.add(bread);
              this.roadExtras.push(bread);
            }
            this.cutCam([dPos.x + 1.55, 1.38, dPos.z + 2.15], [breadEnd.x, 0.18, breadEnd.z], 30, { drift: [-0.16, -0.04, -0.18], fovDrift: -1.5 });
            let steamAcc = 0;
            const prevDiePhase = this.phase;
            this.phase = 'talk';
            this.hud.on = false;
            await new Promise<void>(resolve => {
              let holdT = 0;
              const prevTick = this.talkTick;
              this.talkTick = (dt: number) => {
                prevTick?.(dt);
                holdT += dt;
                steamAcc += dt;
                if (bread && breadT >= 0.85 && steamAcc >= 0.25) {
                  steamAcc = 0;
                  fxSmoke(breadEnd.clone().setY(0.10), 0xf6efe0, 2, { r: 0.12, spd: 0.22, up: 0.55, s: 0.16, life: 0.8, alpha: 0.45 });
                }
                if (holdT >= 1.75) {
                  this.talkTick = prevTick;
                  this.phase = prevDiePhase;
                  resolve();
                }
              };
            });
          } else {
            this.musicHold = null;
            audio.stopMusic(0.28);
          }
          // Stage 3B — De-narrated Part B: Yin Du sneers -> player swipes UP 「起身按刀」 -> vengeance music & icy vow!
          const riseToBlade = () => {
            if (hiltReady) return;
            kneelWant = 0; hiltReady = true; hiltCoil = 1;
            this.hero.a.yaw = Math.atan2(f.pos.x - this.hero.pos.x, f.pos.z - this.hero.pos.z);
            cue('draw', 0.82); cue('bladeRing', 0.78);
            fxRing(this.hero.pos.clone().setY(0.06), 0xffe4a0, 2.3, { life: 0.78, width: 0.09, bright: 1.5 } as never);
            fxSparks(this.hero.pos.clone().setY(0.95), 0xffe4a0, 14, 3.6);
            const hp = this.hero.pos;
            const dx = f.pos.x - hp.x, dz = f.pos.z - hp.z, l = Math.hypot(dx, dz) || 1;
            this.cutCam([hp.x - (dx / l) * 2.8 + 1.4, 2.35, hp.z - (dz / l) * 2.8 + 1.2], [f.pos.x, 1.05, f.pos.z], 35, { drift: [(dx / l) * 0.25, -0.04, (dz / l) * 0.25], fovDrift: -1.4 });
            void audio.playMusic('bgm_boss', 0.55);
          };
          if (!dieSkipped) {
            await this.talk(DUWU_DIE_NORTH_B, (_idx, l) => {
              if (l.who === 'yindu') {
                this.cutCam([f.pos.x - 2.6, 2.45, f.pos.z + 3.6], [f.pos.x, 1.15, f.pos.z], 33, { drift: [0.20, -0.04, -0.22], fovDrift: -1.2 });
              } else if (l.action) {
                this.cutCam([dPos.x + 2.65, 2.15, dPos.z + 3.35], [this.hero.pos.x, 0.88, this.hero.pos.z], 34, { drift: [-0.14, 0.10, -0.18], fovDrift: -1.3 });
              } else {
                riseToBlade();
              }
            }, undefined, {
              onActionProgress: (frac) => {
                kneelWant = Math.max(0, 1 - frac);
                hiltCoil = frac > 0.45 ? (frac - 0.45) / 0.55 : 0;
              },
              onActionDone: () => { riseToBlade(); },
            });
          } else {
            void audio.playMusic('bgm_boss', 0.55);
          }
          this.hero.scriptPose = null; this.talkTick = null; this.releaseCutCam();
          this.musicHold = null;
          // Freeze Du Wu completely still on the snow edge during the revenge duel; donkey flees offstage
          duwuPoisonPose(duwu, 99, true);
          this.roadStill.add(duwu);
          donkey.dispose(); ash.parent?.remove(ash);
          const p = profile(); p.seen['duwu_die_north'] = 1; p.seen['duwu_die'] = 1; p.seen['duwu_dead'] = 1; p.seen['north_boss_2'] = 1; saveProfile();
          if ((f.st as string) === 'dead') return;
          // Jump straight from Liu Bai's icy vow into the vengeance duel (no jarring generic pre-fight banter!)
          this.bossEnterPose(f);
        } else {
          await this.cine(bossIntroShots(this.cineHost, f, name, { prologue: false }));
          if ((f.st as string) === 'dead') return;
          if (nbi >= 0 && NORTH_BEFORE[nbi]?.length) {
            await this.playBossBeforeTalk(f, -1, NORTH_BEFORE[nbi]);
          } else if (i >= 0) {
            await this.playBossBeforeTalk(f, i);
          }
          if ((f.st as string) === 'dead') return;
          this.bossEnterPose(f);
        }
      } finally { this.bossIntroActive = false; }
      afterIntro?.();
    })();
    return true;
  }
  /** act-157: multi-angle shot-reverse-shot + 3D acting during South & North boss-before confrontations */
  private async playBossBeforeTalk(f: Foe, i: number, customLines?: Line[]) {
    const lines = customLines ?? CH_BEFORE[i];
    if (!lines || !lines.length) return;
    const hp = this.hero.pos, bp = f.pos;
    const dx = bp.x - hp.x, dz = bp.z - hp.z, len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len, dirZ = dz / len;
    let nx = -dirZ, nz = dirX; if (nz < 0) { nx = -nx; nz = -nz; }
    const mx = (hp.x + bp.x) * 0.5, mz = (hp.z + bp.z) * 0.5;
    this.hero.a.yaw = Math.atan2(dx, dz);
    f.a.yaw = Math.atan2(-dx, -dz);
    if (i === 4 && f.a.bones.blade) f.a.bones.blade.visible = false;
    const setCam = (pos: V, look: V, fov: number) => {
      this.cutCam(pos, look, fov, { drift: [-nx * 0.24, -0.04, -nz * 0.24], fovDrift: -1.2 });
    };
    setCam([mx + nx * 5.2, 2.7, mz + nz * 5.2 + 1.0], [mx, 1.15, mz], 37);
    let bt = 0, hiltOn = false;
    this.talkTick = (dt: number) => {
      bt += dt;
      f.a.update(dt);
    };
    await this.talk(lines, (_idx, l) => {
      if (l.who === 'jiangjin') {
        if (/该归位了|你下炉去陪她|匣子留下|欠他的命|一起算/.test(l.text)) {
          if (!hiltOn) { hiltOn = true; this.hero.scriptPose = () => heroHandOnHiltPose(this.hero.a, bt); }
          cue('parry', 0.42);
          fxRing(hp.clone().setY(0.06), 0xeef4ff, 2.1, { life: 0.75, width: 0.08, bright: 1.45 } as never);
          if (/下炉/.test(l.text)) fxEmbers(hp.clone().setY(0.75), 0xff8a2c, 14, { r: 0.9, up: 2.2, life: 0.95 });
          setCam([hp.x + nx * 2.75 + dirX * 1.35, 2.28, hp.z + nz * 2.75 + dirZ * 1.35], [hp.x, 1.08, hp.z], 34);
        } else if (/喂了你三天姜汤/.test(l.text)) {
          fxRing(hp.clone().setY(0.06), 0xeef4ff, 1.85, { life: 0.70, width: 0.07, bright: 1.3 } as never);
          setCam([hp.x + nx * 2.85 + dirX * 1.25, 2.28, hp.z + nz * 2.85 + dirZ * 1.25], [hp.x, 1.08, hp.z], 34);
        } else {
          setCam([hp.x + nx * 3.1 + dirX * 1.2, 2.38, hp.z + nz * 3.1 + dirZ * 1.2], [hp.x + dirX * 0.4, 1.08, hp.z + dirZ * 0.4], 35);
        }
      } else {
        if (/拇指，泡在药酒里/.test(l.text)) {
          cue('click', 0.58);
          fxSparks(bp.clone().setY(1.2), 0xffc868, 12, 3.0);
          setCam([bp.x - nx * 2.9 - dirX * 1.8, 2.38, bp.z - nz * 2.9 - dirZ * 1.8], [bp.x, 1.15, bp.z], 35);
        } else if (/出刀吧。我看看他把你教成了什么样/.test(l.text)) {
          if (f.a.bones.blade) f.a.bones.blade.visible = true;
          cue('draw', 0.9); cue('bladeRing', 0.78);
          fxSparks(bp.clone().setY(1.25), 0xfff0c0, 14, 3.8);
          setCam([bp.x + nx * 2.9 - dirX * 1.6, 2.34, bp.z + nz * 2.9 - dirZ * 1.6], [bp.x, 1.15, bp.z], 35);
        } else {
          setCam([bp.x + nx * 3.7 - dirX * 1.85, 2.58, bp.z + nz * 3.7 - dirZ * 1.85], [bp.x, 1.32, bp.z], 36);
        }
      }
    });
    if (i === 4 && f.a.bones.blade) f.a.bones.blade.visible = true;
    this.hero.scriptPose = null; this.talkTick = null; this.releaseCutCam();
  }
  camKick(dir: THREE.Vector3, m: number) { const d = dir.clone().setY(0); if (d.lengthSq() < 1e-6) return; this.kickV.addScaledVector(d.normalize(), m * CAM_W * Math.E * FX.shakeScale); }
  camPunch(m: number) { this.punchV += m * CAM_W * Math.E * FX.shakeScale; }
  private camSprings(rdt: number) {
    // critically damped (ω = CAM_W): x'' = −ω²x − 2ωx', stepped in a few slices so a long frame stays stable
    const n = Math.max(1, Math.ceil(rdt / 0.008)), h = rdt / n, w2 = CAM_W * CAM_W, c = 2 * CAM_W;
    for (let i = 0; i < n; i++) {
      this.kickV.addScaledVector(this.kick, -w2 * h).addScaledVector(this.kickV, -c * h); this.kick.addScaledVector(this.kickV, h);
      this.punchV += (-w2 * this.punch - c * this.punchV) * h; this.punch += this.punchV * h;
    }
    CAM.kick.copy(this.kick); CAM.zoom = Math.max(-0.1, Math.min(0.15, this.punch));
  }
  // ------------------------------------------------------------ act-19: 刀谱, 挑空斩, 飞踢
  /** three manuals not learnt yet for the equipped weapon, one taken (none left: a boon instead) */
  private async manualPick() {
    const wid = this.hero?.weaponId ?? equippedWeapon(profile(), this.dbgAllWeapons);
    const list = drawManuals(this.perks.moves, 3, Math.random, wid); if (!list.length) { await this.boonPick(); return; }
    await this.pickManuals(list);
  }
  private async pickManuals(list: typeof MANUALS) {
    const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide();
    const p = profile();
    const wid = this.hero?.weaponId ?? this.currentWeaponId(p);
    const wName = weaponDef(wid).name;
    this.cards.setMiniContext(this.wearing, wid, weaponLevel(p, wid));
    const cur = list;
    const i = await this.cards.open(cur.map(m => ({ boon: manualCard(m), tier: 0 })), {
      header: { title: '遗卷刀谱', sub: msg`${wName} · 择一习得新招`, col: '#f5ede0', seal: '谱', align: 'left' },
      footer: uiConsoleFooter('manual'),
      onInspect: () => this.openOwnedQuick(),
    });
    const m = cur[i];
    if (!m) {
      if (!this.cards.on) this.hud.on = true;
      this.phase = was === 'pick' ? 'fight' : was;
      return;
    }
    this.perks.moves[m.id] = true; this.log.push(`manual ${m.id}`); this.syncMarks(); this.settleDoors();
    this.hud.on = true; this.feed.push('manual', () => msg`刀谱 · ${m.name}`, 0, 'manual:' + m.id);
    // 11-18 (用户：「如何释放的教学不能是纯文字哈」): a ghost of her does the move once beside her, the HUD's buttons pressed in step
    await this.demoMove(m.id);
    this.phase = was === 'pick' ? 'pick' : was;
  }
  // ------------------------------------------------------------ 11-18: what this run has taken, shown on the HUD; the 刀谱 demonstration
  private demo = new MoveDemo();
  /** a ghost of her plays the move (the world holds still: she takes no input) — a tap or any key skips it */
  private async demoMove(id: string) {
    if (this.botOn || !this.hero) return;
    const was = this.phase; this.phase = 'pick'; this.hero.vel.set(0, 0, 0);
    await this.demo.play(id, { at: this.hero.pos.clone(), def: this.wearing, hud: this.hud, weaponId: this.hero.weaponId, weaponLv: this.hero.weaponLv });
    this.inp.latch();
    if (this.phase === 'pick') this.phase = was;
  }
  /** 11-19 (用户：「暂停菜单『已得』里点某个招式也显示这一招的残影示意」): the ghost plays in the stopped world (real time), the
   *  HUD's buttons shown so its presses read; the list steps aside until it ends (a tap / back / Start ends it early) */
  private previewOn = false;
  private previewMove(id: string): boolean {
    if (!this.hero || !manualOf(id) || this.demo.on) return false;
    this.previewOn = true; PAUSE.fx = true; this.hud.on = true;
    void this.demo.play(id, { at: this.hero.pos.clone(), def: this.wearing, hud: this.hud, weaponId: this.hero.weaponId, weaponLv: this.hero.weaponLv }).then(() => {
      this.previewOn = false; PAUSE.fx = false;
      if (PAUSE.on) { this.hud.on = false; this.hud.update(0, this.inp, []); }
    });
    return true;
  }
  /** the marks on the HUD's buttons & top-left readable build strip: every 刀谱 and 秘传 this run has taken (none in the yard) */
  private syncMarks() {
    const list: Mark[] = [];
    const manuals: string[] = [];
    let boonCount = 0;
    if (this.room >= 0) {
      for (const m of MANUALS) if (this.perks.moves[m.id]) { const e = entryOfManual(m); list.push({ id: 'm:' + m.id, target: e.target, kind: 'manual', tier: 0, col: e.col }); manuals.push(m.name); }
      for (const b of BOONS) { const t = tierOf(this.perks, b.id); if (t >= 0) { const e = entryOfBoon(b, t); list.push({ id: 'b:' + b.id, target: e.target, kind: 'boon', tier: t, col: e.col }); boonCount++; } }
    }
    this.hud.buildInfo = { manuals, boonCount };
    this.hud.setMarks(list);
  }
  /** act-151: Unified 招式谱 (Hades-2 style):
   *  1) Current equipped weapon's true moveset (with run Boons slotted inline onto their trigger button!);
   *  2) 本局已得 (only manuals & boons genuinely learned — zero duplication);
   *  3) 据点备战 (active Sun Ao Arcana meditation cards & equipped Keepsake). */
  private buildSections(): Section[] {
    const p = profile();
    ensureArcana(p);
    const wid = equippedWeapon(p, this.dbgAllWeapons), wlv = weaponLevel(p, wid), wdef = WEAPONS[wid];
    // Gather owned boons by slot for inline attachment onto weapon base moves
    const slotBoons: Record<string, AttachedBoon[]> = {};
    const archCounts: Partial<Record<Archetype, number>> = {};
    const ownedBoons: SkillEntry[] = [];
    for (const b of BOONS) {
      const tr = tierOf(this.perks, b.id);
      if (tr < 0) continue;
      archCounts[b.arch] = (archCounts[b.arch] ?? 0) + 1;
      const ai = ARCH_INFO[b.arch];
      if (b.slot) {
        (slotBoons[b.slot] ??= []).push({
          name: b.name,
          col: ai?.col ?? '#ffd878',
          tier: tr,
          eff: b.eff,
          num: fillVals(b.note, b, tr),
        });
      }
      ownedBoons.push(entryOfBoon(b, tr));
    }
    const signatureIds = new Set(['lianhuan', 'iai', 'parry', 'dcut', 'plunge']);
    const baseEntries = baseSkillsForWeapon(wid, wlv)
      .filter(s => signatureIds.has(s.id))
      .map(s => entryOfBase(s, s.slot ? slotBoons[s.slot] : undefined));
    const knownMoves = this.dbgAllMoves ? ALL_MOVES : (this.room >= 0 ? this.perks.moves : {});
    const ms = MANUALS.filter(m => knownMoves[m.id]).map(entryOfManual);
    const runList: SkillEntry[] = [...ms, ...ownedBoons];
    // Active Sun Ao Arcana cards + equipped Keepsake
    const metaList: SkillEntry[] = [];
    const roman = ['Ⅰ', 'Ⅱ', 'Ⅲ'];
    for (const def of ARCANA) {
      if (!isArcanaActive(p, def.id)) continue;
      const rk = Math.max(1, arcanaRank(p, def.id));
      const val = def.vals[Math.min(2, rk - 1)];
      const valStr = def.id === 'wind' ? `-${val}%` : def.id === 'ear' ? msg`慢${val}%` : def.unit === '%' ? `+${val}%` : def.unit === '点' ? `+${val}点` : def.unit ? `${val}${def.unit}` : `+${val}`;
      metaList.push({
        id: 'arc_' + def.id,
        kind: 'arcana',
        name: def.name,
        tag: `${roman[rk - 1]}阶`,
        badge: { text: def.grasp === 0 ? '自动生效' : `悟性 ${def.grasp}`, col: def.grasp === 0 ? '#ffe478' : '#88f8be', hot: def.grasp === 0 },
        tier: rk - 1,
        icon: 'stance',
        customGlyph: def.glyph,
        steps: null,
        effect: def.desc,
        num: `${def.statLabel} ${valStr}`,
        col: def.grasp === 0 ? 0xffe074 : 0x7ef0a8,
        target: 'hp',
        lit: null,
      });
    }
    const kid = equippedKeepsake(p, this.dbgAllWeapons);
    if (kid) {
      const ks = KEEPSAKES[kid], star = keepsakeStar(p, kid);
      metaList.push({
        id: 'ks_' + kid,
        kind: 'keepsake',
        name: ks.name,
        tag: starLabel(star),
        badge: { text: '随身信物', col: '#ffd878' },
        tier: Math.max(0, star - 1),
        icon: 'ult',
        customGlyph: ks.glyph,
        steps: null,
        effect: ks.effect(star),
        num: `${ks.owner} · ${starLabel(star)}`,
        col: parseInt(ks.col.replace('#', ''), 16) || 0xffd878,
        target: 'hp',
        lit: null,
      });
    }
    const wepTitle = wlv > 0 ? msg`${wdef.name} · ${['', '一', '二', '三'][wlv] ?? wlv}阶招式` : msg`${wdef.name} · 招式`;
    const sections: Section[] = [
      { title: wepTitle, list: baseEntries },
      { title: UI_WORDS.runOwned, list: runList, empty: UI_WORDS.ownedEmpty },
    ];
    if (metaList.length) sections.push({ title: UI_WORDS.meta, list: metaList });
    return sections;
  }
  /** act-182: Live Hero Info snapshot for Tab 0 (英雄总览) left 3D Mini-World showcase */
  private heroShowcaseData() {
    const p = profile();
    ensureArcana(p);
    const wid = equippedWeapon(p, this.dbgAllWeapons), wlv = weaponLevel(p, wid), wdef = WEAPONS[wid];
    const kid = equippedKeepsake(p, this.dbgAllWeapons);
    const ks = kid ? KEEPSAKES[kid] : null, ksStar = kid ? keepsakeStar(p, kid) : 0;
    const mods = this.room >= 0 ? this.mods : runMods(p);
    const onRun = this.room >= 0;
    const maxHp = Math.round(onRun && this.hero ? this.hero.maxHp : 100 + mods.hpBonus + (p.meal === 'feast' ? 15 : 0));
    const hp = Math.max(0, Math.round(onRun && this.hero ? this.hero.hp : maxHp));
    const dmgPct = Math.round(mods.dmgMul * 100);
    const critPct = Math.round(mods.critBonus * 100);
    const maxDarts = 3 + mods.dartBonus;
    const intent = onRun ? Math.floor(this.intent) : 0;
    const outfitCol = COLLECTORS.find(c => c.cat === 'outfit' && c.value === this.wearing?.id);
    const outfitName = outfitCol ? outfitCol.name : (this.wearing?.id === 'fine_white' ? '白发玄衣' : '斗笠玄衣');
    const reg = REGIONS[this.region];
    const roomLabel = onRun
      ? (reg ? msg`${reg.name} · 第${this.room + 1}间` : msg`第${this.room + 1}间`)
      : '古窑据点';
    const activeArcs = ARCANA.filter(d => isArcanaActive(p, d.id));
    const arcanaSummary = activeArcs.length
      ? activeArcs.slice(0, 3).map(d => d.name).join(' · ')
      : '据点孙婆婆处参悟配牌';
    const arcanaModelKey = activeArcs.length ? 'arc_' + activeArcs[0].id : 'medBowl';
    const aCounts = archCounts(this.perks);
    let synergyLine: string | undefined;
    for (const [ak, cnt] of Object.entries(aCounts) as Array<[Archetype, number]>) {
      if (cnt >= 2 && ARCH_INFO[ak]) {
        const ai = ARCH_INFO[ak];
        synergyLine = msg`${ai.name}${cnt >= 3 ? '极势' : '成势'} · ${cnt >= 3 ? ai.b3 : ai.b2}`;
        break;
      }
    }
    return {
      heroName: '刘白',
      outfitName,
      weaponName: wdef.name,
      weaponLv: wlv,
      weaponCol: wdef.col,
      weaponSummary: wdef.summary,
      keepsakeId: kid ?? null,
      keepsakeName: ks ? ks.name : '未佩带',
      keepsakeStar: ks && ksStar ? starLabel(ksStar) : '',
      keepsakeCol: ks?.col ?? '#8a7e70',
      keepsakeDesc: ks ? ks.effect(Math.max(1, ksStar) as 1 | 2 | 3) : '据点信物匣可佩带',
      keepsakeGlyph: ks?.glyph,
      hp, maxHp, dmgPct, critPct, maxDarts, intent,
      arcanaUsed: arcanaUsed(p),
      arcanaCap: arcanaCap(p),
      arcanaSummary,
      arcanaModelKey,
      synergyLine,
      roomLabel,
    };
  }
  /** act-182 / act-199: 3-Tab 刀客 Console Panel (Tab 0 总览 | Tab 1 刀法 | Tab 2 秘传) */
  private buildHeroTabs(): { overview: Section[]; weapon: Section[]; boons: Section[] } {
    const p = profile();
    ensureArcana(p);
    const wid = equippedWeapon(p, this.dbgAllWeapons), wlv = weaponLevel(p, wid), wdef = WEAPONS[wid];
    const slotBoons: Record<string, AttachedBoon[]> = {};
    const archCountsMap: Partial<Record<Archetype, number>> = {};
    const ownedBoons: SkillEntry[] = [];
    const ownedRaw: Array<{ b: typeof BOONS[number]; tr: number }> = [];
    for (const b of BOONS) {
      const tr = tierOf(this.perks, b.id);
      if (tr < 0) continue;
      archCountsMap[b.arch] = (archCountsMap[b.arch] ?? 0) + 1;
      const ai = ARCH_INFO[b.arch];
      if (b.slot) {
        (slotBoons[b.slot] ??= []).push({
          name: b.name, col: ai?.col ?? '#ffd878', tier: tr, eff: b.eff, num: fillVals(b.note, b, tr),
        });
      }
      ownedRaw.push({ b, tr });
    }
    for (const { b, tr } of ownedRaw) {
      const eb = entryOfBoon(b, tr);
      const ai = ARCH_INFO[b.arch];
      const curN = archCountsMap[b.arch] ?? 0;
      if (ai && curN >= 3) {
        eb.badge = { text: msg`${ai.name} · 叁重极势`, col: '#ffe878', hot: true };
        eb.resNote = msg`极势 · ${ai.b3}`;
      } else if (ai && curN >= 2) {
        eb.badge = { text: msg`${ai.name} · 贰重成势`, col: '#ffe878', hot: true };
        eb.resNote = msg`成势 · ${ai.b2}`;
      } else if (ai) {
        eb.badge = { text: msg`${ai.name} · 再得一门成势：${ai.b2}`, col: ai.col, hot: false };
      }
      ownedBoons.push(eb);
    }
    const signatureIds = new Set(['lianhuan', 'iai', 'parry', 'dcut', 'plunge']);
    const baseEntries = baseSkillsForWeapon(wid, wlv)
      .filter(s => signatureIds.has(s.id))
      .map(s => entryOfBase(s, s.slot ? slotBoons[s.slot] : undefined));
    const knownMoves = this.dbgAllMoves ? ALL_MOVES : (this.room >= 0 ? this.perks.moves : {});
    const ms = MANUALS.filter(m => knownMoves[m.id]).map(entryOfManual);

    // Active Sun Ao Arcana + Keepsake
    const metaList: SkillEntry[] = [];
    const roman = ['Ⅰ', 'Ⅱ', 'Ⅲ'];
    for (const def of ARCANA) {
      if (!isArcanaActive(p, def.id)) continue;
      const rk = Math.max(1, arcanaRank(p, def.id));
      const val = def.vals[Math.min(2, rk - 1)];
      const valStr = def.id === 'wind' ? `-${val}%` : def.id === 'ear' ? msg`慢${val}%` : def.unit === '%' ? `+${val}%` : def.unit === '点' ? `+${val}点` : def.unit ? `${val}${def.unit}` : `+${val}`;
      metaList.push({
        id: 'arc_' + def.id, kind: 'arcana', name: def.name, tag: `${roman[rk - 1]}阶`,
        badge: { text: def.grasp === 0 ? '自动生效' : `悟性 ${def.grasp}`, col: def.grasp === 0 ? '#ffe478' : '#88f8be', hot: def.grasp === 0 },
        tier: rk - 1, icon: 'stance', customGlyph: def.glyph, steps: null,
        effect: def.desc, num: `${def.statLabel} ${valStr}`,
        col: def.grasp === 0 ? 0xffe074 : 0x7ef0a8, target: 'hp', lit: null,
      });
    }
    const kid = equippedKeepsake(p, this.dbgAllWeapons);
    let ksEntry: SkillEntry | null = null;
    if (kid) {
      const ks = KEEPSAKES[kid], star = keepsakeStar(p, kid);
      ksEntry = {
        id: 'ks_' + kid, kind: 'keepsake', name: ks.name, tag: starLabel(star),
        badge: { text: '随身信物', col: '#ffd878' }, tier: Math.max(0, star - 1),
        icon: 'ult', customGlyph: ks.glyph, steps: null,
        effect: ks.effect(star), num: `${ks.owner} · ${starLabel(star)}`,
        col: parseInt(ks.col.replace('#', ''), 16) || 0xffd878, target: 'hp', lit: null,
      };
      metaList.push(ksEntry);
    }

    const overview: Section[] = [];

    // ---- Tab 1: 刀法 (Pure Move Index: Base Weapon Moves + Learned Manuals — omit empty 已习刀谱 in Hideout!)
    const wepTitle = msg`佩刀招式 · ${wdef.name}`;
    const weapon: Section[] = [
      { title: wepTitle, list: baseEntries },
      ...(ms.length || this.room >= 0 ? [{ title: '已习刀谱', list: ms, empty: '战斗拾取遗卷可习得新招' }] : []),
    ];

    // ---- Tab 2: 秘传 (Run Boons + Active Arcana / Keepsake)
    const boons: Section[] = [
      { title: '已得秘传', list: ownedBoons, empty: '出征斩敌即可择取流派秘传' },
      ...(metaList.length ? [{ title: '心法与信物', list: metaList }] : []),
    ];

    return { overview, weapon, boons };
  }
  /** light foes can be thrown: not the 力士, not a 渠帅, not an elite, not a dummy */
  private launchable(f: Foe) { return f.kind !== 'dummy' && !isBoss(f) && f.d.role !== 'brute' && !f.elite; }
  /** 挑空斩: the rising cut — everyone in the arc is hit, the light ones go up into the air (and hang there a moment) */
  private launchCut(o: { from: THREE.Vector3; yaw: number; range: number; half: number; dmg: number }) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw); let n = 0;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const heroWY = this.hero.pos.y + this.hero.y;
      if (Math.abs(f.pos.y - heroWY) > 0.88) continue;
      const dx = f.pos.x - o.from.x, dz = f.pos.z - o.from.z, l = Math.hypot(dx, dz); if (l > o.range + f.d.r) continue;
      if (l > f.d.r + 0.3 && Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)) > o.half) continue;
      this.hitFoe(f, o.dmg, o.from, { knock: 0.15, heavy: true, kind: 'launch', stagger: 1.5 }); n++;
      const fGy = this.grid ? this.grid.groundAt(f.pos.x, f.pos.z) : 0;
      if ((f.st as string) !== 'dead') {
        if (this.launchable(f)) {
          f.airV = 10.5; f.pos.y = Math.max(f.pos.y, fGy + 0.05); f.vel.set(fx * 1.2, 0, fz * 1.2);
          this.lofted.set(f, clock.time);
        } else {
          // 升龙断云对霸体头目补偿：不白板，标记短暂空中锁定让断云三连与砸地同样打满！
          f.mem.airLockAt = clock.time;
          this.lofted.set(f, clock.time);
        }
      }
    }
    if (this.props) this.applyProps(this.props.hitArc(o.from, o.yaw, o.range, o.half, { src: 'hero', heavy: true }, this.targets()));
    this.leaves?.blast(o.from.x + fx, o.from.z + fz, 1.6, 4);
    slashArc.swing({ kind: 'launch', from: o.from, follow: this.hero.pos, yaw: o.yaw, range: o.range, half: o.half });
    // act-138 挑云 signature: crisp rising vertical 3D voxel crescent + updraft wind ring so players instantly read the launcher
    slashArc.clashCross(o.from.clone().add(V3(fx * 1.05, 1.15, fz * 1.05)), V3(fx, 0, fz), Math.PI * 0.42, 'launch', 0.22, 0.88);
    fxRing(o.from.clone().setY(0.08), 0xd4eaf6, 1.35, { life: 0.26, width: 0.12 } as never);
    this.feel('launch', true, n, V3(fx, 0, fz)); return n;
  }
  /** 飞踢 (穿心腿): the first foe in front takes the kick and is sent flying the way the hero was dashing (into walls, jars, others) */
  private kickHit(o: { from: THREE.Vector3; dir: THREE.Vector3; dmg: number }) {
    let best: Foe | null = null, bd = 1e9;
    for (const f of this.foes) {
      if (f.st === 'dead') continue;
      const dx = f.pos.x - o.from.x, dz = f.pos.z - o.from.z, l = Math.hypot(dx, dz); if (l > 1.5 + f.d.r) continue;
      if (dx * o.dir.x + dz * o.dir.z < -0.2) continue; if (l < bd) { bd = l; best = f; }
    }
    const at = o.from.clone().addScaledVector(o.dir, 0.9).setY(0.9);
    // act-138 穿心腿 signature: dry kinetic wind-ring & ground dust kick (even on whiff so the martial kick reads distinctly from a blade swing!)
    fxRing(at.clone().setY(0.85), 0xeadcc4, 0.95, { life: 0.20, width: 0.12 } as never);
    dustBlocks(o.from.clone().addScaledVector(o.dir, 0.6), 6, o.dir.clone());
    if (this.props) this.applyProps(this.props.hitCircle(at.x, at.z, 0.75, { src: 'hero', heavy: true, slide: true, dir: [o.dir.x, o.dir.z] }, this.targets()));
    if (!best) return 0;
    this.hitFoe(best, o.dmg, o.from, { knock: 0, heavy: true, kind: 'kick', stagger: 1.4, poiseMul: isBoss(best) ? 2.2 : 1.5 });
    if (best.st !== 'dead') {
      const fly = this.launchable(best), sp = fly ? 16.5 : 5.5 / Math.max(1, best.d.mass * 0.6);
      best.vel.copy(o.dir).setY(0).normalize().multiplyScalar(sp); if (fly) { best.airV = 4.6; best.pos.y = Math.max(best.pos.y, 0.05); }
    }
    fxShock(best.pos.clone().setY(0.12), 0xffd258, 2.2, { life: 0.34 });
    fxRing(best.pos.clone().setY(0.1), 0xffe484, 2.6, { life: 0.35, width: 0.16 } as never);
    // 穿心雷踹 (th_kick): 命中爆雷波及周围敌兵
    for (const o2 of this.foes.slice()) {
      if (o2 === best || o2.st === 'dead' || o2.pos.distanceTo(best.pos) > 2.6 + o2.d.r) continue;
      this.hitFoe(o2, Math.round(o.dmg * 0.65), best.pos, { knock: 1.2, heavy: true, kind: 'kick', stagger: 0.7 });
    }
    fxImpact(best.a.chest(), 0xffe880, 1.4, { dir: o.dir.clone(), ground: false, stop: false, shake: false }); cue('wallSlam', 0.7); cue('thunder', 0.45); this.feel('kick', true, 1, o.dir.clone());
    this.leaves?.blast(best.pos.x, best.pos.z, 1.5, 6);
    return 1;
  }
  // ------------------------------------------------------------ 11-18 秘传：改招为主
  // (用户：「我打了半天了还没个新招，一直在给我加数值。强化卡片也难以辨认都是干嘛的」) every boon changes how one button plays — each of
  // these is the boon's own picture and blow; the boons.ts table is the list, its `slot` the button
  /** 奔雷贯阵 (th_bolt): 8.0m unblockable golden thunder lance piercing straight through shield formations */
  private pierceLine(from: THREE.Vector3, dir: THREE.Vector3, dmg: number, len = 8.0) {
    const L = len, yaw = Math.atan2(dir.x, dir.z);
    const a = from.clone().addScaledVector(dir, 0.55).setY(1.0), b = from.clone().addScaledVector(dir, L).setY(1.0);
    slashArc.line({ a, b, width: 1.18, y: 1.0, palette: 'thunder_heavy', sweep: 0.018, fade: 0.38 });
    voxDustPlume(from.clone().addScaledVector(dir, 0.7).setY(0), 6, { r: 0.45, spd: 2.2, up: 1.1, size: 0.20, life: 0.48, dir });
    for (let i = 1; i <= 8; i++) {
      const p = from.clone().addScaledVector(dir, i * (L / 8)).setY(0);
      after(i * 0.015, () => {
        voxCrackStep(p, dir, yaw, 0.85, i, { seamCol: 0xdfa840, seamBright: 1.28, width: 0.24, life: 1.4, spikes: i % 3 === 0, branch: false, dust: 0.55 });
        if (i % 2 === 0) {
          addBlock(p.clone().setY(0.95 + (i % 4 === 0 ? 0.18 : -0.14)), { size: [0.14, 0.14, 0.42], col: 0xffe484, glow: true, bright: 1.32, life: 0.24, shrink: 0.18, rot: yaw + (i % 4 === 0 ? 0.3 : -0.3) });
        }
      });
    }
    cue('bladeRing', 0.65); cue('thunder', 0.45);
    const ab = b.clone().sub(a).setY(0), L2 = Math.max(1e-4, ab.lengthSq()); let n = 0;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const t = f.pos.clone().sub(a).setY(0).dot(ab) / L2; if (t < 0 || t > 1) continue;
      const q = a.clone().addScaledVector(ab, t); if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) > f.d.r + 0.55) continue;
      // kind 'plunge' bypasses frontal shield blocks so 奔雷贯阵 truly shatters shield formations!
      this.hitFoe(f, Math.round(dmg * 1.85), from, { knock: 1.2, heavy: true, kind: 'plunge', poiseMul: 1.65 }); n++;
    }
    if (this.props) this.applyProps(this.props.hitSeg(a, b, 0.45, { src: 'hero', heavy: true }, this.targets()));
    if (n) this.feel('k5', true, n, dir.clone());
  }
  /** 月牙刀芒 / 八方雷旋 expanded sweep ring */
  private spinRing(at: THREE.Vector3, r: number, gold = false) {
    slashArc.ringArc(at, r, 0.92, gold ? 'thunder_heavy' : 'spin', 0.28, 24);
    fxRing(at.clone().setY(0.9), gold ? 0xffe070 : 0xe8f4ff, r, { life: 0.28, width: 0.16, fill: 0.03, bright: 1.3 } as never);
    fxRing(at.clone().setY(0.08), gold ? 0xf2b848 : 0xc8d8e8, r * 0.95, { life: 0.34, width: 0.10, fill: 0.02 } as never);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; fxSparks(at.clone().add(V3(Math.sin(a) * r, 0.9, Math.cos(a) * r)), gold ? 0xfff0a0 : 0xeaf4ff, 2, 3.2, { dir: V3(Math.cos(a), 0, -Math.sin(a)), dirK: 0.9, life: 0.24 }); }
    this.leaves?.blast(at.x, at.z, r + 0.6, 5);
  }
  /** 错身留影 (fr_mirage) / 错身一闪 (bl_shadow): dash pass-through slash */
  private passHit = new Map<number, number>();
  private passing(o: { a: THREE.Vector3; b: THREE.Vector3; n: number }) {
    const hasFrost = !!this.hero?.moves.fr_mirage;
    const hasBlunt = !!this.hero?.moves.bl_shadow;
    const hasLuBuKs = equippedKeepsake(profile(), this.dbgAllWeapons) === 'lubu';
    if (!hasFrost && !hasBlunt && !hasLuBuKs) return;
    const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-4, ab.lengthSq()), dir = ab.lengthSq() > 1e-6 ? ab.clone().normalize() : this.hero.a.fwd();
    for (const f of this.foes.slice()) {
      if (f.st === 'dead' || this.passHit.get(f.uid) === o.n) continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t);
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) > f.d.r + 0.62) continue;
      this.passHit.set(f.uid, o.n);
      const c = f.a.chest(), side = V3(dir.z, 0, -dir.x);
      slashArc.clashCross(c, side, 0.48, hasBlunt || (hasLuBuKs && !hasFrost) ? 'blunt_flash' : 'dcut', 0.24, 0.92);
      fxSparks(c, hasBlunt ? 0xffa878 : hasFrost ? 0x9cf0ff : 0xffb088, 8, 3.6);
      const dmg = hasBlunt ? Math.round(TUNE.atkDmg * 1.35) : hasFrost ? Math.round(TUNE.atkDmg * 1.25) : Math.max(4, Math.round(TUNE.atkDmg * 0.45));
      this.hitFoe(f, dmg, o.a, { knock: 0, heavy: hasBlunt, kind: 'pass', stagger: hasBlunt ? 0.35 : 0, poiseMul: hasBlunt ? 1.8 : hasLuBuKs ? 2.0 : 1.15 });
      if (hasFrost && (f.st as string) !== 'dead') f.dartMarkT = Math.max(f.dartMarkT ?? 0, TUNE.chaseWin);
      if (hasBlunt && this.hero) this.hero.parryWinBoostT = 2.4;
      this.feel('k2', hasBlunt, 1, dir.clone());
    }
  }
  /** 掠顶 placeholder kept for HeroWorld interface compatibility (moved to weapon manuals) */
  private overHit = new Map<number, number>();
  private overhead(_o: { at: THREE.Vector3; y: number; n: number }) {
    return 0;
  }
  /** 错身留影 (fr_mirage): dash leaves a frost mirage decoy that taunts foes for 1.6s and detonates into frost needles on pop */
  private decoy: { g: THREE.Group; mat: THREE.MeshBasicMaterial; pos: THREE.Vector3; t: number; life: number } | null = null; private decoyCd = 0;
  private dashed(o: { at: THREE.Vector3; yaw: number }) {
    if (!this.hero?.moves.fr_mirage || this.decoyCd > 0) return;
    this.decoyCd = 2.8; this.dropDecoy(false);
    const h = this.hero, body = h.a.body.clone(true), mat = new THREE.MeshBasicMaterial({ color: 0x8ae0ff, transparent: true, opacity: 0.68, depthWrite: false });
    body.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.material = mat; mm.castShadow = false; } });
    const g = new THREE.Group(); g.add(body); g.position.copy(o.at).setY(0); g.rotation.y = o.yaw; scene.add(g);
    this.decoy = { g, mat, pos: o.at.clone().setY(0), t: 0, life: 1.6 };
    smokeBurst(o.at.clone().setY(0), 0.38, 6, { size: 0.24, life: 0.4 }); cue('whoosh', 0.45);
  }
  private dropDecoy(puff = true) {
    const d = this.decoy; if (!d) return; this.decoy = null;
    if (puff) {
      smokeBurst(d.pos.clone(), 0.6, 10, { size: 0.28, life: 0.55 });
      fxRing(d.pos.clone().setY(0.12), 0x8ae8ff, 3.2, { life: 0.36, width: 0.14 } as never);
      fxSparks(d.pos.clone().setY(0.8), 0xc8f6ff, 14, 5.0);
      cue('whoosh', 0.55); cue('dartThrow', 0.65);
      // 错身留影假身爆裂：对 3.2m 内敌兵造成霜爆伤害并自动钉影针
      if (this.phase === 'fight' || this.phase === 'yard') {
        for (const f of this.foes.slice()) {
          if (f.st === 'dead' || f.pos.distanceTo(d.pos) > 3.2 + f.d.r) continue;
          this.hitFoe(f, Math.round(TUNE.atkDmg * 0.9), d.pos, { knock: 0.5, heavy: false, kind: 'dart', stagger: 0.35 });
          if ((f.st as string) !== 'dead') f.dartMarkT = Math.max(f.dartMarkT ?? 0, TUNE.chaseWin);
        }
      }
    }
    scene.remove(d.g); d.mat.dispose();
  }
  private decoyStep(dt: number) {
    this.decoyCd = Math.max(0, this.decoyCd - dt);
    const d = this.decoy; if (!d) return;
    d.t += dt; d.mat.opacity = (0.56 + 0.12 * Math.sin(d.t * 18)) * Math.min(1, (d.life - d.t) / 0.2 + 0.2);
    if (d.t >= d.life || !this.hero.alive || this.phase !== 'fight' && this.phase !== 'yard') this.dropDecoy();
  }
  private decoyFor(f: Foe) { const d = this.decoy; return !!d && f.st !== 'dead' && !isBoss(f) && f.pos.distanceTo(d.pos) < 6 && f.pos.distanceTo(d.pos) < f.pos.distanceTo(this.hero.pos) + 1.5; }
  /** 截脉（点穴控制）：飞镖打断敌人蓄力/施法时触发点穴，原地定身不动 2.2/3.0/3.8 秒（精英 55%，头目短定+重破势带 7s 冷却） */
  private pinFoe(f: Foe, bossInterrupt = false) {
    if (f.kind === 'dummy') { f.a.tint(0xffe090, 0.85); fxRing(f.pos.clone().setY(0.06), 0xc8b4ff, f.d.r + 0.5, { life: 0.55 } as never); return; }
    const shad2 = archTier(this.perks, 'shadow') >= 2 ? 1.25 : 1;
    const baseDur = v(this.perks, 'pin');
    if (baseDur <= 0) return;
    let dur = baseDur * shad2;
    if (isBoss(f)) {
      if (!bossInterrupt || f.inv > 0 || clock.time - (f.mem.pinBossAt ?? -99) < 7.0) return;
      f.mem.pinBossAt = clock.time;
      dur = (0.75 + 0.25 * tierOf(this.perks, 'pin')) * shad2;
      // Boss 点穴同时造成高额破势冲击
      damageFoe(f, 0, this.hero.pos.clone(), { knock: 0, stagger: dur, poiseDmg: 38, heavy: true });
    } else if (f.elite) {
      dur *= 0.55;
    }
    interruptFoe(f, dur);
    f.vel.set(0, 0, 0);
    f.mem.acupoint = 1;
    this.pinned.set(f.uid, dur);
    fxRing(f.pos.clone().setY(0.08), 0xc8b4ff, f.d.r + 0.62, { life: 0.55, width: 0.14 } as never);
    fxRing(f.pos.clone().setY(1.05), 0xffe488, f.d.r + 0.35, { life: 0.42, width: 0.1 } as never);
    fxSparks(f.a.chest(), 0xffe8a0, 14, 4.2);
    cue('parry', 0.85); cue('bladeRing', 0.65, 1.35);
    popPix('点穴！', f.a.head().add(V3(0, 0.62, 0)), { tier: 'highlight', slash: 'gold', color: '#fff8d4', accent: '#a896ff', life: 1.05 });
    // 影脉 3 件极势：触发点穴立刻追斩一道大影刃！
    if (archTier(this.perks, 'shadow') >= 3) this.triggerShadow3Slash(f);
  }
  /** 影脉 3 件极势大影刃：点穴或引爆影印时召出重型紫金十字影刃 */
  private triggerShadow3Slash(f: Foe) {
    if (f.st === 'dead' || !this.foes.includes(f)) return;
    const c = f.a.chest();
    slashArc.clashCross(c, V3(1, 0, 0), 0.52, 'iai', 0.28, 1.15);
    trailSeg(c.clone().add(V3(-0.7, 0.45, 0)), c.clone().add(V3(0.7, -0.45, 0)), 0xb4a4ff, 0.16, { life: 0.28, bright: 2.8, spark: 0.5 });
    fxSparks(c, 0xd8ccff, 12, 4.5);
    this.hitFoe(f, Math.round(TUNE.atkDmg * 1.4), this.hero.pos.clone(), { knock: 0.2, heavy: true, kind: 'echo', stagger: 0 });
  }
  /** 点穴定身逐帧维持：原地僵直、金紫封穴环脉动 */
  private pinned = new Map<number, number>(); private pinFx = 0;
  private pinStep(dt: number) {
    if (!this.pinned.size) return;
    this.pinFx -= dt; const ring = this.pinFx <= 0; if (ring) this.pinFx = 0.28;
    for (const f of this.foes) {
      const t = this.pinned.get(f.uid); if (t == null) continue;
      if (f.st === 'dead' || t <= 0) { this.pinned.delete(f.uid); f.mem.acupoint = 0; continue; }
      this.pinned.set(f.uid, t - dt); f.vel.set(0, 0, 0);
      if (f.st !== 'stagger') { f.st = 'stagger'; f.t = 0; f.dur = Math.max(0.1, t); }
      f.a.tint(0xc6b4ff, 0.38);
      if (ring) {
        fxRing(f.pos.clone().setY(0.06), 0xb8a4ff, f.d.r + 0.42, { life: 0.3 } as never);
        fxRing(f.pos.clone().setY(1.05), 0xffe488, f.d.r + 0.24, { life: 0.24, width: 0.08 } as never);
      }
    }
  }
  /** 崩劲震岳 (bl_quake): 破势成功爆出 4.8m 巨型像素地裂与水墨赤金震波，清扫箭矢并重创周身群敌架势 */
  private burstOut(at: THREE.Vector3) {
    const R0 = 4.8;
    slashArc.ringArc(at, R0 * 0.90, 0.90, 'blunt_flash', 0.34, 28);
    voxCrater(at, 3.6, { rays: 8, seamCol: 0xd05832, seamBright: 1.26, spikes: 10, dust: 16, rubble: 14, life: 2.1 });
    voxShockDustRing(at, 1.4, R0 * 0.88, 3);
    // 清扫范围内全部敌方弹幕
    const cut: Arrow[] = [];
    for (const a of this.arrows) if (!a.dead && !a.friendly && Math.hypot(a.p.x - at.x, a.p.z - at.z) <= R0 + 0.5) cut.push(a);
    if (cut.length) this.deflect(cut, this.hero.a.yaw);
    const dmg = Math.round(TUNE.atkDmg * 1.8);
    for (const f of this.foes.slice()) {
      if (f.st === 'dead' || f.pos.distanceTo(at) > R0 + f.d.r) continue;
      this.hitFoe(f, dmg, at, { knock: 2.5, heavy: true, kind: 'burst', stagger: 1.0, poiseMul: 2.2 });
      const out = f.pos.clone().sub(at).setY(0); if (out.lengthSq() < 1e-4) out.set(0, 0, 1); f.vel.addScaledVector(out.normalize(), isBoss(f) ? 2.6 : 10.5 / Math.max(0.7, f.d.mass));
    }
    if (this.props) this.applyProps(this.props.hitCircle(at.x, at.z, R0, { src: 'hero', heavy: true, dir: [0, 1] }, this.targets()));
    this.leaves?.blast(at.x, at.z, R0 + 1.2, 10); shake(0.32 * TUNE.shake); cue('wallSlam', 0.8);
  }
  /** 裂地劈山 (hs_rift) / 断岳气斩 (bl_cleave): 纵深 8~8.5m 纯像素锯齿地裂 + 翻涌岩片 + 滚涌尘烟 */
  private riftOut(at: THREE.Vector3, yaw: number, len = 8.5, dmg = Math.round(TUNE.atkDmg * 1.9), palette: 'iai' | 'blunt_flash' = 'iai') {
    const L = len, dir = V3(Math.sin(yaw), 0, Math.cos(yaw)), STEP = 0.52, n = Math.round(L / STEP), hit = new Set<number>();
    const isBlunt = palette === 'blunt_flash';
    const seamCol = isBlunt ? 0xc8482c : 0xd8a856;
    // Razor-sharp ground-skimming voxel blade rip + origin impact pit & directional dust surge
    slashArc.line({ a: at.clone(), b: at.clone().addScaledVector(dir, L), width: 1.15, y: 0.30, palette, sweep: 0.028, fade: 0.38 });
    voxCrater(at.clone().addScaledVector(dir, 0.65).setY(0), 1.35, { rays: 4, seamCol, seamBright: 1.22, spikes: 4, dust: 8, rubble: 6, life: 1.6 });
    voxDustPlume(at.clone().addScaledVector(dir, 0.5).setY(0), 7, { r: 0.6, spd: 2.8, up: 1.3, size: 0.24, life: 0.58, dir });
    for (let i = 1; i <= n; i++) after(i * 0.020, () => {
      const p = at.clone().addScaledVector(dir, i * STEP).setY(0); const q = p.clone(); this.clamp(q, 0); if (q.distanceTo(p) > 0.35) return;
      const widen = 0.32 + Math.sin((i / n) * Math.PI) * 0.20;
      voxCrackStep(p, dir, yaw, STEP, i, {
        seamCol,
        seamBright: 1.24,
        width: widen,
        life: 2.25,
        spikes: true,
        branch: true,
        dust: 1.0,
      });
      // Terminal eruption at the end of the earth split: jagged boulder slab + billowing dust cloud!
      if (i === n) {
        voxCrater(p, 1.65, { rays: 5, seamCol, seamBright: 1.26, spikes: 6, dust: 10, rubble: 10, life: 1.9 });
      }
      for (const f of this.foes.slice()) {
        if (f.st === 'dead' || hit.has(f.uid) || Math.hypot(f.pos.x - p.x, f.pos.z - p.z) > f.d.r + 0.72) continue;
        hit.add(f.uid); this.hitFoe(f, dmg, at, { knock: 0.5, heavy: true, kind: 'rift', stagger: 0.95, poiseMul: 1.75 });
        if ((f.st as string) !== 'dead' && this.launchable(f)) { f.airV = 7.5; f.pos.y = Math.max(f.pos.y, 0.05); }
        voxRubbleBurst(f.pos.clone().setY(0.1), 5, { r: 0.35, spd: 2.6, up: 4.8, size: 0.13, life: 0.65 });
      }
      if (this.props && i % 2 === 0) this.applyProps(this.props.hitCircle(p.x, p.z, 0.55, { src: 'hero', heavy: true, dir: [dir.x, dir.z] }, this.targets()));
    });
    cue('pillarFall', 0.72); cue('wallBreak', 0.48); shake(0.28 * TUNE.shake);
  }
  /** 见红: the bleeding drip as it ticks — a drop off the wound, more for more cuts, and the body flushing dark red */
  private bleedDrip(f: Foe) {
    blood.spray(f.a.chest().add(V3(0, -0.15, 0)), V3(R(-0.3, 0.3), 0, R(-0.3, 0.3)), 1 + Math.floor(f.bleed / 2), 0.3);
    f.a.tint(0x8a1010, 0.25 + 0.06 * f.bleed);
  }
  /** 枭首: the foe is low enough to take the head (not the boss, not a dummy, not shielded) */
  private beheadable(f: Foe) { return hasBoon(this.perks, 'behead') && f.kind !== 'dummy' && !isBoss(f) && f.inv <= 0 && f.st !== 'dead' && f.hp < f.maxHp * v(this.perks, 'behead') * (f.brokenT > 0 ? 1.6 : 1) / (f.elite ? 200 : 100); }
  /** 枭首's mark: a dark red ring at the feet of each foe that can be taken now (a pooled mesh each) */
  private markRings: THREE.Mesh[] = [];
  private markStep() {
    let i = 0;
    if (hasBoon(this.perks, 'behead') && (this.phase === 'fight' || this.phase === 'yard')) for (const f of this.foes) {
      if (!this.beheadable(f)) continue;
      let m = this.markRings[i]; if (!m) { m = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 4, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xc02a20, transparent: true, opacity: 0.85, depthWrite: false })); scene.add(m); this.markRings.push(m); }
      m.visible = true; m.position.set(f.pos.x, 0.06, f.pos.z); m.scale.setScalar(f.d.r / 0.45 * (1 + 0.05 * Math.sin(clock.rtime * 9))); i++;
    }
    for (; i < this.markRings.length; i++) this.markRings[i].visible = false;

  }
  // ------------------------------------------------------------ 升龙断云 (hs_cloud) — 含霸体头目空中锁定补偿
  private lofted = new Map<Foe, number>();
  private airFoe(p: THREE.Vector3, y: number, reach: number): Foe | null {
    let best: Foe | null = null, bd = 1e9;
    for (const [f, at] of this.lofted) {
      const bossLocked = (clock.time - (f.mem.airLockAt ?? -9)) <= 1.6;
      if (f.st === 'dead' || !this.foes.includes(f) || clock.time - at > 1.6 || (!bossLocked && f.airV == null && f.pos.y < 0.05)) { this.lofted.delete(f); continue; }
      const l = Math.hypot(f.pos.x - p.x, f.pos.z - p.z); if (l > reach + f.d.r || (!bossLocked && Math.abs(f.pos.y - y) > 2.2)) continue;
      if (l < bd) { bd = l; best = f; }
    }
    return best;
  }
  /** 断云: he hangs where she is cutting him (grounded bosses stay grounded while she slashes overhead) */
  private airHold(f: Foe, y: number) {
    if (f.st === 'dead') return;
    if (this.launchable(f)) {
      f.pos.y += (Math.max(0.5, y - 0.1) - f.pos.y) * 0.5; f.airV = 0; f.vel.multiplyScalar(0.5);
      if (f.st !== 'stagger' || f.dur - f.t < 0.3) interruptFoe(f, 0.5);
    } else {
      f.mem.airLockAt = clock.time;
    }
    this.lofted.set(f, clock.time);
  }
  /** 断云 (act-138 强化): alternating mid-air X-slash voxels (n=1,2) followed by a vertical downward cleave (n=3) */
  private airCut(o: { foe: Foe | null; from: THREE.Vector3; yaw: number; dmg: number; n: number }) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), f = o.foe, last = o.n >= 3;
    const at = f ? f.a.chest() : o.from.clone().add(V3(fx * 1.0, 0.9, fz * 1.0)), side = V3(fz, 0, -fx);
    slashArc.swing({ kind: last ? 'acutF' : 'acut', from: o.from, follow: this.hero.pos, yaw: o.yaw, range: 1.75, half: 1.15, n: o.n });
    slashArc.clashCross(at, last ? V3(fx, 0, fz) : side, last ? Math.PI * 0.44 : (o.n === 1 ? 0.54 : -0.54), last ? 'heavy' : 'air', 0.22, last ? 0.96 : 0.76);
    if (!f || f.st === 'dead') { cue('whoosh', 0.5); return 0; }
    this.hitFoe(f, o.dmg, o.from.clone().setY(0), { knock: 0, heavy: last, kind: last ? 'acutF' : 'acut', stagger: 0.6 });
    if ((f.st as string) !== 'dead') { if (last) { f.airV = -16; this.lofted.delete(f); } else f.airV = 0; }
    this.feel(last ? 'acutF' : 'acut', last, 1, last ? V3(fx, 0, fz) : side.clone().multiplyScalar(o.n === 2 ? 1 : -1));
    return 1;
  }
  /** 断云 lands: he is slammed into the ground beside her (more damage, flat for a moment), dust and a ring; anyone close is thrown off */
  private airSlam(o: { at: THREE.Vector3; foe: Foe | null; dmg: number; yaw: number }) {
    let n = 0; const f = o.foe;
    if (f && f.st !== 'dead') {
      f.pos.y = 0; f.airV = undefined; this.hitFoe(f, o.dmg * 2, o.at, { knock: 0.2, heavy: true, kind: 'acutS', stagger: 1.1 }); n++;
      if ((f.st as string) !== 'dead') { f.a.play(new Action('hurt', 1.0, 0.1, { power: 1.6 })); }
    }
    const at = f ? f.pos.clone().setY(0) : o.at.clone();
    for (const g of this.foes.slice()) { if (g === f || g.st === 'dead' || g.pos.distanceTo(at) > 1.6 + g.d.r) continue; this.hitFoe(g, Math.round(o.dmg * 0.5), at, { knock: 1.2, heavy: false, kind: 'acutS', stagger: 0.5 }); n++; }
    if (this.props) this.applyProps(this.props.hitCircle(at.x, at.z, 1.4, { src: 'hero', heavy: true, dir: [Math.sin(o.yaw), Math.cos(o.yaw)] }, this.targets()));
    const widAir = this.hero?.weaponId ?? 'hanshan';
    if (widAir === 'frost') {
      voxDustPlume(at, 8, { r: 0.7, spd: 2.2, up: 0.9, size: 0.18, life: 0.48, cols: [0xd4eef8, 0xa8d4e6, 0x8a9aa8, 0xe8f6fc] });
      voxRubbleBurst(at, 5, { r: 0.4, spd: 2.4, up: 3.2, size: 0.10, life: 0.55 });
    } else if (widAir === 'hanshan') {
      voxCrater(at, 1.25, { rays: 4, seamCol: null, spikes: 0, dust: 9, rubble: 6, life: 1.35 });
    } else {
      voxCrater(at, 1.85, { rays: 6, seamCol: null, spikes: 4, dust: 11, rubble: 9, life: 1.65 });
    }
    this.leaves?.blast(at.x, at.z, 2.4, 6); cue('wallSlam', 0.8);
    if (n) this.feel('acutS', true, n); else { shake(0.2 * TUNE.shake); cue('land', 1); }
    return n;
  }
  /** 陨星掠地 (th_meteor) / 错身一闪 (bl_shadow): diving slash + 3.6m pixel crater & thunder shock for 惊雷 */
  private swoopCut(o: { a: THREE.Vector3; b: THREE.Vector3; r: number; dmg: number }) {
    const isMeteor = !!this.hero?.moves.th_meteor;
    const n = this.sweep({ a: o.a.clone().setY(0), b: o.b.clone().setY(0), r: o.r, dmg: o.dmg, knock: 1.3, col: isMeteor ? 0xffd258 : 0xff8a58, kind: 'swoop' });
    const at = o.b.clone().setY(0);
    if (isMeteor) {
      voxCrater(at, 3.1, { rays: 7, seamCol: 0xdfa840, seamBright: 1.28, spikes: 8, dust: 14, rubble: 12, life: 2.0 });
      voxShockDustRing(at, 1.2, 3.4, 2);
      cue('thunder', 0.65); cue('wallSlam', 0.6); shake(0.28 * TUNE.shake);
      for (const f of this.foes.slice()) {
        if (f.st === 'dead' || f.pos.distanceTo(at) > 3.6 + f.d.r) continue;
        this.hitFoe(f, Math.round(o.dmg * 0.55), at, { knock: 1.4, heavy: true, kind: 'swoop', stagger: 0.65, poiseMul: 1.5 });
      }
    } else {
      const dir = o.b.clone().sub(o.a).setY(0);
      if (dir.lengthSq() > 1e-4) dir.normalize();
      voxDustPlume(at, 8, { r: 0.65, spd: 2.6, up: 1.0, size: 0.22, life: 0.5, dir });
      voxRubbleBurst(at, 5, { r: 0.4, spd: 2.8, up: 3.6, size: 0.12, life: 0.58, dir });
    }
    return n;
  }
  /** 牵红: the foe with the freshest dart in him (or boomerang mark — act-118) that the cord reaches (2..dart range), and whether he is too heavy to pull */
  private reelTarget(p: THREE.Vector3, min: number): { foe: Foe; heavy: boolean } | null {
    let bestF: Foe | null = null, bestAge = 1e9;
    for (const d of this.darts) {
      if (d.dead || !d.stuck) continue; const f = d.stuck as Foe; if (f.st === 'dead' || f.kind === 'dummy') continue;
      const l = Math.hypot(f.pos.x - p.x, f.pos.z - p.z); if (l < min || l > TUNE.dartRange + 1) continue;
      if (d.stuckT < bestAge) { bestAge = d.stuckT; bestF = f; }
    }
    if (!bestF) for (const f of this.foes) {
      if (f.st === 'dead' || f.kind === 'dummy' || (f.dartMarkT ?? 0) <= 0) continue;
      const l = Math.hypot(f.pos.x - p.x, f.pos.z - p.z); if (l < min || l > TUNE.dartRange + 1) continue;
      const age = TUNE.chaseWin - (f.dartMarkT ?? 0);
      if (age < bestAge) { bestAge = age; bestF = f; }
    }
    if (!bestF) return null;
    return { foe: bestF, heavy: isBoss(bestF) || bestF.d.role === 'brute' || bestF.elite };
  }
  /** 牵红: the red cord from her left hand to the dart; a light one is dragged to `to` (stumbling, a small cut of damage), a heavy one
   *  only jerks (she goes to him); the darts in him are spent; act-118: exposes target so next blade hit is a guaranteed crit */
  private reels: Array<{ foe: Foe; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; self: boolean; line: THREE.Mesh; landed: boolean }> = [];
  private reelIn(o: { foe: Foe; to: THREE.Vector3; dur: number; dmg: number; self: boolean }) {
    const f = o.foe, boss = isBoss(f);
    for (const d of this.darts) if (d.stuck === f && !d.dead) d.stop(false);
    f.dartMarkT = 0; f.exposeT = 2.6;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xd8283a }));
    line.renderOrder = 2; scene.add(line);
    this.reels.push({ foe: f, from: f.pos.clone(), to: o.to.clone(), t: 0, dur: o.dur, self: o.self, line, landed: false });
    // (the chief only takes the dart's tug: no breaking his attack off with it)
    if (!boss) interruptFoe(f, o.self ? 0.35 : 0.6 + o.dur);
    this.hitFoe(f, o.dmg, this.hero.pos.clone(), { knock: 0, heavy: false, kind: 'reel', stagger: boss ? 0 : o.self ? 0.35 : 0.6 + o.dur });
    fxSparks(f.a.chest(), 0xff6a6a, 8, 3); cue('dartHit', 0.9); cue('whoosh', 0.7);
    if (o.self) { cue('dash', 0.7); this.camKick(f.pos.clone().sub(this.hero.pos), 0.08 * TUNE.shake / 2); }
  }
  private reelStep(dt: number) {
    const keep = this.lastPush;
    for (const r of this.reels) {
      r.t += dt; const f = r.foe, u = Math.min(1, r.t / r.dur), e = u * u * (3 - 2 * u);
      if (!r.self && f.st !== 'dead') {
        f.pos.x = r.from.x + (r.to.x - r.from.x) * e; f.pos.z = r.from.z + (r.to.z - r.from.z) * e; f.vel.set(0, 0, 0); this.clamp(f.pos, f.d.r);
        if (u >= 1 && !r.landed) { r.landed = true; dustBlocks(f.pos.clone(), 5); f.a.hit(1.2); }
      }
      // the cord: her left hand to his chest, taut while it pulls, dark and slack-looking the moment it is done
      const hand = this.hero.a.bones?.offhand ?? this.hero.a.bones?.foreL, a = hand ? hand.localToWorld(V3(0, 0, 0)) : this.hero.a.chest(), b = f.a.chest();
      r.line.position.copy(a); r.line.lookAt(b); r.line.scale.set(1, 1, Math.max(0.01, b.distanceTo(a)));
      (r.line.material as THREE.MeshBasicMaterial).color.setHex(u < 1 ? 0xd8283a : 0x8a1a28);
    }
    this.lastPush = keep;
    for (let i = this.reels.length - 1; i >= 0; i--) { const r = this.reels[i]; if (r.t >= r.dur + 0.12) { scene.remove(r.line); r.line.geometry.dispose(); (r.line.material as THREE.Material).dispose(); this.reels.splice(i, 1); } }
  }
  /** 踏顶: a live foe on the ground close beside her (horizontally within ≈ 1.2 m). A plain jump tops out at 1.3 m, under a man's head
   *  (≈ 1.8 m), so anywhere from about a third of his height up counts — she steps up onto him (hero.ts stomp, 0.1 s) */
  private stompable(p: THREE.Vector3, y: number): Foe | null {
    let best: Foe | null = null, bd = 1e9;
    for (const f of this.foes) {
      if (f.st === 'dead' || f.kind === 'dummy' || f.pos.y > 0.3 || isBoss(f)) continue;
      const l = Math.hypot(f.pos.x - p.x, f.pos.z - p.z), top = f.a.height; if (l > 1.2 + f.d.r * 0.5) continue;
      if (y < Math.max(0.5, top * 0.35) || y > top + 1.8) continue;
      if (l < bd) { bd = l; best = f; }
    }
    return best;
  }
  /** 踏顶: her foot on his head — he goes flat on his face (1.2 s; a 力士 or an elite 0.8 s — the chief is never stompable) */
  private stompOn(o: { foe: Foe; from: THREE.Vector3; dmg: number }) {
    const f = o.foe; if (f.st === 'dead') return 0;
    const flat = f.d.role === 'brute' || f.elite ? 0.8 : 1.2;
    this.hitFoe(f, o.dmg, f.pos.clone().add(V3(0, 0, 0.01)), { knock: 0, heavy: true, kind: 'stomp', stagger: flat });
    if ((f.st as string) !== 'dead') { f.vel.set(0, 0, 0); interruptFoe(f, flat); this.flats.set(f, flat); this.flatLen.set(f, flat); }
    const at = f.pos.clone().setY(0);
    voxCrater(at, 2.3, { rays: 6, seamCol: 0xdfa840, seamBright: 1.24, spikes: 6, dust: 12, rubble: 9, life: 1.7 });
    this.leaves?.blast(at.x, at.z, 2.2, 4);
    this.feel('stomp', true, 1, V3(0, 0, 0));
    cue('thunder', 0.45);
    return 1;
  }
  /** 踏顶: who lies flat and for how long — the body pressed down onto the ground (a squash of its own, laid over the pose each frame) */
  private flats = new Map<Foe, number>(); private flatLen = new Map<Foe, number>();
  /** the dead still up in the air: they fall, then their death plays from the ground */
  private drops: Array<{ f: Foe; from: THREE.Vector3; boss: boolean; vy: number }> = [];
  private dropStep(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i], f = d.f, gy = this.grid ? this.grid.groundAt(f.pos.x, f.pos.z) : 0;
      d.vy -= 30 * dt; f.pos.y = Math.max(gy, f.pos.y + d.vy * dt);
      if (f.pos.y > gy && f.a.root.parent) continue;
      this.drops.splice(i, 1); if (!f.a.root.parent) continue;
      dustBlocks(f.pos.clone().setY(gy), 6); cue('land', 0.6);
      void playDeath(f.a, { from: d.from, ratio: f.lastDmg / f.maxHp + (d.boss ? 0.5 : 0), boss: d.boss }).then(() => { f.a.dispose(); });
    }
  }
  private flatStep(dt: number) {
    for (const [f, t] of this.flats) {
      const left = t - dt; if (left <= 0 || f.st === 'dead' || !f.a.root.parent) { f.a.body.rotation.x = 0; f.a.body.position.y = 0; this.flats.delete(f); this.flatLen.delete(f); continue; }
      this.flats.set(f, left);
      // down onto his face fast, lies there, then pushes back up in the last 0.3 s
      const age = (this.flatLen.get(f) ?? 1.2) - left, down = Math.min(1, age / 0.1) * (left < 0.3 ? left / 0.3 : 1);
      f.a.body.rotation.x = 1.35 * down; f.a.body.position.y = 0.1 * down;
      if (f.st === 'stagger') f.dur = Math.max(f.dur, f.t + left);
    }
  }
  // ------------------------------------------------------------ act-19: props, fire, the wall slam
  /** who the props can hurt: the live foes and the hero on the ground */
  private targets(): BTarget[] {
    const out: BTarget[] = [];
    for (const f of this.foes) if (f.st !== 'dead' && f.kind !== 'dummy') out.push({ id: f, x: f.pos.x, z: f.pos.z, r: f.d.r, hero: false });
    if (this.hero?.alive && this.hero.y < 0.6) out.push({ id: this.hero, x: this.hero.pos.x, z: this.hero.pos.z, r: 0.38, hero: true });
    return out;
  }
  /** a prop result: pictures (unless already shown), drops, and the damage — all of it the hero's doing */
  private applyProps(r: { events: BEvent[]; damage: BDamage[] }, shown = false) {
    if (!this.props) return;
    if (!shown) this.props.present(r.events);
    if (r.events.some(e => e.k === 'break' || e.k === 'boom')) this.refreshGridBlocks();
    for (const e of r.events) if (e.k === 'boom') {
      this.leaves?.blast(e.x, e.z, 4.5, 8);
      this.pieces?.boom(e.x, e.z, e.r);
      this.shakeAt(0.45 * TUNE.shake, V3(e.x, 0, e.z), 8.5);
    }
    const eqKid = equippedKeepsake(profile(), this.dbgAllWeapons);
    for (const e of r.events) if (e.k === 'break' && e.drop) {
      if (e.drop.kind === 'coins') this.coinsFx.drop(V3(e.p.x, 0.3, e.p.z), e.drop.n, 1);
      else { const mul = eqKid === 'sunao' ? 2 : 1; const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + e.drop.n * mul); this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp }); fxSparks(this.hero.a.chest(), 0x9aff9a, 10, 2); }
    }
    // Hades-2 Steam-Cube tactical trap rule: oil blasts punish lured enemies (2.2x dmg + heavy poise shatter) while keeping self-damage mild (0.5x)!
    const envMul = (eqKid === 'luxun' ? 1.5 : 1) * (this.genBlessings.has('luxun') ? 2 : 1);
    for (const d of r.damage) {
      const from = V3(d.fromX, 0.5, d.fromZ);
      if (d.target.hero) {
        if (d.cause === 'fire') { if (this.hero.iframe || !this.hero.alive) continue; this.hero.hp = Math.max(this.phase === 'yard' ? 1 : 0, this.hero.hp - d.dmg); this.hud.flask.hit(d.dmg, { hp: this.hero.hp, maxHp: this.hero.maxHp }); this.hero.a.tint(0xff7a2a, 0.5); if (this.hero.hp <= 0) this.hurtHero(1, from); }
        else this.hurtHero(d.cause === 'boom' ? Math.max(1, Math.round(d.dmg * 0.5)) : d.dmg, from);
      } else {
        const f = d.target.id as Foe; if (f.st === 'dead') continue;
        const foeBoomMul = d.cause === 'boom' ? 2.2 : 1;
        this.hitFoe(f, Math.round(d.dmg * envMul * foeBoomMul), from, {
          knock: d.knock, heavy: d.cause !== 'fire', kind: 'school',
          poiseMul: d.cause === 'boom' ? 2.6 : 1,
          stagger: d.down || (d.cause === 'boom' ? 0.65 : d.cause === 'fire' ? 0.1 : undefined),
        });
      }
    }
  }
  /** the wall slam (Hades): a foe knocked into the wall, a gate post, cover or a pillar fast enough takes SLAM.dmg and reels;
   *  knocked into a pot / crate / hay it smashes it, into an oil jar it lights it */
  private pushed(f: Foe, dx: number, dz: number) {
    const lp = this.lastPush; if (!lp || f.st === 'dead' || f.kind === 'dummy' || (Math.abs(dx) + Math.abs(dz)) < 1e-4) return;
    // (act-50 用户：「立着的建筑和物件，敌人正常走过去碰到也会扣血……默认应该是建筑倒了或者被玩家一脚踢过去碰到才会掉血」: only a foe
    //  knocked about — reeling from a blow or sent flying — slams; one charging or lunging into a wall under its own steam just stops)
    if (f.st !== 'stagger' && f.airV == null) return;
    if (slamSpeed(f.vel.x, f.vel.z, lp.nx, lp.nz) < SLAM.minSpeed) return;
    const last = this.slamAt.get(f) ?? -9; if (clock.time - last < SLAM.cooldown) return; this.slamAt.set(f, clock.time);
    // 12-05 撞穿: a body sent flying goes straight through what is low and wooden (a fence, a rack, bamboo, a screen): it breaks,
    // its bits go on along the flight, and the body with it (slowed) — still taking the knock of having hit something
    if (lp.s.kind !== 'wall' && this.props?.soft(lp.s)) {
      const sp = Math.hypot(f.vel.x, f.vel.z), d: [number, number] = sp > 1e-3 ? [f.vel.x / sp, f.vel.z / sp] : [-lp.nx, -lp.nz];
      const r = this.props.smashThrough(lp.s.x, lp.s.z, 0.08, d, sp, this.targets());
      if (r.broke) {
        const keep = Math.max(sp * 0.9, 9), vx = d[0] * keep, vz = d[1] * keep;
        this.applyProps(r); shake(0.12 * TUNE.shake);
        if (r.hard) this.hitFoe(f, SLAM.dmg, f.pos.clone().addScaledVector(V3(d[0], 0, d[1]), f.d.r), { knock: 0, heavy: true, kind: 'school', stagger: isBoss(f) ? 0 : SLAM.stun });
        // (the knock of it does not stop the body: it goes on through what gave way, with enough left to come out the far side)
        if (f.hp > 0) { f.vel.x = vx; f.vel.z = vz; }
        return;
      }
    }
    const vn = f.vel.x * lp.nx + f.vel.z * lp.nz; f.vel.x -= vn * lp.nx * 1.4; f.vel.z -= vn * lp.nz * 1.4;   // a little bounce off it
    const at = f.pos.clone().addScaledVector(V3(lp.nx, 0, lp.nz), -f.d.r);
    if (lp.s.kind === 'prop') { const r = this.props?.hitCircle(at.x, at.z, 0.35, { src: 'slam', heavy: true, dir: [-lp.nx, -lp.nz] }, this.targets()); if (r) this.applyProps(r); if (!lp.s.slam) return; }
    fxSmoke(at.clone().setY(0.6), 0x8a7a6a, 6, { r: 0.4, spd: 1.8, up: 0.6, s: 0.35, life: 0.6 }); dustBlocks(at.clone(), 6); shake(0.14 * TUNE.shake);
    const slamMul = (this.hero?.weaponId === 'thunder' && this.hero.weaponLv >= 1 ? 2 : 1) * (equippedKeepsake(profile(), this.dbgAllWeapons) === 'luxun' ? 1.5 : 1) * (this.genBlessings.has('luxun') ? 2 : 1);
    this.hitFoe(f, Math.round(SLAM.dmg * slamMul), at, { knock: 0, heavy: true, kind: 'school', stagger: isBoss(f) ? 0 : SLAM.stun }); cue('wallSlam', 0.9);
  }
  /** 11-18 (第三关 寒毒): her steps slowed (the stick read at chillK of its push, frost at her feet) / frozen still (no stick, no
   *  buttons, an ice shell). hero.ts stays as it is: the slow-down is the stick's, so a dash, a cut's step-in and a jump keep their reach */
  private chillT = 0; private chillK = 1; private frozenT = 0; private frostT = 0;
  private statusStep(dt: number, h: Hero) {
    if (this.phase !== 'fight') { this.chillT = 0; this.frozenT = 0; }
    this.chillT = Math.max(0, this.chillT - dt); this.frozenT = Math.max(0, this.frozenT - dt);
    if (this.frozenT > 0 && h.alive) {
      this.inp.move.x = this.inp.move.y = 0; for (const b of Object.values(this.inp.b)) { b.pressed = false; b.down = false; b.held = 0; }
      h.a.tint(0xc8e8ff, 0.7); if ((this.frostT -= dt) <= 0) { this.frostT = 0.08; fxSparks(h.a.chest(), 0xe8f6ff, 2, 1.2, { life: 0.35 }); }
    } else if (this.chillT > 0 && h.alive) {
      this.inp.move.x *= this.chillK; this.inp.move.y *= this.chillK;
      if ((this.frostT -= dt) <= 0) { this.frostT = 0.14; fxSmoke(h.pos.clone().setY(0.08), 0xdff0ff, 1, { r: 0.35, spd: 0.4, up: 0.1, s: 0.18, life: 0.5 }); }
    }
  }
  /** 11-18: a blow a foe's guard took (the shield): sparks off the guard toward her, a clang, a small push back — no blood, no number */
  private glance(f: Foe, from: THREE.Vector3, kind: string) {
    const dir = from.clone().sub(f.pos).setY(0); if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize();
    const at = f.a.chest().addScaledVector(dir, 0.35);
    fxSparks(at, 0xfff0c0, kind === 'dart' ? 6 : 14, 5, { dir, dirK: 0.7 }); fxRing(at, 0xffe0a0, 0.5, { life: 0.18 } as never);
    cue('parry', kind === 'dart' ? 0.4 : 0.7); f.a.hit(0.35);
    if (kind !== 'dart' && this.hero) { hitstop(0.05 * TUNE.hitstop); this.hero.vel.addScaledVector(dir, 3.2); }
  }
  /** act-118: combo & move-variety helpers (alternating moves ramps damage, crit & qi instead of rewarding basic-attack mashing) */
  private resetCombo() { this.comboHits = 0; this.comboT = 0; this.comboKinds = []; this.hud.combo = { hits: 0, bonus: 0, frac: 0 }; }
  private moveFamily(kind: string): string {
    if (kind === 'k1' || kind === 'k2' || kind === 'k3' || kind === 'k4') return 'basic';
    if (kind === 'k5' || kind === 'wind' || kind === 'echo') return 'finisher';
    if (kind === 'dcut' || kind === 'pass' || kind === 'kick') return 'dash';
    if (kind === 'dart' || kind === 'chase' || kind === 'reel') return 'dart';
    if (kind === 'rel' || kind === 'rel2' || kind === 'parry' || kind === 'burst') return 'stance';
    if (kind === 'plunge' || kind === 'launch' || kind === 'acut' || kind === 'acutS' || kind === 'swoop' || kind === 'stomp' || kind === 'overhead' || kind === 'rift') return 'air';
    return kind;
  }
  private recordCombo(kind: string) {
    if (kind === 'school' || kind === 'ultTick' || kind === 'echo') return;
    this.comboHits++; this.comboT = 3.2;
    const fam = this.moveFamily(kind);
    this.comboKinds.push(fam);
    if (this.comboKinds.length > 5) this.comboKinds.shift();
  }
  private comboStyle(): { dmgPct: number; critAdd: number; qiMul: number } {
    const uniq = new Set(this.comboKinds).size;
    const tier = Math.max(0, Math.min(3, uniq - 1));
    const step = 10 + Math.round(this.mods.styleBonus * 100);
    return { dmgPct: tier * step, critAdd: tier * 0.05, qiMul: 1 + tier * 0.15 };
  }
  private syncHeroMods() {
    if (!this.hero) return;
    const gale2 = archTier(this.perks, 'gale') >= 2 ? 0.85 : 1;
    const shad2 = archTier(this.perks, 'shadow') >= 2 ? 0.78 : 1;
    const qb = hasBoon(this.perks, 'quickBreath') ? 1 / (1 + v(this.perks, 'quickBreath') / 100) : 1;
    const swRatio = this.swiftStacks / 5;
    const swAtk = hasBoon(this.perks, 'swiftWind') ? 1 + (v(this.perks, 'swiftWind') / 100) * swRatio : 1;
    const swSpd = hasBoon(this.perks, 'swiftWind') ? 1 + (v2(this.perks, 'swiftWind') / 100) * swRatio : 1;
    const teaAtk = this.wine ? 1.08 : 1;
    const teaSpd = this.wine ? 1.06 : 1;
    const teaQi = this.wine ? 1.20 : 1;
    this.hero.dashCdMul = Math.max(0.68, this.mods.dashCdMul * gale2);
    this.hero.dartReloadMul = Math.max(0.35, (1 - 0.12 * this.mods.dartBonus) * shad2 * qb);
    this.hero.atkSpdMul = (this.mods.atkSpdMul ?? 1) * swAtk * teaAtk;
    this.hero.speedMul = (this.mods.moveSpdMul ?? 1) * (this.fragileShield > 0 ? 1.10 : 1) * (archTier(this.perks, 'gale') >= 2 ? 1.10 : 1) * swSpd * teaSpd;
    this.hero.chargeSpdMul = this.mods.chargeSpdMul ?? 1;
    this.hero.qiGainMul = (this.mods.qiGainMul ?? 1) * teaQi;
    this.hero.godModeDr = godModeDr(profile());
  }
  private grantSwiftStack() {
    if (!hasBoon(this.perks, 'swiftWind')) return;
    this.swiftStacks = Math.min(5, this.swiftStacks + 1);
    this.swiftT = 4.5;
    this.syncHeroMods();
  }
  private drinkHeal(from0: THREE.Vector3) {
    if (!hasBoon(this.perks, 'drink') || !this.hero?.alive) return;
    const cap = v2(this.perks, 'drink') || 20;
    if (this.roomDrinkHeal >= cap) return;
    const h = this.hero, heal = Math.min(v(this.perks, 'drink'), cap - this.roomDrinkHeal);
    if (heal <= 0) return;
    this.roomDrinkHeal += heal;
    for (let i = 0; i < 6; i++) addBlock(from0.clone().add(V3(R(-0.2, 0.2), R(-0.1, 0.3), R(-0.2, 0.2))), { size: 0.08, col: 0xb01818, glow: false, life: 0.32 + i * 0.03, shrink: 0.1, v: h.a.chest().sub(from0).multiplyScalar(1 / (0.3 + i * 0.03)) });
    after(0.32, () => { if (!h.alive) return; h.hp = Math.min(h.maxHp, h.hp + heal); this.hud.flask.heal({ hp: h.hp, maxHp: h.maxHp }); h.a.tint(0xff4a3a, 0.35); popPix(`+${heal}`, h.a.head().add(V3(0, 0.3, 0)), { color: '#ff8a7a', h: 0.42, life: 0.7 }); });
  }
  private healHero(amount: number) {
    if (!this.hero?.alive || amount <= 0) return;
    const was = this.hero.hp;
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(amount));
    if (this.hero.hp > was) { this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp }); fxSparks(this.hero.a.chest(), 0x8effa8, 8, 2.5); }
  }
  private hitFoe(f: Foe, dmg: number, from: THREE.Vector3, o: { knock: number; heavy: boolean; kind: string; stagger?: number; counter?: boolean; poiseMul?: number; silentPop?: boolean; popAdd?: number }): number {
    if (f.st === 'dead') return 0;
    // act-152 Hades-2 Impervious Boss Barrier: bounce blows cleanly with clang + voxel sparks + 「无敌」 pop (zero dmg/poise)
    if (f.inv > 0) {
      f.a.tint(0xfff6c8, 0.9);
      fxSparks(f.a.chest(), 0xfff2a8, 12, 4.5);
      cue('parry', 0.48);
      if (clock.time - (f.mem.invPopAt ?? -9) >= 0.35) {
        f.mem.invPopAt = clock.time;
        popPix('无敌', f.a.head().add(V3(0, 0.58, 0)), { tier: 'highlight', color: '#fff8c8', accent: '#ffd258', h: 0.72, life: 0.75 });
      }
      return 0;
    }
    const cut = bladeHit(o.kind);
    const knock = o.knock, stagger = o.stagger ?? (o.heavy ? 0.42 : 0.15);
    const wasBroken = f.brokenT > 0;
    const isPinned = this.pinned.has(f.uid) || !!f.mem.acupoint;
    const isControlled = wasBroken || f.st === 'stagger' || isPinned;
    this.recordCombo(o.kind);
    if (o.kind !== 'school' && o.kind !== 'echo') this.grantSwiftStack();
    const style = this.comboStyle();
    const isAirHit = f.pos.y > 0.15 || f.airV != null;
    const stuckDart = this.darts.find(dr => !dr.dead && dr.stuck === f) ?? null;
    const isMarked = (f.dartMarkT ?? 0) > 0 || !!stuckDart;
    // act-218 / act-250 扎镖震爆: melee strike on a dart-marked target pops 1 embedded dart for +35% dmg, 1.55× poise break, +1 dart refund & +0.25 Qi.
    // Frost blade (霜鳞短刃) plants passive frost-needle marks via basic 3rd/6th hits (f.dartMarkT), which belong to Frost's own charged-release burst —
    // so Frost only triggers 「爆镖」 when a REAL thrown dart (`stuckDart`) is embedded in the foe!
    const hasDartForPop = this.hero?.weaponId === 'frost' ? !!stuckDart : isMarked;
    const dartPop = cut && hasDartForPop && !(o.kind === 'rel' && this.hero?.weaponId === 'frost') && o.kind !== 'ult' && o.kind !== 'ultTick';
    const firstHit = f.hp >= f.maxHp && this.mods.firstStrikeBonus > 0 && o.kind !== 'school';
    const poise3 = archTier(this.perks, 'poise') >= 3;
    const isGaleMove = ['dcut', 'pass', 'plunge', 'launch', 'acut', 'acutS', 'swoop', 'stomp', 'overhead', 'rift'].includes(o.kind);
    const shad2 = archTier(this.perks, 'shadow') >= 2 && (o.kind === 'dart' || o.kind === 'echo');
    const prof = profile(), kid = equippedKeepsake(prof, this.dbgAllWeapons), kStar = kid ? keepsakeStar(prof, kid) : 1;
    const rollVar = o.kind === 'school' || o.kind === 'ultTick' || o.kind === 'ult' || o.kind === 'clash' ? 1 : (0.90 + Math.random() * 0.20);
    const isFixedBurst = o.kind === 'ult' || o.kind === 'ultTick' || o.kind === 'clash';
    // Zero-input pure-build additive damage pool
    let addPct = (this.mods.dmgMul - 1) + style.dmgPct / 100 + (this.fragileShield > 0 ? 0.30 : 0);
    if (this.wardShield > 0 && hasBoon(this.perks, 'wardQi')) addPct += v2(this.perks, 'wardQi') / 100;
    if (this.hero?.galeBuffT > 0 && archTier(this.perks, 'gale') >= 3) addPct += 0.20;
    if (hasBoon(this.perks, 'bloodlust') && f.bleed > 0) addPct += v(this.perks, 'bloodlust') / 100;
    if (hasBoon(this.perks, 'behead') && isBoss(f) && f.hp <= f.maxHp * 0.30) addPct += v2(this.perks, 'behead') / 100;
    if (wasBroken && hasBoon(this.perks, 'sunder')) addPct += v2(this.perks, 'sunder') / 100;
    if (isControlled && hasBoon(this.perks, 'exploit')) addPct += v(this.perks, 'exploit') / 100;
    if (hasBoon(this.perks, 'momentum') && this.comboHits >= 4) {
      const mBonus = Math.min(v2(this.perks, 'momentum'), Math.floor(this.comboHits / 4) * v(this.perks, 'momentum'));
      addPct += mBonus / 100;
    }
    const useCounterEdge = !isFixedBurst && o.kind !== 'school' && o.kind !== 'echo' && this.counterEdgeReady && hasBoon(this.perks, 'counterEdge');
    if (useCounterEdge) { this.counterEdgeReady = false; addPct += v(this.perks, 'counterEdge') / 100; }
    if (wasBroken) {
      if (kid === 'fengtiebi') addPct += KEEPSAKES.fengtiebi.vals[kStar - 1] / 100;
      if (this.genBlessings.has('lubu')) addPct += 0.20;
    }
    if (isAirHit && o.kind !== 'launch') addPct += 0.25;
    if (firstHit) addPct += this.mods.firstStrikeBonus;
    if (cut && isMarked && this.mods.markedDmgBonus > 0) addPct += this.mods.markedDmgBonus;
    if (dartPop) addPct += 0.35;
    if (kid === 'zhaoyun' && isGaleMove && KEEPSAKES.zhaoyun) addPct += KEEPSAKES.zhaoyun.vals[kStar - 1] / 100;
    if (this.genBlessings.has('zhaoyun') && isGaleMove) addPct += 0.25;
    if (shad2) addPct += 0.25;
    if ((o.kind === 'parry' || o.counter) && this.mods.counterBonus > 0) addPct += this.mods.counterBonus;
    if ((o.kind === 'parry' || o.kind === 'arrow' || o.counter) && kid === 'xiahoudun' && KEEPSAKES.xiahoudun) addPct += KEEPSAKES.xiahoudun.vals[kStar - 1] / 100;
    if ((o.kind === 'parry' || o.kind === 'arrow') && this.genBlessings.has('xiahoudun')) addPct += 0.45;
    let mul = isFixedBurst
      ? (1 + (this.mods.dmgMul - 1) * 0.5)
      : this.dmgMul(o.kind) * (1 + addPct) * rollVar;
    if (!isFixedBurst && wasBroken) mul *= poise3 ? 1.50 : POISE_BREAK_MUL;
    if ((o.kind === 'ult' || o.kind === 'ultTick') && this.hero?.weaponId === 'blunt' && this.hero.weaponLv >= 3) mul *= 1.25;
    const exposed = cut && (f.exposeT ?? 0) > 0;
    const revengeCrit = cut && this.ksRevenge;
    const chaseCrit = o.kind === 'chase' && !!this.hero?.moves.fr_chase;
    const guaranteedCrit = !isFixedBurst && (firstHit || exposed || revengeCrit || useCounterEdge || chaseCrit || (wasBroken && poise3) || (o.kind === 'swoop' && (wasBroken || f.hp < f.maxHp * 0.5)));
    const bloodCrit = hasBoon(this.perks, 'bloodlust') && f.bleed > 0 ? v2(this.perks, 'bloodlust') / 100 : 0;
    const critChance = 0.08 + this.mods.critBonus + style.critAdd + bloodCrit + (this.hero?.galeBuffT > 0 ? 0.20 : 0);
    const crit = !isFixedBurst && o.kind !== 'school' && (guaranteedCrit || Math.random() < critChance);
    if (crit) mul *= 1.35;
    if (exposed) f.exposeT = 0;
    if (revengeCrit) { this.ksRevenge = false; this.healHero(5); }
    // act-152 Boss 1 (石雷) Thunder Flag Shield: while any Yellow Turban Thunder Flag stands, Stone Thunder takes 40% less damage!
    if (f.kind === 'hj_boss' && this.foes.some(o2 => o2.kind === 'totem_flag' && o2.st !== 'dead')) {
      mul *= 0.6;
      if (Math.random() < 0.35) popPix('雷旗护阵', f.a.head().add(V3(0, 0.55, 0)), { color: '#ffe478', h: 0.46, life: 0.65 });
    }
    // act-132: Lu Bu 1v1 trial heavy armor suppresses mindless light-attack spam (use parry / dodge / clash / poise-break!)
    if (this.generalEvent?.isDuelFoe(f) && o.kind !== 'parry' && o.kind !== 'counter' && o.kind !== 'chase' && o.kind !== 'clash') mul *= 0.25;
    let d = Math.max(1, Math.round(dmg * mul));
    // 重锋 (heavyEdge): 暴击与重击附带按目标最大血量计算的内伤爆发
    if (!isFixedBurst && o.kind !== 'school' && o.kind !== 'echo' && f.kind !== 'dummy' && (crit || o.heavy) && hasBoon(this.perks, 'heavyEdge')) {
      const pct = v(this.perks, 'heavyEdge') / 100 * (isBoss(f) ? 0.5 : 1);
      d += Math.min(160, Math.max(4, Math.round(f.maxHp * pct)));
    }
    const executed = cut && this.beheadable(f);
    if (executed) d = f.hp + 1;
    const p = f.a.chest(), dir = f.pos.clone().sub(from).setY(0).normalize();
    let fallNow = false;
    if (this.prologue === 4 && isBoss(f) && !this.proFalling) { const floor = Math.ceil(f.maxHp * 0.25); if (f.hp - d <= floor) { d = Math.max(0, f.hp - floor); fallNow = true; } }
    if (this.generalEvent?.isDuelFoe(f) || this.generalEvent?.isFogFoe(f)) {
      const floor = Math.ceil(f.maxHp * 0.25);
      if (f.hp - d < floor) d = Math.max(0, f.hp - floor);
    }
    // act-122 三国名将交锋（吕布 / 夏侯惇）：绝不强杀历史名将，血量触及 75% 即优雅收招触发战后对白与馈赠
    let duelDoneNow = false;
    if (this.duelGen && !this.duelGen.done && this.duelGen.f === f) {
      const floor = Math.ceil(f.maxHp * 0.72);
      if (f.hp - d <= Math.ceil(f.maxHp * 0.75)) { d = Math.max(0, f.hp - floor); duelDoneNow = true; }
    }
    let guardK = 1;   // (act-161: what the guard let through of this blow — the blood burst it sets off is cut the same)
    { const g = f.inv <= 0 ? ROLE_AI[f.role]?.guard?.(f, d, from, o.kind) : undefined; if (g != null) { if (g < 0) return 0; if (g === 0) { this.glance(f, from, o.kind); return 0; } guardK = d > 0 ? Math.min(1, g / d) : 1; d = Math.round(g); } }
    if (f.mem.armoredHit) {
      f.mem.armoredHit = 0;
      if (Math.random() < 0.45) popPix('重甲', f.a.head().add(V3(0, 0.55, 0)), { color: '#ffc880', h: 0.48, life: 0.65 });
    }
    if (f.mem.needleBreak) {
      f.mem.needleBreak = 0;
      popPix('破遁', f.a.head().add(V3(0, 0.58, 0)), { tier: 'highlight', color: '#c8f6ff', accent: '#56ccf2', h: 0.8, life: 0.9 });
    }
    // act-152: Decoupled poise damage (based on move family instead of raw multiplied HP damage, preventing 2-hit Boss poise locks!)
    const basePoise = o.kind === 'dart' ? 3 : o.kind === 'ultTick' ? 2 : o.kind === 'ult' ? 14
      : o.kind === 'arrow' ? (f.kind === 'xp_boss' ? 40 : 22)
      : (o.kind === 'kick' || o.kind === 'parry' || o.kind === 'clash' || o.kind === 'stomp') ? 28
      : (o.kind === 'launch' || o.kind === 'chase' || o.kind === 'burst') ? 22
      : (o.kind === 'rel' || o.kind === 'rel2' || o.kind === 'dcut' || o.kind === 'plunge' || o.kind === 'swoop') ? 18
      : o.heavy ? 15 : 8;
    const armored = f.kind === 'ly_boss' && f.phase === 1 && f.st !== 'stagger' && f.brokenT <= 0 && !o.heavy && o.kind !== 'parry' && o.kind !== 'clash';
    const sunderMul = hasBoon(this.perks, 'sunder') ? (1 + v(this.perks, 'sunder') / 100) : 1;
    const poiseDmg = armored ? 0 : Math.round(basePoise * (o.poiseMul ?? 1) * (dartPop ? 1.55 : 1) * this.mods.poiseDmgMul * sunderMul * (archTier(this.perks, 'poise') >= 2 ? 1.35 : 1) * (this.genBlessings.has('lubu') ? 1.30 : 1));
    if (dartPop) {
      if (stuckDart) stuckDart.stop(false); else f.dartMarkT = 0;
      if (this.hero) {
        this.hero.dartAmmo = Math.min(TUNE.dartCharges, this.hero.dartAmmo + 1);
        this.hero.dartReload = 0;
        this.hero.gainQi(0.25);
      }
      cue('bladeRing', 0.68);
      for (let i = 0; i < 6; i++) addBlock(p.clone(), { size: 0.085, v: V3((Math.random() - 0.5) * 4.2, 1.3 + Math.random() * 2.2, (Math.random() - 0.5) * 4.2), col: i % 2 ? 0xffe494 : 0x9aa8ff, bright: 1.4, life: 0.32, shrink: 0.45, drag: 2.2, grav: 3.4 });
      fxRing(f.pos.clone().setY(0.1), 0x9aa8ff, 1.45, { life: 0.32 } as never);
      popPix('爆镖', f.a.head().add(V3(0, 0.54, 0)), { tier: 'highlight', slash: 'gold', color: '#eef0ff', accent: '#98a6ff', life: 0.92 });
    }
    let died = damageFoe(f, d, from, { knock, stagger, poiseDmg, heavy: o.heavy });
    if (__DEBUG_UI__) this.tally(o.counter ? o.kind + '+counter' : o.kind, d, f);
    const justBroke = !died && !wasBroken && f.brokenT > 0;
    if (justBroke) {
      fxChips(p, [0xf2c248, 0xffe896, 0x4b5262], 10, { dir, speed: 5.5, up: 3.6, size: 0.095, glow: 0.8 });
      fxSparks(p, 0xffe48a, 16, 6.2, { hot: true, dir, dirK: 0.7, life: 0.42 });
      // Hades-2 presentation queue: stagger simultaneous 破势 popups by 0.14s so multi-breaks read crisply instead of overlapping
      const popDelay = Math.max(0, this.poisePopAt - clock.rtime);
      this.poisePopAt = clock.rtime + popDelay + 0.14;
      const popAt = f.a.head().add(V3(0, 0.58, 0));
      if (popDelay > 0.01) after(popDelay, () => popPix('破势', f.st !== 'dead' ? f.a.head().add(V3(0, 0.58, 0)) : popAt, { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 1.12 }));
      else popPix('破势', popAt, { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 1.12 });
      hitstop(0.085 * TUNE.hitstop); this.shakeAt(0.32 * TUNE.shake, f.pos, 7.5);
      this.splitScreen(0.55); this.impactScreen(0.75); this.camPunch(0.055); this.platform.vibrate('heavy');
      this.hero?.gainQi(0.55 * style.qiMul + (hasBoon(this.perks, 'focusQi') ? 0.55 * v(this.perks, 'focusQi') / 100 : 0));
      if (this.mods.poiseHeal > 0 && clock.time - this.poiseHealAt >= 6.0) { this.poiseHealAt = clock.time; this.healHero(this.mods.poiseHeal); }
      const intentAdd = 0.50 + (hasBoon(this.perks, 'focusQi') ? 0.35 * v2(this.perks, 'focusQi') / 100 : 0);
      if ((this.phase === 'fight' || this.phase === 'yard') && !this.duel.on) { if (this.intent >= 3) this.startQte(); else this.addIntent(intentAdd); }
      this.generalEvent?.onFoePoiseBreak(f);
    }
    this.generalEvent?.onFoeHit(f, o.counter ? 'counter' : o.kind);
    if (o.kind === 'clash') {
      this.generalEvent?.onHeroClashWin();
      if (this.prologue === 4 && !this.proUltDone && !this.proFalling) {
        this.addIntent(3, true);
        after(0.28, () => { if (this.prologue === 4 && !this.proUltDone && !this.proFalling && !this.ultOn) this.startQte(); }, { real: true });
      }
    }
    if (this.prologue === 4 && isBoss(f)) f.hp = Math.max(f.hp, Math.ceil(f.maxHp * 0.25));
    if (fallNow) { f.mem.noHide = true; revealFoe(f); this.foeWorld.dark?.(0); after(0.25, () => void this.prologueFall()); }
    if (this.duelGen && this.duelGen.f === f) f.hp = Math.max(f.hp, Math.ceil(f.maxHp * 0.72));
    if (duelDoneNow) after(0.18, () => { void this.finishDuelGeneral(); });
    const bleedCap = 5 + (kid === 'luzhao' ? KEEPSAKES.luzhao.vals[kStar - 1] : 0);
    if ((cut || o.kind === 'dart' || o.kind === 'wind') && !died && f.inv <= 0 && hasBoon(this.perks, 'bleed') && f.kind !== 'dummy') { f.bleed = Math.min(bleedCap, f.bleed + 1); f.bleedT = 0; }
    // 见红 × 血刃成势: 满 5 层或重击/破甲 >=3 层自动血爆; 2件血爆+50%, 3件回血且下刀必暴; 饮血也吃血爆回血!
    const heavyFinisher = o.kind === 'k5' || o.kind === 'rel' || o.kind === 'rel2' || o.kind === 'parry' || o.kind === 'plunge' || o.kind === 'acutS' || o.kind === 'chase' || o.kind === 'rift' || o.kind === 'burst';
    const bloodTier = archTier(this.perks, 'blood');
    if (!died && f.inv <= 0 && f.kind !== 'dummy' && hasBoon(this.perks, 'bleed') && (f.bleed >= 5 || (f.bleed >= 3 && (justBroke || heavyFinisher)) || (bloodTier >= 2 && f.bleed >= 4))) {
      let bDmg = Math.max(6, Math.round(TUNE.atkDmg * (v2(this.perks, 'bleed') / 100) * (f.bleed / 5) * (bloodTier >= 2 ? 1.50 : 1) * (f.brokenT > 0 ? POISE_BREAK_MUL : 1)));
      if (this.prologue === 4 && isBoss(f)) bDmg = Math.min(bDmg, Math.max(0, f.hp - Math.ceil(f.maxHp * 0.2)));
      if (this.duelGen && this.duelGen.f === f) bDmg = Math.min(bDmg, Math.max(0, f.hp - Math.ceil(f.maxHp * 0.72)));
      f.bleed = 1; f.bleedT = 0;
      if (bDmg > 0) {
        bDmg = Math.max(1, Math.round(bDmg * guardK * (f.kind === 'hj_boss' && this.foes.some(o2 => o2.kind === 'totem_flag' && o2.st !== 'dead') ? 0.6 : 1)));
        died = damageFoe(f, bDmg, from, { knock: 0.6, stagger: 0.45, poiseDmg: armored ? 0 : 10 });
        if (__DEBUG_UI__) this.tally('bleedBurst', bDmg, f);
        if (this.prologue === 4 && isBoss(f)) f.hp = Math.max(f.hp, Math.ceil(f.maxHp * 0.25));
        if (this.duelGen && this.duelGen.f === f) f.hp = Math.max(f.hp, Math.ceil(f.maxHp * 0.72));
        blood.spray(p, dir, 36, 1.45);
        fxChips(p, [0xc82428, 0xff5a4a, 0xffd060], 10, { dir, speed: 5.0, up: 3.2, size: 0.09, glow: 0.85 });
        popPix('血爆', f.a.head().add(V3(0, 0.66, 0)), { tier: 'highlight', slash: 'blood', color: '#ff8a78', accent: '#ff3a2c', life: 1.08 });
        popPix(String(bDmg), f.a.head().add(V3(0.32, 0.36, 0)), { tier: 'crit', dirX: dir.x });
        cue('bloodBurst', 1); hitstop(0.055 * TUNE.hitstop); this.shakeAt(0.24 * TUNE.shake, f.pos, 6.5); this.splitScreen(0.45);
        this.drinkHeal(p);
        if (bloodTier >= 3) {
          if (clock.time - this.bloodHealAt >= 4.0) { this.bloodHealAt = clock.time; this.healHero(4); }
          if (this.hero) this.hero.counterT = Math.max(this.hero.counterT, 2.5);
        }
      }
    }
    // 影印 (shadowMark): 全招叠暗影印记（飞镖+2层、其余+1层），满 4 层引爆影伤；影脉 3 件追斩大影刃
    if (!died && f.inv <= 0 && f.kind !== 'dummy' && o.kind !== 'school' && o.kind !== 'echo' && hasBoon(this.perks, 'shadowMark')) {
      f.mem.smark = (f.mem.smark ?? 0) + (o.kind === 'dart' ? 2 : 1);
      if (f.mem.smark >= 4) {
        f.mem.smark = 0;
        let smDmg = Math.max(6, Math.round(TUNE.atkDmg * (v(this.perks, 'shadowMark') / 100) * (archTier(this.perks, 'shadow') >= 2 ? 1.25 : 1) * guardK));
        if (this.prologue === 4 && isBoss(f)) smDmg = Math.min(smDmg, Math.max(0, f.hp - Math.ceil(f.maxHp * 0.2)));
        if (this.duelGen && this.duelGen.f === f) smDmg = Math.min(smDmg, Math.max(0, f.hp - Math.ceil(f.maxHp * 0.72)));
        if (smDmg > 0) {
          died = damageFoe(f, smDmg, from, { knock: 0.4, stagger: 0.35, poiseDmg: armored ? 0 : 12 });
          fxRing(f.pos.clone().setY(0.12), 0xa494ff, 1.85, { life: 0.36, width: 0.12 } as never);
          fxSparks(p, 0xc8beff, 16, 5.2);
          popPix('影爆', f.a.head().add(V3(0, 0.62, 0)), { tier: 'highlight', slash: 'gold', color: '#e6e0ff', accent: '#9484ff', life: 0.98 });
          popPix(String(smDmg), f.a.head().add(V3(-0.32, 0.36, 0)), { tier: 'crit', dirX: -dir.x });
          cue('bladeRing', 0.72, 1.25);
          if (!died && archTier(this.perks, 'shadow') >= 3) this.triggerShadow3Slash(f);
        }
      }
    }
    if (wasBroken && f.kind !== 'dummy' && o.kind !== 'school' && o.kind !== 'dart') cue('bladeRing', 0.46, 1.34 + (o.heavy ? 0.12 : 0));
    if (executed) { const c = f.a.chest(); trailSeg(c.clone().add(V3(-0.7, 0.55, 0)), c.clone().add(V3(0.7, -0.5, 0)), 0xff3a2a, 0.16, { life: 0.35, bright: 2.8, spark: 0.6 }); trailSeg(c.clone().add(V3(-0.7, -0.5, 0)), c.clone().add(V3(0.7, 0.55, 0)), 0xffe0d0, 0.1, { life: 0.3, bright: 2.6 }); if (!(this.ultShotK > 0.3 && this.hero.weaponId === 'blunt')) popPix('斩', this.ultPopAvoid(f.a.head().add(V3(0, 0.68, 0))), { tier: 'highlight', seal: true, color: '#fff6e8', accent: '#ba221a', life: 1.15 }); cue('gore', 0.9); this.splitScreen(0.55); }
    if (o.kind !== 'school') {
      const groundRing = o.heavy && (o.kind === 'k5' || o.kind === 'plunge' || o.kind === 'acutS' || o.kind === 'rel' || o.kind === 'parry' || o.kind === 'ult');
      // (A19: under the ult's closing shot the camera is a few metres off — the billboard rings of a heavy hit would fill the frame and cover her)
      const closeUp = this.ultShotK > 0.3;
      const pw = o.kind === 'dart' ? 0.4 : o.kind === 'ultTick' ? 0.35 : closeUp ? 0.8 : (o.heavy || crit) ? 1.2 : 0.72;
      fxImpact(p, crit ? 0xffe468 : wasBroken ? 0xffda60 : o.heavy ? 0xff6a3a : o.kind === 'ultTick' ? 0xffc890 : 0xfff0d0, pw, { dir, ground: groundRing && !closeUp, chips: (o.heavy || crit) ? [0xffd060, 0xff5a3a] : undefined, stop: false, shake: false });
      f.a.jolt(dir, o.kind === 'dart' || o.kind === 'ultTick' ? 0.35 : o.heavy ? 1.15 : 0.6);
    }
    if (f.kind !== 'dummy' && o.kind !== 'school') { const n = o.kind === 'dart' ? 5 : o.kind === 'ultTick' ? 7 : o.kind === 'rel' ? 42 : o.heavy ? 28 : 16; blood.spray(p, dir, (died ? n + 20 : n) * (executed ? 2 : 1), o.heavy || died ? 1.35 : 1); this.fleshHit = true; }
    if (!o.silentPop) {
      const isBig = o.kind === 'rel' || o.kind === 'ult' || o.kind === 'parry';
      const isDot = o.kind === 'ultTick' || o.kind === 'dart' || o.kind === 'echo';
      const popTier = (isBig || crit || wasBroken) ? 'crit' : o.heavy ? 'heavy' : isDot ? 'dot' : 'normal';
      const popCol = popTier === 'dot' ? (o.kind === 'ultTick' ? '#9cf0ff' : '#e8d8c4') : '#ffffff';
      const popAt = this.ultPopAvoid(f.a.head().add(V3(0, 0.36, 0)), this.ultPopSide, this.ultPopSide ? 2.3 : 1.5);
      const popVal = Math.round(d + (Number.isFinite(o.popAdd) ? (o.popAdd as number) : 0));
      popPix(String(popVal), popAt, {
        tier: popTier,
        color: popCol,
        dirX: dir.x,
        h: isBig ? (this.ultShotK > 0.3 ? 0.66 : 1.42) : undefined,   // (the closing shot is three times nearer: the big number would fill the sky)
      });
    }
    if (crit && f.kind !== 'dummy') cue('crit', 0.55);
    if (!died && o.heavy && knock >= 1.2 && this.launchable(f) && f.pos.y < 0.05) f.airV = Math.max(f.airV ?? 0, 2.2 + knock * 1.3);
    if (died) this.killFoe(f, from);
    else if (f.kind !== 'dummy' && o.kind !== 'school' && o.kind !== 'dart' && (o.heavy || Math.random() < 0.33)) cue('foePain', o.heavy ? 1 : 0.75, voiceOf(f));
    // 追影 (shadowEcho): 暴击或命中被点穴/带影印的目标时，自动召影刃补斩（0.45s ICD）
    const echoCond = crit || isPinned || (f.mem.smark ?? 0) > 0;
    if (!died && f.inv <= 0 && o.kind !== 'echo' && o.kind !== 'school' && hasBoon(this.perks, 'shadowEcho') && echoCond && clock.time - this.shadowEchoProcAt >= 0.45) {
      this.shadowEchoProcAt = clock.time;
      const target = f, origin = from.clone(), echo = Math.max(4, Math.round(dmg * v(this.perks, 'shadowEcho') / 100));
      after(0.10, () => {
        if (target.st === 'dead' || !this.foes.includes(target)) return;
        const c = target.a.chest(), side = V3(Math.cos(this.hero.a.yaw), 0, -Math.sin(this.hero.a.yaw));
        slashArc.clashCross(c, side, -0.58, 'iai', 0.24, 0.94);
        fxSparks(c, 0xc8b8ff, 8, 3.4); cue('swingLight', 0.72);
        this.hitFoe(target, echo, origin, { knock: 0.15, heavy: false, kind: 'echo', stagger: 0 });
      });
    }
    return d;
  }
  /** act-125 / act-137: 惊雷陌刀 藏锋变招「裂阵斩」— restrained storm-gold & forged-iron ground cleave shattering shields/poise */
  private thunderCleave(o: { from: THREE.Vector3; yaw: number; len: number; dmg: number; chargeK: number; lv: number }) {
    const dir = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw)), to = o.from.clone().addScaledVector(dir, o.len);
    slashArc.line({ a: o.from, b: to, width: 1.02, y: 0.72, palette: 'thunder_heavy', sweep: 0.025, fade: 0.32 });
    for (let i = 0; i <= 5; i++) {
      const p = o.from.clone().lerp(to, i / 5).setY(0.14 + (i % 2) * 0.16);
      addBlock(p, { size: 0.10, v: V3((Math.random() - 0.5) * 1.8, 1.8 + Math.random() * 2.0, (Math.random() - 0.5) * 1.8), col: i % 2 ? 0xf0ca68 : 0x565e74, bright: 1.18, life: 0.34, shrink: 0.5, drag: 2.4, grav: 4.5 });
    }
    fxShock(o.from.clone().addScaledVector(dir, 1.4), 0xe6be5c, 1.65, { life: 0.30 });
    let n = 0;
    const ab = to.clone().sub(o.from).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.from).setY(0).dot(ab) / L2)), q = o.from.clone().addScaledVector(ab, t);
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) <= 1.25 + f.d.r) {
        this.hitFoe(f, o.dmg, q, { knock: 2.2, heavy: true, kind: 'rel', poiseMul: 2.6 });
        if (o.lv >= 2 && (f.st as string) !== 'dead') {
          // lv2: restrained narrow vertical pale-gold thunder flash (zero garish neon pillar)
          const lp = f.pos.clone();
          for (let y = 0; y < 3; y++) addBlock(lp.clone().setY(0.45 + y * 0.72), { size: 0.14, col: y % 2 ? 0xfff0be : 0xdcb452, bright: 1.28, life: 0.22, shrink: 0.45, drag: 1, grav: 0 });
          this.hitFoe(f, Math.round(o.dmg * 0.4), lp, { knock: 0.5, heavy: false, kind: 'school' });
        }
        n++;
      }
    }
    if (this.props) this.applyProps(this.props.hitSeg(o.from, to, 1.25, { src: 'hero', heavy: true, cleave: true }, this.targets()));
    this.blocks.scar((o.from.x + to.x) / 2, (o.from.z + to.z) / 2, 'line', { dir: [dir.x, dir.z], len: Math.min(4.5, o.from.distanceTo(to) * 0.7) });
    this.generalEvent?.strike({ k: 'seg', ax: o.from.x, az: o.from.z, bx: to.x, bz: to.z, r: 1.25 });
    this.feel('rel', true, Math.max(1, n), dir);
    cue('boom', 0.72); shake(0.28 * TUNE.shake);
    return n;
  }
  /** act-125 / act-137: 霜鳞短刃 藏锋变招「追霜」— razor-sleek hoarfrost thread detonating stuck pins/darts cleanly */
  private frostDetonate(o: { a: THREE.Vector3; b: THREE.Vector3; r: number; dmg: number; lv: number }) {
    const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    slashArc.line({ a: o.a, b: o.b, width: 0.68, y: 0.9, palette: 'frost_heavy', sweep: 0.02, fade: 0.26 });
    let hits = 0, popped = 0;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t);
      const near = Math.hypot(f.pos.x - q.x, f.pos.z - q.z) <= o.r + f.d.r;
      const stuckDarts = this.darts.filter(d => !d.dead && d.stuck === f);
      const pins = stuckDarts.length + ((f.dartMarkT ?? 0) > 0 ? 1 : 0);
      if (!near && pins <= 0) continue;
      if (near) { this.hitFoe(f, o.dmg, q, { knock: 0.9, heavy: true, kind: 'rel' }); hits++; }
      if (pins > 0 && (f.st as string) !== 'dead') {
        for (const d of stuckDarts) d.stop(false);
        f.dartMarkT = 0;
        popped += pins;
        const burstDmg = Math.round(o.dmg * 0.55 * pins);
        const cp = f.a.chest();
        for (let i = 0; i < 5; i++) addBlock(cp.clone(), { size: 0.08, v: V3((Math.random() - 0.5) * 3.6, 1.1 + Math.random() * 2.0, (Math.random() - 0.5) * 3.6), col: i % 2 ? 0xf2fbff : 0x8bcbe0, bright: 1.2, life: 0.30, shrink: 0.45, drag: 2.5, grav: 3.2 });
        fxRing(f.pos.clone().setY(0.1), 0x9cd6ea, 1.25, { life: 0.28 } as never);
        popPix('霜爆', f.a.head().add(V3(0, 0.52, 0)), { tier: 'highlight', color: '#dcf6ff', accent: '#6cb8d4', h: 0.78, life: 0.85 });
        this.hitFoe(f, burstDmg, cp, { knock: 1.1, heavy: true, kind: 'chase' });
        if (o.lv >= 2 && (f.st as string) !== 'dead') { interruptFoe(f, 1.4); f.a.tint(0x88cde4, 0.65); }
      }
    }
    if (this.props) this.applyProps(this.props.hitSeg(o.a, o.b, o.r, { src: 'hero', heavy: true, cleave: true }, this.targets()));
    this.generalEvent?.strike({ k: 'seg', ax: o.a.x, az: o.a.z, bx: o.b.x, bz: o.b.z, r: o.r });
    this.feel('rel', true, Math.max(1, hits + popped), ab.clone());
    if (popped > 0) cue('bladeRing', 0.9);
    return { hits, popped };
  }
  /** act-125 / act-137: 无锋断刃 极限「听声一闪」— single razor-sharp cinnabar-steel flash streak with restrained impact flash */
  private bluntFlash(o: { from: THREE.Vector3; to: THREE.Vector3; r: number; dmg: number; lv: number }) {
    const ab = o.to.clone().sub(o.from).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    const ext = ab.clone().setY(0).normalize().multiplyScalar(0.9), a0 = o.from.clone().sub(ext), b0 = o.to.clone().add(ext);
    slashArc.line({ a: a0, b: b0, width: 0.78, y: 1.0, palette: 'blunt_flash', sweep: 0.02, fade: 0.32 });
    this.flashScreen(0.18, 0xffd2b8); this.splitScreen(0.62);
    let n = 0, killed = false;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.from).setY(0).dot(ab) / L2)), q = o.from.clone().addScaledVector(ab, t);
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) <= o.r + f.d.r) {
        const wasAlive = (f.st as string) !== 'dead';
        this.hitFoe(f, o.dmg, q, { knock: 2.1, heavy: true, kind: 'parry', poiseMul: 2.0 });
        if (wasAlive && (f.st as string) === 'dead') killed = true;
        n++;
      }
    }
    if (n > 0) {
      popPix('听声一闪', this.hero.a.head().add(V3(0, 0.55, 0)), { tier: 'highlight', color: '#ffe4c4', accent: '#c84a2a', h: 0.90, life: 0.95 });
      if (this.intent >= 3) this.startQte(); else this.addIntent(0.50);
      if (o.lv >= 2 && killed) this.hero.freeFlash = true;
    }
    if (this.props) this.applyProps(this.props.hitSeg(o.from, o.to, o.r, { src: 'hero', heavy: true, cleave: true }, this.targets()));
    this.generalEvent?.strike({ k: 'seg', ax: o.from.x, az: o.from.z, bx: o.to.x, bz: o.to.z, r: o.r });
    this.feel('rel', true, Math.max(1, n), ab.clone());
    return n;
  }
  private swing(o: { from: THREE.Vector3; yaw: number; range: number; half: number; dmg: number; knock: number; heavy: boolean; kind: string; n?: number; counter?: boolean; poiseMul?: number; pin?: boolean; finalCut?: boolean; weaponId?: WeaponId; bigSpin?: boolean; keepCut?: boolean }) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw); let n = 0;
    // the counter after a perfect dodge: double damage, a heavy (staggering) blow, a gold flash and a harder stop
    if (o.counter) {
      o = { ...o, dmg: Math.round(o.dmg * TUNE.counterMul), heavy: true, knock: Math.max(o.knock, 1.4) };
      const tip = o.from.clone().add(V3(fx * 1.2, 1.0, fz * 1.2));
      fxImpact(tip, 0xffd060, 1.25, { dir: V3(fx, 0, fz), ground: false, stop: false, shake: false }); fxRing(tip, 0xffe090, 1.4, { life: 0.3 } as never); cue('crit', 1.0);
    }
    // act-109 体素硬边刀弧面片: exact-reach blade crescent/lance synced to every swing, frozen crisply during hitstop
    slashArc.swing({ kind: o.kind, from: o.from, follow: this.hero.pos, yaw: o.yaw, range: o.range, half: o.half, n: o.n, counter: o.counter, bleed: hasBoon(this.perks, 'bleed'), wide: (o.kind === 'k3' && !!this.hero?.moves.hs_wave) || !!o.bigSpin });
    // 八方雷旋 (th_whirl): 3.8m golden lightning whirlwind sweep ring on both spins!
    if (o.bigSpin) {
      this.spinRing(o.from.clone(), o.range * 0.96, true);
      cue('thunder', 0.42);
    }
    // 游身连斩 (基础自带手感): crisp silver-jade sidestep cross-glint bridging evasion into cut
    if (o.keepCut) {
      slashArc.clashCross(o.from.clone().add(V3(fx * 1.15, 0.98, fz * 1.15)), V3(fz, 0, -fx), 0.26, 'swoop', 0.20, 0.78);
      fxSparks(o.from.clone().add(V3(fx * 0.9, 0.95, fz * 0.9)), 0xd8f0e6, 5, 2.8, { dir: V3(fx, 0, fz), dirK: 0.7 });
    }
    // a thrust: a straight burst at the point
    if (o.kind === 'k4') {
      const second = (o.n ?? 1) > 1, b = o.from.clone().add(V3(fx * (o.range + (second ? 0.8 : 0.4)), 1.0, fz * (o.range + (second ? 0.8 : 0.4))));
      fxSparks(b, 0xffffff, second ? 10 : 6, second ? 4 : 3, { dir: V3(fx, 0, fz), dirK: 0.8 });
      cue('whoosh', second ? 0.8 : 0.6);
    }
    // 奔雷贯阵 (th_bolt): 惊雷陌刀第二刀劈出 8.0m 贯通雷枪冲击波！
    if (o.kind === 'k2' && o.weaponId === 'thunder' && this.hero?.moves.th_bolt) {
      this.pierceLine(o.from.clone(), V3(fx, 0, fz), o.dmg, 8.0);
    }
    // 月牙刀芒 (hs_wave): 寒山第三刀扩圈大横扫
    if (o.kind === 'k3' && this.hero?.moves.hs_wave && !o.bigSpin) this.spinRing(o.from.clone(), o.range, false);
    const clashHit = !!(o.counter || o.kind === 'k5');
    let clashed = false;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      // Vertical Z-axis elevation rule: ground horizontal swings cannot clip up onto a 1.12m platform (jump up or dart-chase onto the terrace!)
      const heroWY = this.hero.pos.y + this.hero.y;
      if (Math.abs(f.pos.y - heroWY) > 0.88 && o.kind !== 'chase') continue;
      const dx = f.pos.x - o.from.x, dz = f.pos.z - o.from.z, l = Math.hypot(dx, dz); if (l > o.range + f.d.r) continue;
      const ang = Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)); if (l > f.d.r + 0.3 && ang > o.half) continue;
      // act-115: counter slash or heavy finisher colliding with an elite/boss heavy melee windup/lunge locks blades into Clash QTE
      if (clashHit && !clashed && this.duel.offerClash(f, true)) { clashed = true; continue; }
      this.hitFoe(f, o.dmg, o.from, o); n++;
      // act-125 / act-137: 霜鳞短刃 every 3rd/6th cut plants a restrained pale-frost pin glint on struck targets
      if (o.pin && (f.st as string) !== 'dead') {
        f.dartMarkT = Math.max(f.dartMarkT ?? 0, TUNE.chaseWin);
        fxSparks(f.a.chest(), 0xb8ecf8, 4, 2.4);
      }
    }
    if (this.props) this.applyProps(this.props.hitArc(o.from, o.yaw, o.range, o.half, { src: 'hero', heavy: o.heavy }, this.targets()));   // act-19
    if (o.kind === 'k5' && o.heavy) this.blocks.scar(o.from.x + fx * 1.2, o.from.z + fz * 1.2, 'line', { dir: [fx, fz], len: 1.5 });   // (12-05 重招留痕)
    if (this.generalEvent) {
      this.generalEvent.strike({ k: 'arc', x: o.from.x, z: o.from.z, yaw: o.yaw, range: o.range + 0.35, half: o.half + 0.15 });
      if (o.heavy || o.counter) this.generalEvent.deflectBolts(o.from, o.yaw, o.range + 0.5, false);
    }
    this.leaves?.cutArc(o.from.x, o.from.z, o.yaw, o.range, o.half);
    // Only heavy finishers / counter-slashes deflect incoming arrows on their impact frame (basic light swings k1..k4 NEVER deflect arrows!)
    if (o.heavy || o.counter) {
      const cut: Arrow[] = [];
      for (const a of this.arrows) if (!a.dead && !a.friendly) { const dx = a.p.x - o.from.x, dz = a.p.z - o.from.z; if (Math.hypot(dx, dz) < o.range + 0.4 && Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)) < o.half + 0.3) cut.push(a); }
      this.deflect(cut, o.yaw);
    }
    this.feel(o.kind, o.heavy, n, V3(fx, 0, fz)); if (o.counter && n) { hitstop(0.14 * TUNE.hitstop); shake(0.3 * TUNE.shake); }
    // 月牙刀芒 (hs_wave: 双层巨型月牙刀光)、断岳气斩 (bl_cleave: 无锋二段重气浪)、寒山旧刀 1阶自带窄月牙刀光
    const isHsWave = o.kind === 'k5' && !!this.hero?.moves.hs_wave;
    const isBlWave = !!o.finalCut && o.weaponId === 'blunt' && !!this.hero?.moves.bl_cleave;
    const hasWave = isHsWave || isBlWave || (o.finalCut && o.weaponId === 'hanshan' && this.hero.weaponLv >= 1);
    if (hasWave) {
      const distMul = isHsWave ? 1.55 : isBlWave ? 1.15 : 0.72;
      const wv = new BladeWave(o.from.clone().add(V3(fx * 0.9, 0.95, fz * 0.9)), V3(fx, 0, fz), isHsWave ? 22 : 19, 0.44 * distMul, o.weaponId ?? this.hero.weaponId);
      if (isHsWave) wv.g.scale.set(1.38, 1.35, 1.35);
      else if (isBlWave) wv.g.scale.set(1.25, 1.2, 1.2);
      this.waves.push(wv);
      cue('whoosh', 1); fxSparks(o.from.clone().add(V3(fx * 1.2, 1.0, fz * 1.2)), isBlWave ? 0xffb078 : 0xe8edf4, 10, 4.2);
    }
    return n;
  }
  /** 追影: the foe with the freshest dart still in it (or boomerang mark — act-118), near enough */
  private chaseTarget(): Foe | null {
    let bestF: Foe | null = null, bestAge = 1e9;
    for (const d of this.darts) if (!d.dead && d.stuck && (d.stuck as Foe).st !== 'dead' && d.stuck.pos.distanceTo(this.hero.pos) < TUNE.dartRange + 3 && d.stuckT < bestAge) { bestAge = d.stuckT; bestF = d.stuck as Foe; }
    if (!bestF) for (const f of this.foes) if (f.st !== 'dead' && (f.dartMarkT ?? 0) > 0 && f.pos.distanceTo(this.hero.pos) < TUNE.dartRange + 3) { const age = TUNE.chaseWin - (f.dartMarkT ?? 0); if (age < bestAge) { bestAge = age; bestF = f; } }
    return bestF;
  }
  /** 追影: a puff where the hero was, an indigo afterimage and a shadow line to the foe, a puff where it lands; the darts are spent */
  private chaseFx(o: { from: THREE.Vector3; to: THREE.Vector3; foe: Foe }) {
    smokeBurst(o.from, 0.5, 8, { size: 0.26, life: 0.5 }); fxAfterimage(o.from.clone(), 1.9, 0x7a86ff, { life: 0.4, glow: 0.6 });
    trailSeg(o.from.clone().setY(1.0), o.to.clone().setY(1.0), 0x7a86ff, 0.22, { life: 0.35, bright: 2.4, spark: 0.4 });
    smokeBurst(o.to, 0.5, 8, { size: 0.26, life: 0.5 });
    for (const d of this.darts) if (d.stuck === o.foe && !d.dead) d.stop();
    o.foe.dartMarkT = 0;
    // act-114 追影 × 截脉/破防协同: chasing a pinned or guard-broken foe refunds 1 dart charge for nonstop flow
    if (o.foe.brokenT > 0 || this.pinned.has(o.foe.uid)) {
      this.hero.dartAmmo = Math.min(TUNE.dartCharges, this.hero.dartAmmo + 1);
      if (this.hero.dartAmmo > 0) this.hero.dartReload = 0;
      this.hud.btnKick('special', 0.9, 0x9ad8ff); cue('exitChime', 0.4);
    }
    cue('dash', 0.9); cue('swishHeavy', 0.6); shake(0.1 * TUNE.shake);
    this.generalEvent?.onHeroChase(o.foe);
  }
  private sweep(o: { a: THREE.Vector3; b: THREE.Vector3; r: number; dmg: number; knock: number; col?: number; kind?: string }) {
    const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-4, ab.lengthSq()); let n = 0;
    let clashed = false;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead') continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t);
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) <= o.r + f.d.r) {
        if (o.kind === 'dcut' && !clashed && this.duel.offerClash(f, true)) { clashed = true; continue; }
        this.hitFoe(f, o.dmg, q, { knock: o.knock, heavy: true, kind: o.kind ?? 'rel' }); n++;
      }
    }
    if (this.props) this.applyProps(this.props.hitSeg(o.a, o.b, o.r, { src: 'hero', heavy: true, cleave: (o.kind ?? 'rel') === 'rel' || o.kind === 'rel2' }, this.targets()));   // act-19 (12-05: 一闪 cuts what stands on its line clean through)
    this.generalEvent?.strike({ k: 'seg', ax: o.a.x, az: o.a.z, bx: o.b.x, bz: o.b.z, r: o.r + 0.25 });
    if ((o.kind ?? 'rel') === 'rel' || o.kind === 'rel2') {
      // 11-18 一闪 → act-109 / act-138: sculpted wide white-gold Iai cleave ribbon; 追步 (rel2) adds crisp pivot chime & steel-gold ring
      const ext = ab.clone().setY(0).normalize().multiplyScalar(0.8), a0 = o.a.clone().sub(ext), b0 = o.b.clone().add(ext);
      slashArc.line({ a: a0, b: b0, width: o.kind === 'rel2' ? 0.92 : 1.05, y: 1.0, palette: 'iai', sweep: 0.025, fade: 0.34 });
      if (o.kind === 'rel2') { fxRing(o.a.clone().setY(0.1), 0xf4dca0, 1.25, { life: 0.24, width: 0.12 } as never); cue('bladeRing', 0.65); }
      for (let i = 0; i <= 6; i++) fxSparks(a0.clone().lerp(b0, i / 6).setY(1.0), 0xfff4d8, 5, 3);
    } else if (o.kind === 'dcut' || o.kind === 'swoop') {
      slashArc.line({ a: o.a, b: o.b, width: o.kind === 'dcut' ? 0.78 : 0.85, y: o.kind === 'dcut' ? 0.72 : 0.86, palette: o.kind === 'dcut' ? 'dcut' : 'swoop', sweep: 0.03, fade: 0.24 });
    } else trailSeg(o.a.clone().setY(1.0), o.b.clone().setY(1.0), o.col ?? 0xff7a4a, 0.3, { life: 0.3, bright: 2.2, spark: 0.6 });
    // arrows along the lunge's path are cut too
    const cut = this.arrows.filter(a => { if (a.dead || a.friendly) return false; const t = Math.max(0, Math.min(1, a.p.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t); return Math.hypot(a.p.x - q.x, a.p.z - q.z) < o.r + 0.4; });
    this.deflect(cut, Math.atan2(ab.x, ab.z));
    this.feel(o.kind ?? 'rel', true, n, ab.clone()); if (!n) cue('whoosh', 0.6);
    return n;
  }
  /** cut arrows fly off: each in a random direction within ±75° of the blade's facing, leaning onto a foe near that line
   *  (so a batted arrow often finds someone); the cut itself is a highlight — a freeze, a white flash, a short slow-down */
  private deflect(cut: Arrow[], yaw: number) {
    if (!cut.length) return;
    for (const a of cut) {
      let ang = yaw + (Math.random() * 2 - 1) * 1.3, best = 0.5;
      for (const f of this.foes) {
        if (f.st === 'dead') continue;
        const dx = f.pos.x - a.p.x, dz = f.pos.z - a.p.z, l = Math.hypot(dx, dz); if (l > 14 || l < 0.5) continue;
        let d = Math.atan2(dx, dz) - ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) < best) { best = Math.abs(d); ang = Math.atan2(dx, dz); }
      }
      const dir = V3(Math.sin(ang), 0, Math.cos(ang));
      fxImpact(a.p.clone(), 0xfff4d8, 1.0, { dir, ground: false, stop: false, shake: false }); fxRing(a.p.clone(), 0xffe6a0, 0.7, { life: 0.25 } as never);
      a.deflect(dir);
    }
    hitstop(TUNE.deflectStop); slowmo(TUNE.deflectSlow, 0.3); shake(0.22 * TUNE.shake); this.splitScreen(0.42);
    cue('swishHeavy', 0.7); cue('exitChime', 0.35); this.platform.vibrate('medium'); this.addIntent(0.25);
    this.hero.gainQi(Math.min(0.5, 0.25 * cut.length));   // (11-17 气: a batted arrow is a quarter of a bar)
  }
  /** the blade's guard window: arrows in the front half-circle within reach are batted away */
  private guard(o: { from: THREE.Vector3; yaw: number; range: number }) {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
    const cut = this.arrows.filter(a => { if (a.dead || a.friendly) return false; const dx = a.p.x - o.from.x, dz = a.p.z - o.from.z, l = Math.hypot(dx, dz); return l < o.range && (l < 0.9 || (dx * fx + dz * fz) / (l || 1) > -0.15); });
    this.deflect(cut, o.yaw);
    this.generalEvent?.deflectBolts(o.from, o.yaw, o.range + 0.5, false);
  }
  /** the nearest enemy arrow flying at the hero within reach: the direction to it (flat), or null */
  private incoming(reach: number) {
    const h = this.hero; let best: THREE.Vector3 | null = null, bd = reach;
    for (const a of this.arrows) {
      if (a.dead || a.friendly) continue;
      const d = a.p.clone().sub(h.pos).setY(0), l = d.length(); if (l > bd) continue;
      if (a.v.clone().setY(0).normalize().dot(d.clone().multiplyScalar(-1 / (l || 1))) < 0.7) continue;   // not heading at the hero
      bd = l; best = d.normalize();
    }
    return best;
  }
  /** a perfect dodge: the world slows, a cold ring and afterimages, a 「闪」, and the counter (next cut ×2, staggers, gold) + the
   *  dash ready again + the special's cool-down cut (act-07 用户：「闪避成功的时候也应该要有很强的反馈和奖励」) */
  /** act-118 (用户：「给成功闪避做一个原地留一个残影吧，帅一些」「闪避的残影颜色要灰白色，蓝色的太赛博朋克了」): ink-ash / pale-white voxel silhouette at the evasion origin */
  private dodgeGhosts: Array<{ g: THREE.Group; matCore: THREE.MeshBasicMaterial; matGlow: THREE.MeshBasicMaterial; ring: THREE.Mesh; t: number; life: number; at: THREE.Vector3 }> = [];
  private spawnDodgeGhost(at: THREE.Vector3, yaw: number) {
    const h = this.hero; if (!h) return;
    const matCore = new THREE.MeshBasicMaterial({ color: 0x52565e, transparent: true, opacity: 0.56, depthWrite: false });
    const matGlow = new THREE.MeshBasicMaterial({ color: 0xe6e4dc, transparent: true, opacity: 0.72, depthWrite: false });
    const core = h.a.body.clone(true), glow = h.a.body.clone(true);
    core.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.material = matCore; mm.castShadow = false; mm.renderOrder = 6; } });
    glow.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.material = matGlow; mm.castShadow = false; mm.renderOrder = 7; } });
    glow.scale.setScalar(1.03);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.58, 8, 1, Math.PI / 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdcdad2, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide }));
    ring.position.y = 0.05; ring.renderOrder = 5;
    const g = new THREE.Group(); g.add(core, glow, ring);
    g.position.copy(at); g.rotation.y = yaw; scene.add(g);
    this.dodgeGhosts.push({ g, matCore, matGlow, ring, t: 0, life: 0.92, at: at.clone() });
    // crisp ash-white wind tether from frozen silhouette to hero's new position + rising voxel ash motes
    const fromChest = at.clone().add(V3(0, 1.0, 0)), toChest = h.a.chest();
    if (fromChest.distanceTo(toChest) > 0.35) trailSeg(fromChest, toChest, 0xeae7df, 0.13, { life: 0.34, bright: 2.2, spark: 0.4 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addBlock(at.clone().add(V3(Math.cos(a) * 0.28, 0.2 + (i % 4) * 0.38, Math.sin(a) * 0.28)), { size: 0.075, v: V3(Math.cos(a) * 0.6, 1.6 + (i % 3) * 0.45, Math.sin(a) * 0.6), col: i % 2 ? 0xeeece4 : 0x9ea2aa, glow: false, life: 0.55, shrink: 0.4, drag: 3, grav: 0 });
    }
  }
  private dodgeGhostStep(rdt: number) {
    for (let i = this.dodgeGhosts.length - 1; i >= 0; i--) {
      const gh = this.dodgeGhosts[i]; gh.t += rdt;
      const u = Math.min(1, gh.t / gh.life), fade = u < 0.38 ? 1 : Math.max(0, 1 - (u - 0.38) / 0.62);
      const shimmer = 0.9 + 0.1 * Math.sin(gh.t * 30);
      gh.matCore.opacity = 0.56 * fade;
      gh.matGlow.opacity = 0.72 * fade * shimmer;
      (gh.ring.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;
      gh.ring.scale.setScalar(1 + u * 0.55);
      if (gh.t >= gh.life) {
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; addBlock(gh.at.clone().add(V3(Math.cos(a) * 0.2, 0.4 + k * 0.2, Math.sin(a) * 0.2)), { size: 0.065, v: V3(Math.cos(a) * 1.4, 1.2, Math.sin(a) * 1.4), col: 0xd8d6ce, glow: false, life: 0.32, shrink: 0.5, drag: 4, grav: 0 }); }
        scene.remove(gh.g); gh.matCore.dispose(); gh.matGlow.dispose(); gh.ring.geometry.dispose(); (gh.ring.material as THREE.Material).dispose();
        this.dodgeGhosts.splice(i, 1);
      }
    }
  }
  private dodgeCd = 0;
  private perfectDodge(from: THREE.Vector3) {
    if (this.dodgeCd > 0 || !this.hero.alive) return;
    this.dodgeCd = 0.8; void from; this.hud.btnKick('dash', 1.2, 0xffd060);   // act-29: the dodge button flares gold
    const h = this.hero, at = h.pos.clone();
    const origin = h.st === 'dash' ? h.dashFrom.clone().setY(h.y) : at.clone().setY(h.y);
    const originYaw = h.st === 'dash' ? h.dashStartYaw : h.a.yaw;
    slowmo(TUNE.dodgeSlow, 0.28); shake(0.12 * TUNE.shake);
    fxRing(origin.clone().setY(0.08), 0xe6e4dc, 2.4, { life: 0.5 } as never); fxRing(at.clone().setY(0.9), 0xf4f2ea, 1.2, { life: 0.3 } as never);
    this.spawnDodgeGhost(origin, originYaw);
    fxSparks(h.a.chest(), 0xeeece4, 16, 4.8); h.a.tint(0xe6e4dc, 0.55);
    popPix('闪', h.a.head().add(V3(0, 0.45, 0)), { tier: 'highlight', color: '#f6f4ec', accent: '#dcdad0', h: 0.9, life: 0.95 });
    cue('dodgeOk', 1); this.platform.vibrate('medium');
    h.counterT = TUNE.counterTime; h.dashCd = Math.max(0, h.dashCd * 0.55); h.gainQi(0.45);
    if (h.weaponId === 'blunt') { h.freeFlash = true; popPix('一闪就绪', h.a.head().add(V3(0, 0.78, 0)), { tier: 'highlight', color: '#ffe0b8', accent: '#ff522c', h: 0.72, life: 0.85 }); }
    if (this.mods.poiseHeal > 0 && clock.time - this.poiseHealAt >= 6.0) { this.poiseHealAt = clock.time; this.healHero(this.mods.poiseHeal); }
    this.grantSwiftStack();
    if (hasBoon(this.perks, 'counterEdge')) this.counterEdgeReady = true;
    if (archTier(this.perks, 'gale') >= 3) h.galeBuffT = 3.2;
    this.generalEvent?.onHeroPerfectDodge();
    if (this.intent >= 3) this.startQte(); else this.addIntent(0.30);
  }
  /** the attacks that will land on the hero within `win` seconds: foes winding up with the hero inside their warning (a little slack),
   *  dogs already flying at the hero, arrows that will arrive in time */
  private threats(win: number) {
    const h = this.hero, foes: Foe[] = [];
    for (const f of this.foes) {
      if (f.st === 'dead' || f.kind === 'dummy') continue;
      if (f.st === 'windup' && f.shape && f.dur - f.t <= win && inside(f.shape, f.telePos.x, f.telePos.z, f.teleYaw, h.pos.x, h.pos.z, h.r + 0.45)) foes.push(f);
      else if (f.st === 'strike' && f.lunge && !f.hitHero && f.pos.distanceTo(h.pos) < 3) foes.push(f);
    }
    const arrows = this.arrows.filter(a => { if (a.dead || a.friendly) return false; const d = h.pos.clone().sub(a.p).setY(0), l = d.length(), v = a.v.length(); return l / v <= win + 0.05 && a.v.clone().setY(0).normalize().dot(d.normalize()) > 0.75; });
    return { foes, arrows };
  }
  /** 11-18 一闪 (用户：「蓄能大招反馈不足」): the draw — everyone on her path is pinned where they stand (no one strikes into the held
   *  beat; not the chief), a white-gold flash */
  private iaiHeld = false;
  private iaiGo(o: { from: THREE.Vector3; to: THREE.Vector3; r: number; soft?: boolean }) {
    const ab = o.to.clone().sub(o.from).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    let locked: Foe | null = null;
    for (const f of this.foes) {
      if (f.st === 'dead' || f.kind === 'dummy') continue;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.from).setY(0).dot(ab) / L2)), q = o.from.clone().addScaledVector(ab, t);
      if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) > o.r + f.d.r + 0.2) continue;
      // 11-18 拼刀: the draw runs into an elite's / a boss's heavy blow coming down — blades lock (act/qte.ts), not pinned
      if (!locked && this.duel.offerClash(f, true)) { locked = f; continue; }
      if (!isBoss(f)) interruptFoe(f, 0.85);
    }
    this.flashScreen(o.soft ? 0.05 : 0.16, 0xfff4dc);   // (act-130: restrained warm flash on 一闪 draw so it never blinds the screen)
  }
  /** she has arrived and stands: hold the dramatic stillness beat ONLY on elites / bosses / 见切 counter-draws — plain mobs slice straight through with zero pause! */
  private iaiCut(o: { a: THREE.Vector3; b: THREE.Vector3; r: number; dmg: number; knock: number }) {
    const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    const hitMajor = this.foes.some(f => {
      if (f.st === 'dead' || (!f.elite && !isBoss(f))) return false;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(o.a).setY(0).dot(ab) / L2));
      const qx = o.a.x + ab.x * t, qz = o.a.z + ab.z * t;
      return Math.hypot(f.pos.x - qx, f.pos.z - qz) <= o.r + f.d.r;
    });
    if ((!hitMajor && !this.hero?.iaiBonus) || TUNE.iaiBeat <= 0.01) {
      this.sweep({ ...o, kind: 'rel' });
      return;
    }
    const BEAT_S = TUNE.iaiBeat; this.iaiHeld = true;
    hitstop(BEAT_S + 0.02); audio.stillness(BEAT_S); this.camPunch(0.03);
    after(BEAT_S, () => { this.iaiHeld = false; if (!this.hero?.alive) return; this.flashScreen(0.22, 0xfff6e4); this.splitScreen(0.72); this.sweep({ ...o, kind: 'rel' }); }, { real: true });
  }
  /** 11-18: a full-screen flash (the grade's flash, fading over ~0.2 s) and the stance's dimming (vignette + a little desaturation);
   *  act-109: restrained pixel-snapped radial chromatic split (GRADE.split) on highlight impacts, decaying briskly */
  private flashK = 0; private splitK = 0; private impactK = 0; private vigBase = -1; private dimK = 0; private tutCam = 0;
  private flashScreen(k: number, col: number) { this.flashK = Math.max(this.flashK, k); GRADE.flashCol.setHex(col); }
  private splitScreen(k: number) { this.splitK = Math.max(this.splitK, Math.min(1, k)); }
  private impactScreen(k: number) { this.impactK = Math.max(this.impactK, Math.min(1, k)); GRADE.impact = this.impactK; }
  private flashStep(rdt: number) {
    if (isLightningOwningGrade()) return;
    if (this.flashK > 0) { this.flashK = Math.max(0, this.flashK - rdt * 4.8); GRADE.flash = this.flashK * 0.62; }
    else if (!this.timeline.on && !this.dialogue.on && GRADE.flash > 0) { GRADE.flash = Math.max(0, GRADE.flash - rdt * 2.8); }
    if (this.splitK > 0) { this.splitK = Math.max(0, this.splitK - rdt * 6.5); GRADE.split = this.splitK * 0.9; }
    if (this.impactK > 0) { this.impactK = Math.max(0, this.impactK - rdt * 22); GRADE.impact = this.impactK; }
  }
  private dimTo(want: number, rdt: number) {
    this.dimK += (want - this.dimK) * Math.min(1, rdt * (want > this.dimK ? 5 : 9));
    if (this.dimK > 0.003) { if (this.vigBase < 0) this.vigBase = GRADE.vig; GRADE.vig = this.vigBase + 0.5 * this.dimK; GRADE.desat = 0.22 * this.dimK; }
    else if (this.vigBase >= 0) { GRADE.vig = this.vigBase; GRADE.desat = 0; this.vigBase = -1; this.dimK = 0; }
  }
  /** the draw from the stance meets an attack about to land: 见切 now — the attack broken off, the attacker thrown, arrows sent back */
  private iaiCatch(win: number) {
    const t = this.threats(win); if (!t.foes.length && !t.arrows.length) return null;
    const near = t.foes.sort((a, b) => a.pos.distanceTo(this.hero.pos) - b.pos.distanceTo(this.hero.pos))[0];
    // 11-18 拼刀: the draw met an elite's / a boss's heavy blow as it comes down — blades lock (act/qte.ts) instead of the parry
    if (near && this.duel.offerClash(near)) { for (const f of t.foes) if (f !== near) interruptFoe(f); return near.pos.clone(); }
    for (const f of t.foes) interruptFoe(f);
    const from = near ? near.pos.clone() : t.arrows[0].p.clone();
    this.iaiParry(from);
    return near ? near.pos.clone() : null;
  }
  /** 居合 · 见切: a blow landed just after the draw from the stance — super armour (no damage, no knock), the attacker thrown off
   *  and hurt, arrows sent back the way they came, the draw cuts for double, a freeze and a white-gold flash; 杀意 +1 (or the QTE) */
  private parryCd = 0;
  private iaiParry(from: THREE.Vector3) {
    if (this.parryCd > 0 || !this.hero.alive) return;
    this.parryCd = 0.3;
    const h = this.hero; h.iaiBonus = true; h.inv = Math.max(h.inv, 0.35);
    let atk: Foe | null = null, bd = 2.8;
    for (const f of this.foes) { if (f.st === 'dead' || f.kind === 'dummy') continue; const d = f.pos.distanceTo(from); if (d < bd) { bd = d; atk = f; } }
    if (atk) {
      trailSeg(h.a.chest(), atk.a.chest(), 0xfff2c8, 0.2, { life: 0.25, bright: 3, spark: 0.6 });
      this.hitFoe(atk, TUNE.iaiReflect, h.pos.clone(), { knock: 2.0, heavy: true, kind: 'parry' });
      if (this.duelGen && !this.duelGen.done && this.duelGen.f === atk) {
        this.duelGen.parries++;
        if (this.duelGen.parries >= 2) after(0.22, () => { void this.finishDuelGeneral(); });
      }
    }
    for (const a of this.arrows) if (!a.dead && !a.friendly && a.p.distanceTo(h.pos.clone().setY(1.25)) < 1.8) a.deflect(a.v.clone().multiplyScalar(-1));
    this.generalEvent?.deflectBolts(h.pos, h.a.yaw, 2.8, true);
    this.generalEvent?.onHeroParry(atk);
    if (h.weaponId === 'hanshan' && h.weaponLv >= 2) h.gainQi(0.5);
    if (h.weaponId === 'blunt') {
      h.freeFlash = true;
      if (h.weaponLv >= 1) {
        for (const f of this.foes) if (f.st !== 'dead' && !isBoss(f) && f.pos.distanceTo(h.pos) < 4.2) interruptFoe(f, 1.0);
      }
    }
    if (this.hero?.moves.bl_quake) this.burstOut(h.pos.clone());   // 刀谱 崩劲震岳 (bl_quake)
    if (hasBoon(this.perks, 'focusQi')) {
      h.gainQi(0.45 * v(this.perks, 'focusQi') / 100);
      this.addIntent(0.35 * v2(this.perks, 'focusQi') / 100);
    }
    if (hasBoon(this.perks, 'counterEdge')) this.counterEdgeReady = true;
    if (archTier(this.perks, 'gale') >= 3) h.galeBuffT = 3.2;
    hitstop(0.1 * TUNE.hitstop); slowmo(0.18, 0.3); shake(0.35 * TUNE.shake); this.splitScreen(0.72);
    fxRing(h.pos.clone().setY(0.9), 0xfff2c8, 1.6, { life: 0.35 } as never); fxRing(h.pos.clone().setY(0.08), 0xffd890, 2.6, { life: 0.5 } as never); fxSparks(h.a.chest(), 0xfff2c8, 24, 7);
    popPix('识破', h.a.head().add(V3(0, 0.48, 0)), { tier: 'highlight', slash: 'white', color: '#fff8de', accent: '#ffe078', h: 0.98, life: 1.08 });
    cue('parry', 1); cue('cutHeavy', 0.9); this.platform.vibrate('heavy'); this.tut.parried();
    // act-218 / act-219: in Prologue Room 4 (崔府), landing your first 見切 immediately charges 3 bars of 杀意 & triggers the signature 「不见刀」 QTE climax!
    if (this.prologue === 4 && !this.proUltDone && !this.proFalling) {
      this.addIntent(3, true);
      after(0.28, () => { if (this.prologue === 4 && !this.proUltDone && !this.proFalling && !this.ultOn) this.startQte(); }, { real: true });
    } else if (this.intent >= 3) this.startQte();
    else this.addIntent(0.60);
  }
  /** 11-17 (用户选「新学的刀谱派生，前三次能接招时慢放」): the first three times (on this device) each 刀谱 link opens in a fight, time
   *  runs at half speed for a moment while the button turns over to it — so the player sees 「now this can follow」. Not in the yard */
  private hintWas: Record<string, string | null> = {}; private taught: Record<string, number> | null = null;
  private teach(hints: Record<string, string | null>) {
    for (const [btn, k] of Object.entries(hints)) {
      const was = this.hintWas[btn] ?? null; this.hintWas[btn] = k;
      if (!k || k === was || this.phase !== 'fight' || !TEACH.includes(k)) continue;
      if (!this.taught) { try { this.taught = JSON.parse(localStorage.getItem('ub.taught') || '{}') ?? {}; } catch { this.taught = {}; } }
      const t = this.taught!; if ((t[k] ?? 0) >= 3) continue;
      t[k] = (t[k] ?? 0) + 1; try { localStorage.setItem('ub.taught', JSON.stringify(t)); } catch { /* private mode: it teaches again next time */ }
      this.log.push(`teach ${k} ${t[k]}`);   // (11-19: no half-speed any more — the move is shown in full when it is learnt)
    }
  }
  /** 杀意 (fractional 0..3.0 with 1.2s anti-spam ICD); full 3 bars enables QTE 不见刀 */
  intent = 0; private intentVal = 0; private lastIntentAt = -9; private poiseHealAt = -9; private bloodHealAt = -9; private roomDrinkHeal = 0; private shadowEchoAt = -9; private qiVolley = 0;
  private lowBeatT = 0; private lowVigK = 0;
  private fullAuraT = 0; private fullRing: THREE.Mesh | null = null;
  private fullAuraStep(rdt: number, h: Hero) {
    const on = this.intent >= 3 && !this.ultOn && h.alive && (this.phase === 'fight' || this.phase === 'yard');
    if (on) {
      if (!this.fullRing) {
        this.fullRing = new THREE.Mesh(
          new THREE.RingGeometry(0.46, 0.54, 24).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xf4d88c, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }),
        );
        this.fullRing.renderOrder = 3; scene.add(this.fullRing);
      }
      const breathe = 0.5 + 0.5 * Math.sin(clock.rtime * 4.2);
      this.fullRing.visible = true;
      this.fullRing.position.set(h.pos.x, 0.055, h.pos.z);
      this.fullRing.scale.setScalar(0.96 + 0.08 * breathe);
      (this.fullRing.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.14 * breathe;
      this.fullAuraT -= rdt;
      if (this.fullAuraT <= 0) {
        this.fullAuraT = 0.26;
        // Restrained single pale-gold wisp drifting upward along her sword / silhouette (distinct energy state, never noisy)
        const ang = Math.random() * Math.PI * 2;
        const p = h.pos.clone().add(V3(Math.cos(ang) * 0.34, 0.35 + Math.random() * 0.7, Math.sin(ang) * 0.34));
        addBlock(p, { size: 0.055, v: V3(Math.cos(ang) * 0.12, 0.85, Math.sin(ang) * 0.12), col: 0xffe6a4, bright: 1.4, life: 0.55, shrink: 0.45, drag: 2, grav: 0 });
      }
    } else if (this.fullRing) {
      this.fullRing.visible = false;
    }
  }
  private addIntent(amount = 0.5, force = false) {
    if (this.intentVal >= 3) return;
    if (!force && clock.time - this.lastIntentAt < 1.2) return;
    this.lastIntentAt = clock.time;
    const wepMul = this.hero?.weaponId === 'hanshan' && this.hero.weaponLv >= 3 ? 1.2 : 1;
    const prev = this.intent;
    this.intentVal = Math.min(3, this.intentVal + amount * wepMul);
    this.intent = Math.floor(this.intentVal);
    this.hud.intent = this.intent;
    if (this.intent >= 3 && prev < 3) {
      cue('bladeRing', 0.72);
      fxRing(this.hero.pos.clone().setY(0.08), 0xffe098, 1.55, { life: 0.4 } as never);
    }
  }
  /** 绝 · 一刀 QTE (original QTE form, deadlock-proofed): pops out during slowmo QTE when 3 bars are full and player lands dodge/parry/poise-break/clash */
  private qteT = -1; private ultOn = false; private qteW!: THREE.Mesh; private qteWin = false;
  private cancelQte() {
    if (this.qteT >= 0 && FX.slowmo > 0 && FX.slowmoScale <= 0.1) FX.slowmo = 0;
    this.qteT = -1; this.qteWin = false;
    this.hud?.qte(null);
    if (this.qteW) this.qteW.visible = false;
  }
  private startQte() {
    if (this.qteT >= 0 || this.ultOn || this.proFalling || this.duel.on || this.cards.on || this.dialogue.on || this.timeline.on) return;
    if (this.phase !== 'fight' && this.phase !== 'yard') return;
    if (!this.hero?.alive) return;
    this.qteT = 0; this.qteWin = true; slowmo(TUNE.qteTime * 1.3 + 0.25, 0.05); cue('timeSlow', 1);
    cue('bladeRing', 0.85); this.platform.vibrate('light');
  }
  private qteFrame(rdt: number) {
    if (this.qteT < 0) {
      this.hud.qte(null); this.qteW.visible = false;
      this.inp.b.ult.pressed = false;
      return;
    }
    if (this.ultOn || this.proFalling || this.cards.on || this.dialogue.on || this.timeline.on || !this.hero?.alive || (this.phase !== 'fight' && this.phase !== 'yard')) {
      this.cancelQte();
      return;
    }
    this.qteT += rdt;
    const h = this.hero, k = this.qteT / TUNE.qteTime, urgent = k >= 0.72;
    this.qteWin = k <= 1.25;
    this.hud.qteDt = rdt; this.hud.qte(Math.min(1, k), urgent);
    this.qteW.visible = true; this.qteW.position.set(h.pos.x, 0.07, h.pos.z); this.qteW.scale.setScalar((0.9 + 2.6 * Math.max(0, 1 - k)) * (urgent ? 1.06 : 1));
    (this.qteW.material as THREE.MeshBasicMaterial).color.setHex(urgent ? 0xfff8dc : 0xffdc78);
    // Pressing 不见刀 at any time during the QTE ring triggers 不见刀 cleanly
    const pressed = this.inp.b.ult.pressed;
    if (pressed) this.inp.b.ult.pressed = false;
    if (pressed && this.qteWin) { this.qteT = -1; this.hud.qte(null); this.qteW.visible = false; void this.ult(); }
    else if (k > 1.25) { this.cancelQte(); cue('click', 0.5); }
  }
  /** act-214: 4-blade signature Ultimates — each Wen-family blade unleashes its own distinct cinematography, VFX, and combat identity */
  private async ult() {
    if (this.ultOn || this.proFalling || !this.hero?.alive) { FX.slowmo = 0; return; }
    const h = this.hero; this.ultOn = true; this.intent = 0; this.intentVal = 0; this.hud.intent = 0; FX.slowmo = 0; FX.hitstop = 0; FX.hold = 1;
    this.ultCloseStop(); this.ultFree = false; this.ultHudBack();   // (A19: a closing pose still easing out from the one before)
    const G0 = { vig: GRADE.vig, desat: GRADE.desat, exp: GRADE.exposure, cinemaInk: GRADE.cinemaInk, gain: GRADE.gain.clone() };
    const restoreGrade = () => {
      GRADE.vig = G0.vig; GRADE.desat = G0.desat; GRADE.exposure = G0.exp;
      GRADE.cinemaInk = G0.cinemaInk; GRADE.gain.copy(G0.gain); this.ultCamK = 0;
    };
    const aborted = () => this.proFalling || this.hero !== h || !h.alive || this.phase === 'cine' || this.phase === 'talk' || this.phase === 'dead' || this.phase === 'leaving' || this.phase === 'title' || this.phase === 'opening';
    const wdef = weaponDef(h.weaponId);
    const ultScale = 1 + 0.35 * this.region;
    const budgetOf = (f: Foe, mul = 1) => {
      const base = Math.round(TUNE.ultDmg * ultScale * mul);
      if (isBoss(f)) return Math.min(base * 2, Math.max(30, Math.round(f.maxHp * 0.13 * mul)));
      if (f.elite) return Math.min(base * 1.4, Math.max(24, Math.round(f.maxHp * 0.40 * mul)));
      return Math.min(base, Math.max(18, Math.round(f.maxHp * 0.80 * mul)));
    };
    const ultBannerCol = h.weaponId === 'thunder' ? '#ffe078' : h.weaponId === 'frost' ? '#a6f4ff' : h.weaponId === 'blunt' ? '#fff6ec' : '#fff0c8';
    this.banner.show(wdef.ult.name, '', 0.82, ultBannerCol, 'ult', wdef.ult.seal);
    let finishedOk = false;
    try {
      // h.inv > 20 keeps Liu Bai invulnerable WITHOUT triggering the hit-recovery flicker blink!
      h.forceFree(); h.inv = 25; h.a.root.visible = true; h.a.body.visible = true;
      if (h.weaponId === 'thunder') {
        finishedOk = await this.ultThunder(h, G0, restoreGrade, aborted, budgetOf);
      } else if (h.weaponId === 'frost') {
        finishedOk = await this.ultFrost(h, G0, restoreGrade, aborted, budgetOf);
      } else if (h.weaponId === 'blunt') {
        finishedOk = await this.ultBlunt(h, G0, restoreGrade, aborted, budgetOf);
      } else {
        finishedOk = await this.ultHanshan(h, G0, restoreGrade, aborted, budgetOf);
      }
      if (finishedOk && !this.proFalling) h.inv = 0.5;
      if (finishedOk && this.prologue === 4 && !this.proFalling) {
        // Never force-kill the player right after landing their 1st Ult! Let them keep fighting to Cui Xuan's 25% HP climax (or a 2nd Ult).
        const wasUltDone = this.proUltDone;
        this.proUltDone = true;
        if (wasUltDone) {
          after(0.45, () => { if (this.prologue === 4 && !this.proFalling) void this.prologueFall(); }, { real: true });
        }
      }
    } finally {
      this.ultOn = false; this.ultFree = false; this.ultPopSide = 0; this.ultHudBack(); h.a.body.visible = true; h.a.root.visible = true; h.y = 0; h.vy = 0;
      if (!finishedOk) { h.inv = 0.3; restoreGrade(); FX.slowmo = 0; FX.hitstop = 0; this.ultCloseStop(); if (this.ultShotAnim) { this.ultShotAnim.dead = true; this.ultShotAnim = null; } this.ultShotK = 0; this.ultShotPush = 0; this.ultShot = null; }
    }
  }

  // ------------------------------------------------------------------------------------------------ A19 大招收招定格 (12-05)
  // 用户：「大招后的ending pose要更明显更自然，更帅，现在让人注意不到」。The frame every blade's ult closes on:
  //   · the pay-off IS the click / the landing (the closing pose's clock and these waits are one clock — ultClosing);
  //   · then the shot stays on her about 0.7 s (world slowed): a low camera to her front and side, the whole of her at about half
  //     the frame's height, on the side away from the enemies so they burst behind her (ultFrame);
  //   · nothing is read for the first ~0.45 s; after that anything pressed ends it at once and the control is hers (ultHold);
  //   · left alone, the camera goes home while she eases out of the pose by herself (ultTail).
  /** the closing pose's own clock: real seconds, stopped while a hit-stop holds the frame. The pose (ultEnd.ts) reads it from
   *  Action.data.t; until(t) resolves on it — so what happens "at the click" and the frame that shows the click are one instant */
  private ultClosing(h: Hero, blade: UltBlade, xin = 0.09) {
    const act = new Action('ultEnd_' + blade, 99999, 2, { t: 0, xin });
    h.a.play(act);
    const st = { t: 0, dead: false, waits: [] as Array<{ t: number; res: () => void }> };
    const an = anim(99999, () => {
      if (st.dead) { an.dead = true; return; }
      if (FX.hitstop <= 0) st.t += clock.rdt;
      act.data.t = st.t;
      for (let i = st.waits.length - 1; i >= 0; i--) if (st.t >= st.waits[i].t) { const w = st.waits[i]; st.waits.splice(i, 1); w.res(); }
    }, undefined, { real: true });
    const cl = {
      act, get t() { return st.t; },
      until: (t: number) => (st.dead || st.t >= t ? Promise.resolve() : new Promise<void>(res => st.waits.push({ t, res }))),
      stop: () => {
        if (st.dead) return; st.dead = true; an.dead = true;
        if (h.a.act === act) { act.cancel(); h.a.act = null; }
        for (const w of st.waits.splice(0)) w.res();
        if (this.ultClose === cl) this.ultClose = null;
      },
    };
    this.ultClose = cl;
    return cl;
  }
  /** the closing shot. Low, to her front and side, on the side away from the enemies; only from the south half (the world to the
   *  south is not built); a wall, a pillar, a house in the way → the next bearing, then a higher camera; nothing clear → the old
   *  high push-in. rel = where the camera stands off her facing (rad, + = to her left: the side the pose is made for). She is turned
   *  to suit the camera (the returned yaw) unless yawLock holds her facing — then the camera takes the first clear `rels` bearing */
  private ultFrame(h: Hero, o: UltFrameOpts): number {
    const r = this.ultFramePick(h.pos, h.a.yaw, o); this.ultShot = r.shot; return r.yaw;
  }
  /** (the choosing itself, for a place p — also asked by ultSpot for places she is not standing on yet. cost: lower = better) */
  private ultFramePick(p: THREE.Vector3, yaw0: number, o: UltFrameOpts): { shot: { base: THREE.Vector3; look: THREE.Vector3; fov: number; low: boolean } | null; yaw: number; cost: number } {
    const y0 = p.y, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const dist = o.dist ?? 6.4, lookY = o.lookY ?? 1.0, SOUTH = 1.2;
    let cx = 0, cz = 0; for (const f of o.foes) { cx += f.x; cz += f.z; }
    const hasFoes = o.foes.length > 0 && Math.hypot(cx / o.foes.length - p.x, cz / o.foes.length - p.z) > 0.5;
    if (hasFoes) { cx /= o.foes.length; cz /= o.foes.length; }
    const azE = hasFoes ? Math.atan2(cx - p.x, cz - p.z) : 0;
    // the bearings to try, best first
    const cand: Array<[number, number]> = [];
    if (o.yawLock != null) {
      (o.rels ?? [o.rel, -o.rel]).forEach((r, i) => { const az = wrap(o.yawLock! + r); if (Math.abs(az) <= SOUTH + 0.12) cand.push([az, 0.45 * i]); });
    } else {
      // (rel: where the lens stands from her own front; off: where it stands from the line straight away from the enemies —
      //  smaller than rel = they are behind her in DEPTH, not beside her, and her back is still broadly to them)
      const away = azE + Math.PI, off = o.off ?? o.rel;
      const ideal = Math.max(-SOUTH, Math.min(SOUTH, wrap(hasFoes ? away + off : yaw0 + o.rel)));
      // her back stays to them whichever bearing wins: her front (bearing − rel) no more than a radian off the line away from them
      const backOk = (az: number) => !hasFoes || Math.abs(wrap(az - o.rel - away)) <= 1.15;
      for (const d of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.3, -1.3, 1.7, -1.7]) {
        const az = Math.max(-SOUTH, Math.min(SOUTH, ideal + d));
        if (backOk(az) && !cand.some(c => Math.abs(c[0] - az) < 0.08)) cand.push([az, Math.abs(az - ideal) * 0.9]);
      }
      // last before giving up: side-on, along the wall she has her back to (hard against the south wall every bearing from the
      // south looks at her through it; the last two stand a step north of her row — the lens still looks along the wall, never north)
      for (const az of [1.5, -1.5, 1.65, -1.65, 1.8, -1.8]) if (backOk(az)) cand.push([az, Math.abs(az - ideal) * 0.9 + (Math.abs(az) > 1.55 ? 1.4 : 0.5)]);
    }
    const occ = this.stage?.occHeight;
    /** what stands between a point on the ground (tx, tz) and a camera at (bx, by, bz): 0 clear, ~2 the feet hidden, 6 to the
     *  waist, 100 = hidden */
    const sightTo = (bx: number, by: number, bz: number, tx: number, tz: number) => {
      const dx = bx - tx, dz = bz - tz, L = Math.max(0.5, Math.hypot(dx, dz)), ux = dx / L, uz = dz / L;
      const yF = y0 + 0.05, yW = y0 + 1.0, yH = y0 + 1.8;
      const test = (s: number, top: number) => {
        const k = Math.max(0, Math.min(1, s / L));
        // (near the lens a thing is big in the frame: knee-high there already sits on her legs)
        return top > yH + (by - yH) * k - 0.05 ? 100 : top > yW + (by - yW) * k - 0.1 ? 8 : top > yF + (by - yF) * k - 0.12 * k ? 4 : 0;
      };
      let cost = 0;
      // (the height field is coarse: a wall's height bleeds a cell or two into the room. Where the floor plan says the whole
      //  line runs over open floor, what it reads beside a wall is that bleed, not something in the way)
      const g = this.grid, openFloor = !!g && g.at(bx, bz) !== OUT && g.sightOpen(tx, tz, bx, bz);
      const bleed = (x: number, z: number) => openFloor && (g!.at(x + 1.7, z) === OUT || g!.at(x - 1.7, z) === OUT || g!.at(x, z + 1.7) === OUT || g!.at(x, z - 1.7) === OUT);
      if (occ) {
        if (occ(bx, bz) > by - 0.25 && !bleed(bx, bz)) return 100;
        for (let s = 0.55; s < L - 0.15; s += 0.35) {
          const x = tx + ux * s, z = tz + uz * s; if (bleed(x, z)) continue;
          const c = test(s, occ(x, z)); if (c >= 100) return 100; cost = Math.max(cost, c);
        }
      }
      for (const sd of this.solids.list) {
        if (!sd.on) continue;
        const t = (sd.x - tx) * ux + (sd.z - tz) * uz; if (t < 0.3 || t > L + 0.3) continue;
        const d = Math.hypot(sd.x - (tx + ux * t), sd.z - (tz + uz * t));
        if (d > Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0) + 0.3 + 0.9 * Math.max(0, t / L - 0.55)) continue;   // (wider near the lens)
        const c = test(Math.min(t, L), (sd.baseY ?? 0) + Math.min(sd.maxY ?? 2.6, 4)); if (c >= 100) return 100; cost = Math.max(cost, c);
      }
      return cost;
    };
    const sight = (bx: number, by: number, bz: number) => {
      let cost = sightTo(bx, by, bz, p.x, p.z);
      if (cost >= 100) return 100;
      const dx = bx - p.x, dz = bz - p.z, L = Math.max(0.5, Math.hypot(dx, dz)), ux = dx / L, uz = dz / L;
      // an enemy standing right behind her head from here, or between her and the lens, spoils her outline: prefer another bearing
      for (const f of o.foes) {
        const t = (f.x - p.x) * ux + (f.z - p.z) * uz, lat = Math.abs((f.x - p.x) * uz - (f.z - p.z) * ux);
        if (t < -0.3 && t > -6 && lat < 1.15) cost += 2.2 * (1 - lat / 1.15);
        else if (t >= -0.3 && t < L && lat < 0.8) cost += 3;
        if (t > -1.3 && lat < 4.5) cost += Math.min(2.2, (t + 1.3) * 1.1);   // (beside her or nearer than her he is as big as she is: they belong behind)
      }
      // nor a big dark thing (a cart, a stack) in the middle of the frame right behind her
      for (const sd of this.solids.list) {
        if (!sd.on || (sd.maxY ?? 2.6) < 0.8) continue;
        const sz = Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0), t = (sd.x - p.x) * ux + (sd.z - p.z) * uz, lat = Math.abs((sd.x - p.x) * uz - (sd.z - p.z) * ux);
        if (t < 0.4 && t > -7.5 && lat < 1.3 + sz) cost += 3.2 * (1 - lat / (1.3 + sz)) * Math.min(1.6, 0.5 + sz) * (t < -5 ? (7.5 + t) / 2.5 : 1);
      }
      // and the enemies themselves have to be in sight: they are what bursts behind her
      if (hasFoes) { const e = sightTo(bx, by, bz, cx, cz); cost += e >= 100 ? 3.5 : e >= 6 ? 2.2 : e > 0 ? 0.7 : 0; }
      // nothing big right in front of the lens: a cart, a jar stack a couple of metres off fills half the frame even beside her.
      // (how far up the frame a thing `top` high at r metres reaches: its top's angle over the frame's bottom edge)
      let clutter = 0;
      const fill = (r: number, top: number) => Math.max(0, Math.min(1, (Math.atan2(top - by, r) + 0.30) / 0.58) - 0.22);
      if (occ) for (const r of [0.9, 1.7, 2.5, 3.3, 4.1, 4.9]) for (const a of [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42]) {
        if (r > L - 1.0) continue;   // (only what is nearer than she is: behind her it is scenery)
        const c = Math.cos(a), sn = Math.sin(a), vx = -(ux * c - uz * sn), vz = -(ux * sn + uz * c);
        clutter += 0.7 * fill(r, occ(bx + vx * r, bz + vz * r));
      }
      for (const sd of this.solids.list) {
        if (!sd.on) continue;
        const ex = sd.x - bx, ez = sd.z - bz, r = Math.hypot(ex, ez); if (r > L - 0.6 || r < 0.2) continue;
        if ((-ux * ex - uz * ez) / r < 0.87) continue;   // (outside the frame's width)
        clutter += 4 * fill(Math.max(0.4, r - Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0)), (sd.baseY ?? 0) + Math.min(sd.maxY ?? 2.6, 4));
      }
      return cost + Math.min(7, 1.3 * clutter);
    };
    const TIERS: Array<[number, number, number]> = [[1.12, 1, 0], [2.05, 1, 1.1], [3.1, 1.04, 2.4]];   // camera height, distance ×, how much worse
    // Task 6: gentle scenic-direction preference (breaks ties toward burning city / chained ships / snow peaks without overriding occlusion!)
    const scenic = scenicBearingOf(this.locale);
    let best: { az: number; y: number; d: number; cost: number; low: boolean } | null = null;
    for (const [az, c0] of cand) for (const [cy, dm, ct] of TIERS) {
      const scenicBias = scenic.weight * Math.abs(wrap(az - scenic.camAz)) * 0.42;
      const d = dist * dm, c = c0 + ct + scenicBias + sight(p.x + Math.sin(az) * d, y0 + cy, p.z + Math.cos(az) * d);
      if (c < 100 && (!best || c < best.cost)) best = { az, y: cy, d, cost: c, low: cy < 2.5 };
    }
    const sg = o.rel >= 0 ? 1 : -1;
    if (!best) {   // nothing clear: no shot of its own — the fight camera stays, with the ult's own push-in (and its outline through walls)
      return { shot: null, yaw: o.yawLock ?? (hasFoes ? wrap(azE + Math.PI + (o.off ?? o.rel) - o.rel) : yaw0), cost: 100 };
    }
    const az = best.az, rx = Math.cos(az), rz = -Math.sin(az);   // (rx, rz): the frame's right
    // she stands a little off the middle, the room in the frame given to where the enemies are
    const side = hasFoes ? (Math.sign((cx - p.x) * rx + (cz - p.z) * rz) || sg) : sg, lead = (o.lead ?? 0.7) * side;
    return {
      shot: {
        base: V3(p.x + Math.sin(az) * best.d + rx * lead * 0.6, y0 + best.y, p.z + Math.cos(az) * best.d + rz * lead * 0.6),
        look: V3(p.x + rx * lead, y0 + lookY + (best.y - 1.12) * 0.08, p.z + rz * lead), fov: 38, low: best.low,
      },
      yaw: o.yawLock ?? wrap(az - o.rel), cost: best.cost,
    };
  }
  private ultHud = false;
  private ultPopSide = 0;
  private ultShotAnim: { dead: boolean } | null = null;
  private ultCloseStop() { const c = this.ultClose; this.ultClose = null; c?.stop(); }
  /** the HUD the closing shot put away comes back (unless a dialogue / a cutscene has taken the screen meanwhile: theirs to restore) */
  private ultHudBack() {
    if (!this.ultHud) return; this.ultHud = false;
    if (this.phase === 'fight' || this.phase === 'yard' || this.phase === 'doors') this.hud.on = true;
  }
  /** where she comes out of the smoke: open ground on the camera's side (south) of the ones she cut — 2.4–3 m from the nearest,
   *  her back to them, on floor she can stand on (not a pit's edge, not in a prop, the same level), within `reach` of where she
   *  stood. null = no better place than here */
  private ultSpot(h: Hero, foes: Foe[], rel: number, off: number, reach = 3.5): THREE.Vector3 | null {
    const live = foes.filter(f => f.st !== 'dead'); if (!live.length) return null;
    const p0 = h.pos, g = this.grid, q = V3();
    const others = this.foes.filter(f => f.st !== 'dead' && !live.includes(f));
    const open = (x: number, z: number) => {
      if (g) {
        if (!g.lineOpen(p0.x, p0.z, x, z, 0.3)) return false;   // (ground she could have walked to: never over water onto an island, never through a shut gate)
        for (const [ox, oz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (g.at(x + ox, z + oz) !== FLOOR) return false;
        if (Math.abs(g.groundAt(x, z) - p0.y) > 0.12) return false;
      }
      q.set(x, p0.y, z); this.clamp(q, h.r); if (Math.hypot(q.x - x, q.z - z) > 0.06) return false;
      for (const sd of this.solids.list) if (sd.on && Math.hypot(sd.x - x, sd.z - z) < Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0) + 0.8) return false;
      for (const f of others) if (Math.hypot(f.pos.x - x, f.pos.z - z) < 1.8) return false;
      return true;
    };
    let cx = 0, cz = 0; for (const f of live) { cx += f.pos.x; cz += f.pos.z; } cx /= live.length; cz /= live.length;
    const cost = (x: number, z: number) => {
      // (u: from the middle of them out to her; the lens stands `off` round from that line — best where that is due south. From
      //  the lens every one of them has to be a good way BEHIND her (a flank man level with her is as big in the frame as she
      //  is), the nearest 2.4–3 m off, and nothing big standing by her or right behind her in the frame)
      const ux = x - cx, uz = z - cz, lb = Math.atan2(ux, uz) + off, lens = Math.atan2(Math.sin(lb), Math.cos(lb)), lx = Math.sin(lb), lz = Math.cos(lb);
      let near = Infinity, c = 0;
      for (const f of live) {
        const dx = x - f.pos.x, dz = z - f.pos.z; near = Math.min(near, Math.hypot(dx, dz));
        const dep = dx * lx + dz * lz, lat = Math.abs(dx * lz - dz * lx); if (dep < 1.8) c += (1.8 - dep) * 2;
        if (lat < 1.1) c += (1.1 - lat) * 1.4;   // (not straight behind her head from the lens)
      }
      c += near < 2.4 ? 6 + (2.4 - near) * 4 : near < 2.8 ? (2.8 - near) * 1.0 : near > 3.2 ? (near - 3.2) * 1.6 : 0;
      c += Math.abs(lens) > 1.2 ? 4 + Math.abs(lens) : Math.abs(lens) * 1.0;
      for (const sd of this.solids.list) {
        if (!sd.on || (sd.maxY ?? 2.6) < 0.8) continue;
        const sz = Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0); if (sz < 0.5) continue;
        const ex = sd.x - x, ez = sd.z - z, d = Math.hypot(ex, ez) - sz; if (d < 2.6) c += (2.6 - d) * 0.8;
        const dep = -(ex * lx + ez * lz), lat = Math.abs(ex * lz - ez * lx);
        if (dep > -0.5 && dep < 7.5 && lat < 1.5 + sz) c += 3.0 * (1 - lat / (1.5 + sz)) * (dep > 5 ? (7.5 - dep) / 2.5 : 1);
      }
      return c;
    };
    // the best few places by themselves, then each with the shot it would get (a place whose lens would stand in a wall is no place)
    const fo = { foes: live.map(f => f.pos), rel, off };
    const shotCost = (x: number, z: number) => { const r = this.ultFramePick(V3(x, p0.y, z), h.a.yaw, fo); return r.shot ? Math.min(8, r.cost) : 9; };
    const here = cost(p0.x, p0.z) + shotCost(p0.x, p0.z);
    if (here < 1.2) return null;   // (she already stands well)
    const cands: Array<[number, number, number]> = [];
    for (let dz = -reach; dz <= reach + 0.01; dz += 0.5) for (let dx = -reach; dx <= reach + 0.01; dx += 0.5) {
      const d = Math.hypot(dx, dz); if (d > reach || d < 0.4) continue;
      const x = p0.x + dx, z = p0.z + dz, c = cost(x, z) + d * 0.2;
      if (c < here && open(x, z)) cands.push([c, x, z]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    let best: THREE.Vector3 | null = null, bc = here - 0.4;
    for (const [c, x, z] of cands.slice(0, 14)) { const t = c + shotCost(x, z); if (t < bc) { bc = t; best = V3(x, p0.y, z); } }
    return best;
  }
  /** ease the camera into the closing shot */
  private ultShotIn(dur = 0.42) {
    if (!this.ultShot) return;
    this.ultHud = true; this.hud.on = false;   // (like a dialogue: the bars, the buttons, the combo count and the enemies' bars leave the frame)
    if (this.ultShotAnim) this.ultShotAnim.dead = true;
    const k0 = this.ultShotK; this.ultShotPush = 0;
    this.ultShotAnim = anim(dur, k => { this.ultShotK = k0 + (1 - k0) * k; }, undefined, { real: true });
  }
  /** keep floating text out of Liu Bai's column during the close-up closing shot; sideSign (-1/+1) forces text onto the enemies' side */
  private ultPopAvoid(popAt: THREE.Vector3, sideSign = 0, need = 1.5) {
    if (this.ultShotK > 0.3 && this.ultShot && this.hero) {
      const hp = this.hero.pos, b = this.ultShot.base, vx = hp.x - b.x, vz = hp.z - b.z, vl = Math.hypot(vx, vz) || 1, rx = -vz / vl, rz = vx / vl;
      const lat = (popAt.x - hp.x) * rx + (popAt.z - hp.z) * rz;
      if (sideSign !== 0) {
        if (lat * sideSign < need) { const sft = sideSign * need - lat; popAt.x += rx * sft; popAt.z += rz * sft; }
      } else if (Math.abs(lat) < need) {
        const sft = (lat >= 0 ? 1 : -1) * (need - Math.abs(lat)); popAt.x += rx * sft; popAt.z += rz * sft;
      }
    }
    return popAt;
  }
  /** pop a single merged ult damage number for a foe that already fell during silent ticks before the pay-off burst */
  private ultPopMerged(f: Foe, total: number, from: THREE.Vector3) {
    if (!Number.isFinite(total) || total <= 0) return;
    const popAt = this.ultPopAvoid(f.pos.clone().setY(f.pos.y + 1.42));
    const dir = f.pos.clone().sub(from).setY(0);
    popPix(String(Math.round(total)), popAt, { tier: 'crit', color: '#ffffff', dirX: dir.x, h: this.ultShotK > 0.3 ? 0.66 : 1.42 });
  }
  /** the pay-off's mark on HER (the screen-wide flash and split are kept small so they don't cover her): a voxel square of sound
   *  spreading from her feet, a second inside it a beat later, a little dust */
  private ultLanded(h: Hero, col: number, colAlt: number, r = 0.5) {
    const feet = V3(h.pos.x, h.pos.y, h.pos.z), y = h.pos.y + 0.10;
    // (lives are in game time and the pay-off runs in slow motion: kept short, so the ground is clean again by the time she stands)
    this.voxSquareRing(feet, r, col, colAlt, 0.26, y, 0.085, 4.2, 1.30);
    after(0.07, () => this.voxSquareRing(feet, r * 0.66, colAlt, col, 0.2, y, 0.06, 3.2, 1.26), { real: true });
    voxDustPlume(feet, 4, { r: 0.45, spd: 1.5, up: 0.4, size: 0.08, life: 0.2 });
    this.camPunch(0.035);
  }
  /** after the pay-off. The shot holds on her; nothing is read for ULT_END.lock; from then on anything pressed ends the pose at
   *  once (never sticky). Left alone, after ULT_END.hold the camera goes home and she eases out by herself (ultTail).
   *  gradeOut(k): the ult's own grade at k (1 → 0). Resolves true when the control is handed back; false = the ult was aborted */
  private async ultHold(h: Hero, cl: ReturnType<ActShow['ultClosing']>, blade: UltBlade, gradeOut: (k: number) => void, restoreGrade: () => void, aborted: () => boolean, struck: Array<{ st: string; a: unknown }> = [], marks: Array<[number, () => void]> = [], holdMarks: Array<[number, () => void]> = []): Promise<boolean> {
    const c = ULT_END[blade].click, hold = ultEndHold(blade);
    const creepA = anim(ULT_END.stop + hold + 0.3, k => { this.ultShotPush = k; }, undefined, { real: true });
    const hLeft = holdMarks.slice();
    // while the shot holds, the ones she cut stay pale behind her — paper figures; she is the only colour in the frame
    const pale = anim(99999, () => {
      for (let i = hLeft.length - 1; i >= 0; i--) if (cl.t >= hLeft[i][0]) { hLeft[i][1](); hLeft.splice(i, 1); }
      for (const f of struck) {
        const fa = f.a as { flash: number; flashCol: THREE.Color; root?: THREE.Object3D };
        if (fa.root?.parent && fa.flash < 0.6) {
          fa.flash = 0.6;
          if (blade === 'frost') fa.flashCol.setRGB(0.84, 0.96, 1.0);
          else fa.flashCol.setRGB(1, 0.96, 0.88);
        }
      }
    }, undefined, { real: true });
    const creep = { set dead(v: boolean) { creepA.dead = v; pale.dead = v; } };
    await cl.until(c + ULT_END.lock);
    if (aborted()) { creep.dead = true; return false; }
    this.inp.latch(false); this.ultFree = true;   // (a key still held from the ult has to be let go first; the stick is read as it is)
    const acted = () => {
      const m = this.inp.move;
      return Math.hypot(m.x, m.y) > 0.25 || Object.values(this.inp.b).some(b => b.pressed || b.down) || h.st !== 'free' || h.a.act !== cl.act;
    };
    const broke = await new Promise<boolean | null>(res => {
      const a = anim(99999, () => {
        if (aborted()) { a.dead = true; res(null); }
        else if (acted()) { a.dead = true; res(true); }
        else if (cl.t >= c + hold) { a.dead = true; res(false); }
      }, undefined, { real: true });
    });
    creep.dead = true;
    if (broke == null) return false;
    if (broke) { FX.slowmo = 0; cl.stop(); }
    this.ultHudBack();
    if (this.ultShotAnim) this.ultShotAnim.dead = true;
    const k0 = this.ultShotK, c0 = this.ultCamK;
    this.ultShotAnim = anim(broke ? 0.26 : 0.55, k => { const e = 1 - k * k * (3 - 2 * k); this.ultShotK = k0 * e; this.ultCamK = c0 * e; gradeOut(1 - k); },
      () => { restoreGrade(); this.ultShot = null; this.ultShotPush = 0; }, { real: true });
    if (!broke) this.ultTail(h, cl, blade, acted, marks);
    return true;
  }
  /** the release: she eases out of the closing pose by herself (ultEnd.ts: rise → linger → back to the idle); anything she does,
   *  or anything done to her, ends it there */
  private ultTail(h: Hero, cl: ReturnType<ActShow['ultClosing']>, blade: UltBlade, acted: () => boolean, marks: Array<[number, () => void]> = []) {
    const end = ultEndLen(blade), left = marks.slice();
    const a = anim(99999, () => {
      for (let i = left.length - 1; i >= 0; i--) if (cl.t >= left[i][0]) { left[i][1](); left.splice(i, 1); }
      const gone = this.hero !== h || !h.alive || this.ultOn || this.phase === 'leaving' || this.phase === 'cine' || this.phase === 'talk' || this.phase === 'dead' || this.phase === 'title';
      if (gone || acted() || cl.t >= end) { a.dead = true; cl.stop(); }
    }, undefined, { real: true });
  }

  /** 寒山旧刀专属大招「不见刀」: 烟遁残影穿梭群敌，收刀八段齐爆 + 终结大十字斩 */
  private async ultHanshan(
    h: Hero,
    G0: { vig: number; desat: number; exp: number; cinemaInk: number; gain: THREE.Color },
    restoreGrade: () => void,
    aborted: () => boolean,
    budgetOf: (f: Foe, mul?: number) => number,
  ): Promise<boolean> {
    const left = this.foes.filter(f => f.st !== 'dead' && f.pos.distanceTo(h.pos) < 7.5), targets: Foe[] = [];
    let at = h.pos.clone();
    while (left.length && targets.length < 5) { left.sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at)); const f = left.shift()!; targets.push(f); at = f.pos.clone(); }
    const ink = (k: number) => { GRADE.vig = G0.vig + 0.75 * k; GRADE.desat = Math.max(G0.desat, 0.7 * k); GRADE.exposure = G0.exp * (1 - 0.3 * k); };
    for (const f of this.foes) if (f.st !== 'dead' && f.pos.distanceTo(h.pos) < 10) interruptFoe(f, isBoss(f) ? 0.8 : 2.8);
    const feet = h.pos.clone().setY(0), side0 = V3(1, 0, 0);
    trailSeg(feet.clone().addScaledVector(side0, -9).setY(1.1), feet.clone().addScaledVector(side0, 9).setY(1.1), 0xf4f8ff, 0.24, { life: 0.42, bright: 1.55, spark: 0.4 });
    this.flashScreen(0.22, 0xf8f4e8); this.impactScreen(0.75); this.camPunch(0.08); shake(0.25 * TUNE.shake); cue('draw', 1); cue('timeSlow', 1); audio.stillness(2.4);
    anim(0.18, k => ink(k), undefined, { real: true });
    await waitReal(0.12);
    if (aborted()) { restoreGrade(); return false; }
    smokeBurst(feet, 0.9, 14, { yaw: h.a.yaw, life: 0.5 }); h.a.body.visible = false; voxDustPlume(feet, 10, { r: 0.9, spd: 2.8, up: 1.2, size: 0.24, life: 0.52 }); cue('whoosh', 0.9);
    await waitReal(0.12);
    if (aborted()) { restoreGrade(); return false; }
    const passes: Array<[Foe, number]> = []; for (let r = 0; r < 2; r++) targets.forEach((f, i) => passes.push([f, i * 2 + r]));
    passes.forEach(([f, j], n) => {
      after(n * 0.06, () => {
        if (f.st === 'dead' || aborted()) return;
        const base = Math.atan2(f.pos.x - feet.x, f.pos.z - feet.z) + (j % 2 ? 1.1 : -1.1) + (Math.random() - 0.5) * 0.5;
        const dir = V3(Math.sin(base), 0, Math.cos(base)), reach = f.d.r + 1.6;
        const from = f.pos.clone().addScaledVector(dir, -reach).setY(0); this.clamp(from, 0.3);
        const to = f.pos.clone().addScaledVector(dir, reach).setY(0);
        smokeBurst(from, 0.35, 3, { size: 0.2, life: 0.3 });
        trailSeg(from.clone().setY(1.0), to.clone().setY(1.0), j % 2 ? 0xf6e4be : 0xf4f8fc, 0.10, { life: 1.8, bright: 1.48, spark: 0.2 });
        spawnClone(h.a, from, f.pos.clone(), Math.max(0.3, from.distanceTo(f.pos) - (f.d.r + 0.55)), () => {
          cloneCut(f.a.chest(), dir.clone(), j % 2 ? 0xe06a4a : 0xd04a32, 1.0, j % 2 === 0);
          fxSparks(f.a.chest(), 0xf6f0dc, 8, 3.6); f.a.tint(0xffffff, 0.3); blood.spray(f.a.chest(), dir, 12, 1.2);
          cue('flurry', 0.6 + 0.3 * n / passes.length, 1); hitstop(0.015); this.camKick(dir, 0.06 * TUNE.shake / 2);
        });
      }, { real: true });
    });
    await waitReal(0.06 * passes.length + 0.48);
    if (aborted()) { restoreGrade(); return false; }
    // she comes out of the smoke on the open ground this side of them: her in front, the row of them held behind her
    const spot = this.ultSpot(h, targets, -0.75, 0.35);
    if (spot) { h.pos.copy(spot); h.a.root.position.copy(h.pos); }
    smokeBurst(h.pos.clone().setY(0), 0.4, 6, { size: 0.22, life: 0.35, yaw: h.a.yaw }); h.a.body.visible = true; cue('whoosh', 0.4);
    // A19 收招: 现身时刀举在左肩上、正面三七开对着镜头（八刀在这口气里一刀紧似一刀）→ 血振甩到右下，那一下身后十字大斩才炸开 →
    // 慢慢起身、左手压帽檐、侧头听 → 交还操作前刀别回左胯（游戏里本来的藏锋站姿）
    const E = ULT_END.hanshan;
    // (the shot stands at her right front: the flick comes out on the lens's side; they are behind her left shoulder)
    h.a.yaw = this.ultFrame(h, { foes: targets.filter(f => f.st !== 'dead').map(f => f.pos), rel: -0.75, off: 0.35 });
    h.a.root.rotation.y = h.a.yaw;
    const cl = this.ultClosing(h, 'hanshan', 0.001);
    this.ultShotIn(0.36);
    const fwd = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw)), right = V3(-fwd.z, 0, fwd.x);   // (her right: −x in her own frame)
    const budgets = new Map<Foe, number>(targets.map(f => [f, budgetOf(f, 1)]));
    const dealt = new Map<Foe, number>();
    // the eight cuts land while she winds up, each sooner than the last (their damage merges into one number at the burst)
    { let tk = 0.05; const g0 = (E.whip - 0.03 - tk) / (ULT_TICKS - 0.45 * (ULT_TICKS - 1) / 2);
      for (let i = 0; i < ULT_TICKS; i++) {
        tk += g0 * (1 - 0.45 * i / (ULT_TICKS - 1));
        await cl.until(tk);
        if (aborted()) { restoreGrade(); return false; }
        let any = 0;
        for (const f of targets) {
          if (f.st === 'dead') continue; any++;
          const tickDmg = Math.max(1, Math.round((budgets.get(f) ?? TUNE.ultDmg) * ULT_TICK_SHARE));
          const c = f.a.chest(), a = Math.random() * Math.PI, v = V3(Math.cos(a) * 0.85, Math.sin(a) * 0.65, Math.sin(a) * 0.3);
          trailSeg(c.clone().sub(v), c.clone().add(v), i % 2 ? 0xf6deaa : 0xdc764e, 0.068, { life: 0.12, bright: 1.45, spark: 0.15 });
          dealt.set(f, (dealt.get(f) ?? 0) + this.hitFoe(f, tickDmg, h.pos.clone(), { knock: 0.05, heavy: false, kind: 'ultTick', stagger: isBoss(f) ? 0.15 : 0.45, silentPop: true }));
          const fa = f.a as unknown as { flash: number; flashCol: THREE.Color }; fa.flash = 0.26; fa.flashCol.setRGB(1, 0.88, 0.72);
        }
        if (any) { cue('flurry', 0.7 + 0.3 * i / ULT_TICKS, this.fleshHit ? 1 : 0); this.fleshHit = false; hitstop(0.012); this.camKick(V3(Math.random() - 0.5, 0, Math.random() - 0.5), 0.03 * TUNE.shake / 2); }
      }
    }
    await cl.until(E.whip);
    if (aborted()) { restoreGrade(); return false; }
    cue('swish', 0.8, 1.2);
    await cl.until(E.click);
    if (aborted()) { restoreGrade(); return false; }
    // the flick stops — and that is when the great cross opens behind her. Bright crimson voxel drops leave the blade tip in a crisp line
    {
      const bdir = right.clone().multiplyScalar(0.95).addScaledVector(fwd, -0.22).normalize();
      const tip = h.pos.clone().addScaledVector(right, 1.24).addScaledVector(fwd, 0.06).setY(h.pos.y + 0.20);
      for (let i = 0; i < 10; i++) {
        const k = i / 9, sp = 0.95 + i * 0.42;
        addBlock(tip.clone().addScaledVector(bdir, -0.10 + i * 0.14).setY(h.pos.y + 0.22 - k * 0.05), {
          size: 0.048 + (i % 3 === 0 ? 0.016 : 0.006) * (1 - k * 0.28),
          v: bdir.clone().multiplyScalar(sp).setY(0.55 + (1 - k) * 0.25),
          col: i % 2 ? 0xc81414 : 0xe4221c, glow: false, bright: 1.02, life: 1.65, shrink: 0.06, drag: 2.8, grav: 7.5, floor: 0.025,
        });
      }
    }
    const alive = targets.filter(f => f.st !== 'dead'), C = V3();
    for (const f of alive) C.add(f.pos);
    if (alive.length) C.multiplyScalar(1 / alive.length); else C.copy(h.pos).addScaledVector(fwd, -3.2);
    // (the cross is cut short of her: its arms end a step away instead of running through her in the closing shot)
    const R = Math.min(Math.max(1.5, ...alive.map(f => f.pos.distanceTo(C))) + 1.6, Math.max(1.2, Math.hypot(C.x - h.pos.x, C.z - h.pos.z) - 1.8));
    const d1 = V3(1, 0, 0.55).normalize(), d2 = V3(-1, 0, 0.55).normalize();
    for (const d of [d1, d2]) {
      slashArc.line({ a: C.clone().addScaledVector(d, -R), b: C.clone().addScaledVector(d, R), width: 0.88, y: 1.0, palette: 'iai', sweep: 0.016, fade: 0.62 });
      trailSeg(C.clone().addScaledVector(d, -R).setY(1.04), C.clone().addScaledVector(d, R).setY(1.04), 0xf6e6be, 0.14, { life: 0.55, bright: 1.55, spark: 0.25 });
    }
    voxDustPlume(C, 9, { r: Math.min(2.4, R * 0.65), spd: 3.0, up: 1.2, size: 0.15, life: 0.4 });
    for (const f of targets) {
      const prev = dealt.get(f) ?? 0;
      if (f.st !== 'dead') {
        const tot = budgets.get(f) ?? TUNE.ultDmg;
        const fin = Math.max(1, tot - Math.max(1, Math.round(tot * ULT_TICK_SHARE)) * ULT_TICKS);
        blood.spray(f.a.chest(), f.pos.clone().sub(C).setY(0).normalize(), 30, 1.5);
        this.hitFoe(f, fin, C.clone(), { knock: 1.8, heavy: true, kind: 'ult', popAdd: prev });
      } else if (prev > 0) {
        this.ultPopMerged(f, prev, C);
      }
    }
    // (the screen-wide flash and split kept small: the frame is hers. The ink lifts with the cut — the colour comes back on her)
    hitstop(ULT_END.stop); slowmo(ULT_END.stop + ultEndHold('hanshan') - 0.2, 0.28); shake(0.5 * TUNE.shake); this.flashScreen(0.10, 0xfff4dc); this.splitScreen(0.5);
    cue('ultSlash', 1.2); cue('hitIai', 1, 1); cue('boom', 0.6); this.platform.vibrate('heavy');
    this.ultLanded(h, 0xf2e2b8, 0xfffaf0);
    anim(0.32, k => ink(1 - 0.6 * k), undefined, { real: true });
    // (as the blade drops to hang by its own weight, its tip lightly grazes the dirt behind her right heel — tiny scuff & pale dust)
    const holdMarks: Array<[number, () => void]> = [[E.click + E.graze, () => {
      h.a.root.updateMatrixWorld(true);
      const tip = h.a.bones.weapon ? h.a.bones.weapon.localToWorld(V3(0, 0, 1.19)) : h.pos.clone().addScaledVector(right, 0.9).addScaledVector(fwd, -0.8);
      const gy = h.pos.y + 0.025;
      const gDir = right.clone().multiplyScalar(0.55).addScaledVector(fwd, -0.83).normalize();
      for (let i = 0; i < 3; i++) {
        addBlock(V3(tip.x - gDir.x * (0.045 * i), gy, tip.z - gDir.z * (0.045 * i)), {
          size: 0.036, v: V3(0, 0, 0), col: i === 1 ? 0x6c5a44 : 0x826d52, bright: 0.92, life: 1.5, shrink: 0.08, drag: 8, grav: 0, floor: gy,
        });
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        addBlock(V3(tip.x + Math.cos(a) * 0.03, gy + 0.02, tip.z + Math.sin(a) * 0.03), {
          size: 0.030 + (i % 2) * 0.012,
          v: V3(gDir.x * (0.35 + i * 0.06) + Math.cos(a) * 0.25, 0.36 + (i % 3) * 0.14, gDir.z * (0.35 + i * 0.06) + Math.sin(a) * 0.25),
          col: i % 2 ? 0xe4d7ba : 0xcfbe9c, bright: 1.05, life: 0.72 + (i % 3) * 0.12, shrink: 0.25, drag: 3.2, grav: 2.6, floor: gy,
        });
      }
    }]];
    // (the blade at the hip, last: only now the light sound of it going home)
    const marks: Array<[number, () => void]> = [[E.click + ultEndHold('hanshan') + E.tuck - 0.03, () => cue('sheathe', 0.55, 1.1)]];
    return this.ultHold(h, cl, 'hanshan', k => ink(0.4 * k), restoreGrade, aborted, targets, marks, holdMarks);
  }

  /** Pure 3D axis-aligned voxel square shockwave ring (calibrated to normal-attack luminosity baseline). */
  private voxSquareRing(center: THREE.Vector3, radius: number, col: number, colAlt: number, life: number, y = 0.14, size = 0.20, expand = 1.6, bright = 1.32) {
    const perSide = Math.max(4, Math.round(radius * 3.0));
    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < perSide; i++) {
        const u = (i / perSide) * 2 - 1;
        const lx = s === 0 ? u : s === 1 ? 1 : s === 2 ? -u : -1;
        const lz = s === 0 ? -1 : s === 1 ? u : s === 2 ? 1 : -u;
        const p = V3(center.x + lx * radius, y, center.z + lz * radius);
        const dir = V3(lx, 0, lz).normalize();
        addBlock(p, { size, v: dir.multiplyScalar(expand), col: (i + s) % 2 ? colAlt : col, bright, life, shrink: 0.32, drag: 3.5, grav: 0 });
      }
    }
  }

  /** Pure 3D voxel stepped line (crisp pixel cubes snapped to grid, calibrated brightness — zero neon bloom). */
  private voxLine(a: THREE.Vector3, b: THREE.Vector3, col: number, colAlt: number, size: number, life: number, step = 0.26, jitter = 0, bright = 1.38) {
    const d = b.clone().sub(a), len = d.length(), n = Math.max(2, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = a.clone().lerp(b, t);
      if (jitter > 0 && i > 0 && i < n) {
        p.x += Math.round((Math.random() - 0.5) * 2) * jitter;
        p.z += Math.round((Math.random() - 0.5) * 2) * jitter;
      }
      addBlock(p, { size, col: i % 3 === 0 ? colAlt : col, bright, life, shrink: 0.24, drag: 9, grav: 0 });
    }
  }

  /** 惊雷陌刀专属大招「天雷裂岳」: 沉步蓄雷→跃起滞空顿挫→重劈真·裂地（锯齿黑缝+翻涌岩片+厚尘）→变速三道落雷→扛刀震地定格 */
  private async ultThunder(
    h: Hero,
    G0: { vig: number; desat: number; exp: number; cinemaInk: number; gain: THREE.Color },
    restoreGrade: () => void,
    aborted: () => boolean,
    budgetOf: (f: Foe, mul?: number) => number,
  ): Promise<boolean> {
    const live = this.foes.filter(f => f.st !== 'dead' && f.pos.distanceTo(h.pos) < 13.5);
    // A19: the leap carries her to open ground on the lens's side of them — the blade comes down THERE, the fissure runs from her
    // through them, and when she turns her back on it they are behind her in the closing shot
    const T_REL = 0.52, T_OFF = -0.30;
    const p0 = h.pos.clone(), land = this.ultSpot(h, live.slice().sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos)).slice(0, 5), T_REL, T_OFF) ?? h.pos.clone();
    if (live.length) {
      live.sort((a, b) => Math.hypot(a.pos.x - land.x, a.pos.z - land.z) - Math.hypot(b.pos.x - land.x, b.pos.z - land.z));
      const d = live[0].pos.clone().sub(land).setY(0);
      if (d.lengthSq() > 1e-4) h.a.yaw = Math.atan2(d.x, d.z);
    }
    const dir = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw));
    const side = V3(dir.z, 0, -dir.x);
    const storm = (k: number) => {
      GRADE.vig = G0.vig + 0.62 * k;
      GRADE.exposure = G0.exp * (1 - 0.16 * k);
      GRADE.gain.setRGB(G0.gain.r * (1 - 0.05 * k), G0.gain.g * (1 - 0.04 * k), G0.gain.b * (1 + 0.12 * k));
    };
    for (const f of live) interruptFoe(f, isBoss(f) ? 1.1 : 3.0);
    cue('draw', 1); cue('thunder', 0.65); audio.stillness(2.2);
    anim(0.20, k => { storm(k); this.ultCamK = 0.42 * k; }, undefined, { real: true });

    // Phase 1: Heavy crouch gather (0.14s) -> Explosive leap (0.16s) -> Mid-air apex hang (0.12s) -> Slam dive (0.08s)
    voxCrater(h.pos, 1.3, { rays: 4, seamCol: 0xdfa840, seamBright: 1.24, spikes: 4, dust: 8, rubble: 5, life: 1.4 });
    h.a.play(new Action('k5', 0.78, 0.46));
    anim(0.36, k => {
      // Slow-rise apex hang, then fast heavy plunge!
      const hY = k < 0.46 ? Math.sin((k / 0.46) * Math.PI * 0.5) * 1.92
        : k < 0.76 ? 1.92 - ((k - 0.46) / 0.30) * 0.10
        : 1.82 * (1 - ((k - 0.76) / 0.24) ** 2);
      h.y = Math.max(0, hY);
      const m = Math.min(1, k / 0.8), e = m * m * (3 - 2 * m);
      h.pos.set(p0.x + (land.x - p0.x) * e, h.pos.y, p0.z + (land.z - p0.z) * e);
      h.a.root.position.set(h.pos.x, h.pos.y + h.y, h.pos.z);
    }, () => { h.y = 0; h.pos.set(land.x, h.pos.y, land.z); h.a.root.position.copy(h.pos); }, { real: true });
    for (let i = 0; i < 10; i++) {
      addBlock(h.pos.clone().setY(0.6 + i * 0.22), {
        size: 0.18, v: V3((Math.random() - 0.5) * 2.4, 2.6, (Math.random() - 0.5) * 2.4),
        col: i % 2 ? 0xffe698 : 0xb080e8, glow: true, bright: 1.38, life: 0.42, shrink: 0.26, drag: 1.8, grav: 1.5,
      });
    }
    await waitReal(0.24);
    if (aborted()) { restoreGrade(); return false; }
    // Apex lightning glint on the overhead Mo-Dao spine
    addBlock(h.pos.clone().setY(h.y + 1.9), { size: 0.34, col: 0xfff4c4, glow: true, bright: 1.52, life: 0.16, shrink: 0.14 });
    cue('bladeRing', 0.85, 0.88);
    await waitReal(0.13);
    if (aborted()) { restoreGrade(); return false; }

    // Phase 2: Heavy earth-shattering slam! Real stepped obsidian fissure + upturned rock slabs + rolling dust cloud!
    const origin = h.pos.clone().setY(0), len = 9.8;
    const end = origin.clone().addScaledVector(dir, len);
    slashArc.line({ a: origin, b: end, width: 1.60, y: 0.38, palette: 'thunder_heavy', sweep: 0.024, fade: 0.92 });
    voxCrater(origin.clone().addScaledVector(dir, 1.1), 2.35, { rays: 7, seamCol: 0xe2aa3c, seamBright: 1.30, spikes: 8, dust: 16, rubble: 14, life: 2.3 });
    voxDustPlume(origin.clone().addScaledVector(dir, 1.2), 14, { r: 1.2, spd: 3.6, up: 1.5, size: 0.28, life: 0.72, dir });
    cue('boom', 1.15); cue('wallBreak', 0.95); this.flashScreen(0.16, 0xfff0c8); this.impactScreen(0.65); this.camPunch(0.11); shake(0.75 * TUNE.shake);
    const steps = 16, stepLen = len / steps;
    for (let i = 1; i <= steps; i++) {
      const fp = origin.clone().addScaledVector(dir, i * stepLen);
      after(i * 0.016, () => {
        voxCrackStep(fp, dir, h.a.yaw, stepLen, i, {
          seamCol: i % 3 === 0 ? 0xb884ec : 0xe4ad3e,
          seamBright: 1.32,
          width: 0.44 + Math.sin((i / steps) * Math.PI) * 0.22,
          life: 2.4,
          spikes: true,
          branch: true,
          dust: 1.05,
        });
      }, { real: true });
    }
    const ab = end.clone().sub(origin).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
    const corridorFoes = this.foes.filter(f => {
      if (f.st === 'dead') return false;
      const t = Math.max(0, Math.min(1, f.pos.clone().sub(origin).setY(0).dot(ab) / L2));
      const q = origin.clone().addScaledVector(ab, t);
      return Math.hypot(f.pos.x - q.x, f.pos.z - q.z) <= 2.95 + f.d.r;
    });
    const budgets = new Map<Foe, number>(corridorFoes.map(f => [f, budgetOf(f, 1.15)]));
    const dealt = new Map<Foe, number>();
    for (const f of corridorFoes) {
      const dmg0 = Math.max(1, Math.round((budgets.get(f) ?? TUNE.ultDmg) * 0.22));
      dealt.set(f, (dealt.get(f) ?? 0) + this.hitFoe(f, dmg0, origin.clone(), { knock: 0.6, heavy: true, kind: 'ultTick', poiseMul: 3.2, stagger: isBoss(f) ? 0.5 : 1.4, silentPop: true }));
    }

    // A19 收招 (the closing clock starts with the blade in the ground): she leans back against it — it tears out with the first
    // bolt — is dragged low round her as she turns her back on the fissure, the second bolt — and comes down across both her
    // shoulders as the last and greatest falls behind her: the knees take it. Then she straightens and turns an ear to them
    const E = ULT_END.thunder, cl = this.ultClosing(h, 'thunder', 0.06);
    const struck = [...budgets.keys()];
    const aim = struck.filter(f => f.st !== 'dead').map(f => f.pos);
    const yaw0 = h.a.yaw, yawEnd = this.ultFrame(h, { foes: aim.length ? aim : [origin.clone().addScaledVector(dir, 4.5)], rel: T_REL, off: T_OFF, lookY: 1.08 });
    let dYaw = Math.atan2(Math.sin(yawEnd - yaw0), Math.cos(yawEnd - yaw0));
    const turn = anim(99999, () => {
      if (aborted() || cl.act !== h.a.act) { turn.dead = true; return; }
      const k = Math.max(0, Math.min(1, (cl.t - E.tear) / (E.heave - E.tear))), e = k * k * (3 - 2 * k);
      h.a.yaw = yaw0 + dYaw * e; h.a.root.rotation.y = h.a.yaw;
      if (cl.t >= E.heave) turn.dead = true;
    }, undefined, { real: true });
    after(0.12, () => { if (!aborted()) this.ultShotIn(0.6); }, { real: true });
    // 3 rhythmic escalating stair-stepped voxel lightning strikes: on the tear, on the drag, and the last with the blade on her shoulders
    const boltDists = [2.4, 4.6, 6.2];
    const boltAt = [E.tear, E.drag, E.click];
    const popped = new Set<Foe>();
    for (let bi = 0; bi < boltDists.length; bi++) {
      await cl.until(boltAt[bi]);
      if (aborted()) { restoreGrade(); return false; }
      const isLast = bi === boltDists.length - 1;
      const bp = origin.clone().addScaledVector(dir, boltDists[bi]).addScaledVector(side, bi === 1 ? -0.35 : 0.3);
      voxLightningBolt(bp, { height: isLast ? 10.6 : 9.0, coreCol: 0xfff4c0, rimCol: isLast ? 0xebaa32 : 0xd8a03c, life: isLast ? 0.68 : 0.54, radius: isLast ? 3.2 : 2.1 });
      if (isLast) voxShockDustRing(bp, 1.4, 3.8, 3);
      cue('thunder', isLast ? 1.25 : 1.05); cue('boom', isLast ? 0.9 : 0.7);
      this.flashScreen(isLast ? 0.12 : 0.08, 0xfff2cc); this.camPunch(isLast ? 0.06 : 0.04); shake((isLast ? 0.6 : 0.45) * TUNE.shake);
      if (bi === 0) {   // the blade leaves the ground: stone and dust come up with it
        voxDustPlume(origin.clone().addScaledVector(dir, 0.5), 7, { r: 0.5, spd: 2.4, up: 1.6, size: 0.14, life: 0.4, dir: dir.clone().negate() });
        cue('wallBreak', 0.5, 1.3);
      }
      const rad = isLast ? 4.2 : 3.3;
      for (const f of this.foes.slice()) {
        if (f.st === 'dead') continue;
        if (Math.hypot(f.pos.x - bp.x, f.pos.z - bp.z) <= rad + f.d.r) {
          const tot = budgets.get(f) ?? budgetOf(f, 1.15);
          const prev = dealt.get(f) ?? 0;
          if (isLast) {
            const dmg = Math.max(1, Math.round(tot * 0.54));
            this.hitFoe(f, dmg, bp.clone(), { knock: 2.2, heavy: true, kind: 'ult', poiseMul: 3.6, popAdd: prev });
            popped.add(f);
          } else {
            const dmg = Math.max(1, Math.round(tot * 0.22));
            dealt.set(f, prev + this.hitFoe(f, dmg, bp.clone(), { knock: 1.4, heavy: true, kind: 'rel', poiseMul: 3.2, silentPop: true }));
          }
          if ((f.st as string) !== 'dead' && !isBoss(f)) f.airV = Math.max(f.airV ?? 0, isLast ? 5.2 : 2.6);
          if (!struck.includes(f)) struck.push(f);
        }
      }
      if (isLast) {
        for (const [f, prev] of dealt) if (!popped.has(f) && prev > 0) this.ultPopMerged(f, prev, bp);
      }
    }
    turn.dead = true; h.a.yaw = yaw0 + dYaw; h.a.root.rotation.y = h.a.yaw;
    // the blade is on her shoulders: the weight of it, a last crawl of sparks along the angled gold spine
    hitstop(ULT_END.stop); slowmo(ULT_END.stop + ULT_END.hold - 0.2, 0.3); this.splitScreen(0.5); this.platform.vibrate('heavy');
    cue('bladeRing', 0.7, 0.82); cue('land', 0.8, 0.8);
    this.ultLanded(h, 0xe4ad3e, 0xfff0c0, 0.55);
    const sparkBlade = (yOff: number, n = 6) => {
      const fwdH = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw)), lf = V3(fwdH.z, 0, -fwdH.x);
      const bdir = lf.clone().multiplyScalar(0.95).addScaledVector(fwdH, -0.15).setY(0.24).normalize();
      const sh = h.pos.clone().addScaledVector(fwdH, -0.22).setY(h.pos.y + yOff);
      for (let k = 0; k < n; k++) {
        const along = -0.18 + k * 0.22;
        addBlock(sh.clone().addScaledVector(bdir, along).add(V3(0, (k % 2 ? 0.05 : -0.03), 0)), {
          size: k % 2 ? 0.068 : 0.088, v: V3((Math.random() - 0.5) * 0.45, 0.18 + Math.random() * 0.35, (Math.random() - 0.5) * 0.45),
          col: k % 2 ? 0xfff098 : 0xc890ff, glow: true, bright: 1.55, life: 0.42, shrink: 0.18, drag: 2.2, grav: 0.2,
        });
      }
    };
    sparkBlade(1.30, 7);
    const holdMarks: Array<[number, () => void]> = [
      [E.click + 0.18, () => sparkBlade(1.36, 6)],
      [E.click + 0.42, () => sparkBlade(1.42, 6)],
      [E.click + 0.68, () => sparkBlade(1.44, 5)],
    ];
    const marks: Array<[number, () => void]> = [[E.click + ULT_END.hold + E.tuck - 0.04, () => cue('sheathe', 0.55, 0.92)]];
    anim(0.32, k => storm(1 - 0.55 * k), undefined, { real: true });
    return this.ultHold(h, cl, 'thunder', k => storm(0.45 * k), restoreGrade, aborted, struck, marks, holdMarks);
  }

  /** 霜鳞短刃专属大招「千霜影杀」: 急旋钉针→寒丝拉满屏息→三段提速残影穿梭→低身反手转刀剑指一弹触发全屏实心冰块齐爆 */
  private async ultFrost(
    h: Hero,
    G0: { vig: number; desat: number; exp: number; cinemaInk: number; gain: THREE.Color },
    restoreGrade: () => void,
    aborted: () => boolean,
    budgetOf: (f: Foe, mul?: number) => number,
  ): Promise<boolean> {
    const targets = this.foes
      .filter(f => f.st !== 'dead' && f.pos.distanceTo(h.pos) < 13.5)
      .sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))
      .slice(0, 8);
    const frostGrade = (k: number) => {
      GRADE.vig = G0.vig + 0.50 * k;
      GRADE.desat = Math.max(G0.desat, 0.24 * k);
      GRADE.exposure = G0.exp * (1 - 0.10 * k);
      GRADE.gain.setRGB(G0.gain.r * (1 - 0.18 * k), G0.gain.g * (1 + 0.04 * k), G0.gain.b * (1 + 0.22 * k));
    };
    const center = h.pos.clone().setY(0);
    const frostDust = [0xd8f0f8, 0xa8d4e6, 0x74a4be, 0xeef8fc];
    anim(0.20, k => { frostGrade(k); this.ultCamK = 0.36 * k; }, undefined, { real: true });
    cue('freeze', 0.9); cue('needleZing', 1.0); audio.stillness(2.2);

    // Phase 1: Crisp spin + frost dust burst + 12 restrained voxel ice-needles pinning the ring
    h.a.play(new Action('k3', 0.54, 0.3));
    slashArc.ringArc(center, 3.8, 0.92, 'frost_heavy', 0.65, 24);
    voxDustPlume(center, 12, { r: 1.4, spd: 3.2, up: 0.9, size: 0.22, life: 0.62, cols: frostDust });
    this.voxSquareRing(center, 2.2, 0x7cdcf0, 0xe8faff, 0.85, 0.16, 0.18, 2.0, 1.32);
    const ringAnchors: THREE.Vector3[] = [];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + h.a.yaw;
      const dx = Math.sin(ang), dz = Math.cos(ang);
      const mid = center.clone().add(V3(dx * 4.4, 1.0, dz * 4.4));
      const tip = center.clone().add(V3(dx * 6.8, 1.0, dz * 6.8));
      this.voxLine(mid, tip, 0x76d6ec, 0xeefcff, 0.16, 1.35, 0.18, 0, 1.34);
      addBlock(tip, { size: 0.24, col: 0xeefcff, glow: true, bright: 1.42, life: 1.35, shrink: 0.18, drag: 9, grav: 0 });
      if (i % 2 === 0) ringAnchors.push(tip);
    }
    for (const f of targets) {
      interruptFoe(f, isBoss(f) ? 1.2 : 3.4);
      f.a.tint(0x88e4f6, 0.78);
      f.dartMarkT = Math.max(f.dartMarkT ?? 0, 4.0);
      this.voxSquareRing(f.pos, 1.15, 0x76dcf0, 0xeefcff, 1.25, 0.14, 0.16, 0.15, 1.30);
      this.voxLine(center.clone().setY(1.05), f.a.chest(), 0x78dcf0, 0xeefcff, 0.10, 1.35, 0.16, 0, 1.30);
    }
    this.flashScreen(0.11, 0xd4f4ff); shake(0.20 * TUNE.shake);
    await waitReal(0.22);
    if (aborted()) { restoreGrade(); return false; }

    // Phase 2: Taut pixel frost-silk geometric web snaps tight — brief tense breath before the flurry!
    const nodes: THREE.Vector3[] = targets.length >= 3
      ? targets.map(f => f.a.chest())
      : [...targets.map(f => f.a.chest()), ...ringAnchors.slice(0, Math.max(4, 6 - targets.length))];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i], b = nodes[(i + 1) % nodes.length];
      this.voxLine(a, b, 0xe4faff, 0x72d4ec, 0.10, 1.35, 0.16, 0, 1.30);
      if (nodes.length >= 4) {
        const opp = nodes[(i + 2) % nodes.length];
        this.voxLine(a, opp, 0x62cce6, 0xe4faff, 0.09, 1.25, 0.18, 0, 1.26);
      }
    }
    cue('bladeRing', 0.9, 1.52);
    await waitReal(0.24);
    if (aborted()) { restoreGrade(); return false; }

    // Phase 3: 3 accelerating shadow-clone blitz waves (0.17s -> 0.12s -> 0.09s); tick numbers merge into the finger-snap burst
    const budgets = new Map<Foe, number>(targets.map(f => [f, budgetOf(f, 0.96)]));
    const dealt = new Map<Foe, number>();
    const waveGaps = [0.17, 0.12, 0.09];
    for (let wave = 0; wave < 3; wave++) {
      for (let i = 0; i < targets.length; i++) {
        const f = targets[i];
        if (f.st === 'dead') continue;
        const pFrom = (i === 0 ? center : targets[i - 1].pos).clone().setY(0);
        const dir = f.pos.clone().sub(pFrom).setY(0).normalize();
        spawnClone(h.a, pFrom.clone().lerp(f.pos, 0.35), f.pos.clone(), Math.max(0.3, pFrom.distanceTo(f.pos) * 0.5), () => {
          cloneCut(f.a.chest(), dir, 0x90e8f8, 1.05, (i + wave) % 2 === 0);
        });
        const tickDmg = Math.max(1, Math.round((budgets.get(f) ?? TUNE.ultDmg) * 0.16));
        dealt.set(f, (dealt.get(f) ?? 0) + this.hitFoe(f, tickDmg, pFrom, { knock: 0.08, heavy: false, kind: 'ultTick', stagger: isBoss(f) ? 0.25 : 0.85, silentPop: true }));
      }
      cue('flurry', 0.80 + wave * 0.16, 1);
      this.camKick(V3(wave % 2 === 0 ? 1 : -1, 0, 0), 0.04 * TUNE.shake);
      await waitReal(waveGaps[wave]);
      if (aborted()) { restoreGrade(); return false; }
    }

    // Phase 4 (A19 收招): low half-kneel with camera on her front-left (F_REL=+0.58) so the raised left sword-finger sits on the
    // camera side forming a crisp triangle gap with brim & shoulder, while the reverse-gripped short blade sits horizontally across
    // her front pointing out left → at E.click the fingers flick and all ice shatters → she STAYS half-kneeling, hand lowers to
    // rest on raised front knee, short blade spins behind her waist, head turns to listen while ice flakes drift down.
    const F_REL = 0.62, F_OFF = -0.34, E = ULT_END.frost;
    const spot = this.ultSpot(h, targets, F_REL, F_OFF);
    if (spot) { h.pos.copy(spot); h.a.root.position.copy(h.pos); }
    voxDustPlume(h.pos.clone().setY(0), 7, { r: 0.55, spd: 2.0, up: 0.9, size: 0.14, life: 0.36, cols: frostDust });
    h.a.yaw = this.ultFrame(h, { foes: targets.filter(f => f.st !== 'dead').map(f => f.pos), rel: F_REL, off: F_OFF, dist: 5.9, lookY: 0.78 });
    h.a.root.rotation.y = h.a.yaw;
    const cl = this.ultClosing(h, 'frost', 0.04);
    this.ultShotIn(0.32);
    await cl.until(E.land);
    if (aborted()) { restoreGrade(); return false; }
    cue('land', 0.55, 1.35);
    voxDustPlume(h.pos.clone().setY(0), 5, { r: 0.45, spd: 1.8, up: 0.5, size: 0.10, life: 0.28, cols: frostDust });
    await cl.until(E.poise);
    if (aborted()) { restoreGrade(); return false; }
    cue('bladeRing', 0.65, 1.55);
    await cl.until(E.click);
    if (aborted()) { restoreGrade(); return false; }
    // The camera-side sword-finger snaps! Crisp cyan-white pixel glint at her fingertips + simultaneous shatter behind her
    {
      const fwdH = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw)), lfH = V3(fwdH.z, 0, -fwdH.x);
      const snapP = h.pos.clone().addScaledVector(lfH, 0.56).addScaledVector(fwdH, 0.22).setY(h.pos.y + 0.96);
      addBlock(snapP, { size: 0.095, col: 0xeefcff, glow: true, bright: 1.54, life: 0.18, shrink: 0.12 });
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + 0.4;
        addBlock(snapP.clone(), { size: 0.048, v: lfH.clone().multiplyScalar(Math.cos(ang) * 2.2).setY(Math.sin(ang) * 1.6 + 0.4), col: k % 2 ? 0x76dcf0 : 0xeefcff, glow: true, bright: 1.44, life: 0.24, shrink: 0.16, drag: 3.5, grav: 0 });
      }
    }
    cue('iceShatter', 1.2); cue('ultSlash', 0.95);
    this.flashScreen(0.11, 0xdcf8ff); this.splitScreen(0.50); this.camPunch(0.06); shake(0.48 * TUNE.shake);
    for (const f of targets) {
      const prev = dealt.get(f) ?? 0;
      if (f.st === 'dead') {
        if (prev > 0) this.ultPopMerged(f, prev, center);
        continue;
      }
      const cp = f.a.chest();
      // Solid faceted voxel ice chunks (glow: false) + a few crisp frost-core glints (cold cyan-white, zero whiteout!)
      for (let k = 0; k < 14; k++) {
        const isGlint = k % 5 === 0;
        addBlock(cp.clone(), {
          size: k % 3 === 0 ? 0.20 : 0.13,
          v: V3((Math.random() - 0.5) * 6.0, 2.0 + Math.random() * 3.6, (Math.random() - 0.5) * 6.0),
          col: isGlint ? 0xf2feff : k % 2 === 0 ? 0xa6eeff : 0x62cae8,
          glow: isGlint, bright: isGlint ? 1.38 : 1.12,
          life: 0.78, shrink: 0.28, drag: 1.6, grav: 9.5, floor: 0, spin: 12,
        });
      }
      voxCrater(f.pos, 1.55, { rays: 5, seamCol: 0x76d6ec, seamBright: 1.24, spikes: 4, dust: 7, rubble: 5, life: 1.5, dustCols: frostDust });
      if (this.ultShotK <= 0.3) popPix('霜爆', f.a.head().add(V3(0, 0.62, 0)), { tier: 'highlight', slash: 'frost', color: '#e4fcff', accent: '#6cb8d4', life: 1.05 });
      const tot = budgets.get(f) ?? TUNE.ultDmg;
      const fin = Math.max(1, Math.round(tot * 0.52));
      this.hitFoe(f, fin, center.clone(), { knock: 1.4, heavy: true, kind: 'ult', stagger: isBoss(f) ? 0.8 : 2.0, popAdd: prev });
      if ((f.st as string) !== 'dead') { interruptFoe(f, isBoss(f) ? 0.9 : 1.8); f.a.tint(0x74e8ff, 0.8); }
    }
    hitstop(ULT_END.stop); slowmo(ULT_END.stop + ULT_END.hold - 0.2, 0.26); this.platform.vibrate('heavy');
    this.ultLanded(h, 0x76dcf0, 0xeefcff, 0.48);
    // Gentle falling cold cyan-white voxel ice flakes continuing through the entire half-kneel hold
    const spawnIceFlakes = (n: number, yLo = 1.5) => {
      for (let i = 0; i < n; i++) {
        addBlock(h.pos.clone().add(V3((Math.random() - 0.5) * 3.0, yLo + Math.random() * 1.2, (Math.random() - 0.5) * 2.6)), {
          size: i % 3 === 0 ? 0.08 : 0.055, v: V3((Math.random() - 0.5) * 0.45, -0.70 - Math.random() * 0.35, (Math.random() - 0.5) * 0.45),
          col: i % 3 === 0 ? 0xeefcff : i % 3 === 1 ? 0x9ce8fa : 0x62c4e2, glow: false, life: 0.92, shrink: 0.30, drag: 1.1, grav: 0.5, spin: 6,
        });
      }
    };
    spawnIceFlakes(10, 1.4);
    const holdMarks: Array<[number, () => void]> = [
      [E.click + 0.22, () => { cue('whoosh', 0.40, 1.55); spawnIceFlakes(8, 1.6); }],
      [E.click + 0.54, () => spawnIceFlakes(8, 1.6)],
      [E.click + 0.82, () => spawnIceFlakes(6, 1.5)],
    ];
    const marks: Array<[number, () => void]> = [[E.click + ULT_END.hold + E.tuck - 0.04, () => cue('sheathe', 0.55, 1.15)]];
    anim(0.32, k => frostGrade(1 - 0.48 * k), undefined, { real: true });
    return this.ultHold(h, cl, 'frost', k => frostGrade(0.52 * k), restoreGrade, aborted, targets, marks, holdMarks);
  }

  /** 无锋断刃专属大招「听声 · 一念斩」: 黑白水墨凝滞听声 → 穿身极速一字闪 → 长长死寂低弓横刃定格 → 身后齐爆朱血 → 不回头缓收藏锋、抬头吐气 */
  private async ultBlunt(
    h: Hero,
    G0: { vig: number; desat: number; exp: number; cinemaInk: number; gain: THREE.Color },
    restoreGrade: () => void,
    aborted: () => boolean,
    budgetOf: (f: Foe, mul?: number) => number,
  ): Promise<boolean> {
    const targets = this.foes
      .filter(f => f.st !== 'dead' && f.pos.distanceTo(h.pos) < 13.5)
      .sort((a, b) => (isBoss(b) ? 2 : b.elite ? 1 : 0) - (isBoss(a) ? 2 : a.elite ? 1 : 0) || a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))
      .slice(0, 4);
    if (targets.length) {
      const d = targets[0].pos.clone().sub(h.pos).setY(0);
      if (d.lengthSq() > 1e-4) h.a.yaw = Math.atan2(d.x, d.z);
    }
    const kurosawaGrade = (k: number) => {
      GRADE.cinemaInk = Math.max(G0.cinemaInk, k);
      GRADE.vig = G0.vig + 0.44 * k;
      GRADE.exposure = G0.exp * (1 + 0.06 * k);
    };
    for (const f of this.foes) if (f.st !== 'dead' && f.pos.distanceTo(h.pos) < 14) interruptFoe(f, isBoss(f) ? 1.5 : 3.5);

    // Phase 1: Stark Kurosawa monochrome stillness — hero settles into listening stance while crimson-gold sound reticles lock on!
    audio.stillness(3.2); cue('timeSlow', 1); cue('breath', 1.0);
    h.a.play(new Action('noto', 0.82, 0.5));
    anim(0.24, k => { kurosawaGrade(k); this.ultCamK = 0.5 * k; }, undefined, { real: true });
    await waitReal(0.24);
    if (aborted()) { restoreGrade(); return false; }

    for (const f of targets) {
      const ch = f.a.chest().add(V3(0, 0.05, 0.38));
      addBlock(ch, { size: 0.18, col: 0xffe078, glow: true, bright: 1.48, life: 1.15, shrink: 0.10, drag: 9, grav: 0 });
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        addBlock(ch.clone().add(V3(dx * 0.24, dy * 0.24, 0)), { size: 0.12, col: 0xd82820, glow: true, bright: 1.44, life: 1.15, shrink: 0.10, drag: 9, grav: 0 });
        addBlock(ch.clone().add(V3(dx * 0.48, dy * 0.48, 0)), { size: 0.10, col: 0xe6b44c, glow: true, bright: 1.38, life: 1.10, shrink: 0.12, drag: 9, grav: 0 });
      }
      this.voxSquareRing(f.pos, 0.95, 0xd82820, 0xe8ba54, 1.10, 0.14, 0.14, 0.15, 1.36);
    }
    cue('bladeRing', 0.75, 1.38);
    await waitReal(0.32);
    if (aborted()) { restoreGrade(); return false; }

    // Phase 2: Instant Kurosawa pass-through flash! True side-profile camera (B_REL=-1.42) on her right side puts her at the
    // right 1/3 facing right, while her near-side sword arm + thick blunt slab + unbroken crimson cut line form ONE continuous
    // horizontal bar stretching straight across the frozen enemies to the left edge of the frame.
    const B_REL = -1.42, B_OFF = -1.05, E = ULT_END.blunt;
    const originPos = h.pos.clone();
    const fwd = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw));
    this.spawnDodgeGhost(originPos, h.a.yaw);
    const spot = this.ultSpot(h, targets, B_REL, B_OFF, 3.5);
    if (spot) {
      h.pos.copy(spot); h.a.root.position.copy(spot);
    } else if (targets.length) {
      const dest = targets[0].pos.clone().addScaledVector(fwd, 2.5).setY(0);
      this.clamp(dest, h.r); h.pos.copy(dest); h.a.root.position.copy(dest);
    } else {
      const dest = originPos.clone().addScaledVector(fwd, 4.2).setY(0);
      this.clamp(dest, h.r); h.pos.copy(dest); h.a.root.position.copy(dest);
    }
    voxDustPlume(originPos, 8, { r: 0.5, spd: 2.6, up: 0.9, size: 0.22, life: 0.55, dir: fwd });
    cue('ultSlash', 1.25); cue('swishHeavy', 1.0); shake(0.26 * TUNE.shake);
    h.a.yaw = this.ultFrame(h, { foes: targets.filter(f => f.st !== 'dead').map(f => f.pos), rel: B_REL, off: B_OFF, dist: 6.5, lookY: 0.98, lead: 1.35 });
    h.a.root.rotation.y = h.a.yaw;
    // Unbroken blazing horizontal crimson voxel blade-path line starting RIGHT at her extended blunt blade tip across the whole frame!
    const fwdH = V3(Math.sin(h.a.yaw), 0, Math.cos(h.a.yaw)), rtH = V3(-fwdH.z, 0, fwdH.x);
    const backH = fwdH.clone().negate();
    const cutY = h.pos.y + 0.91;
    const tipStart = h.pos.clone().addScaledVector(rtH, 0.26).addScaledVector(backH, 1.48).setY(cutY);
    const lineYaw = Math.atan2(backH.x, backH.z);
    const cutBars: Blk[] = [];
    const segN = 10, segLen = 14.0 / segN;
    for (let i = 0; i < segN; i++) {
      const mid = tipStart.clone().addScaledVector(backH, (i + 0.5) * segLen);
      cutBars.push(addBlock(mid, { size: [0.060, 0.082, segLen + 0.04], rot: lineYaw, col: 0xd41c14, glow: true, bright: 1.14, grow: 0.04, hold: true }));
      cutBars.push(addBlock(mid, { size: [0.030, 0.032, segLen + 0.04], rot: lineYaw, col: 0xf43c2c, glow: true, bright: 1.30, grow: 0.04, hold: true }));
    }
    const clearCutBars = () => { for (const b of cutBars.splice(0)) releaseBlock(b, 0.24); };
    const cl = this.ultClosing(h, 'blunt', 0.02);
    this.ultShotIn(0.26);
    // Long dead stillness (0.96 s) frozen in the side-profile horizontal bow-stance before the delayed crimson eruption!
    await cl.until(E.click);
    if (aborted()) { clearCutBars(); restoreGrade(); return false; }

    // Phase 3: Delayed crimson eruption behind her while she is STILL frozen in the horizontal bow-stance!
    // Force all damage numbers & at most 2 「斩」 red seals strictly onto the enemies' side (never over Liu Bai!).
    let enemySide = -1;
    if (this.ultShot) {
      const b0 = this.ultShot.base, vx = h.pos.x - b0.x, vz = h.pos.z - b0.z, vl = Math.hypot(vx, vz) || 1, rx = -vz / vl, rz = vx / vl;
      const dot = backH.x * rx + backH.z * rz;
      enemySide = dot >= 0 ? 1 : -1;
    }
    this.ultPopSide = enemySide;
    cue('hitIai', 1.15, 1); cue('gore', 0.85); cue('boom', 0.65);
    let sealsLeft = 2;
    for (const f of targets) {
      if (f.st === 'dead') continue;
      const tot = budgetOf(f, 1.28);
      blood.spray(f.a.chest(), backH, 42, 1.85);
      blood.spray(f.a.chest(), fwdH, 24, 1.35);
      // Solid opaque vermilion blood cubes popping starkly against monochrome ink (zero neon bloom!)
      for (let b = 0; b < 14; b++) {
        addBlock(f.a.chest(), {
          size: b % 3 === 0 ? 0.18 : 0.12,
          v: V3((Math.random() - 0.5) * 6.5, 1.4 + Math.random() * 2.6, (Math.random() - 0.5) * 4.5),
          col: b % 4 === 0 ? 0xe03224 : 0xa81414, glow: false, life: 0.82, shrink: 0.22, drag: 1.5, grav: 9.5, floor: 0, spin: 10,
        });
      }
      voxDustPlume(f.pos, 7, { r: 0.65, spd: 2.2, up: 1.1, size: 0.22, life: 0.55 });
      this.hitFoe(f, tot, h.pos.clone(), { knock: 2.0, heavy: true, kind: 'ult', poiseMul: 2.8 });
      if (sealsLeft > 0) {
        sealsLeft--;
        const sealAt = this.ultPopAvoid(f.a.chest().add(V3(0, 0.30 + (1 - sealsLeft) * 0.32, 0)), enemySide, 2.5);
        popPix('斩', sealAt, { tier: 'highlight', seal: true, color: '#fff6e8', accent: '#ba221a', h: this.ultShotK > 0.3 ? 0.52 : 1.24, life: 1.25 });
      }
    }
    this.ultPopSide = 0;
    hitstop(0.18); slowmo(0.18 + E.hold - 0.2, 0.26); shake(0.65 * TUNE.shake); this.camPunch(0.08);
    this.flashScreen(0.12, 0xffded0); this.splitScreen(0.55); this.platform.vibrate('heavy');
    this.ultLanded(h, 0xd8241c, 0xfff2d2, 0.54);
    const holdMarks: Array<[number, () => void]> = [
      // Release the horizontal crimson blade-path line as she begins drawing the blade back along it
      [E.click + 0.20, clearCutBars],
      // Soft click as the heavy broken blade settles into the left-hip 藏锋 stance
      [E.click + E.poster - 0.08, () => {
        cue('sheathe', 0.72, 0.92);
        const lfH = V3(fwdH.z, 0, -fwdH.x);
        addBlock(h.pos.clone().addScaledVector(lfH, 0.24).addScaledVector(fwdH, 0.12).setY(h.pos.y + 0.86), { size: 0.085, col: 0xffe4a8, glow: true, bright: 1.44, life: 0.20, shrink: 0.16 });
      }],
      // Side profile, head slightly bowed: she exhales a crisp pale white voxel breath curling forward into the monochrome air
      [E.click + E.poster - 0.02, () => {
        cue('breath', 0.95);
        const puff = (delayOff: number) => {
          const mouth = h.pos.clone().addScaledVector(fwdH, 0.24).setY(h.pos.y + 1.32);
          for (let k = 0; k < 6; k++) {
            const dirB = fwdH.clone().multiplyScalar(0.92).add(V3(0, -0.06 + k * 0.05, 0)).normalize();
            addBlock(mouth.clone().addScaledVector(dirB, 0.06 + k * 0.095).add(V3(0, (k % 2 ? 0.02 : -0.015), 0)), {
              size: 0.056 + (k % 2 ? 0.022 : 0.010),
              v: dirB.multiplyScalar(0.42 + k * 0.08).setY(0.14 + k * 0.05),
              col: k % 2 ? 0xffffff : 0xdce6f0, glow: true, bright: 1.18, life: 0.85, delay: delayOff, shrink: 0.28, drag: 2.0, grav: -0.22,
            });
          }
        };
        puff(0);
        puff(0.14);
      }],
    ];
    anim(0.36, k => kurosawaGrade(1 - 0.15 * k), undefined, { real: true });
    const ok = await this.ultHold(h, cl, 'blunt', k => kurosawaGrade(0.85 * k), restoreGrade, aborted, targets, [], holdMarks);
    clearCutBars();
    return ok;
  }
  /** a batted arrow strikes a foe */
  private arrowHit(f: Foe, a: Arrow) {
    const from = a.p.clone().addScaledVector(a.v.clone().normalize(), -1);
    const boosted = a.dmg >= 99;
    this.hitFoe(f, Math.round(TUNE.deflectDmg * (boosted ? 2.2 : 1)), from, { knock: boosted ? 1.8 : 1.2, heavy: true, kind: 'arrow', poiseMul: boosted ? 2.2 : 1 });
    fxSparks(a.p.clone(), 0xffe4a0, boosted ? 18 : 12, 5.5); this.feel('arrow', true, 1, a.v.clone(), a.p);
  }
  /** the plunge lands: everything round the hero is hit and thrown outward; highDrop (天降劈山 from elevated terrace/double-jump) unleashes wider shock & 2× poise shatter! */
  private slam(o: { at: THREE.Vector3; r: number; dmg: number; yaw: number; highDrop?: boolean }) {
    let n = 0;
    for (const f of this.foes.slice()) {
      if (f.st === 'dead' || Math.abs(f.pos.y - o.at.y) > 0.95 || Math.hypot(f.pos.x - o.at.x, f.pos.z - o.at.z) > o.r + f.d.r) continue;
      this.hitFoe(f, o.dmg, o.at, { knock: o.highDrop ? 1.85 : 1.3, heavy: true, kind: 'plunge', poiseMul: o.highDrop ? 2.0 : 1.25 });
      n++;
    }
    if (this.props) this.applyProps(this.props.hitCircle(o.at.x, o.at.z, o.r, { src: 'hero', heavy: true, slide: true, dir: [Math.sin(o.yaw), Math.cos(o.yaw)] }, this.targets()));   // act-19
    this.blocks.scar(o.at.x, o.at.z, 'slam', { r: Math.min(1.6, o.r * 0.62) });   // (12-05 重招留痕)
    const slammedPlates = this.pieces?.hitSlam(o.at.x, o.at.z, o.r, o.at.y) ?? 0;
    if (slammedPlates > 0) this.tut?.notifyPlungePlate?.();
    const widSlam = this.hero?.weaponId ?? 'hanshan';
    const isHeavyBlade = widSlam === 'thunder' || widSlam === 'blunt';
    if (widSlam === 'frost') {
      // Light ninja short-blade: crisp frost dust + tiny ice chips, zero exaggerated ground canyon!
      const frostCols = [0xd4eef8, 0xa8d4e6, 0x7c9eb4, 0xeef8fc];
      voxDustPlume(o.at, o.highDrop ? 12 : 8, { r: o.highDrop ? 0.95 : 0.65, spd: o.highDrop ? 2.8 : 2.1, up: 0.85, size: 0.18, life: 0.50, cols: frostCols });
      voxRubbleBurst(o.at, o.highDrop ? 6 : 4, { r: 0.45, spd: 2.6, up: 3.2, size: 0.09, life: 0.52, cols: [0xa6e0f4, 0xd8f4fc, 0x567a90] });
      if (o.highDrop) {
        voxCrater(o.at, 1.15, { rays: 3, seamCol: 0x78d8ee, seamBright: 1.22, spikes: 0, dust: 5, rubble: 3, life: 1.25, dustCols: frostCols });
      }
    } else if (!isHeavyBlade) {
      // Medium blade (寒山旧刀): clean dust kick + tiny shallow floor scuff on normal plunge; proper crater only on high-drop!
      if (o.highDrop) {
        voxCrater(o.at, o.r * 0.85, { rays: 5, seamCol: 0xdca84a, seamBright: 1.22, spikes: 3, dust: 12, rubble: 9, life: 1.65 });
        voxShockDustRing(o.at, 0.9, o.r * 0.95, 2);
      } else {
        voxCrater(o.at, 1.0, { rays: 3, seamCol: null, spikes: 0, dust: 8, rubble: 5, life: 1.2 });
      }
    } else {
      // Heavy blades (惊雷陌刀 / 无锋断刃): authoritative ground-cracking craters with upturned stone slabs!
      voxCrater(o.at, o.highDrop ? o.r * 1.05 : o.r * 0.82, {
        rays: o.highDrop ? 7 : 5,
        seamCol: o.highDrop ? (widSlam === 'blunt' ? 0xd05832 : 0xdca84a) : null,
        seamBright: 1.24,
        spikes: o.highDrop ? 7 : 4,
        dust: o.highDrop ? 15 : 10,
        rubble: o.highDrop ? 13 : 8,
        life: o.highDrop ? 2.0 : 1.55,
      });
      if (o.highDrop) voxShockDustRing(o.at, 1.0, o.r * 1.05, 2);
    }
    this.leaves?.blast(o.at.x, o.at.z, o.r + 0.8, o.highDrop ? 8 : 5);
    if (n) this.feel('plunge', true, n); else { shake((o.highDrop ? 0.32 : 0.2) * TUNE.shake); this.camPunch(o.highDrop ? 0.04 : 0.02); cue('land', 1); }
    if (this.hero?.moves.hs_rift) this.riftOut(o.at.clone(), o.yaw, 8.5, Math.round(TUNE.atkDmg * 1.9), 'iai');
    else if (this.hero?.moves.bl_cleave) this.riftOut(o.at.clone(), o.yaw, 8.0, Math.round(TUNE.atkDmg * 2.0), 'blunt_flash');
    return n;
  }
  /** 11-18 打出界 (用户问后定「场景形态」带「打出界」: 打进水里 / 沟里直接死，哈迪斯那样): a foe whose middle is over a pit (it got there
   *  knocked back or thrown — walking, the edge holds it) goes down: it tips over and drops, into the water with a splash and a ring of
   *  spray, down a gully with a cry and a puff of dust far below; it counts as a kill, its coins come up from the edge. The boss never
   *  goes (his clamp holds him at the edge); a dummy neither. */
  private pitFalls(dt: number) {
    const g = this.grid;
    if (g && this.phase !== 'cine' && this.phase !== 'talk') for (const f of this.foes) {
      if (f.st === 'dead' || isBoss(f) || f.kind === 'dummy' || f.pos.y > 0.25 || this.falling.some(x => x.f === f)) continue;
      const kind = g.pitAt(f.pos.x, f.pos.z); if (!kind) continue;
      // in: the warning goes, it stops being a fighter, its cry; the kill is counted now (the room clears on the last one)
      dropTeles(f); f.attacking = false; f.lunge = null; f.airV = undefined; f.st = 'dead';
      const v = f.vel.clone().setY(0); if (v.lengthSq() < 0.5) v.setLength(1.2);
      this.falling.push({ f, t: 0, vy: (kind === 'water' || kind === 'poison') ? -1.2 : 0.6, kind, v });
      cue('foeDeath', 1, voiceOf(f)); this.log.push(`pit ${kind} ${f.kind}`);
      cue((kind === 'water' || kind === 'poison') ? 'splash' : kind === 'molten' ? 'fire' : 'dropFar', 1);
      this.killFoe(f, f.pos.clone().sub(v));
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const q = this.falling[i], f = q.f; q.t += dt;
      // the fall: it carries on over the pit a little, tips forward and drops — faster and faster
      q.v.multiplyScalar(Math.exp(-dt * 3)); f.pos.addScaledVector(q.v, dt); q.vy -= 22 * dt; f.pos.y += q.vy * dt;
      const tip = Math.min(1.5, q.t * 4.2); f.a.body.rotation.x = tip;
      f.a.place(f.pos.clone(), f.yaw);
      const floorY = q.kind === 'molten' ? COPPER_Y : (q.kind === 'water' || q.kind === 'poison') ? -0.56 : -1.4;
      if (q.kind === 'molten' && f.pos.y < floorY + 0.1 && !f.a.root.userData.splashed) {
        f.a.root.userData.splashed = true;
        const at = V3(f.pos.x, floorY, f.pos.z);
        fxEmbers(at, 0xff7422, 18, { up: 1.8 }); fxFlare(at, 0xffaa44, 1.8, 0.35);
      }
      if (q.kind === 'poison' && f.pos.y < floorY + 0.1 && !f.a.root.userData.splashed) {
        f.a.root.userData.splashed = true; const at = V3(f.pos.x, floorY + 0.05, f.pos.z);
        fxRing(at.clone().setY(floorY + 0.03), 0x4ef284, 1.5, { life: 0.55 } as never);
        fxSmoke(at.clone().setY(floorY + 0.35), 0x36d668, 12, { r: 0.7, spd: 1.4, up: 1.4, s: 0.45, life: 0.85, alpha: 0.7 });
        shake(0.12 * TUNE.shake);
      }
      if (q.kind === 'water' && f.pos.y < floorY + 0.1 && !f.a.root.userData.splashed) {
        f.a.root.userData.splashed = true; const at = V3(f.pos.x, floorY + 0.05, f.pos.z);
        fxRing(at.clone().setY(floorY + 0.03), 0xd8e8f0, 1.4, { life: 0.5 } as never); fxSparks(at.clone().setY(floorY + 0.25), 0xe8f4ff, 26, 5, { grav: 14, life: 0.6 } as never); fxSmoke(at.clone().setY(floorY + 0.4), 0xd8e4ea, 5, { r: 0.6, spd: 1.4, up: 1.2, s: 0.35, life: 0.6, alpha: 0.5 });
        shake(0.12 * TUNE.shake);
      }
      if (q.kind === 'ditch' && f.pos.y < floorY + 0.4 && !f.a.root.userData.splashed) {
        f.a.root.userData.splashed = true; fxSmoke(V3(f.pos.x, -1.1, f.pos.z), 0x8a7a62, 7, { r: 0.6, spd: 1.2, up: 1.0, s: 0.4, life: 0.8, alpha: 0.6 }); shake(0.08 * TUNE.shake);
      }
      if (f.pos.y < floorY - ((q.kind === 'water' || q.kind === 'poison') ? 1.8 : 0.6) || q.t > 2.2) { f.a.dispose(); this.falling.splice(i, 1); }
    }
  }
  /** act-137: true when killing the room's boss triggers a canonical first-time story confrontation (CH_AFTER / NORTH_AFTER), so the boss drops
   *  to one knee on the battlefield instead of immediately sinking underground before the dialogue. */
  private isFirstStoryBossKill(): boolean {
    const ai = this.region;
    if (this.route === 'north') {
      const isLastNorth = ai === regionsFor('north').length - 1;
      return !this.poolBossRoom && !this.prologue && this.plan?.type === 'boss' && isBossRoom(ai, this.room, 'north')
        && !!NORTH_AFTER[ai]?.length && (isLastNorth || !profile().seen[`north_after_${ai + 1}`]);
    }
    return !this.poolBossRoom && !this.prologue && this.plan?.type === 'boss' && isBossRoom(ai, this.room)
      && !!CH_AFTER[ai]?.length && (ai === BOSS_AFTER.length - 1 || !profile().seen[BOSS_AFTER[ai]]);
  }
  private killFoe(f: Foe, from: THREE.Vector3) {
    if (this.flats.has(f)) { f.a.body.rotation.x = 0; f.a.body.position.y = 0; this.flats.delete(f); }   // (11-18 踏顶: up off his face before he falls)
    // (a foe gone down a pit is already out of sight: no body to topple, no pool of blood)
    const fell = this.falling.some(x => x.f === f);
    const boss = isBoss(f), elite = !!f.elite;
    const bossClear = boss && this.phase === 'fight' && !this.prologue && !this.foes.some(x => x !== f && x.st !== 'dead' && isBoss(x));
    const holdKneel = bossClear && !fell && this.isFirstStoryBossKill();
    if (f.elite) this.eliteKills++; if (boss) this.bossKilled = true;
    if (__DEBUG_UI__ && boss) { const b = this.fightLog.bosses.find(x => x.uid === f.uid); if (b && !b.t1) b.t1 = clock.time; }
    // 11-18: the kill holds the blow a little longer (feel()); the cry and the gush now, the body on the ground a moment later
    if (!fell) { this.killBeat = true; this.bigKill = this.bigKill || boss || elite; after(0.32, () => cue('bodyFall', holdKneel ? 0.65 : 0.7)); }
    // act-23 / act-137: first-time story boss kneels wounded on the battlefield (death cry saved for the CH_AFTER execution slash!)
    if (f.kind !== 'dummy' && !fell) {
      const bx = f.pos.x, bz = f.pos.z, sz = boss ? 2.0 : elite ? 1.4 : 1.05;
      after(0.45, () => blood.pool(bx, bz, sz));
      cue('hitKill', boss ? 1.25 : 1);
      if (!holdKneel) cue('foeDeath', 1, voiceOf(f));
    }
    if (!fell) this.leaves?.blast(f.pos.x, f.pos.z, 1.3, 2.5);
    this.kills++;
    unfade(f);   // (11-18: a hidden 死士 / a 水鬼 under the water is seen as it dies)
    // (11-18 / act-137: first-kill canonical story boss drops to one knee & stays on-field until executed during CH_AFTER!)
    if (holdKneel) {
      f.pos.y = 0; f.airV = undefined; f.vel.set(0, 0, 0);
      f.yaw = Math.atan2(this.hero.pos.x - f.pos.x, this.hero.pos.z - f.pos.z); f.a.yaw = f.yaw;
      f.a.home.copy(f.pos); f.a.root.position.copy(f.pos); f.a.dead = false; f.a.setRunning(false);
      this.kneelingBoss = { f, t: 0, executed: false, region: this.region };
      const away = f.pos.clone().sub(from).setY(0.2);
      if (away.lengthSq() < 1e-4) away.set(0, 0.2, -1);
      blood.spray(f.a.chest(), away.normalize(), 18, 1.05);
      if (f.kind === 'ly_boss') bossDefiantPose(f.a, 0.01); else bossKneelDefeatPose(f.a, 0.01);
    } else if (fell) { /* gone down a pit: out of sight already */ }
    else if (f.pos.y > 0.05) { this.drops.push({ f, from: from.clone(), boss, vy: Math.min(0, f.airV ?? 0) }); f.airV = undefined; }
    else void playDeath(f.a, { from, ratio: f.lastDmg / f.maxHp + (boss ? 0.5 : 0), boss }).then(() => { f.a.dispose(); });
    // copper coins: a few square-holed coins bounce out and fly to the hero (worth the foe's gold; elites ×3, the boss more); one gone
    // down a pit throws its coins up from the edge it went over
    const coinAt = fell && this.grid ? (([x, z]) => V3(x, 0, z))(this.grid.nearestFloor(f.pos.x, f.pos.z)) : f.pos.clone();
    if (this.room >= 0 && f.kind !== 'dummy') { const total = boss ? 35 : f.d.gold * (elite ? 2 : 1), n = Math.min(8, total); this.coinsFx.drop(coinAt, n, Math.max(1, Math.round(total / n))); }
    if (this.genBlessings.has('luxun') && f.kind !== 'dummy' && !fell) {
      // 陆逊加护「连营火势」：击杀敌人触发范围体素火爆
      const ep = f.pos.clone().setY(0.7);
      fxEmbers(ep, 14, 4.5); fxFlare(ep, 0xff842c, 1.6, 0.35); cue('boom', 0.55);
      for (const o of this.foes.slice()) if (o !== f && o.st !== 'dead' && o.pos.distanceTo(f.pos) < 3.0) {
        this.hitFoe(o, Math.round(TUNE.atkDmg * 1.15), f.pos, { knock: 1.0, heavy: false, kind: 'school' });
      }
    }
    this.drinkHeal(f.a.chest());
    if (bossClear) {
      this.bossDefeated = true;
      this.wavePending = 0;
      this.waveGen++;
      this.routMinions(f.pos);
      if (f.kind === 'hj_boss' && this.templeSetpiece) this.templeSetpiece.startDescent();
    }
    const left = this.foes.filter(x => x.st !== 'dead').length;
    if (this.generalEvent) { this.generalEvent.onFoeKilled(f); return; }
    if (boss) { slowmo(1.1, 0.25); shake(0.6 * TUNE.shake); this.splitScreen(0.85); cue('win', 0.9); }
    const waveEmpty = !left && this.wavePending <= 0 && !this.bossDrops.length && !this.bossIntroActive;
    if ((waveEmpty || bossClear) && this.phase === 'fight') {
      const lastWave = bossClear || this.wave >= (this.plan?.waves.length ?? 1) - 1;
      const bossRoomNeedKill = !this.prologue && this.plan?.type === 'boss' && isBossRoom(this.region, this.room, this.route) && !this.bossDefeated;
      if (lastWave && bossRoomNeedKill) {
        // Hard invariant: a boss room can NEVER clear before its boss has actually spawned and fallen!
        const bossWaveIdx = (this.plan?.waves ?? []).findIndex(w => w.some(k => !!EDEFS[kindOr(k).kind].boss));
        if (bossWaveIdx >= 0 && !this.foes.some(x => isBoss(x))) {
          this.wave = bossWaveIdx;
          after(0.4, () => { if (this.phase === 'fight' && !this.bossDefeated) this.spawnWave(); });
        }
        return;
      }
      if (!boss) slowmo(lastWave ? 0.7 : 0.35, 0.3);
      if (lastWave) after(1.0, () => this.roomClear());
      else if (this.stageOf.length && this.stageOf[this.wave + 1] !== this.stageOf[this.wave]) {
        // 11-18 定死的屋子: this piece of the floor is clear — its doors on to the next open; the next wave comes when she walks in there
        const from = this.stageZ[this.stageOf[this.wave]], to = this.stageZ[this.stageOf[this.wave + 1]]; this.wave++;
        after(0.6, () => { if (this.phase !== 'fight' || !this.pieces) return; for (const q of this.pieces.pieces) if (q.kind === 'door' && q.sides.includes(from) && q.sides.includes(to)) this.pieces.openPiece(q); this.waitZone = to; });
      } else {
        this.wave++;
        const nextWave = this.plan?.waves[this.wave] ?? [];
        const isNextBoss = nextWave.some(k => !!EDEFS[kindOr(k).kind].boss);
        const gen = this.waveGen;
        after(isNextBoss ? 0.55 : 0.9, () => {
          if (this.phase !== 'fight' || gen !== this.waveGen) return;
          if (!isNextBoss) this.banner.show(msg`第 ${this.wave + 1} 波`, '', 0.9);
          this.spawnWave();
        });
      }
    }
  }
  /** act-131: when a room's boss falls, all surviving minions immediately rout & flee so combat ends cleanly into story/clear */
  private routMinions(bossPos: THREE.Vector3) {
    this.cancelQte();
    for (const a of this.arrows) a.kill(); this.arrows.length = 0;
    this.clearBossDrops();
    // Cancel any minions still climbing over walls
    for (let i = this.entering.length - 1; i >= 0; i--) {
      const e = this.entering[i];
      if (!isBoss(e.f)) {
        dropTeles(e.f); e.f.st = 'dead'; e.f.hp = 0; e.f.a.dispose();
        this.entering.splice(i, 1);
      }
    }
    let barked = 0;
    for (const m of this.foes) {
      if (m.st === 'dead' || m.kind === 'dummy' || isBoss(m)) continue;
      if (this.flats.has(m)) { m.a.body.rotation.x = 0; m.a.body.position.y = 0; this.flats.delete(m); }
      dropTeles(m); unfade(m);
      m.st = 'dead'; m.hp = 0; m.attacking = false; m.lunge = null; m.vel.set(0, 0, 0);
      if (m.role === 'totem') {
        fxSmoke(m.pos.clone().setY(0.35), 0x9ab8c0, 10, { r: 0.6, spd: 1.5, up: 0.8, s: 0.42, life: 0.55 });
        m.a.dispose();
        continue;
      }
      const dir = m.pos.clone().sub(this.hero?.pos ?? bossPos).setY(0);
      if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, -1);
      dir.normalize();
      const fleeYaw = Math.atan2(dir.x, dir.z);
      m.yaw = fleeYaw; m.a.yaw = fleeYaw;
      m.a.setRunning(true, 6.2, fleeYaw);
      fxSmoke(m.pos.clone().setY(0.25), 0x8a7e6e, 6, { r: 0.45, spd: 1.4, up: 0.5, s: 0.32, life: 0.48 });
      if (barked < 2 && !String(m.kind).includes('hound')) {
        const line = ROUT_BARKS[barked % ROUT_BARKS.length];
        this.barks?.say(() => m.a.head(), line);
        barked++;
      }
      this.fleeing.push({ a: m.a, pos: m.pos.clone(), dir, t: 0, dur: 0.78 });
    }
  }
  private fleeStep(dt: number) {
    for (let i = this.fleeing.length - 1; i >= 0; i--) {
      const q = this.fleeing[i];
      q.t += dt;
      q.pos.addScaledVector(q.dir, 6.2 * dt);
      const yaw = Math.atan2(q.dir.x, q.dir.z);
      q.a.place(q.pos, yaw); q.a.yaw = yaw;
      q.a.setRunning(true, 6.2, yaw);
      q.a.update(dt);
      const s = Math.max(0.05, 1 - Math.max(0, (q.t - q.dur * 0.55) / (q.dur * 0.45)));
      q.a.root.scale.setScalar(s);
      if (q.t >= q.dur) {
        fxSmoke(q.pos.clone().setY(0.35), 0x8a7e6e, 8, { r: 0.5, spd: 1.5, up: 0.6, s: 0.36, life: 0.5 });
        q.a.dispose();
        this.fleeing.splice(i, 1);
      }
    }
  }
  private hurtHero(dmg: number, from: THREE.Vector3, attacker?: Foe) { // wp/boons: melee source is explicit
    // 11-18 QTE: held in a 拼刀 / a 连环 beat, nothing else reaches her (the duel lands its own blows on her through here once it lets go)
    if (this.duel.shields) return;
    // 11-18 拼刀: an elite's / a boss's heavy blow falling on her 破势 window — blades lock instead of the parry
    if (this.hero.parrying && attacker && this.duel.offerClash(attacker)) return;
    // the yard: nobody dies there (the flask fills back up first); 11-18: nor under __dh.god (captures of a boss fight from start to end)
    if ((this.phase === 'yard' || this.god) && !this.hero.iframe && this.hero.hp - dmg <= 0) { this.hero.hp = this.hero.maxHp; this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp }); }
    // a blow that lands in the dash's invulnerable moment: a perfect dodge
    if (this.hero.parrying) { this.iaiParry(from); return; }
    if (this.hero.dodging) { this.perfectDodge(from); return; }
    if (this.ksShield > 0 && dmg > 0 && this.phase !== 'yard' && this.hero.alive && !this.hero.iframe && this.hero.inv <= 0) {
      // act-125 杜五信物「瓦壶老酒」护酒免伤：震退周围近敌，二三星附带回血
      const p = profile(), st = keepsakeStar(p, 'duwu');
      this.ksShield--; this.hero.inv = Math.max(this.hero.inv, 0.9);
      for (const f of this.foes) if (f.st !== 'dead' && f.kind !== 'dummy' && f.pos.distanceTo(this.hero.pos) < 3.8) {
        const out = f.pos.clone().sub(this.hero.pos).setY(0).normalize();
        f.vel.addScaledVector(out, isBoss(f) ? 2.5 : 8.5); if (!isBoss(f)) interruptFoe(f, 0.8);
      }
      if (st >= 2) this.healHero(st === 3 ? 8 : 5);
      fxRing(this.hero.pos.clone().setY(0.08), 0xffbe78, 2.8, { life: 0.5 } as never);
      popPix('护酒', this.hero.a.head().add(V3(0, 0.45, 0)), { tier: 'highlight', color: '#ffe0a8', accent: '#ff9640', h: 0.84, life: 0.9 });
      cue('parry', 0.85); hitstop(0.06); return;
    }
    // (act-242: 杜五「姜枣热茶」改为本趟常驻攻速/移速/攒气增益，不再浪费做一次性的首击免伤)
    if (this.wardShield > 0 && dmg > 0 && this.phase !== 'yard' && this.hero.alive && !this.hero.iframe && this.hero.inv <= 0) {
      // 护体 (wardQi): 化劲罡气护盾优先吸收伤害
      const absorbed = Math.min(this.wardShield, dmg);
      this.wardShield -= absorbed;
      dmg -= absorbed;
      fxRing(this.hero.pos.clone().setY(0.12), 0x6ae8c4, 2.0, { life: 0.38 } as never);
      popPix(this.wardShield <= 0 ? '护体破' : msg`护盾-${absorbed}`, this.hero.a.head().add(V3(0, 0.44, 0)), { tier: this.wardShield <= 0 ? 'highlight' : 'dot', color: '#a8ffea', accent: '#48c8a4', h: 0.62, life: 0.78 });
      cue('parry', 0.62);
      if (dmg <= 0) { this.hero.inv = Math.max(this.hero.inv, 0.42); hitstop(0.04); return; }
    }
    if (this.fragileShield > 0 && dmg > 0 && this.phase !== 'yard' && this.hero.alive && !this.hero.iframe && this.hero.inv <= 0) {
      // Hades-2 Arachne-style fragile ward (素衣护锋): absorbs damage first; if shield hits 0, the +30% dmg / +10% speed buff shatters!
      const absorbed = Math.min(this.fragileShield, dmg);
      this.fragileShield -= absorbed;
      dmg -= absorbed;
      if (this.fragileShield <= 0) {
        this.hero.speedMul = 1;
        fxChips(this.hero.a.chest(), [0xc8fff0, 0x84e8cc, 0xffffff], 14, { speed: 4.2, up: 2.5, size: 0.08 });
        fxRing(this.hero.pos.clone().setY(0.1), 0x9cf0d8, 2.4, { life: 0.45 } as never);
        popPix('护锋碎', this.hero.a.head().add(V3(0, 0.48, 0)), { tier: 'highlight', color: '#d8fff4', accent: '#58c8a8', h: 0.82, life: 0.9 });
        cue('parry', 0.7);
      } else {
        fxRing(this.hero.pos.clone().setY(0.1), 0xa8f8e0, 1.8, { life: 0.35 } as never);
        popPix(msg`护盾-${absorbed}`, this.hero.a.head().add(V3(0, 0.42, 0)), { tier: 'dot', color: '#a8f8e0', h: 0.52, life: 0.7 });
        cue('parry', 0.55);
      }
      if (dmg <= 0) { this.hero.inv = Math.max(this.hero.inv, 0.45); hitstop(0.045); return; }
    }
    if (this.defy > 0 && this.phase !== 'yard' && this.hero.alive && !this.hero.iframe && this.hero.hp - dmg <= 0) {
      // act-20 / act-152 闭息: leaves 25% HP + blasts surrounding foes back so you never die immediately on wake-up
      this.defy--; dmg = Math.max(0, this.hero.hp - Math.round(this.hero.maxHp * 0.25)); this.hero.inv = Math.max(this.hero.inv, 1.5);
      for (const f of this.foes) if (f.st !== 'dead' && f.kind !== 'dummy' && f.pos.distanceTo(this.hero.pos) < 4.5) {
        const out = f.pos.clone().sub(this.hero.pos).setY(0).normalize();
        f.vel.addScaledVector(out, isBoss(f) ? 3 : 10); if (!isBoss(f)) interruptFoe(f, 0.9);
      }
      slowmo(0.8, 0.25); fxRing(this.hero.pos.clone().setY(0.08), 0xbfe8ff, 3.6, { life: 0.6 } as never); cue('timeSlow', 0.7);
    }
    if (this.prologue && this.hero.hp - dmg <= 0) {
      if (this.prologue === 4) {
        // Never abruptly plot-kill a beginner after 2 hits! Grant a dramatic Second Wind ("稳住") once before allowing defeat climax.
        if (!this.proSecondWind || this.proFightT < 18) {
          this.proSecondWind = true;
          this.hero.hp = Math.max(this.hero.hp, Math.round(this.hero.maxHp * 0.48));
          this.hero.inv = Math.max(this.hero.inv, 1.6);
          this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
          for (const f of this.foes) if (f.st !== 'dead' && f.pos.distanceTo(this.hero.pos) < 4.5) {
            const out = f.pos.clone().sub(this.hero.pos).setY(0).normalize();
            f.vel.addScaledVector(out, 4.5);
          }
          fxRing(this.hero.pos.clone().setY(0.1), 0xffe6a4, 2.8, { life: 0.5 } as never);
          popPix('稳住', this.hero.a.head().add(V3(0, 0.5, 0)), { tier: 'highlight', slash: 'gold', color: '#fff8de', accent: '#ffd258', h: 0.88, life: 1.0 });
          cue('parry', 0.82); hitstop(0.06);
          return;
        }
        dmg = Math.max(0, this.hero.hp - 1);
        void this.prologueFall();
        return;
      }
      dmg = Math.max(0, this.hero.hp - 1);
    }   // act-29 / act-218
    // act-132: Non-lethal trial defeat (e.g., Act 2 Lu Bu 1v1 duel) keeps 15% HP and opens doors without unfair death
    if (this.generalEvent && this.hero.hp - dmg <= 0 && this.generalEvent.onHeroWouldDie()) {
      this.hero.hp = Math.max(15, Math.round(this.hero.maxHp * 0.15));
      this.hero.inv = Math.max(this.hero.inv, 1.5);
      this.hud.flask.hit(0, { hp: this.hero.hp, maxHp: this.hero.maxHp });
      return;
    }
    if (!this.hero.hurt(dmg, from)) return;
    // Hades-2 Short-Window Burst Protection: if cumulative HP lost within 0.6s reaches max(25% maxHp, 15), grant 1.2s i-frames to prevent same-frame melt!
    if (dmg > 0 && this.hero.alive && this.phase !== 'yard') {
      if (clock.rtime - this.burstLastAt > 0.6) this.burstDmg = 0;
      this.burstDmg += dmg;
      this.burstLastAt = clock.rtime;
      const burstCap = Math.max(15, Math.round(this.hero.maxHp * 0.25));
      if (this.burstDmg >= burstCap) {
        this.burstDmg = 0;
        this.hero.inv = Math.max(this.hero.inv, 1.2);
        fxRing(this.hero.pos.clone().setY(0.1), 0x9ef0d8, 2.2, { life: 0.45 } as never);
      }
    }
    if (__DEBUG_UI__ && this.phase !== 'yard') { const t = this.fightLog.taken; t.n++; t.sum += dmg; if (attacker && isBoss(attacker)) t.byBoss++; }
    if (this.genBlessings.has('xiahoudun')) this.ksRevenge = true;
    this.resetCombo();
    // where it came from: a red arc at the feet facing the attacker
    this.hitArcs.show(this.hero.pos, from);
    this.hud.flask.hit(dmg, { hp: this.hero.hp, maxHp: this.hero.maxHp });
    popPix(`-${dmg}`, this.hero.a.head().add(V3(0, 0.3, 0)), { tier: 'dot', color: '#ff5a4a', h: 0.48, life: 0.8 });
    fxSparks(this.hero.a.chest(), 0xff4a3a, 12, 4); this.hero.a.tint(0xff3020, 0.9);
    { const away = this.hero.pos.clone().sub(from).setY(0); if (away.lengthSq() < 1e-4) away.set(0, 0, 1); blood.spray(this.hero.a.chest(), away.normalize(), 7, 0.8); }
    // Hades-2 HP-proportion hit feedback: blows > 15% maxHp trigger heavy screen feedback; smaller scratches stay crisp & restrained
    const heavyHurt = dmg > this.hero.maxHp * 0.15;
    if (heavyHurt) {
      hitstop(0.075 * TUNE.hitstop); shake(0.45 * TUNE.shake); this.splitScreen(0.56); this.flashScreen(0.15, 0xa81616);
      cue('hurt', 1.0); this.platform.vibrate('heavy');
    } else {
      hitstop(0.04 * TUNE.hitstop); shake(0.22 * TUNE.shake); this.splitScreen(0.26);
      cue('hurt', 0.74); this.platform.vibrate('medium');
    }
    if (!this.hero.alive) this.dead();
  }
  // ------------------------------------------------------------ clear → pick → doors → leave
  private async roomClear() {
    if (this.phase !== 'fight') return;
    this.cancelQte();
    // (act-50 用户：「我听线上版获胜和失败的声音还是老版的」: the clear was still the act-19 jingle — the user's win sound now, whole;
    //  it fades as she walks out of the room (or when a new piece of music starts))
    this.phase = 'pick'; this.queueAhead(false); cue('stingWin', 1); audio.duckMusic(0.35, 3.2);
    if (this.pieces) for (const q of this.pieces.pieces) if (q.kind === 'door') this.pieces.openPiece(q);   // (11-18: a drawn room's side yards)
    // (11-18: a bolt / talisman / mark still on its way when the last foe fell would hang mid-flash through the talks and cards that follow)
    for (const a of this.arrows) a.kill(); this.arrows.length = 0;
    this.banner.show('清场', '', 1.0, '#ffe6a0');
    // act-125: combat room cleared → advance equipped keepsake star progress (★ → ★★ → ★★★)
    if (!this.prologue) {
      const p = profile(), leveled = advanceKeepsake(p, 1);
      if (equippedKeepsake(p, this.dbgAllWeapons)) saveProfile();
      if (leveled) {
        const ks = KEEPSAKES[leveled.id];
        this.feed.push('boon', () => msg`信物升星 · ${ks.name} ${starLabel(leveled.star)}`, 0, 'ksup:' + leveled.id);
      }
    }
    await new Promise(r => after(0.9, () => r(null)));
    // act-114 友军名将（赵云 / 陆逊）清场告别：抱拳致意、战后对白、赠气血杀意，再从容离场
    if (this.allyGen && this.allyGen.active) {
      const ally = this.allyGen;
      const ri = ally.kind === 'zhaoyun' ? 0 : 3;
      const g = GENERAL_REGIONS[ri];
      ally.a.yaw = Math.atan2(this.hero.pos.x - ally.pos.x, this.hero.pos.z - ally.pos.z);
      this.hero.a.yaw = Math.atan2(ally.pos.x - this.hero.pos.x, ally.pos.z - this.hero.pos.z);
      ally.salute();
      await this.talk(GEN_AFTER[ri]);
      ally.dispose();
      this.allyGen = null;
      const was = this.hero.hp;
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.35));
      this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
      this.addIntent();
      this.banner.show(g.name, '并肩破阵 · 气血尽复', 1.5, '#ffe2a0');
    }
    if (this.prologue) {
      // act-219: Strictly mirror normal-run pacing — EVERY prologue room grants its upgrade IMMEDIATELY upon clearing before opening the next door!
      if (this.prologue === 1) {
        await this.boonPick();
      } else if (this.prologue === 2) {
        await this.boonPick(undefined, this.proFork1Arch);
      } else if (this.prologue === 3) {
        const fork2Ids = this.proFork2Idx === 0 ? ['hs_wave', 'hs_rift'] : ['hs_twin', 'hs_cloud'];
        const fork2List = fork2Ids
          .map(id => MANUALS.find(m => m.id === id))
          .filter((m): m is (typeof MANUALS)[number] => !!m && !this.perks.moves[m.id]);
        await (fork2List.length >= 2 ? this.pickManuals(fork2List) : this.manualPick());
      }
      this.openDoors();
      if (this.prologue === 2) this.banner.show('镇石锁门', '跳起下劈砸沉镇石 · 推开前门', 2.4, '#ffe6a8');
      return;
    }
    // act-132 / act-135 / act-188: record stage progress watermark & advance garden growth once 竹溪药圃 is built
    {
      const p = profile();
      recordStageProgress(p, this.region, this.room + 1);
      saveProfile();
      if (hideoutProgress(p, this.dbgAllWeapons).gardenBuilt) {
        const ripened = advanceGardenRooms(p, 1);
        const isBoss = this.plan?.type === 'boss' && isBossRoom(this.region, this.room, this.route);
        const drop = rollSeedDrop(isBoss ? 'boss' : 'room');
        if (drop) addSeed(p, drop, 1);
        if (ripened.length || drop) {
          saveProfile();
          for (const r of ripened) this.feed.push('boon', () => msg`药圃成熟 · ${r.name}`, 0, 'gd:ripe:' + r.id);
          if (drop) this.feed.push('boon', () => msg`获药种 · ${SEEDS[drop].name}`, 0, 'gd:seed:' + drop);
        }
      }
    }
    // 11-18 一局五关: a region's boss fell — region one's after-talk (褚雷) the first time; then the run is won (the last region) or the
    // road opens into the next region (a boon first, as any cleared fight)
    if (this.plan?.type === 'boss' && isBossRoom(this.region, this.room, this.route)) {
      this.bosses++;
      // feat/chapter-crossroads: mark chapter cleared permanently & award first-clear bonus
      {
        const p = profile();
        if (markChapterCleared(p, this.route, this.region)) {
          this.firstChapterClearBonus = firstClearBonus(this.route, this.region);
        }
        saveProfile();
      }
      if (this.route === 'north') {
        const ai = this.region, lastNorth = ai === regionsFor('north').length - 1;
        if (NORTH_AFTER[ai]?.length && (lastNorth || seeOnce(`north_after_${ai + 1}`))) {
          this.musicHold = 'bgm_afterkill'; void audio.playMusic('bgm_afterkill', 1.0);
          const exec = this.stageBossAfterScene(ai, { route: 'north' });
          await this.talk(NORTH_AFTER[ai], (idx, l) => exec.onLine(idx, l), undefined, exec.hooks);
          exec.cleanup();
          saveProfile();
          this.musicHold = null;
        }
        if (lastNorth) {
          const p = profile(); p.seen['north_win'] = 1; saveProfile();
          await this.playNorthEnding();
          return;
        }
        if (afterBoss(this.region, this.route, this.runMode) === 'won') { this.end(true); return; }
      } else {
        // (11-19 / act-114 / act-131 / act-137 / act-255: canonical first-kill story boss kneels on-field with blade at throat until player executes via Detroit swipe!)
        if (this.region === 0 && this.templeSetpiece) this.templeSetpiece.snapToGround();
        const ai = this.region, last = ai === BOSS_AFTER.length - 1;
        if (!this.poolBossRoom && CH_AFTER[ai]?.length && (last || seeOnce(BOSS_AFTER[ai]))) {
          this.musicHold = 'bgm_afterkill'; void audio.playMusic('bgm_afterkill', 1.0);
          if (last) {
            this.kneelingBoss = null;
            const ch5Cut = this.stageCh5ThroatScene();
            await this.talk(CH_AFTER[ai], (_idx, l) => ch5Cut(l)); saveProfile();
            await this.ending(); return;
          }
          const exec = this.stageBossAfterScene(ai);
          await this.talk(CH_AFTER[ai], (idx, l) => {
            exec.onLine(idx, l);
          }, undefined, exec.hooks);
          exec.cleanup();
          saveProfile();
          this.musicHold = null;
        }
        // act-252: Act 1 Ruined Temple right after executing Shi Lei — Han Yue vaults over the temple wall!
        if (!this.prologue && this.region === 0 && !profile().seen['met_huanyue'] && !hideoutProgress(profile(), this.dbgAllWeapons).rackBuilt) {
          await this.playFieldNewcomerEncounter('huanyue');
        }
        if (afterBoss(this.region, this.route, this.runMode) === 'won') { this.end(true); return; }
      }
      // Gauntlet continuous mode: boss clear heals 30% and opens the door straight into the next region
      { const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.30)); this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp }); }
      if (this.region === 0 && !Object.keys(this.perks.moves).length) await this.manualPick();
      else await this.boonPick([0.08, 0.54, 0.38]);
      this.openDoors(); return;
    }
    // act-252: South route field newcomer encounters at their fitting stages (Act 1 Room 2 -> Feng Tiebi; Act 2 Room 3 -> Lu Zhao)
    if (!this.prologue && this.route === 'south') {
      const pNow = profile();
      const progNow = hideoutProgress(pNow, this.dbgAllWeapons);
      if (this.region === 0 && this.room === 1 && !pNow.seen['met_fengtiebi'] && !progNow.forgeBuilt) {
        await this.playFieldNewcomerEncounter('fengtiebi');
      } else if (this.region === 1 && this.room === 2 && !pNow.seen['met_luzhao'] && !progNow.gardenBuilt) {
        await this.playFieldNewcomerEncounter('luzhao');
      }
    }
    const rw = this.plan?.reward ?? null;
    if (rw?.k === 'coins') { this.coinsFx.drop(this.hero.pos.clone().add(V3(0, 0, -1.5)), 10, Math.max(1, Math.round(rw.n / 10))); }
    else if (rw?.k === 'maxHp') {
      this.hero.maxHp += rw.n; const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + rw.n);
      this.feed.push('heal', () => msg`气血上限 +${rw.n}`, 0); this.healFeed(was);
      this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
      await new Promise(r => after(0.65, () => r(null)));
    } else if (rw?.k === 'meta') {
      const p = profile(); p.iron += rw.iron; p.herb += rw.herb; saveProfile();
      this.hud.iron = p.iron; this.hud.herb = p.herb; cue('relic', 0.7);
      this.feed.push('coins', () => msg`残铁 +${rw.iron}`, 0);
      this.feed.push('heal', () => msg`药引 +${rw.herb}`, 0);
      await new Promise(r => after(0.65, () => r(null)));
    } else if (rw?.k === 'heal') {
      const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.20));
      this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
      await new Promise(r => after(0.75, () => r(null)));
    } else if (rw?.k === 'manual') await this.manualPick();
    else {
      await this.boonPick(undefined, rw?.k === 'boon' ? (rw.arch ?? null) : null);
    }
    this.openDoors();
  }
  /** act-152 哈迪斯2宝箱定位：场景秘藏不再乱发秘传/刀谱（防止打乱强化节奏），改为重赏高价值货币（铜钱/残铁/药引）、气血上限与重随，让玩家直观感知货币价值！ */
  private async reward(tier: 'gold' | 'mythic' = 'gold') {
    this.rewardsGot++;
    { const p = profile(); if (hideoutProgress(p, this.dbgAllWeapons).gardenBuilt) { const drop = rollSeedDrop('chest'); if (drop) { addSeed(p, drop, 1); saveProfile(); this.feed.push('boon', () => msg`秘藏药种 · ${SEEDS[drop].name}`, 0, 'gd:chest:' + drop); } } }
    const dropPos = this.hero.pos.clone().add(V3(0, 0, -0.6));
    const canPick = this.phase === 'fight' || this.phase === 'doors';
    const boostMaxHp = (addMax: number, healFrac: number) => {
      this.hero.maxHp += addMax;
      const was = this.hero.hp;
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + addMax + Math.round(this.hero.maxHp * healFrac));
      this.feed.push('heal', () => msg`气血上限 +${addMax}`, 0);
      this.healFeed(was);
      this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
    };
    const grantMeta = (iron: number, herb: number) => {
      const p = profile(); p.iron += iron; p.herb += herb; saveProfile();
      this.hud.iron = p.iron; this.hud.herb = p.herb; cue('relic', 0.75);
      this.feed.push('coins', () => msg`残铁 +${iron}`, 0);
      this.feed.push('heal', () => msg`药引 +${herb}`, 0);
    };
    cue('reveal', 0.85);
    if (tier === 'mythic') {
      this.banner.show('传世秘藏', '铜钱重赏 · 残铁药引丰收', 1.6);
      this.coinsFx.drop(dropPos, 11, 5);
      grantMeta(8, 8);
      boostMaxHp(15, 0.15);
      if (canPick && this.sharpenable().length) this.instantSharpen();
      return;
    }
    const r = Math.random();
    if (r < 0.45) {
      this.banner.show('铜钱宝库', '可在行商购秘传与升阶', 1.35);
      this.coinsFx.drop(dropPos, 8, 5);
      const was = this.hero.hp;
      this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.15));
      this.healFeed(was);
      this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
    } else if (r < 0.75) {
      this.banner.show('锻材药囊', '回古窑可锻刀行针永久强化', 1.35);
      this.coinsFx.drop(dropPos, 4, 5);
      grantMeta(5, 5);
    } else {
      this.banner.show('秘藏入手', '气血上限提升并获铜钱', 1.35);
      this.coinsFx.drop(dropPos, 4, 5);
      boostMaxHp(12, 0.15);
    }
  }
  /** act-199: 流派秘传（新拿词条 + 已持秘传同名直升品阶统一二元池，对齐 v3_02） */
  private async boonPick(customOdds?: [number, number, number], doorArch?: Archetype | null) {
    let effArch = doorArch ?? null;
    let base = customOdds ?? (this.plan?.type === 'elite' ? [0, 0.55, 0.45] : this.plan?.type === 'boon' ? [0.15, 0.60, 0.25] : [0.7, 0.25, 0.05]);
    if (this.divineSchoolRun) {
      effArch = this.divineSchoolRun;
      this.divineSchoolRun = null;
      base = [0, 0.72, 0.28];
    }
    const rb = this.mods.rareOddsBonus;
    const shift = Math.min(base[0], rb);
    const odds = [Math.max(0, base[0] - shift), base[1] + shift * 0.55, base[2] + shift * 0.45];
    const eqKs = keepsakeDef(equippedKeepsake(profile(), this.dbgAllWeapons));
    const archBias = eqKs?.arch ?? null;
    const pick = drawBoons('any', 3, Math.random, this.perks, odds, archBias, effArch, this.hero?.weaponId);
    if (!pick.length) {
      this.coinsFx.drop(this.hero.pos.clone().add(V3(0, 0, -1.2)), 8, 5);
      const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * 0.10));
      this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
      return;
    }
    const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide();
    const ai = effArch ? ARCH_INFO[effArch] : null;
    const i = await this.cards.open(pick, {
      header: {
        title: ai ? msg`${ai.name}秘传` : '流派秘传',
        sub: ai ? msg`2件 ${ai.b2} · 3件 ${ai.b3}` : '强化已有招式 · 重逢同名秘传直升品阶',
        col: '#f5ede0',
        seal: '秘',
      },
      archHave: archCounts(this.perks),
      footer: uiConsoleFooter('boon'),
      onInspect: () => this.openOwnedQuick(),
    });
    const chosen = pick[i];
    if (chosen) {
      if (chosen.fromTier != null) {
        upgradeBoon(this.perks, chosen.boon.id);
        this.log.push(`sharpen ${chosen.boon.id} ${this.perks.owned[chosen.boon.id]}`);
        this.syncMarks(); this.syncHeroMods(); this.settleDoors();
        this.feed.push('boon', () => msg`${chosen.boon.name} · ${TIER_NAMES[this.perks.owned[chosen.boon.id]]}`, 0, 'sharpen:' + chosen.boon.id);
      } else {
        this.take(chosen.boon, chosen.tier);
      }
    }
    this.hud.on = true; this.phase = was === 'pick' ? 'pick' : was;
  }
  /** act-161 / Hades-2 bag: what the route planner knows of her hand and reward bag */
  private runCtx(): RunCtx { return { boons: boonCount(this.perks), ups: upgradableBoons(this.perks).length, manuals: Object.keys(this.perks.moves).length, mode: this.runMode, bag: this.rewardBag }; }
  private scrollGives(region = this.region): 'manual' | 'boon' | 'up' {
    if (region >= 3 && Object.keys(this.perks.moves).length < 3 && drawManuals(this.perks.moves, 1, Math.random, this.hero?.weaponId).length) return 'manual';
    return freshBoons(this.perks, this.hero?.weaponId).length ? 'boon' : 'up';
  }
  private isScrollUp(p: RoomPlan) { return p.type === 'boon' && this.scrollGives(p.region ?? this.region) === 'up'; }
  private boardFor(p: RoomPlan) {
    const sg = p.type === 'boon' ? this.scrollGives(p.region ?? this.region) : undefined;
    return runBoard(p, LOCALES[p.locale]?.name ?? '', sg);
  }
  private settleDoors() {
    const ctx = this.runCtx();
    this.nextRooms.forEach((p, i) => {
      const rw = settleReward(p, ctx), d = this.doors[i], scrollUp = this.isScrollUp(p);
      const rewardChanged = rw !== p.reward, scrollChanged = !!d && scrollUp !== !!d.scrollUp;
      if (!rewardChanged && !scrollChanged) return;
      p.reward = rw;
      if (!d) return;
      const { g } = this.boardFor(p); g.position.copy(d.g.position); g.scale.copy(d.g.scale); g.rotation.copy(d.g.rotation);
      d.g.parent?.add(g); d.g.parent?.remove(d.g); d.g = g; d.scrollUp = scrollUp;
    });
  }
  /** 11-19 获得提示: a heal into the column (what it really gave back) */
  private healFeed(was: number) { const n = Math.round(this.hero.hp - was); if (n > 0) { this.feed.push('heal', v => msg`生命 +${v}`, n); if (__DEBUG_UI__) this.fightLog.healed += n; } }
  /** the boons in hand that can still go up a tier */
  private sharpenable() { return BOONS.filter(b => this.perks.owned[b.id] != null && this.perks.owned[b.id] < 2); }
  /** act-199: 寒石砺刃 / 青砥石 — 免弹窗即时随机淬升 1 张已得秘传并播金光横幅反馈！ */
  private instantSharpen() {
    const own = this.sharpenable();
    if (!own.length) return;
    const b = own[Math.floor(Math.random() * own.length)];
    const oldT = this.perks.owned[b.id] ?? 0;
    if (!upgradeBoon(this.perks, b.id)) return;
    const newT = this.perks.owned[b.id] ?? 1;
    this.log.push(`sharpen ${b.id} ${newT}`);
    this.syncMarks(); this.syncHeroMods(); this.settleDoors();
    cue('bladeRing', 0.9); cue('relic', 0.8);
    if (this.hero) fxRing(this.hero.pos.clone().setY(0.1), 0x86e8b0, 2.2, { life: 0.5 } as never);
    this.banner.show(msg`砺刃升阶 · ${b.name}`, msg`${TIER_NAMES[oldT]} → ${TIER_NAMES[newT]}`, 1.8, '#86e8b0');
    this.feed.push('boon', () => msg`${b.name} · ${TIER_NAMES[newT]}`, 0, 'sharpen:' + b.id);
  }
  /** a station's ring filled: pay, then do its thing */
  private async useStation(s: Station) {
    if (!this.stations) return;
    if (s.price > this.coins) return;
    this.coins -= s.price; cue(s.price ? 'coin' : 'reveal', 0.6); this.log.push(`station ${s.id}`);
    if (s.id.startsWith('buy_') && this.stations.merchant) {
      const line = sayMerchant('buy');
      const m = this.stations.merchant;
      (this.barks ??= new Barks(this.L)).say(() => m.head(), line);
    }
    const heal = (k: number) => { const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + Math.round(this.hero.maxHp * k)); this.healFeed(was); this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp }); };
    if (s.id === 'buy_boon') { this.stations.spend(s); await this.boonPick(); }
    else if (s.id === 'buy_heal') { this.stations.spend(s); heal(0.30); }
    else if (s.id === 'buy_sharpen') { this.stations.spend(s); this.instantSharpen(); }
    else if (s.id === 'buy_vigor') {
      this.stations.spend(s);
      this.hero.maxHp += 15; const was = this.hero.hp; this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + 25);
      this.feed.push('heal', () => msg`气血上限 +${15}`, 0); this.healFeed(was);
      this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
    }
    else if (s.id === 'buy_satchel') {
      this.stations.spend(s);
      const p = profile(); p.iron += 5; p.herb += 5; saveProfile();
      this.hud.iron = p.iron; this.hud.herb = p.herb; cue('relic', 0.7);
      this.feed.push('coins', () => msg`残铁 +${5}`, 0);
      this.feed.push('heal', () => msg`药引 +${5}`, 0);
    }
    else if (s.id === 'rest_heal') { this.stations.spend(s, true); heal(0.30); }
    else if (s.id === 'rest_meditate') {
      this.stations.spend(s, true);
      this.hero.qi = Hero.QI_MAX;
      this.fragileShield = 20;
      this.syncHeroMods();
      this.addIntent(1.0, true);
      const p = profile(); p.iron += 4; p.herb += 3; saveProfile();
      this.hud.iron = p.iron; this.hud.herb = p.herb; cue('relic', 0.8);
      fxRing(this.hero.pos.clone().setY(0.1), 0x9cf0d8, 2.4, { life: 0.6 } as never);
      this.feed.push('boon', () => '素衣护锋 · 护体罡气已起，未破前刀猛步疾', 0);
      this.feed.push('coins', () => msg`残铁 +${4}`, 0);
      this.feed.push('heal', () => msg`药引 +${3}`, 0);
    }
    else if (s.id === 'rest_sharpen') { this.stations.spend(s, true); this.instantSharpen(); }
    else if (s.id === 'scroll' && this.scrollGives() === 'manual') { this.stations.spend(s); await this.manualPick(); }
    else if (s.id === 'scroll') { this.stations.spend(s); await this.boonPick(); }
    this.saveRunCheckpoint(true);
  }
  /** act-136 / act-149: 行商总览面板 — 4 hanging wooden merchant tags (悬木货签) with big 3D wares + concise benefit + ONE bold gold coin bar */
  private async shopOverviewMenu() {
    if (!this.stations || this.shopOpening) return;
    this.shopOpening = true;
    try {
      let instant = false;
      for (;;) {
        const avail = this.stations.list.filter(st => !st.done && st.id.startsWith('buy_'));
        if (!avail.length) {
          this.banner.show('行商', '今日货摊已清，江湖再会', 1.4, '#ffd890');
          return;
        }
        const cards: BoonPick[] = avail.map(st => {
          const noSharp = st.id.endsWith('sharpen') && !this.sharpenable().length;
          const poor = st.price > this.coins;
          const locked = poor || noSharp;
          const shortEff = st.id === 'buy_heal' ? '当场回复 30% 气血'
            : st.id === 'buy_vigor' ? '本局生命上限+15'
              : st.id === 'buy_boon' ? '三选一习得秘传'
                : st.id === 'buy_sharpen' ? '已得秘传升一阶'
                  : st.desc;
          return {
            boon: {
              id: 'shop_' + st.id, school: (st.id === 'buy_heal' || st.id === 'buy_vigor' ? 'md' : 'fg') as never,
              name: st.label,
              desc: [shortEff, ''],
              col: locked ? '#989088' : '#ffd878',
              glyph: st.id === 'buy_boon' ? SCROLL_GLYPH : st.id === 'buy_heal' || st.id === 'buy_vigor' ? NEEDLE : ANVIL,
              locked,
              shopInfo: {
                name: st.label,
                effect: shortEff,
                price: st.price,
                poor,
                disabled: noSharp,
                note: noSharp ? '暂无秘传' : undefined,
              },
            } as CardBoon,
            tier: locked ? 0 : 1,
          };
        });
        const was = this.phase; this.phase = 'pick'; this.hud.on = false; this.banner.hide(); this.hideWorldPlates();
        const i = await this.cards.open(cards, {
          leave: true, layout: 'shop', instant,
          header: { title: '行商货摊', col: '#ffe290', accent: '#c89248' },
          wallet: { coins: this.coins, focus: 'coins' },
          footer: uiLeaveFooter(),
        });
        this.phase = was; this.hud.on = true;
        if (i < 0 || i >= avail.length) return;
        const chosen = avail[i];
        const noSharp = chosen.id.endsWith('sharpen') && !this.sharpenable().length;
        if (chosen.price > this.coins || noSharp) { cue('deny', 0.45); instant = true; continue; }
        await this.useStation(chosen);
        instant = true;
      }
    } finally {
      this.shopOpening = false;
    }
  }
  private take(b: Boon, tier = 0) { // wp/boons: ownership lives on Perks
    const before = archCounts(this.perks);
    applyBoon(this.perks, b.id, tier); this.log.push(`boon ${b.id} tier ${tier}`); // wp/boons: apply the selected tier
    this.syncMarks(); this.syncHeroMods(); this.settleDoors();
    this.feed.push('boon', () => msg`秘传 · ${b.name}`, 0, 'boon:' + b.id);
    const afterC = archCounts(this.perks);
    const active: Array<{ id: Archetype; name: string; count: number; col: string }> = [];
    for (const a of ['blood', 'poise', 'shadow', 'gale'] as Archetype[]) {
      const n = afterC[a], ai = ARCH_INFO[a];
      if (n >= 1) active.push({ id: a, name: ai.name, count: n, col: ai.col });
      if ((n === 2 || n === 3) && before[a] < n) {
        this.banner.show(msg`流派成势 · ${ai.name}`, n === 2 ? ai.b2 : ai.b3, 2.2, ai.col, 'toast', n >= 3 ? '叁' : '贰');
        cue('relic', 0.9);
      }
    }
    active.sort((a, b) => b.count - a.count);
    this.hud.synergies = active;
  }
  /** Find a clean open-floor spot near an exit gate so runBoard never clips into flanking # stalls/walls or foreground roofs */
  private placeDoorSign(gt: NonNullable<ArenaPlan['gates']>[number]): [number, number] {
    const solids = this.arena?.shape?.solid ?? [];
    const hitsBlock = (x: number, z: number, pad = 0.72) =>
      solids.some(r => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad);
    const openFloor = (x: number, z: number) =>
      x > PLAY.x0 + 0.7 && x < PLAY.x1 - 0.7 && z > PLAY.z0 + 0.7 && z < PLAY.z1 - 0.7
      && !hitsBlock(x, z, 0.72)
      && (!this.grid || this.grid.clear(x, z, 0.52))
      && this.solids.free(x, z, 0.45, 0.3);
    // Prefer spots that also have clear sightline from the isometric camera (+z side not immediately blocked by a tall # roof)
    const sightClear = (x: number, z: number) => !hitsBlock(x, z + 1.8, 0.4) && !hitsBlock(x, z + 3.2, 0.25);

    const cands: Array<[number, number]> = [];
    if (gt.along === 'x') {
      const zIn = Math.max(PLAY.z0 + 1.05, gt.z + 1.15);
      cands.push(
        [gt.x + gt.w / 2 + 1.25, zIn],
        [gt.x - gt.w / 2 - 1.25, zIn],
        [gt.x + gt.w / 2 + 1.35, zIn + 1.2],
        [gt.x - gt.w / 2 - 1.35, zIn + 1.2],
        [gt.x, zIn + 1.6],
      );
    } else {
      const inX = -gt.out[0];
      cands.push(
        [gt.x + inX * 1.45, gt.z - gt.w / 2 - 0.85],
        [gt.x + inX * 2.15, gt.z - gt.w / 2 - 0.75],
        [gt.x + inX * 1.55, gt.z + gt.w / 2 + 0.95],
        [gt.x + inX * 2.35, gt.z + gt.w / 2 + 0.85],
        // Narrow-alley fallback: pull cleanly inward along the lane edge where open arena floor is guaranteed
        [gt.x + inX * 2.85, gt.z - 1.15],
        [gt.x + inX * 2.85, gt.z + 1.15],
        [gt.x + inX * 3.5, gt.z],
      );
    }
    const ideal = cands.find(([x, z]) => openFloor(x, z) && sightClear(x, z));
    if (ideal) return ideal;
    const valid = cands.find(([x, z]) => openFloor(x, z));
    if (valid) return valid;
    return gt.along === 'x'
      ? [gt.x + gt.w / 2 + 1.3, PLAY.z0 + 1.15]
      : [gt.x - gt.out[0] * 2.1, gt.z - gt.w / 2 - 0.75];
  }
  private openDoors(quiet = false) {
    // act-146 safety invariant: never leave stray living enemies/bosses standing in a cleared room once exit doors open
    this.waveQueue = []; this.wavePending = 0; this.waveGen++; this.bossIntroActive = false; this.clearBossDrops(); this.kneelingBoss = null;
    for (let i = this.foes.length - 1; i >= 0; i--) {
      const f = this.foes[i];
      if (f.kind === 'dummy') continue;
      dropTeles(f); f.a.dispose(); this.foes.splice(i, 1);
    }
    this.settleDoors();
    const ds = this.nextRooms, ids = (this.spec?.exits ?? []) as ExitId[];
    this.doors = ds.map((d, i) => {
      const ex = exitInfo(this.layout!, ids[i] ?? 'back');
      const { g } = this.boardFor(d); g.position.set(ex.sign.x, -2.4, ex.sign.z); g.scale.setScalar(1.25);
      // act-19 / act-132: place the route board on verified open walkable floor beside the gate (never buried in # stalls/walls)
      const gt = this.arena?.gates.find(q => q.open && q.id === (ids[i] ?? 'back'));
      if (gt) { const [sx, sz] = this.placeDoorSign(gt); g.position.set(sx, -2.4, sz); }
      g.rotation.y = Math.atan2(-g.position.x * 0.35, 13); this.stage?.root.add(g);
      return { ex, g, lift: 0, scrollUp: this.isScrollUp(d) };
    });
    this.phase = 'doors';
    this.saveRunCheckpoint(true);
    if (!this.ahead.length) this.queueAhead(false);
    cue(this.gates ? 'gateOpen' : 'reveal', 0.8); if (this.gates) after(0.6, () => cue('exitChime', 0.7)); this.gates?.open(); this.gustT = 0.9;
    if (!quiet) this.banner.show('去路', ds.length > 1 ? '走进一条路口' : '往前走', 1.2);
  }
  private leave(i: number) {
    if (this.phase !== 'doors') return;
    this.hideWorldPlates();
    this.musicHold = null;
    this.phase = 'leaving'; audio.stopSting(1.2); const d = this.doors[i], next = this.nextRooms[i];
    const chosen = this.ahead.find(job => job.plan === next);
    this.dropAhead(chosen);
    if (chosen) this.ahead.push(chosen);
    this.plan = next; const fromLocale = this.locale; this.locale = next.locale;
    if (this.prologue === 1) {
      // Door #1 (Fake Fork #1): both doors lead to Room 2 (pro_bridge), carrying the player's chosen Boon archetype for post-clear reward!
      this.proFork1Arch = next.reward?.k === 'boon' && next.reward.arch ? next.reward.arch : (i === 0 ? 'blood' : 'poise');
      this.prologue = 2; this.forceMap = 'pro_bridge'; this.forceShape = null; this.forceSpec = { ...PRO_BRIDGE_SPEC };
    } else if (this.prologue === 2) {
      // Door #2 (Fake Fork #2): both doors lead to Room 3 (Cui Outer Corridor), carrying the chosen 3D Dojo Manual branch for post-clear reward!
      this.proFork2Idx = i;
      this.prologue = 3; this.forceMap = null; this.forceShape = null; this.forceSpec = { ...PRO_OUTER_SPEC };
    } else if (this.prologue === 3) {
      // Door #3: enter Cui Xuan's snowy forecourt (prologue === 4) fully armed with 2 Boons + 1 Manual!
      this.prologue = 4; this.proFightT = 0; this.forceMap = null; this.forceShape = null; this.forceSpec = { ...PRO_BOSS_SPEC };
      profile().proStage = 'boss'; saveProfile();
    }
    // 11-18 一局五关: the road out of a boss room goes into the next region — its rooms count from one again, its own kinds of room,
    // its foes stronger (the run's TUNE scaled by flow.ts regionScale)
    const nextRegion = !this.prologue && next.region != null && next.region !== this.region;
    const h = this.hero; h.vel.set(d.ex.dir[0], 0, d.ex.dir[1]).multiplyScalar(TUNE.heroSpeed * 0.8);
    WIPE.look = 'bamboo'; void fromLocale;   // (11-19: bamboo for every room — the timber post is gone)
    after(0.35, () => { void wipeTransit(() => {
      if (nextRegion) { this.region = next.region!; this.room = 0; this.visited = []; this.regionIn = true; this.scaleFoes(this.region); this.log.push(`region ${this.route}:${this.region} ${regionsFor(this.route)[this.region]?.id}`); }
      else this.room++;
      const r = this.buildRoom(false);
      // (11-19: 崔府 is up — the village at dawn starts building behind its cutscenes)
      const q = () => { if (this.prologue === 4) this.queuePro('dawn'); };
      if (r instanceof Promise) return r.then(q);
      q(); return r;
    }); });
  }
  private dead() {
    if (this.phase === 'dead') return;
    const seq = ++this.deadSeq;
    this.cancelQte(); GRADE.bloodVig = 0;
    this.phase = 'dead'; audio.stopMusic(1.4); cue('stingLose', 1); slowmo(1.2, 0.3); this.banner.show('败北', '', 1.6, '#ff6a5a');
    // (act-50: the user's lose sound opens on a second of near silence and lands its heavy blow at 2–3 s — the card waits for it)
    after(2.8, async () => {
      if (this.phase !== 'dead' || this.deadSeq !== seq) return;
      this.hud.on = false;
      // act-187: Single unified death choice popup (回古窑 / 残息再战 / 杜五拾遗) — NEVER pops a second summary card after picking!
      if (this.prologue || this.botOn) {
        this.justDied = true;
        this.bankRun(false);
        const prof = profile(), b = this.banked;
        const haul = b ? { iron: b.iron, herb: b.herb, canUp: hasAffordable(prof) || hasMirrorAffordable(prof), nextHint: this.campNextHint(prof) } : undefined;
        await this.cards.open([returnCard(this.kills, false, haul)]);
        this.hud.on = true; void wipeTransit(() => this.enterYard());
        return;
      }

      const premium = isPremiumEdition();
      const profNow = profile();
      const usedThirst = premium && thirstWeapon(profNow, this.dbgAllWeapons) === this.currentWeaponId(profNow);
      const rooms = roomsWorth(this.region, this.room, false, this.route, this.runMode) + Math.max(0, this.bosses - 1) * 2;
      const preview = runReward({ rooms, elites: this.eliteKills, boss: this.bossKilled, won: false, kills: this.kills }, { premium, thirst: usedThirst });
      const hasHaul = preview.iron > 0 || preview.herb > 0;
      const exIron = Math.ceil(preview.iron * 0.5), exHerb = Math.ceil(preview.herb * 0.5);
      const pAfter = { ...profNow, iron: profNow.iron + preview.iron, herb: profNow.herb + preview.herb };
      const homeNext = this.campNextHint(pAfter);
      const nextGodPct = profNow.godMode ? Math.round(Math.min(0.80, 0.20 + ((profNow.godModeDeaths ?? 0) + 1) * 0.02) * 100) : 0;

      const choices: Array<{ kind: 'home' | 'revive' | 'bonus'; card: BoonPick }> = [
        {
          kind: 'home',
          card: {
            boon: {
              id: 'dead_home', school: 'md' as never,
              name: '回断碑古窑',
              desc: [
                hasHaul ? msg`本趟带回 残铁 ${preview.iron} · 药引 ${preview.herb}` : msg`本趟已斩 ${this.kills} 敌，结算带回残铁与药引`,
                nextGodPct > 0 ? msg`护心真气增强 · 下趟受击减伤 ${nextGodPct}%` : (homeNext ?? (premium ? '重整锋芒 · 归窑再战' : '不借真气 · 径直归窑')),
              ],
              col: '#d8ccb4', glyph: LEAVE, tag: usedThirst ? '淬锋加赏' : '归窑',
            } as CardBoon,
            tier: 0,
          },
        },
      ];
      if (!premium && !this.usedRevive) {
        choices.push({
          kind: 'revive',
          card: {
            boon: {
              id: 'dead_revive', school: 'fg' as never,
              name: '残息未绝 · 借真气再战',
              desc: ['观影一则原地恢复半数气血并震开周身敌兵', '每局仅此一次 · 同添长明灯油'],
              col: '#ffe278', glyph: NEEDLE, tag: '观影续命',
            } as CardBoon,
            tier: 2,
          },
        });
      }
      if (!premium && hasHaul) {
        choices.push({
          kind: 'bonus',
          card: {
            boon: {
              id: 'haul_bonus', school: 'fg' as never,
              name: '杜五拾遗 · 收获加半',
              desc: [msg`观影让杜五沿路再收拢一趟：额外得 残铁+${exIron} 药引+${exHerb}`, '每局结算限一次 · 同添长明灯油'],
              col: '#ffe278', glyph: MEAL_GLYPH.purse, tag: '多带五成',
            } as CardBoon,
            tier: 2,
          },
        });
      }

      const ch = await this.cards.open(choices.map(c => c.card), {
        header: {
          title: premium ? '力竭倒地 · 折返古窑' : '气绝倒地 · 抉择',
          sub: hasHaul ? msg`本趟带回 残铁 ${preview.iron} · 药引 ${preview.herb}` : (premium ? '留得青山在，回古窑淬刀再战' : '可径直回古窑结算，或借一口真气再战一次'),
          col: '#ff9080',
        },
        footer: premium ? '点选回断碑古窑结算' : '从容抉择，不催时限',
      });
      const picked = choices[ch]?.kind ?? 'home';

      if (picked === 'revive') {
        const ok = await this.watchAd('revive', '残息未绝 · 借真气再战', '原地半血起身并短暂无敌震退周身敌兵');
        if (ok && this.hero) {
          this.usedRevive = true;
          if (this.runEntrySave) { this.runEntrySave.usedRevive = true; saveRunState(this.runEntrySave); }
          this.phase = 'fight';
          this.hero.revive(Math.max(1, Math.round(this.hero.maxHp * 0.5)), 2.2);
          this.hud.flask.heal({ hp: this.hero.hp, maxHp: this.hero.maxHp });
          this.hud.on = true;
          fxFlare(this.hero.pos.clone().setY(0.9), 0xffe278, 3.2, 0.65);
          fxRing(this.hero.pos.clone().setY(0.1), 0xffe278, 4.5, { life: 0.6, width: 0.14 });
          for (const f of this.foes) {
            if (f.st === 'dead') continue;
            const dx = f.pos.x - this.hero.pos.x, dz = f.pos.z - this.hero.pos.z, d = Math.hypot(dx, dz) || 1;
            if (d < 4.5) { f.vel.set((dx / d) * 8, 0, (dz / d) * 8); }
          }
          cue('parry', 0.9); cue('stingRevive', 0.9);
          void audio.playMusic(this.plan?.type === 'boss' ? 'bgm_boss' : this.plan?.type === 'elite' ? 'bgm_elite' : 'bgm_battle');
          this.banner.show('残息未绝', '借真气起身再战', 1.6, '#ffe278');
          return;
        }
      }

      this.justDied = true;
      this.bankRun(false);
      if (picked === 'bonus' && this.banked) {
        const ok = await this.watchAd('haul_bonus', '归窑结算 · 杜五拾遗', msg`本趟带回残铁 +${exIron}、药引 +${exHerb}`);
        if (ok) {
          const prof = profile();
          prof.iron += exIron; prof.herb += exHerb;
          this.banked.iron += exIron; this.banked.herb += exHerb;
          saveProfile();
          cue('coin', 1);
        }
      }
      this.hud.on = true; void wipeTransit(() => this.enterYard());
    });
  }
  /** C3: 归窑结算（含「杜五拾遗 · 观影带回残铁药引 +50%」） */
  private async openHaulSummary(won: boolean, spared = false) {
    const prof = profile();
    const b = this.banked;
    const haul = b ? { iron: b.iron, herb: b.herb, canUp: hasAffordable(prof) || hasMirrorAffordable(prof) } : undefined;
    const routeRegs = regionsFor(this.route);
    const clearedReg = routeRegs[Math.max(0, Math.min(routeRegs.length - 1, this.region))] ?? routeRegs[routeRegs.length - 1];
    const nextReg = this.runMode === 'chapter' && this.region + 1 < routeRegs.length ? routeRegs[this.region + 1] : null;
    const isFinalWin = this.runMode === 'gauntlet' || this.region >= routeRegs.length - 1;
    const baseCard = won
      ? {
          boon: {
            id: 'again', school: 'sr' as never,
            name: isFinalWin && !this.usedRevive ? msg`${clearedReg.name} · 孤刃独行` : clearedReg.name,
            desc: [
              spared ? msg`${EDEFS[clearedReg.boss as EKind]?.name ?? ''}未死` : msg`${EDEFS[clearedReg.boss as EKind]?.name ?? ''}伏诛`,
              this.firstChapterClearBonus && nextReg
                ? msg`首斩重赏 · 已解封「${nextReg.name}」`
                : this.firstChapterClearBonus
                  ? '首斩重赏 · 终局「千里独行」已解封'
                  : isFinalWin && !this.usedRevive
                    ? msg`孤刃独行通关 · 累胜 ${prof.soloWins ?? 1} 次 · 斩敌 ${this.kills}`
                    : msg`斩敌 ${this.kills} · 点此归窑`,
            ],
            col: '#ffd070', glyph: BOONS.find(x => x.id === 'behead')!.glyph,
            tag: this.runMode === 'gauntlet' ? '千里独行' : this.firstChapterClearBonus ? '破章首斩' : !this.usedRevive ? '孤刃独行' : '本章破关',
          } as CardBoon,
          tier: !this.usedRevive || !!this.firstChapterClearBonus ? 2 : 1,
        }
      : returnCard(this.kills, false, haul);

    const canBonus = !isPremiumEdition() && !this.botOn && !!b && (b.iron > 0 || b.herb > 0);
    if (!canBonus) {
      await this.cards.open([baseCard], {
        header: b ? { title: won ? '此行功成 · 满载归窑' : '整备行囊 · 折返古窑', sub: msg`本趟带回 残铁 ${b.iron} · 药引 ${b.herb}`, col: '#ffd27a' } : undefined,
      });
      return;
    }
    const exIron = Math.ceil(b!.iron * 0.5), exHerb = Math.ceil(b!.herb * 0.5);
    const ch = await this.cards.open([
      baseCard,
      {
        boon: {
          id: 'haul_bonus', school: 'fg' as never,
          name: '杜五拾遗 · 收获加半',
          desc: [msg`观影让杜五沿路再收拢一趟：额外得 残铁+${exIron} 药引+${exHerb}`, '每局结算限一次 · 同添长明灯油'],
          col: '#ffe278', glyph: MEAL_GLYPH.purse, tag: '多带五成',
        } as CardBoon,
        tier: 2,
      },
    ], {
      header: { title: won ? '此行功成 · 满载归窑' : '整备行囊 · 折返古窑', sub: msg`本趟带回 残铁 ${b!.iron} · 药引 ${b!.herb}`, col: '#ffd27a' },
      footer: '点选直接归窑，或观影让杜五拾遗增收五成',
    });
    if (ch === 1) {
      const ok = await this.watchAd('haul_bonus', '归窑结算 · 杜五拾遗', msg`本趟带回残铁 +${exIron}、药引 +${exHerb}`);
      if (ok) {
        prof.iron += exIron; prof.herb += exHerb;
        b!.iron += exIron; b!.herb += exHerb;
        saveProfile();
        cue('coin', 1);
      }
    }
  }
  /** act-114 第五关战后 3D 刀锋抵喉构图：崔玄卸兵跪地、刘白持刀平指喉前半寸（2.05m 安全间距让完整刀身清晰可见、零穿模） */
  /** act-137 / act-255: stage South (Ch1–Ch4) or North (Act 1–4) first-kill confrontation — wounded boss kneeling on the battlefield,
   *  Liu Bai's blade poised at his throat, and an interactive Detroit swipe execution slash + physical collapse + signature VFX! */
  private stageBossAfterScene(ai: number, opts?: { route?: 'south' | 'north' }) {
    const isNorth = opts?.route === 'north';
    const kb = this.kneelingBoss;
    const bossFoe = kb && kb.f.a.root.parent ? kb.f : null;
    for (const e of this.entering) { if (e.f !== bossFoe) { dropTeles(e.f); e.f.a.dispose(); } } this.entering.length = 0;
    this.clearBossDrops(); this.clearFleeing();
    for (const d of this.drops) { if (d.f !== bossFoe) d.f.a.dispose(); } this.drops.length = 0;
    for (const f of this.foes) {
      if (f === bossFoe) continue;
      dropTeles(f); f.a.dispose();
    }
    // Keep this.foes array identity intact so this.foeWorld.foes never detaches across chapters!
    this.foes.length = 0;
    if (bossFoe) this.foes.push(bossFoe);
    const bossKind = bossFoe
      ? bossFoe.kind
      : isNorth
        ? (NORTH_BOSS_ORDER[ai] ?? 'nr1_boss')
        : (BOSS_ORDER[ai] ?? 'hj_boss');
    const defiant = !isNorth && (ai === 1 || bossKind === 'ly_boss');
    const bossR = bossFoe ? bossFoe.d.r : (EDEFS[bossKind]?.r ?? 0.65);
    const gap = Math.max(2.35, 1.74 + bossR * 1.15);
    const bossPos = bossFoe ? bossFoe.pos.clone().setY(0) : V3(0, 0, -2.0);
    const heroPos = V3(bossPos.x, 0, bossPos.z + gap);
    // act-169: Re-stage boss execution pair onto guaranteed clear interior floor (>= 2.8m from walls) so falling corpse never clips walls
    this.stageSafePair(heroPos, bossPos, gap, 2.8, 'ns');

    let actor: BattleActor;
    let ownsActor = false;
    if (bossFoe) {
      actor = bossFoe.a;
      bossFoe.pos.copy(bossPos);
      actor.home.copy(bossPos); actor.root.position.copy(bossPos);
      actor.yaw = Math.atan2(heroPos.x - bossPos.x, heroPos.z - bossPos.z);
      bossFoe.yaw = actor.yaw;
      actor.dead = false; actor.setRunning(false);
    } else {
      const modelId = isNorth ? (EDEFS[bossKind]?.model ?? 'cx_boss') : bossKind;
      const def = ROSTER.find(d => d.id === modelId) ?? ROSTER.find(d => d.id === 'hj_boss')!;
      actor = new BattleActor(def);
      actor.place(bossPos.clone(), Math.atan2(heroPos.x - bossPos.x, heroPos.z - bossPos.z));
      actor.yaw = Math.atan2(heroPos.x - bossPos.x, heroPos.z - bossPos.z);
      trimShadows(actor.root, 4);
      this.stage?.root.add(actor.root);
      ownsActor = true;
    }

    this.hero.pos.copy(heroPos); this.hero.vel.set(0, 0, 0);
    this.hero.a.home.copy(heroPos); this.hero.a.root.position.copy(heroPos);
    this.hero.a.yaw = Math.atan2(bossPos.x - heroPos.x, bossPos.z - heroPos.z);
    motionOf(this.hero.a).run = 0;

    const throatY = defiant
      ? Math.max(1.24, Math.min(1.52, actor.height * 0.72))
      : Math.max(0.94, Math.min(1.26, actor.height * 0.54));
    const throatStop = V3(bossPos.x, throatY, bossPos.z + Math.max(0.34, bossR * 0.62));
    let afterT = kb ? Math.max(0.45, kb.t) : 0.6;
    let executed = false;
    let coilSparked = false;
    const bossPose = (t: number) => defiant ? bossDefiantPose(actor, t) : bossKneelDefeatPose(actor, t);
    this.hero.scriptPose = () => heroHoldThroatPose(this.hero.a, throatStop, afterT);
    bossPose(afterT);
    this.talkTick = (dt: number) => {
      afterT += dt;
      if (ownsActor) actor.update(dt);
      if (!executed) bossPose(afterT);
    };

    const setAfterCam = (pos: V, look: V, fov: number) => {
      this.cutCam(pos, look, fov, { drift: [-0.22, -0.04, -0.22], fovDrift: -1.2 });
    };
    setAfterCam([bossPos.x + 4.4, 2.38, bossPos.z + gap * 1.12], [bossPos.x, throatY, bossPos.z + gap * 0.48], 36);

    let lacquerBox: THREE.Group | null = null;
    if (!isNorth && ai === 2 && this.stage) {
      lacquerBox = buildLacquerBox();
      lacquerBox.position.set(bossPos.x + 0.52, 0, bossPos.z + 0.42);
      this.stage.root.add(lacquerBox);
    }

    const execute = () => {
      if (executed) return;
      executed = true;
      if (this.kneelingBoss) this.kneelingBoss.executed = true;
      if (!isNorth && ai === 0) {
        // Ch1 Shi Lei: hot incense ash flung into his eyes right before the throat slash!
        fxSmoke(actor.head(), 0xb8b2a8, 10, { r: 0.4, spd: 1.2, up: 0.6, s: 0.36, life: 0.75, alpha: 0.7 });
        fxEmbers(actor.head(), 0xff8a30, 12, { r: 0.5, up: 1.4, life: 0.8 });
      } else if (!isNorth && ai === 3) {
        // Ch4 Zhou Mo: burning river embers sweeping across the deck
        fxEmbers(bossPos.clone().setY(0.8), 0xff7a24, 22, { r: 1.8, up: 2.8, life: 1.2 });
      } else if (isNorth && ai === 3) {
        // North 4 Xie Yuan: burning scrolls & military orders swirling into snow ash
        fxEmbers(bossPos.clone().setY(0.9), 0xff9a38, 28, { r: 2.1, up: 3.1, life: 1.4 });
        fxSmoke(bossPos.clone().setY(0.7), 0xd4cfc8, 10, { r: 1.2, spd: 1.1, up: 1.8, s: 0.42, life: 1.2, alpha: 0.65 });
      }
      this.hero.scriptPose = null;
      this.hero.a.play(new Action('rel', 0.45, 0.30));
      setAfterCam([bossPos.x + 3.6, 2.25, bossPos.z + gap * 0.55], [bossPos.x, throatY, bossPos.z + gap * 0.35], 35);
      this.flashScreen(0.22, 0xffffff); hitstop(0.11); shake(0.34 * TUNE.shake); this.splitScreen(0.58);
      cue('cutHeavy', 1.0); cue('hitKill', 1.15);
      cue('foeDeath', 1.0, bossFoe ? voiceOf(bossFoe) : 1);
      after(0.32, () => cue('bodyFall', 0.72));
      blood.spray(actor.head().add(V3(0, -0.22, 0)), V3(0, 0.15, -1), 24, 1.25);
      blood.pool(bossPos.x, bossPos.z, 1.9, 260);
      fxSparks(actor.chest(), 0xffe4b8, 16, 4.6);
      actor.fall(Math.atan2(heroPos.x - bossPos.x, heroPos.z - bossPos.z));
      if (lacquerBox) {
        const lb = lacquerBox;
        after(0.45, () => {
          fxSparks(lb.position.clone().setY(0.25), 0xffd27a, 10, 2.8);
          lb.parent?.remove(lb);
        });
        lacquerBox = null;
      }
      after(0.52, () => {
        cue('bladeRing', 0.78);
        fxRing(this.hero.pos.clone().setY(0.08), 0xffe4a0, 2.2, { life: 0.75, width: 0.08, bright: 1.5 } as never);
        setAfterCam([heroPos.x - 2.6, 2.3, heroPos.z + 3.0], [heroPos.x, 1.05, heroPos.z], 34);
      });
    };

    const hooks: TalkHooks = {
      onActionProgress: (frac) => {
        if (!coilSparked && frac >= 0.45) {
          coilSparked = true;
          cue('parry', 0.38);
          fxSparks(throatStop.clone(), 0xffe8a4, 8, 2.8);
        } else if (frac < 0.15) {
          coilSparked = false;
        }
      },
      onActionDone: () => {
        execute();
      },
    };

    const onLine = (idx: number, l: Line) => {
      if (l.action) {
        setAfterCam([bossPos.x + 3.8, 2.15, bossPos.z + gap * 0.92], [bossPos.x, throatY, bossPos.z + gap * 0.42], 34);
      } else if (!executed) {
        if (l.who === 'jiangjin') {
          setAfterCam([heroPos.x + 3.4, 2.35, heroPos.z - 2.6], [heroPos.x, 1.08, heroPos.z], 36);
        } else {
          // Over-hero-shoulder reverse angle keeping kneeling boss cleanly centered between left & right portraits
          setAfterCam([bossPos.x - 3.6, 2.45, bossPos.z + gap + 2.3], [bossPos.x, throatY, bossPos.z + 0.2], 36);
        }
      } else if (l.who === 'jiangjin' && idx > 0) {
        // Solemn post-execution hero angle
        setAfterCam([heroPos.x - 2.4, 2.25, heroPos.z + 2.85], [heroPos.x, 1.08, heroPos.z], 33);
      }
    };

    const cleanup = () => {
      if (!executed) execute();
      if (lacquerBox) { lacquerBox.parent?.remove(lacquerBox); lacquerBox = null; }
      this.hero.scriptPose = null; this.talkTick = null; this.releaseCutCam(); this.kneelingBoss = null;
      const disposeTarget = actor;
      after(0.75, () => {
        disposeTarget.dispose();
        if (bossFoe) { const idx = this.foes.indexOf(bossFoe); if (idx >= 0) this.foes.splice(idx, 1); }
      });
    };

    return { execute, onLine, hooks, cleanup, wasExecuted: () => executed };
  }
  /** act-137 / act-255 debug preview for Ch1–Ch4 boss first-kill kneeling confrontation & interactive Detroit execution slash */
  private async debugBossAfter(ri: number, executeNow = false) {
    if (this.phase === 'title') stopTitle();
    if (this.cards.on) void this.cards.close?.();
    this.prologue = 0; this.forceSpec = null; this.viewSpec = null; this.noArena = false;
    this.region = ri; this.room = REGIONS[ri].rooms; this.locale = REGIONS[ri].bossLocale;
    this.plan = { type: 'boss', locale: REGIONS[ri].bossLocale, reward: null, waves: [] };
    await this.buildRoom(false);
    const exec = this.stageBossAfterScene(ri);
    await frames(2);
    if (executeNow) { exec.execute(); return; }
    await this.talk(CH_AFTER[ri], (idx, l) => {
      exec.onLine(idx, l);
    }, undefined, exec.hooks);
    exec.cleanup();
  }
  private stageCh5ThroatScene() {
    if (this.endCui) { this.endCui.dispose(); this.endCui = null; }
    for (const f of this.foes) { dropTeles(f); f.a.dispose(); }
    this.foes.length = 0;
    const cx = 0, cz = -2.4;
    const cuiPos = V3(cx, 0, cz); this.clamp(cuiPos, 0.7);
    const heroPos = V3(cuiPos.x, 0, cuiPos.z + 2.25); this.clamp(heroPos, 0.5);
    const def = ROSTER.find(d => d.id === 'cx_boss');
    if (def) {
      const a = new BattleActor(def);
      a.place(cuiPos.clone(), Math.atan2(heroPos.x - cuiPos.x, heroPos.z - cuiPos.z));
      a.yaw = Math.atan2(heroPos.x - cuiPos.x, heroPos.z - cuiPos.z);
      trimShadows(a.root, 4);
      this.endCui = a;
    }
    this.hero.pos.copy(heroPos); this.hero.vel.set(0, 0, 0);
    this.hero.a.home.copy(heroPos); this.hero.a.root.position.copy(heroPos);
    this.hero.a.yaw = Math.atan2(cuiPos.x - heroPos.x, cuiPos.z - heroPos.z);
    motionOf(this.hero.a).run = 0;
    // Target point strictly 0.30m in front of Cui Xuan's neck so the gleaming steel blade spans the gap cleanly without clipping!
    const throatStop = V3(cuiPos.x, 0.96, cuiPos.z + 0.30);
    let endT = 0;
    this.hero.scriptPose = () => heroHoldThroatPose(this.hero.a, throatStop, endT);
    this.talkTick = (dt: number) => {
      endT += dt;
      if (this.endCui) { this.endCui.update(dt); cuiKneelDefeatPose(this.endCui, endT); }
    };
    const cutCh5 = (l?: Line) => {
      if (!l || l.who === 'act') {
        this.cutCam([cuiPos.x + 4.4, 2.35, cuiPos.z + 2.55], [cuiPos.x, 0.96, cuiPos.z + 1.08], 36, { drift: [-0.24, -0.04, -0.20], fovDrift: -1.2 });
      } else if (l.who === 'jiangjin') {
        this.cutCam([heroPos.x + 3.4, 2.32, heroPos.z - 2.6], [heroPos.x, 1.08, heroPos.z], 35, { drift: [-0.20, -0.03, 0.18], fovDrift: -1.2 });
      } else {
        this.cutCam([cuiPos.x - 3.6, 2.40, cuiPos.z + 4.55], [cuiPos.x, 0.92, cuiPos.z + 0.15], 35, { drift: [0.22, -0.04, -0.22], fovDrift: -1.2 });
      }
    };
    cutCh5();
    return cutCh5;
  }
  /** act-114 结局实景切换至据点（雪夜断碑 / 黄昏暖窑），附带对应数量刀架、断碑刻痕与众人站位 */
  private async buildEndingHideout(opts: { time: 'night' | 'dusk'; weather: 'snow' | 'clear'; blades: number; cuts: number }) {
    this.hud.on = false;
    this.talkTick = null; this.hero.scriptPose = null;
    if (this.endCui) { this.endCui.dispose(); this.endCui = null; }
    for (const f of this.foes) f.a.dispose(); this.foes.length = 0;
    this.clearNpcs(); this.yard?.dispose(); this.yard = null;
    this.gates?.dispose(); this.gates = null; this.pieces?.dispose(); this.pieces = null;
    this.leaves?.dispose(); this.leaves = null;
    setStage(false);
    const def = hideoutScene({ time: opts.time, weather: opts.weather });
    this.stage = showStage(def, { combat: true });
    Object.assign(PLAY, HIDEOUT.floor);
    this.solids.clear();
    for (const so of hideoutSolids({ rackBuilt: false, forgeBuilt: false, gardenBuilt: false })) this.solids.add({ kind: 'prop', ...so });
    this.stele = new Stele(opts.cuts);
    this.stele.g.position.set(HIDEOUT.stele.x, 0, HIDEOUT.stele.z);
    this.stele.g.rotation.y = HIDEOUT.stele.yaw;
    this.stage.root.add(this.stele.g);
    this.stage.root.add(rackBlades(opts.blades));
    const endProf = profile(), endWid = this.currentWeaponId(endProf);
    const rackUnl: Record<WeaponId, boolean> = opts.blades >= 30
      ? { hanshan: true, thunder: true, frost: true, blunt: true }
      : {
          hanshan: isWeaponUnlocked(endProf, 'hanshan', this.dbgAllWeapons),
          thunder: isWeaponUnlocked(endProf, 'thunder', this.dbgAllWeapons),
          frost: isWeaponUnlocked(endProf, 'frost', this.dbgAllWeapons),
          blunt: isWeaponUnlocked(endProf, 'blunt', this.dbgAllWeapons),
        };
    const endRack = buildCourtyardWeaponRack(rackUnl, endWid);
    endRack.position.set(HIDEOUT.weaponRack.x, 0, HIDEOUT.weaponRack.z);
    endRack.rotation.y = HIDEOUT.weaponRack.yaw;
    this.stage.root.add(endRack);
    this.weaponRackMesh = endRack;
    const dead = isDuwuDead(profile());
    const cast = dead ? (['sunao', 'fengtiebi'] as const) : (['duwu', 'sunao', 'fengtiebi'] as const);
    for (const id of cast) {
      const sp = HIDEOUT.people[id];
      const a = new BattleActor(HIDEOUT_PEOPLE[id]); a.place(V3(sp.x, 0, sp.z), sp.yaw); a.yaw = sp.yaw; trimShadows(a.root, 4);
      const sh = contactShadow(); sh.scale.setScalar(id === 'fengtiebi' ? 0.55 : 0.42); sh.position.set(sp.x, 0.025, sp.z); this.stage.root.add(sh);
      this.npcs.push({ id, x: sp.x, z: sp.z, yaw: sp.yaw, a, sh });
    }
    if (dead) {
      const mem = buildDuwuMemorial();
      mem.position.set(HIDEOUT.people.duwu.x, 0, HIDEOUT.people.duwu.z);
      mem.rotation.y = HIDEOUT.people.duwu.yaw;
      this.stage.root.add(mem);
      this.duwuMemorialMesh = mem;
      if (opts.blades >= 30) {
        const bowl = buildExtraBowl();
        bowl.position.set(7.05, 0, 5.95);
        this.stage.root.add(bowl);
        this.roadExtras.push(bowl);
      }
    }
    this.hero.a.dispose();
    this.hero = new Hero(V3(HIDEOUT.spawn[0], 0, HIDEOUT.spawn[1]), this.wearing);
    this.hero.applyWeapon(endWid, weaponLevel(endProf, endWid));
    this.hero.a.yaw = -0.6;
    this.hud.on = false;
    await frames(2);
  }
  /** act-114 调试入口：直接切第五关藏刀阁预览刀锋抵喉抉择，或直接播放结局 A / B / C */
  private async debugEnding(choice?: 'a' | 'b' | 'c') {
    if (this.phase === 'title') stopTitle();
    if (this.cards.on) void this.cards.close?.();
    this.prologue = 0; this.forceSpec = null; this.viewSpec = null; this.noArena = false;
    this.region = 4; this.room = REGIONS[4].rooms; this.locale = 'cx_vault';
    this.plan = { type: 'boss', locale: 'cx_vault', reward: null, waves: [] };
    await this.buildRoom(false);
    const ch5Cut = this.stageCh5ThroatScene();
    await frames(2);
    if (choice) { await this.ending(choice); return; }
    await this.talk(CH_AFTER[4], (_idx, l) => ch5Cut(l));
    await this.ending();
  }
  /** 11-19 / act-114 剧情改版 (用户：「结局让玩家选」): 刀锋抵喉抉择 + A/B/C 三大实景 3D 结局演出 */
  private async ending(forced?: 'a' | 'b' | 'c') {
    this.hud.on = false; const was = this.phase; this.phase = 'pick';
    const glyph = BOONS.find(b => b.id === 'behead')!.glyph, ids = ['a', 'b', 'c'] as const, col = ['#d8dde8', '#c8b890', '#ffb070'];
    let id: 'a' | 'b' | 'c';
    if (forced) {
      id = forced;
    } else {
      const i = await this.cards.open(ids.map((k, idx) => ({
        boon: { id: `ending_${k}`, school: 'sr', name: ENDING_PICK[idx] ?? k, desc: [ENDING_DESC[idx] ?? '', ''], col: col[idx], glyph, tag: '' } as unknown as Boon,
        tier: idx === 2 ? 2 : 0,
      })));
      id = ids[Math.max(0, Math.min(2, i))];
    }
    seeOnce(`ending_${id}`);
    if (id !== 'b') { seeOnce('cuixuan_dead'); seeOnce('strike_5'); }
    saveProfile();
    this.phase = was;
    const toLines = (arr: Line[]) => arr.map(l => (l.who === 'caption' ? { ...l, who: 'act' } : l));
    const duwuDead = isDuwuDead(profile());
    const endA = duwuDead ? ENDING_A_NO_DUWU : ENDING.a;
    const endC = duwuDead ? ENDING_C_NO_DUWU : ENDING.c;

    if (id === 'a') {
      // Ending A (act-255 de-narrated): lethal draw in vault → 1.75s UI-free snow drift → snowy night Hideout stele 5th strike → spoken lines → walk out gate into snow → poetic epigraph
      this.hero.scriptPose = null; this.talkTick = null;
      this.hero.a.play(new Action('rel', 0.45, 0.32));
      this.flashScreen(0.45, 0xffffff); hitstop(0.14); shake(0.42);
      cue('cutHeavy', 1); cue('snowWind', 0.65);
      if (this.endCui) {
        blood.spray(this.endCui.chest(), V3(0, 0.15, -1), 28, 1.3);
        blood.pool(this.endCui.home.x, this.endCui.home.z, 1.4, 300);
        this.endCui.fall();
        this.cutCam([this.endCui.home.x + 3.4, 2.35, this.endCui.home.z + 3.6], [this.endCui.home.x, 0.55, this.endCui.home.z], 35, { drift: [-0.24, 0.12, 0.32], fovDrift: 1.5 });
      }
      await new Promise(r => after(1.75, () => r(null)));
      await wipeTransit(() => this.buildEndingHideout({ time: 'night', weather: 'snow', blades: 5, cuts: 4 }));
      const st = this.stele;
      if (st) await this.cine(steleStrikeShots(this.cineHost, HIDEOUT.stele, () => st.strike(4)), () => st.strike(4));
      const dw = this.npcs.find(n => n.id === 'duwu');
      if (dw) { dw.yaw = Math.atan2(this.hero.pos.x - dw.x, this.hero.pos.z - dw.z); dw.a.yaw = dw.yaw; }
      await this.talk(toLines(endA.slice(0, 2)));
      const gx = (HIDEOUT.exit.x0 + HIDEOUT.exit.x1) / 2;
      await this.cine(endingWalkShots(
        this.hero, [gx, HIDEOUT.exit.z - 4.4], [gx, HIDEOUT.exit.z + 1.6], 4.2,
        { pos: [gx + 3.8, 4.4, HIDEOUT.exit.z + 1.6], look: [gx, 0.95, HIDEOUT.exit.z - 2.2], fov: 40 },
        { pos: [gx + 3.2, 4.8, HIDEOUT.exit.z + 5.8], look: [gx, 0.95, HIDEOUT.exit.z + 0.6], fov: 40 },
        { at: [[0.3, () => cue('snowWind', 0.72)]] },
      ));
      await this.talk(toLines(endA.slice(2)));
    } else if (id === 'b') {
      // Ending B (act-255 de-narrated): interactive 「归鞘放刀」 swipe lays down 4 Wen-family blades → spoken exchange → UI-free firelight corridor glance → walk out into snow!
      let laid: THREE.Group | null = null;
      const layBladesDown = () => {
        if (laid) return;
        this.hero.scriptPose = null;
        this.hero.a.play(new Action('noto', 0.75, 0.55));
        cue('sheathe', 0.95);
        if (this.stage) {
          laid = buildLaidBlades();
          laid.position.set(this.hero.pos.x, 0.02, this.hero.pos.z - 1.05);
          this.stage.root.add(laid);
          this.roadExtras.push(laid);
          cue('parry', 0.45);
          fxSparks(laid.position.clone().setY(0.18), 0xffe4a0, 12, 2.8);
          this.cutCam([this.hero.pos.x + 2.8, 2.05, this.hero.pos.z + 2.1], [laid.position.x, 0.35, laid.position.z], 34, { drift: [-0.18, -0.02, -0.18], fovDrift: -1.0 });
        }
      };
      await this.talk(toLines(ENDING.b), (_idx, l) => {
        if (l.who === 'jiangjin') {
          layBladesDown();
          this.cutCam([this.hero.pos.x + 3.1, 2.25, this.hero.pos.z - 2.3], [this.hero.pos.x, 1.08, this.hero.pos.z], 35, { drift: [-0.16, -0.02, 0.16], fovDrift: -0.9 });
        } else if (l.who === 'cuixuan' && this.endCui) {
          const cp = this.endCui.home;
          this.cutCam([cp.x - 3.3, 2.32, cp.z + 4.1], [cp.x, 0.95, cp.z + 0.15], 34, { drift: [0.18, -0.03, -0.18], fovDrift: -1.0 });
        }
      }, undefined, {
        onActionDone: () => { layBladesDown(); },
      });
      layBladesDown();
      const gateAt = V3(0, 0.6, PLAY.z1 - 0.8);
      cue('warHorn', 0.9); cue('fire', 0.75);
      fxGlow(gateAt, 0xff6a24, 3.8, 1.5, 2.4);
      fxEmbers(gateAt, 0xff8a30, 22, { r: 2.2, up: 3.4, life: 1.6 });
      fxRing(gateAt.clone().setY(0.1), 0xff4a2a, 3.6, { life: 1.15, width: 0.14, bright: 1.5 } as never);
      this.cutCam([2.4, 2.65, this.hero.pos.z - 1.2], [0, 1.25, PLAY.z1 - 0.6], 37, { drift: [-0.18, 0.04, 0.25], fovDrift: -1.2 });
      await new Promise(r => after(1.45, () => r(null)));
      const fromPos: [number, number] = [this.hero.pos.x, this.hero.pos.z];
      const toPos: [number, number] = [0, Math.min(PLAY.z1 - 0.9, this.hero.pos.z + 5.6)];
      const cui = this.endCui; let ct = 0;
      this.talkTick = null;
      await this.cine(endingWalkShots(
        this.hero, fromPos, toPos, 3.8,
        { pos: [4.2, 3.6, fromPos[1] + 3.4], look: [0, 0.9, fromPos[1] - 0.8], fov: 38 },
        { pos: [3.2, 4.2, toPos[1] + 4.8], look: [0, 0.9, toPos[1] - 1.4], fov: 40 },
        { hold: (p, r) => this.clamp(p, r),
          at: [[0.4, () => cue('snowWind', 0.65)]],
          tickExtra: (_t, dt) => { ct += dt; if (cui) { cui.update(dt); cuiKneelDefeatPose(cui, ct); } } },
      ));
    } else {
      // Ending C (act-255 de-narrated): lethal slash → 1.55s UI-free hold → warm dusk Hideout 3-shot cine → interactive 「解开蒙眼布」 & 「捧起热汤」 swipes!
      this.hero.scriptPose = null; this.talkTick = null;
      this.hero.a.play(new Action('rel', 0.45, 0.32));
      this.flashScreen(0.45, 0xffffff); hitstop(0.14); shake(0.42);
      cue('cutHeavy', 1);
      if (this.endCui) {
        blood.spray(this.endCui.chest(), V3(0, 0.15, -1), 24, 1.2);
        this.endCui.fall();
      }
      await new Promise(r => after(1.55, () => r(null)));
      await wipeTransit(() => this.buildEndingHideout({ time: 'dusk', weather: 'clear', blades: 30, cuts: 5 }));
      // Ending C: hat OFF & portrait matches unhatted unblinded Liu Bai warmly seated by the hearth
      this.hatForcedOff = true;
      this.syncHeroHat();
      // Seat Liu Bai squarely ON Du Wu's wooden bench (5.63, 5.68) facing POT(6.4, 5.4) in the expanded hideout
      const pot = V3(6.4, 0.6, 5.4);
      this.hero.pos.set(5.63, 0, 5.68); this.hero.a.home.copy(this.hero.pos);
      this.hero.a.yaw = Math.atan2(pot.x - 5.63, pot.z - 5.68);
      const dw = this.npcs.find(n => n.id === 'duwu');
      const sa = this.npcs.find(n => n.id === 'sunao');
      if (dw) { dw.x = 7.3; dw.z = 6.4; dw.yaw = Math.atan2(pot.x - dw.x, pot.z - dw.z); dw.a.place(V3(dw.x, 0, dw.z), dw.yaw); dw.sh.position.set(dw.x, 0.025, dw.z); }
      if (sa) { sa.x = 7.5; sa.z = 4.8; sa.yaw = Math.atan2(pot.x - sa.x, pot.z - sa.z); sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z); }
      let fireT = 0, unblind = false, heldBowl: THREE.Group | null = null;
      this.hero.scriptPose = () => heroSitFirePose(this.hero.a, fireT, unblind);
      this.talkTick = (dt: number) => {
        fireT += dt;
        if (dw) npcWarmPose(dw.a, fireT, 0.72);
        if (sa) npcWarmPose(sa.a, fireT + 0.9, 0.56);
      };
      // 3 crisp cinema cuts: 30-blade rack (bladeChorus!) -> 5-cut stele -> warm dusk hearth circle
      const fireCam = safeCam([3.8, 2.4, 7.9], [6.4, 0.8, 5.4], 34);
      await this.cine([
        { dur: 1.45, ease: 'out',
          from: safeCam([HIDEOUT.weaponRack.x + 1.4, 3.0, HIDEOUT.weaponRack.z + 3.8], [HIDEOUT.weaponRack.x, 1.45, HIDEOUT.weaponRack.z], 38),
          to: safeCam([HIDEOUT.weaponRack.x + 1.0, 2.9, HIDEOUT.weaponRack.z + 3.4], [HIDEOUT.weaponRack.x, 1.45, HIDEOUT.weaponRack.z], 36),
          at: [[0.15, () => cue('bladeChorus', 0.95)]],
          tick: (_t, dt) => { this.talkTick?.(dt); this.hero.a.update(dt); this.hero.scriptPose?.(); } },
        { dur: 1.35, ease: 'out',
          from: safeCam([HIDEOUT.stele.x - 0.6, 2.8, HIDEOUT.stele.z + 3.5], [HIDEOUT.stele.x, 1.1, HIDEOUT.stele.z], 36),
          to: safeCam([HIDEOUT.stele.x - 0.4, 2.7, HIDEOUT.stele.z + 3.1], [HIDEOUT.stele.x, 1.1, HIDEOUT.stele.z], 34),
          tick: (_t, dt) => { this.talkTick?.(dt); this.hero.a.update(dt); this.hero.scriptPose?.(); } },
        { dur: 1.25, ease: 'out',
          from: safeCam([3.6, 2.55, 8.2], [6.4, 0.8, 5.4], 36),
          to: fireCam,
          tick: (_t, dt) => { this.talkTick?.(dt); this.hero.a.update(dt); this.hero.scriptPose?.(); } },
      ]);
      const mountWarmBowl = () => {
        if (!heldBowl && this.stage) {
          heldBowl = buildHeldBowl();
          const fDir = V3(Math.sin(this.hero.a.yaw), 0, Math.cos(this.hero.a.yaw));
          heldBowl.position.copy(this.hero.pos).addScaledVector(fDir, 0.34).setY(0.76);
          this.stage.root.add(heldBowl);
          this.roadExtras.push(heldBowl);
          fxSmoke(heldBowl.position.clone().setY(0.86), 0xf8eed8, 6, { r: 0.18, spd: 0.25, up: 0.65, s: 0.16, life: 0.9, alpha: 0.5 });
        }
        this.cutCam([pot.x - 1.9, 2.05, pot.z + 1.95], [pot.x - 0.1, 0.78, pot.z + 0.05], 32, { drift: [0.16, -0.03, -0.16], fovDrift: -1.2 });
      };
      this.cutCam(fireCam.pos, fireCam.look, fireCam.fov, { drift: [0.22, -0.04, -0.22], fovDrift: -1.0 });
      await this.talk(toLines(endC), (_idx, l) => {
        if (l.who === 'jiangjin') mountWarmBowl();
      }, undefined, {
        onActionDone: (l) => {
          if (l.action?.verb === '解开蒙眼布') {
            unblind = true;
            cue('reveal', 0.58);
            fxGlow(this.hero.pos.clone().setY(1.2), 0xffcb78, 1.8, 0.8, 2.6);
          } else if (l.action?.verb === '捧起热汤') {
            mountWarmBowl();
          }
        },
      });
    }

    this.hatForcedOff = false;
    this.talkTick = null; this.hero.scriptPose = null; this.releaseCutCam();
    if (this.endCui) { this.endCui.dispose(); this.endCui = null; }
    this.musicHold = null; this.hud.on = true; this.end(true, id === 'b');
  }
  /** Shared debug/tune-panel helper: preview any act of Du Wu's 4-Act arc, North Three Kingdoms Generals & dual-route endings */
  private previewDuwuArc(stage: 'road1' | 'road2' | 'missing' | 'clue1' | 'clue2' | 'gen3' | 'gen4' | 'die' | 'memorial' | 'endingA' | 'endingC' | 'trueEnding' = 'die'): string | void {
    if (this.phase === 'cine' || this.phase === 'talk') return '过场中，先点下方「跳过剧情」';
    const p = profile();
    if (stage === 'road1' || stage === 'road2') {
      delete p.seen['duwu_dead']; delete p.seen['duwu_die']; delete p.seen['duwu_missing']; delete p.seen['duwu_die_north'];
      delete p.seen[stage === 'road1' ? 'duwu_road_1' : 'duwu_road_2'];
      saveProfile();
      const r = this.jumpRegion(stage === 'road1' ? 0 : 1, 2, 'rest', 'south');
      return 'why' in r ? r.why : undefined;
    }
    if (stage === 'missing') {
      delete p.seen['duwu_dead']; delete p.seen['duwu_die']; delete p.seen['duwu_missing']; delete p.seen['north_unlocked'];
      p.bestRegion = Math.max(p.bestRegion ?? 0, 2);
      p.bonds['duwu'] = Math.max(p.bonds['duwu'] ?? 0, 2);
      saveProfile();
      if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
      void this.enterYard();
      return;
    }
    if (stage === 'clue1' || stage === 'clue2' || stage === 'gen3' || stage === 'gen4') {
      p.seen['north_unlocked'] = 1; p.seen['duwu_missing'] = 1;
      const map = { clue1: [0, 'north_clue_1'], clue2: [1, 'north_clue_2'], gen3: [2, 'north_gen_3'], gen4: [3, 'north_gen_4'] } as const;
      const [ri, key] = map[stage];
      if (ri >= 2) { p.seen['duwu_dead'] = 1; p.seen['duwu_die_north'] = 1; }
      delete p.seen[key];
      saveProfile();
      const r = this.jumpRegion(ri, 2, 'rest', 'north');
      return 'why' in r ? r.why : undefined;
    }
    if (stage === 'die') {
      p.seen['north_unlocked'] = 1; p.seen['duwu_missing'] = 1;
      delete p.seen['duwu_dead']; delete p.seen['duwu_die']; delete p.seen['duwu_die_north']; delete p.seen['north_boss_2'];
      saveProfile();
      const r = this.jumpRegion(1, NORTH_REGIONS[1].rooms, 'boss', 'north');
      if (this.plan && this.plan.waves.length > 1) this.plan.waves = [this.plan.waves[this.plan.waves.length - 1]];
      return 'why' in r ? r.why : undefined;
    }
    if (stage === 'trueEnding') {
      p.seen['duwu_dead'] = 1; p.seen['cuixuan_dead'] = 1; p.seen['north_win'] = 1;
      saveProfile();
      if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
      void this.playNorthEnding('true');
      return;
    }
    p.seen['duwu_dead'] = 1; p.seen['duwu_die'] = 1; p.seen['duwu_die_north'] = 1; p.seen['north_unlocked'] = 1;
    if (stage === 'memorial') {
      delete p.seen['duwu_memorial_intro'];
      p.meal = undefined;
      saveProfile();
      if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
      void this.enterYard();
      return;
    }
    p.seen['duwu_memorial_intro'] = 1;
    saveProfile();
    void this.debugEnding(stage === 'endingA' ? 'a' : 'c');
  }
  /** Shared debug/tune-panel helper: toggle & teleport right before Hideout West-North Second Entrance */
  private previewNorthGate(unlocked = true): string | void {
    if (this.phase === 'cine' || this.phase === 'talk') return '过场中，先点下方「跳过剧情」';
    const p = profile();
    if (unlocked) { p.seen['north_unlocked'] = 1; p.seen['duwu_missing'] = 1; }
    else { delete p.seen['north_unlocked']; delete p.seen['duwu_missing']; delete p.seen['duwu_dead']; }
    saveProfile();
    void (async () => {
      if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
      if (this.room >= 0 || this.phase !== 'yard') await this.enterYard({ time: 'dusk', weather: 'clear' });
      else { this.syncHideoutNpcs(); this.refreshHideoutProps(); }
      const ne = HIDEOUT.northExit, nz = (ne.z0 + ne.z1) * 0.5;
      this.hero.pos.set(ne.x + 2.2, 0, nz);
      this.hero.a.place(this.hero.pos, -Math.PI * 0.5);
      this.cam.set(ne.x + 1.4, 0, nz);
    })();
  }
  private storyNodeIdx = -1;
  private storyNavSync: (() => void) | null = null;
  private pendingStoryJump: (() => void) | null = null;

  /** Jump directly to any chronological story node (auto-finishes an active cutscene/talk cleanly if needed!) */
  private jumpStoryNode(idx: number) {
    const i = ((idx % STORY_TIMELINE.length) + STORY_TIMELINE.length) % STORY_TIMELINE.length;
    this.storyNodeIdx = i;
    this.storyNavSync?.();
    const busy = this.phase === 'cine' || this.phase === 'talk' || this.phase === 'opening' || this.dialogue.on || this.timeline.on || this.cards.on || this.noTalk;
    if (busy) {
      if (this.cards.on) void this.cards.close?.();
      this.pendingStoryJump = () => this.execStoryNode(i);
      this.skipStory();
      return;
    }
    this.pendingStoryJump = null;
    this.execStoryNode(i);
  }
  /** Step +1 / -1 along the 25-node story timeline */
  private stepStoryNode(delta: number) {
    const base = this.storyNodeIdx < 0 ? (delta >= 0 ? -1 : 0) : this.storyNodeIdx;
    this.jumpStoryNode(base + delta);
  }
  private execStoryNode(idx: number) {
    const node = STORY_TIMELINE[idx];
    if (!node) return;
    switch (node.id) {
      case 'pro_ambush': {
        if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
        void this.startPrologue();
        break;
      }
      case 'pro_cuixuan': {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          this.prologue = 4; this.proFalling = false; this.proFightT = 0; this.tut.stop();
          this.room = 3; this.region = 0;
          this.plan = PRO_BOSS; this.locale = PRO_BOSS.locale; this.forceSpec = { ...PRO_BOSS_SPEC };
          await this.buildRoom(false);
          this.forceSpec = null;
        })();
        break;
      }
      case 'pro_wake': {
        void (async () => {
          if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
          await this.playKilnWake();
        })();
        break;
      }
      case 'arr_feng': void this.previewFieldNewcomer('fengtiebi'); break;
      case 'arr_hy': void this.previewFieldNewcomer('huanyue'); break;
      case 'arr_lz': void this.previewFieldNewcomer('luzhao'); break;
      case 'bond_1': void this.playDuwuBondNode(0); break;
      case 'road_1': this.previewDuwuArc('road1'); break;
      case 'bond_2': void this.playDuwuBondNode(1); break;
      case 'road_2': this.previewDuwuArc('road2'); break;
      case 'bond_3': void this.playDuwuBondNode(2); break;
      case 'south_ch3_before': this.playSouthCh3BossBeforeNode(); break;
      case 'bond_4': void this.playDuwuBondNode(3); break;
      case 'gate_locked': this.previewNorthGate(false); break;
      case 'duwu_missing': this.previewDuwuArc('missing'); break;
      case 'gate_unlocked': this.previewNorthGate(true); break;
      case 'clue_1': this.previewDuwuArc('clue1'); break;
      case 'n1_before': this.playNorthBossBeforeNode(0); break;
      case 'n1_after': void this.playNorthBossAfterNode(0); break;
      case 'clue_2': this.previewDuwuArc('clue2'); break;
      case 'duwu_die_north': this.previewDuwuArc('die'); break;
      case 'n2_after': void this.playNorthBossAfterNode(1); break;
      case 'memorial': this.previewDuwuArc('memorial'); break;
      case 'north_gen_3': this.previewDuwuArc('gen3'); break;
      case 'n3_before': this.playNorthBossBeforeNode(2); break;
      case 'n3_after': void this.playNorthBossAfterNode(2); break;
      case 'north_gen_4': this.previewDuwuArc('gen4'); break;
      case 'n4_before': this.playNorthBossBeforeNode(3); break;
      case 'n4_after': void this.playNorthBossAfterNode(3); break;
      case 'north_ending': {
        const p = profile(); p.seen['duwu_dead'] = 1; p.seen['north_win'] = 1; saveProfile();
        if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
        void this.playNorthEnding('north');
        break;
      }
      case 'ending_a': this.previewDuwuArc('endingA'); break;
      case 'ending_c': this.previewDuwuArc('endingC'); break;
      case 'true_ending': this.previewDuwuArc('trueEnding'); break;
    }
  }
  /** act-246 / act-253: Play Du Wu hearth bond scene 0..3 with live 2-shot camera coverage, warm bgm_kiln scoring, and reactive 3D choice acting */
  private async playDuwuBondInteractive(bi: number) {
    const lines = DUWU_BONDS[bi];
    if (!lines?.length) return;
    const dwP = HIDEOUT.people.duwu;
    const dw = this.npcs.find(n => n.id === 'duwu');
    this.hero.pos.set(dwP.x - 1.55, 0, dwP.z + 0.55);
    this.hero.a.place(this.hero.pos, Math.atan2(dwP.x - this.hero.pos.x, dwP.z - this.hero.pos.z));
    let dwLean = 0, dwLeanWant = 0;
    this.talkTick = (dt: number) => {
      dwLean += (dwLeanWant - dwLean) * Math.min(1, dt * 4);
      if (dw && Math.abs(dwLean) > 0.01 && dw.a.bones.spine) dw.a.bones.spine.rotation.x += 0.12 * dwLean;
    };
    this.noTalk = true;
    this.musicHold = 'bgm_kiln';
    void audio.playMusic('bgm_kiln', 1.1);
    const cutHearth = (mode: 'two' | 'hero' | 'duwu') => {
      if (mode === 'hero') {
        this.cutCam([dwP.x - 4.1, 2.75, dwP.z + 3.35], [this.hero.pos.x * 0.65 + dwP.x * 0.35, 0.96, this.hero.pos.z * 0.65 + dwP.z * 0.35], 37, { drift: [0.14, -0.02, -0.14], fovDrift: -0.8 });
      } else if (mode === 'duwu') {
        this.cutCam([dwP.x - 3.9, 2.82, dwP.z + 3.55], [dwP.x * 0.7 + this.hero.pos.x * 0.3, 0.98, dwP.z * 0.7 + this.hero.pos.z * 0.3], 37, { drift: [0.14, -0.02, -0.15], fovDrift: -0.8 });
      } else {
        this.cutCam([dwP.x - 4.45, 3.05, dwP.z + 3.85], [dwP.x - 0.65, 0.92, dwP.z + 0.15], 38, { drift: [0.16, -0.03, -0.18], fovDrift: -0.8 });
      }
    };
    try {
      cutHearth('two');
      await frames(2);
      await this.talk(lines, (idx, l) => {
        if (idx === 0) cutHearth('two');
        else if (l.who === 'jiangjin') cutHearth('hero');
        else cutHearth('duwu');
      }, (opt) => {
        if (opt.id) { seeOnce('choice_' + opt.id); saveProfile(); }
        if (opt.id === 'bond1_warm' || opt.id === 'bond2_care') {
          dwLeanWant = 0.75;
          fxEmbers(V3(dwP.x + 0.45, 0.55, dwP.z - 0.35), 0xffb858, 12, { r: 0.55, up: 1.5, life: 0.85 });
          cutHearth('two');
        } else if (opt.id === 'bond1_cold' || opt.id === 'bond2_refuse') {
          dwLeanWant = -0.35;
          cutHearth('hero');
        }
      });
    } finally {
      this.talkTick = null;
      this.releaseCutCam();
      this.musicHold = null;
      if (!this.storySkip && !this.pendingStoryJump) this.music();
      this.noTalk = false;
    }
  }
  /** act-252 / act-253: Story Director preview for the 3 authentic in-world field newcomer encounter cutscenes —
   *  pre-locks fitting character BGM before room build, builds real onward() doorways, and opens exits cleanly afterward! */
  private async previewFieldNewcomer(which: 'fengtiebi' | 'huanyue' | 'luzhao') {
    const p = profile();
    delete p.seen['met_' + which];
    saveProfile();
    if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
    const bgm = FIELD_NEWCOMER_BGM[which];
    this.musicHold = bgm;
    void audio.playMusic(bgm, 0.9);
    this.prologue = 0; this.viewSpec = null; this.noArena = false; this.route = 'south';
    this.visited = [];
    this.skipRoomIntro = true;
    if (which === 'fengtiebi') {
      this.region = 0; this.room = 1; this.locale = 'hj_village';
      this.plan = { type: 'fight', locale: 'hj_village', reward: null, waves: [] };
      this.forceSpec = { locale: 'hj_village', time: 'dusk', weather: 'clear', seed: 101 };
    } else if (which === 'huanyue') {
      this.region = 0; this.room = REGIONS[0].rooms; this.locale = 'hj_temple';
      this.plan = { type: 'boss', locale: 'hj_temple', reward: null, waves: [] };
      this.forceSpec = { locale: 'hj_temple', time: 'dusk', weather: 'clear', seed: 107 };
    } else {
      this.region = 1; this.room = 2; this.locale = 'ly_road';
      this.plan = { type: 'fight', locale: 'ly_road', reward: null, waves: [] };
      this.forceSpec = { locale: 'ly_road', time: 'night', weather: 'clear', season: 'autumn', seed: 203 };
    }
    await this.buildRoom(false);
    this.forceSpec = null;
    this.phase = 'doors';
    this.waveGen++;
    if (this.hero) {
      const sp = this.grid ? V3(...this.grid.nearestFloor(-1.2, 1.4)) : V3(-1.2, 0, 1.4);
      this.clamp(sp, 0.65);
      this.hero.pos.copy(sp);
      this.hero.a.place(sp, 0.4);
    }
    await frames(2);
    await this.playFieldNewcomerEncounter(which);
    if (!this.storySkip && !this.pendingStoryJump) {
      if (this.pieces) for (const q of this.pieces.pieces) if (q.kind === 'door') this.pieces.openPiece(q);
      if (this.nextRooms.length) this.openDoors();
    }
  }
  /** act-246: Story Director preview for the 3 hideout newcomer arrival cutscenes (legacy hideout helper) */
  private async previewArrivalZone(zone: HideoutZoneId) {
    const p = profile();
    delete p.seen[HIDEOUT_ZONES[zone].flag];
    delete p.seen['greet_' + HIDEOUT_ZONES[zone].npc];
    if (zone === 'forge') { recordStageProgress(p, 0, 2); }
    else if (zone === 'rack') { p.seen['build_forge'] = 1; recordStageProgress(p, 1, 0); }
    else { p.seen['build_forge'] = 1; p.seen['build_rack'] = 1; recordStageProgress(p, 1, 3); }
    saveProfile();
    if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
    if (this.room >= 0 || this.phase !== 'yard') await this.enterYard({ time: 'dusk', weather: 'clear' });
    else { this.syncHideoutNpcs(); this.refreshHideoutProps(); }
    await frames(2);
    await this.buildHideoutZone(zone);
  }
  /** Play Hideout Du Wu bond scene 0..3 right in front of his warm stove */
  private async playDuwuBondNode(bi: number) {
    const lines = DUWU_BONDS[bi];
    if (!lines?.length) return;
    const p = profile();
    delete p.seen['duwu_dead']; delete p.seen['duwu_die']; delete p.seen['duwu_missing']; delete p.seen['north_unlocked'];
    p.bonds['duwu'] = Math.max(p.bonds['duwu'] ?? 0, bi + 1);
    saveProfile();
    if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
    if (this.room >= 0 || this.phase !== 'yard') await this.enterYard({ time: 'dusk', weather: 'clear' });
    else { this.syncHideoutNpcs(); this.refreshHideoutProps(); }
    await this.playDuwuBondInteractive(bi);
  }
  /** Jump straight to South Act 3 White Gate Boss (Feng Han) pre-fight cutscene (skipping trash wave, Du Wu alive!) */
  private playSouthCh3BossBeforeNode() {
    const p = profile();
    delete p.seen['duwu_dead']; delete p.seen['duwu_die']; delete p.seen['duwu_missing']; delete p.seen['ch3_boss'];
    saveProfile();
    this.jumpRegion(2, REGIONS[2].rooms, 'boss', 'south');
    if (this.plan && this.plan.waves.length > 1) this.plan.waves = [this.plan.waves[this.plan.waves.length - 1]];
  }
  /** Jump straight to North Act 1..4 Boss pre-fight cutscene (skipping trash wave) */
  private playNorthBossBeforeNode(ri: 0 | 1 | 2 | 3) {
    const p = profile();
    p.seen['north_unlocked'] = 1; p.seen['duwu_missing'] = 1;
    delete p.seen[`north_boss_${ri + 1}`];
    if (ri >= 2) { p.seen['duwu_dead'] = 1; p.seen['duwu_die_north'] = 1; }
    saveProfile();
    this.jumpRegion(ri, NORTH_REGIONS[ri].rooms, 'boss', 'north');
    if (this.plan && this.plan.waves.length > 1) this.plan.waves = [this.plan.waves[this.plan.waves.length - 1]];
  }
  /** act-255: Stage defeated North Act 1..4 Boss kneeling in front of Liu Bai with interactive Detroit execution swipe! */
  private async playNorthBossAfterNode(ri: 0 | 1 | 2 | 3) {
    const lines = NORTH_AFTER[ri];
    if (!lines?.length) return;
    if (this.phase === 'title') { stopTitle(); this.hud.on = true; }
    if (this.cards.on) void this.cards.close?.();
    const reg = NORTH_REGIONS[ri];
    this.musicHold = 'bgm_afterkill';
    void audio.playMusic('bgm_afterkill', 0.9);
    this.prologue = 0; this.forceSpec = null; this.viewSpec = null; this.noArena = false;
    this.visited = []; this.skipRoomIntro = true;
    this.route = 'north'; this.region = ri; this.room = reg.rooms; this.locale = reg.bossLocale;
    this.plan = { type: 'boss', locale: reg.bossLocale, reward: null, waves: [] };
    await this.buildRoom(false);
    const exec = this.stageBossAfterScene(ri, { route: 'north' });
    await frames(2);
    await this.talk(lines, (idx, l) => exec.onLine(idx, l), undefined, exec.hooks);
    exec.cleanup();
    if (!this.storySkip && !this.pendingStoryJump && this.nextRooms.length) {
      if (this.pieces) for (const q of this.pieces.pieces) if (q.kind === 'door') this.pieces.openPiece(q);
      this.musicHold = 'bgm_calm';
      void audio.playMusic('bgm_calm', 1.6);
      this.openDoors();
    } else {
      this.musicHold = null;
    }
  }
  /** act-255: De-narrated North Route Ending & Dual-Route True Ending (「孤刃照雪」 — silent dusk hearth push-in + interactive 「摘下蒙眼布」 swipe!) */
  private async playNorthEnding(mode: 'auto' | 'north' | 'true' = 'auto') {
    const p = profile();
    const isTrue = mode === 'true' ? true : mode === 'north' ? false : (!!p.seen['cuixuan_dead'] || p.wins > 0);
    const toLines = (arr: Line[]) => arr.map(l => (l.who === 'caption' ? { ...l, who: 'act' } : l));
    const lines = toLines(isTrue ? TRUE_ENDING : NORTH_ENDING);
    this.hud.on = false;
    this.musicHold = 'bgm_afterkill';
    void audio.playMusic('bgm_afterkill', 1.2);
    await wipeTransit(() => this.enterYard({ time: 'dusk', weather: 'snow' }));
    this.musicHold = 'bgm_afterkill';
    void audio.playMusic('bgm_afterkill', 1.0);
    this.noTalk = true;
    this.hatForcedOff = isTrue;
    this.syncHeroHat();
    // Stage Liu Bai and Sun Ao beside Du Wu's memorial hearth (+ steaming extra bowl for True Ending!)
    const dwP = HIDEOUT.people.duwu;
    this.hero.pos.set(dwP.x - 1.55, 0, dwP.z + 0.55);
    this.hero.a.place(this.hero.pos, Math.atan2(dwP.x - this.hero.pos.x, dwP.z - this.hero.pos.z));
    const sa = this.npcs.find(n => n.id === 'sunao') ?? null;
    if (sa) {
      sa.x = dwP.x - 0.55; sa.z = dwP.z - 1.35; sa.yaw = Math.atan2(this.hero.pos.x - sa.x, this.hero.pos.z - sa.z);
      sa.a.place(V3(sa.x, 0, sa.z), sa.yaw); sa.sh.position.set(sa.x, 0.025, sa.z);
    }
    let extraBowl: THREE.Group | null = null;
    let heldBowl: THREE.Group | null = null;
    if (isTrue && this.stage) {
      extraBowl = buildExtraBowl();
      extraBowl.position.set(dwP.x - 0.35, 0.42, dwP.z + 0.15);
      this.stage.root.add(extraBowl);
    }
    let endT = 0, unblind = false, steamAcc = 0;
    if (isTrue) {
      this.hero.scriptPose = () => heroSitFirePose(this.hero.a, endT, unblind);
    }
    this.talkTick = (dt: number) => {
      endT += dt;
      if (sa) npcWarmPose(sa.a, endT, 0.55);
      if (extraBowl) {
        steamAcc += dt;
        if (steamAcc >= 0.28) {
          steamAcc = 0;
          fxSmoke(extraBowl.position.clone().setY(0.55), 0xf8eed8, 2, { r: 0.14, spd: 0.22, up: 0.55, s: 0.16, life: 0.85, alpha: 0.48 });
        }
      }
    };
    // Silent dusk establishing dolly over the memorial hearth & steaming bowl before Sun Ao speaks!
    await this.cine([{
      dur: 1.65, ease: 'inOut',
      from: safeCam([dwP.x - 4.8, 3.25, dwP.z + 4.2], [dwP.x - 0.55, 0.82, dwP.z - 0.1], 36),
      to: safeCam([dwP.x - 4.1, 2.85, dwP.z + 3.45], [dwP.x - 0.55, 0.85, dwP.z - 0.15], 34),
      at: [[0, () => { cue('snowWind', 0.42); }]],
      tick: (_t, dt) => { this.talkTick?.(dt); this.hero.a.update(dt); this.hero.scriptPose?.(); },
    }]);
    this.cutCam([dwP.x - 4.1, 2.85, dwP.z + 3.45], [dwP.x - 0.55, 0.85, dwP.z - 0.15], 34, { drift: [0.18, -0.04, -0.22], fovDrift: -1.1 });
    await this.talk(lines, undefined, undefined, {
      onActionDone: (l) => {
        if (l.action?.verb === '摘下蒙眼布') {
          unblind = true;
          cue('reveal', 0.62);
          fxGlow(this.hero.pos.clone().setY(1.15), 0xffcb78, 1.8, 0.85, 2.6);
          if (!heldBowl && this.stage) {
            heldBowl = buildHeldBowl();
            const fDir = V3(Math.sin(this.hero.a.yaw), 0, Math.cos(this.hero.a.yaw));
            heldBowl.position.copy(this.hero.pos).addScaledVector(fDir, 0.34).setY(0.76);
            this.stage.root.add(heldBowl);
          }
          this.cutCam([dwP.x - 3.05, 2.15, dwP.z + 2.35], [this.hero.pos.x + 0.15, 0.92, this.hero.pos.z], 31, { drift: [0.14, -0.02, -0.16], fovDrift: -1.1 });
        }
      },
    });
    if (extraBowl) extraBowl.parent?.remove(extraBowl);
    const hb = heldBowl as THREE.Group | null;
    if (hb) hb.parent?.remove(hb);
    this.hero.scriptPose = null;
    this.talkTick = null;
    this.releaseCutCam();
    this.hatForcedOff = false;
    this.noTalk = false;
    this.musicHold = null;
    if (isTrue) { seeOnce('true_ending'); saveProfile(); }
    this.hud.on = true;
    this.end(true);
  }
  private end(win: boolean, spared = false) {
    this.phase = 'end'; this.bankRun(win); audio.stopMusic(2.0); cue(win ? 'stingWin' : 'stingLose', 1);
    after(0.4, async () => {
      this.hud.on = false;
      await this.openHaulSummary(win, spared);
      this.hud.on = true; void wipeTransit(() => this.enterYard());
    });
  }
  // ------------------------------------------------------------ frame
  /** act-165: Crisp 0-frame cinema hard-cut with subtle live camera breathing/push (never sluggish cross-room glides or frozen stop-motion) */
  private cutCam(
    pos: V,
    look: V,
    fov: number,
    opts?: { drift?: V; lookDrift?: V; fovDrift?: number; raw?: boolean },
  ) {
    const c = opts?.raw ? { pos, look, fov } : safeCam(pos, look, fov);
    const base0 = V3(...c.pos), look0 = V3(...c.look);
    const dPos = opts?.drift ? V3(...opts.drift) : V3(0, 0, 0);
    const dLook = opts?.lookDrift ? V3(...opts.lookDrift) : V3(0, 0, 0);
    const dFov = opts?.fovDrift ?? 0;
    this.camOverride = { base: base0.clone(), look: look0.clone(), fov: c.fov };
    shot('talkCut', (t) => {
      const k = 1 - Math.exp(-t * 0.32);
      return {
        base: V3(base0.x + dPos.x * k, base0.y + dPos.y * k, base0.z + dPos.z * k),
        look: V3(look0.x + dLook.x * k, look0.y + dLook.y * k, look0.z + dLook.z * k),
        fov: c.fov + dFov * k,
      };
    }, { cut: true, speed: 40 });
  }
  private releaseCutCam(cut = false, speed = 8) {
    this.camOverride = null;
    shot('act', () => this.camPose(), { cut, speed });
  }
  private duwuBondedThisVisit = false;
  /** act-165 / act-174 / act-177 / dual-route: Hideout departure 3D put-on-hat ceremony (supports South Gate & West-North Gate) */
  private departAnim: { t: number; dur: number; hold: number; lifted: boolean; seated: boolean; freezeK: number | null; resolve: () => void } | null = null;
  private departZoom = 0;
  private async playDepartHatCeremony(opts?: { preview?: boolean; freezeK?: number; route?: RouteId; region?: number; mode?: RunMode; fromTrail?: HideoutTrail }) {
    if (this.phase === 'leaving' && !opts?.preview) return;
    const h = this.hero;
    if (!h) return;
    const route: RouteId = opts?.route ?? 'south';
    const startRegion = opts?.region ?? 0;
    const mode: RunMode = opts?.mode ?? 'chapter';
    const trail = opts?.fromTrail ?? null;
    const E = HIDEOUT.exit, NE = HIDEOUT.northExit;
    const hasConicalHat = !!h.a.bones.hat && (
      this.wearing.id === 'fine_hat' || this.wearing.id === 'fine_hat_classic' ||
      this.wearing.id === 'fine_snow' || this.wearing.id === 'fine_obsidian' ||
      this.wearing.id === 'slim_hat' || this.wearing.id === 'slim_veil'
    );
    if (!hasConicalHat && !opts?.preview) {
      this.phase = 'leaving'; this.syncHeroHat(); WIPE.look = 'bamboo';
      if (trail) {
        h.vel.set(Math.sin(trail.departYaw) * TUNE.heroSpeed * 0.8, 0, Math.cos(trail.departYaw) * TUNE.heroSpeed * 0.8);
      } else if (route === 'north') h.vel.set(-TUNE.heroSpeed * 0.8, 0, 0);
      else h.vel.set(0, 0, TUNE.heroSpeed * 0.8);
      after(0.35, () => { void wipeTransit(() => this.startRun(true, route, startRegion, mode)); });
      return;
    }
    this.phase = 'leaving';
    this.donningHat = true;
    this.hud.on = false;
    this.banner.hide();
    this.hideHideoutLabels();
    this.hideWorldPlates();
    this.exitGlow?.dispose(); this.exitGlow = null;
    this.northExitGlow?.dispose(); this.northExitGlow = null;
    for (const { glow } of this.trailGlows.values()) glow.dispose();
    this.trailGlows.clear();
    this.inp.latch(false);
    // Keep Liu Bai right where she stopped at the trail fork end (zero lateral teleport)
    if (trail) {
      h.vel.set(0, 0, 0);
      h.a.home.copy(h.pos); h.a.root.position.copy(h.pos);
      h.a.yaw = trail.dir === 'w' ? -0.35 : trail.dir === 'e' ? 0.35 : 0.14;
    } else if (route === 'north') {
      const gz = Math.max(NE.z0 + 0.25, Math.min(NE.z1 - 0.25, opts?.preview ? (NE.z0 + NE.z1) * 0.5 : h.pos.z));
      const gx = opts?.preview ? NE.x + 0.15 : Math.max(h.pos.x, NE.x + 0.06);
      h.pos.set(gx, 0, gz); h.vel.set(0, 0, 0);
      h.a.home.copy(h.pos); h.a.root.position.copy(h.pos);
      h.a.yaw = -0.35;
    } else {
      const gx = Math.max(E.x0 + 0.25, Math.min(E.x1 - 0.25, opts?.preview ? (E.x0 + E.x1) * 0.5 : h.pos.x));
      const gz = opts?.preview ? E.z - 0.12 : Math.min(h.pos.z, E.z - 0.04);
      h.pos.set(gx, 0, gz); h.vel.set(0, 0, 0);
      h.a.home.copy(h.pos); h.a.root.position.copy(h.pos);
      h.a.yaw = 0.14;
    }
    motionOf(h.a).run = 0;
    // NO hard camera cut — smoothly glide & lower the yard camera into a low 3/4 front view via camPose() departZoom!
    this.camOverride = null;
    const dur = 1.25, hold = 0.28;
    const initK = opts?.freezeK != null ? Math.max(0, Math.min(1, opts.freezeK)) : 0;
    h.scriptPose = () => {
      const da = this.departAnim;
      const k = da ? (da.freezeK != null ? da.freezeK : Math.min(1, da.t / da.dur)) : 1;
      heroPutHatPose(h.a, k);
    };
    heroPutHatPose(h.a, initK);
    if (opts?.freezeK != null) {
      this.departZoom = 1;
      this.departAnim = { t: initK * dur, dur, hold, lifted: true, seated: true, freezeK: initK, resolve: () => {} };
      return;
    }
    await new Promise<void>(resolve => {
      this.departAnim = { t: 0, dur, hold, lifted: false, seated: false, freezeK: null, resolve };
    });
    if (opts?.preview) return;
    // Hat is now 100% seated cleanly on her crown — NOW trigger the bamboo loading wipe and restore HUD for combat!
    this.departAnim = null;
    if (h.a.bones.hat) {
      h.a.bones.hat.visible = true;
      if (h.a.bones.hat.rest) { h.a.bones.hat.position.copy(h.a.bones.hat.rest.p); h.a.bones.hat.rotation.copy(h.a.bones.hat.rest.r); }
    }
    if (h.a.bones.weapon) h.a.bones.weapon.visible = true;
    h.scriptPose = null;
    WIPE.look = 'bamboo';
    void wipeTransit(() => { this.departZoom = 0; this.hud.on = true; return this.startRun(true, route, startRegion, mode); });
  }
  /** debug / captures: a fixed camera (__dh.cam([x,y,z],[lx,ly,lz],fov) / __dh.cam(null)) */
  camOverride: { base: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private menuCamTarget: 'none' | 'forge' | 'altar' | 'hearth' = 'none';
  private menuCamKind: 'none' | 'forge' | 'altar' | 'hearth' | 'horizon' | 'pauseHero' = 'none';
  private menuCamK = 0;
  private ultCamK = 0;
  /** A19: the ult's closing shot, how far the camera is into it (0..1), its slow creep; ultFree = the hold after the pay-off, when
   *  the keys are hers again (anything pressed ends the closing pose) */
  private ultShot: { base: THREE.Vector3; look: THREE.Vector3; fov: number; low: boolean } | null = null;
  private ultShotK = 0; private ultShotPush = 0; private ultFree = false;
  private ultClose: { stop: () => void } | null = null;
  private pauseSavedYaw: number | null = null;
  private pauseShot: { base: THREE.Vector3; look: THREE.Vector3; fov: number; depth: number; targetYaw: number } | null = null;
  private wasHidingFieldActors = false;
  /** Compute a stable full-body right-third medium shot for the frameless pause freeze-frame:
   *  never behind the south wall, never blocked by props, never close-up, and picks a 3/4 yaw so her sword/arm never obscures her face or torso. */
  private pickPauseHeroShot(h: Hero) {
    const hp = h.pos, hy = h.y || 0;
    const D = 6.75, shiftRight = 1.24, fov = 34;
    const camY0 = hy + (hy > 0.35 ? 1.85 : 2.02);
    const lookY = hy + 0.98;
    const g = this.grid;
    const southZ = g ? Math.min(PLAY.z1, southFloorEdge(g)) : PLAY.z1;
    const occ = this.stage?.occHeight;
    const cands = [0, -0.28, 0.28, -0.58, 0.58, -0.92, 0.92, -1.24, 1.24, -1.52, 1.52];
    let best = { cost: 1e9, az: 0, base: V3(), look: V3() };
    for (const az of cands) {
      const dx = Math.sin(az), dz = Math.cos(az);
      const rx = Math.cos(az), rz = -Math.sin(az);
      const bx = hp.x + dx * D - rx * shiftRight;
      const bz = hp.z + dz * D - rz * shiftRight;
      const lx = hp.x - rx * shiftRight;
      const lz = hp.z - rz * shiftRight;
      let cost = Math.abs(az) * 1.4;
      if (bx < PLAY.x0 + 0.6 || bx > PLAY.x1 - 0.6 || bz < PLAY.z0 + 0.6) cost += 120;
      if (bz > southZ - 0.72) cost += 160;
      if (g && g.at(bx, bz) === OUT) cost += 90;
      const openFloor = !!g && g.at(bx, bz) !== OUT && g.sightOpen(hp.x, hp.z, bx, bz);
      const bleed = (x: number, z: number) => openFloor && (g!.at(x + 1.7, z) === OUT || g!.at(x - 1.7, z) === OUT || g!.at(x, z + 1.7) === OUT || g!.at(x, z - 1.7) === OUT);
      const rayL = Math.max(0.5, Math.hypot(bx - hp.x, bz - hp.z));
      const ux = (bx - hp.x) / rayL, uz = (bz - hp.z) / rayL;
      const yF = hy + 0.08, yW = hy + 1.0, yH = hy + 1.82;
      const blockCost = (s: number, top: number) => {
        const k = Math.max(0, Math.min(1, s / rayL));
        return top > yH + (camY0 - yH) * k - 0.08 ? 100 : top > yW + (camY0 - yW) * k - 0.10 ? 24 : top > yF + (camY0 - yF) * k - 0.12 * k ? 8 : 0;
      };
      if (occ) {
        if (occ(bx, bz) > camY0 - 0.25 && !bleed(bx, bz)) cost += 100;
        for (let s = 0.55; s < rayL - 0.15; s += 0.4) {
          const sx = hp.x + ux * s, sz = hp.z + uz * s;
          if (bleed(sx, sz)) continue;
          cost += blockCost(s, occ(sx, sz));
          if (cost >= best.cost) break;
        }
      }
      if (cost < best.cost) {
        for (const sd of this.solids.list) {
          if (!sd.on) continue;
          const proj = (sd.x - hp.x) * ux + (sd.z - hp.z) * uz;
          if (proj < 0.3 || proj > rayL + 0.3) continue;
          const perp = Math.hypot(sd.x - (hp.x + ux * proj), sd.z - (hp.z + uz * proj));
          if (perp > Math.max(sd.r || 0, sd.hx || 0, sd.hz || 0) + 0.35 + 0.7 * Math.max(0, proj / rayL - 0.5)) continue;
          cost += blockCost(Math.min(proj, rayL), (sd.baseY ?? 0) + Math.min(sd.maxY ?? 2.6, 4));
          if (cost >= best.cost) break;
        }
      }
      if (cost < best.cost) {
        best = { cost, az, base: V3(bx, camY0, bz), look: V3(lx, lookY, lz) };
      }
    }
    if (best.cost >= 90) {
      // Corner fallback: elevate gently over the 2.38m perimeter wall while keeping full-body medium framing
      best.base.y = Math.max(best.base.y, hy + 3.45);
    }
    // Choose a heroic 3/4 yaw facing the left menu that keeps the sword/right arm cleanly to the side instead of across her face or poking into the lens
    const savedYaw = h.a.root.rotation.y;
    const camDir = V3(best.base.x - hp.x, 0, best.base.z - hp.z).normalize();
    const headP = V3(), bladeP = V3(), handP = V3();
    const yawCands = [best.az - 0.44, best.az + 0.46, best.az - 0.86, best.az + 0.86];
    let bestYaw = best.az - 0.44, bestYawScore = 1e9;
    const bladeBone = h.a.bones.blade ?? h.a.bones.weapon;
    const handBone = h.a.bones.foreR ?? h.a.bones.armR;
    for (let ci = 0; ci < yawCands.length; ci++) {
      const cy = yawCands[ci];
      h.a.root.rotation.y = cy;
      h.a.root.updateMatrixWorld(true);
      headP.copy(h.a.head());
      let sc = ci * 0.15; // slight preference for facing left toward the menu
      const checkPt = (bone: THREE.Object3D | undefined, weight: number, tipOff = 0) => {
        if (!bone) return;
        bone.getWorldPosition(bladeP);
        if (tipOff > 0) {
          // Sample along the blade length (+Y in blade local space) to catch extended slashes pointing at the lens
          handP.set(0, tipOff, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
          bladeP.add(handP);
        }
        const toCam = (bladeP.x - hp.x) * camDir.x + (bladeP.z - hp.z) * camDir.z;
        const lateral = Math.abs((bladeP.x - hp.x) * (-camDir.z) + (bladeP.z - hp.z) * camDir.x);
        // Penalize blade/arm jutting straight toward the camera or crossing in front of the head/chest centerline
        if (toCam > 0.25) sc += (toCam - 0.25) * 2.2 * weight;
        if (toCam > 0.05 && lateral < 0.32 && bladeP.y > hy + 0.85) sc += (0.32 - lateral) * 4.0 * weight;
      };
      checkPt(bladeBone, 1.0, 0);
      checkPt(bladeBone, 1.2, 0.85);
      checkPt(handBone, 0.8, 0);
      if (sc < bestYawScore) { bestYawScore = sc; bestYaw = cy; }
    }
    h.a.root.rotation.y = savedYaw;
    h.a.root.updateMatrixWorld(true);
    const depth = best.base.distanceTo(V3(hp.x, hy + 1.0, hp.z));
    return { base: best.base, look: best.look, fov, depth, targetYaw: bestYaw };
  }
  private camPose() {
    if (this.camOverride) return { base: this.camOverride.base.clone(), look: this.camOverride.look.clone(), fov: this.camOverride.fov };
    if (this.heardWalk && this.heard) return this.heardPose();   // (12-05 the black walk: low behind her)
    if (this.giantHand?.active && this.giantHandCam) return { base: this.giantHandCam.base.clone(), look: this.giantHandCam.look.clone(), fov: this.giantHandCam.fov };
    // the yard's costume rack: the camera leans in (half the distance) so the models can be looked at
    // (11-18: a later region's boss coming in — the camera draws back a while so he and the back of his room are in the frame together)
    // (act-174 / act-177: smooth in-place glide & pitch-down to low 3/4 portrait while Liu Bai puts on her conical hat — NO hard cut, full visibility of hands & face!)
    const dz = this.departZoom;
    const n = this.yard?.near ?? 0, k = (1 - 0.55 * n) * (1 + 0.08 * this.crowd) * (1 + 0.32 * this.bossLook) * (1 - 0.38 * this.tutCam);
    const base = this.cam.clone().add(V3(0, TUNE.camH * k, TUNE.camD * k)), look = this.cam.clone().add(V3(0, 0.6 + 0.5 * n, 0));
    let fov = TUNE.camFov;
    if (dz > 0.001 && this.hero) {
      const hp = this.hero.pos;
      const e = dz * dz * (3 - 2 * dz);
      const portBase = V3(hp.x + 1.05, 2.35, hp.z + 4.45);
      const portLook = V3(hp.x, 1.38, hp.z);
      base.lerp(portBase, e);
      look.lerp(portLook, e);
      fov = TUNE.camFov + (34 - TUNE.camFov) * e;
    }
    // (11-19 用户：「镜头要拉近一下」: a lesson pulls the camera in on her, eased in and back out)
    if (this.tutCam > 0.001 && this.hero) { const hp = this.hero.pos, d = V3(hp.x - this.cam.x, 0, hp.z - this.cam.z).multiplyScalar(this.tutCam); base.add(d); look.add(d).setY(look.y + 0.4 * this.tutCam); }
    // act-214: Kurosawa dramatic low push-in during 无锋断刃「听声 · 一念斩」monochrome freeze (clears waist-high props)
    if (this.ultCamK > 0.001 && this.hero) {
      const e = this.ultCamK * this.ultCamK * (3 - 2 * this.ultCamK);
      const hp = this.hero.pos;
      const uBase = V3(hp.x, 5.45, hp.z + 8.6);
      const uLook = V3(hp.x, 1.25, hp.z - 0.8);
      base.lerp(uBase, e);
      look.lerp(uLook, e);
      fov = fov + (34 - fov) * e;
    }
    // A19 大招收招定格: the closing shot (ultFrame picked it) — eased in over whatever the ult's own framing was, eased back out
    if (this.ultShotK > 0.001 && this.ultShot) {
      const e = this.ultShotK * this.ultShotK * (3 - 2 * this.ultShotK), sh = this.ultShot;
      const sb = sh.base.clone().lerp(sh.look, 0.05 * this.ultShotPush);   // (a slow creep in while she holds: the frame stays alive)
      base.lerp(sb, e); look.lerp(sh.look, e); fov = fov + (sh.fov - fov) * e;
    }
    // act-199: Low-angle eye-level console backdrop camera (`v3_01..06` — roaring kiln arch, candlelit herb lean-to, rainy village eaves & lanterns!)
    if (this.menuCamK > 0.001 && this.menuCamKind !== 'none') {
      const mk = this.menuCamK;
      const e = mk * mk * (3 - 2 * mk);
      let mBase: THREE.Vector3;
      let mLook: THREE.Vector3;
      let mFov = 37;
      if (this.menuCamKind === 'pauseHero' && this.hero) {
        const ps = this.pauseShot ?? (this.pauseShot = this.pickPauseHeroShot(this.hero));
        mBase = ps.base.clone();
        mLook = ps.look.clone();
        mFov = ps.fov;
      } else if (this.menuCamKind === 'forge') {
        mBase = V3(-0.65, 2.08, -5.45);
        mLook = V3(-1.55, 1.32, -11.80);
        mFov = 38;
      } else if (this.menuCamKind === 'altar') {
        mBase = V3(10.85, 2.18, -4.15);
        mLook = V3(12.55, 1.28, -10.95);
        mFov = 39;
      } else if (this.menuCamKind === 'hearth') {
        const dx = HIDEOUT.people.duwu.x, dz2 = HIDEOUT.people.duwu.z;
        mBase = V3(dx - 1.15, 2.12, dz2 + 5.15);
        mLook = V3(dx + 0.25, 1.26, dz2 - 1.20);
        mFov = 38;
      } else if (this.room < 0) {
        mBase = V3(0.40, 2.45, 3.20);
        mLook = V3(0.10, 1.65, -9.80);
      } else {
        mBase = V3(this.cam.x * 0.55, 2.65, Math.min(6.5, this.cam.z + 6.8));
        mLook = V3(this.cam.x * 0.35, 1.72, this.cam.z - 8.2);
        mFov = 38;
      }
      base.lerp(mBase, e);
      look.lerp(mLook, e);
      fov += (mFov - fov) * e;
    }
    // 11-18 QTE (用户：「QTE的时候要带镜头表现噢」): the duel's own framing blended over this one while it runs
    const framed = this.duel.cam({ base, look, fov });
    if (this.mintSetpiece?.active) return this.mintSetpiece.camPose(framed) ?? framed;
    if (this.templeSetpiece?.active) return this.templeSetpiece.camPose(framed) ?? framed;
    if (this.baimenSetpiece?.active) return this.baimenSetpiece.camPose(framed) ?? framed;
    if (this.flagshipSetpiece?.active) return this.flagshipSetpiece.camPose(framed) ?? framed;
    if (this.cxHallSetpiece?.active) return this.cxHallSetpiece.camPose(framed) ?? framed;
    if (this.kilnSetpiece?.active) return this.kilnSetpiece.camPose(framed) ?? framed;
    if (this.yardSetpiece?.active) return this.yardSetpiece.camPose(framed) ?? framed;
    return framed;
  }
  /** act-50 debug: fast-forward the story (FX.speed up, every line advanced at once, voices hushed) until play resumes */
  private storySkip = false; private storyIdle = 0; private storyWas = 1; private storyT = 0;
  private skipStory() { if (this.storySkip) return; this.storySkip = true; this.storyIdle = 0; this.storyWas = FX.speed; FX.speed = 12; this.storyT = performance.now(); }
  private storySkipFrame() {
    if (!this.storySkip) return;
    const now = performance.now(), real = Math.min(0.1, (now - this.storyT) / 1000); this.storyT = now;
    if (this.dialogue.on) { this.dialogue.skipAll(); audio.stopVoice(); }
    const busy = this.phase === 'cine' || this.phase === 'talk' || this.phase === 'opening' || this.timeline.on || this.dialogue.on || !!this.hero?.scriptPose || this.noTalk || this.heardWalk;
    this.storyIdle = busy ? 0 : this.storyIdle + real;
    const waitNeed = this.pendingStoryJump ? 0.14 : 0.5;
    if (this.storyIdle > waitNeed) {
      this.storySkip = false; FX.speed = this.storyWas;
      const fn = this.pendingStoryJump; this.pendingStoryJump = null;
      if (fn) fn();
    }
  }
  /** 11-20 (用户：「被遮挡的人做轮廓线吧」): keep walls intact (SEE_HOLES disabled) and mark live actors so post.ts draws crisp
   *  silhouette outlines (warm ivory-gold for hero/allies/NPCs, vermilion for foes) only when an occluder stands toward the camera */
  private mayBeOccluded(x: number, y: number, z: number): boolean {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    if (this.stage?.isOccluded?.(x, y, z, cx, cy, cz)) return true;
    const dx = cx - x, dz = cz - z, lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) return false;
    const invLenSq = 1 / lenSq;
    for (const s of this.solids.list) {
      if (!s.on) continue;
      if ((s.baseY ?? 0) + (s.maxY ?? 99) <= y + 0.75) continue;
      const t = ((s.x - x) * dx + (s.z - z) * dz) * invLenSq;
      if (t <= 0.01 || t >= 0.75) continue;
      const px = x + dx * t - s.x, pz = z + dz * t - s.z;
      const pad = 0.75;
      if (Math.abs(px) <= s.hx + pad && Math.abs(pz) <= s.hz + pad) return true;
    }
    return false;
  }
  private seeThrough() {
    const H = SEE_HOLES.value, h = this.hero;
    for (const v of H) v.w = 0;
    const on = this.phase !== 'opening' && this.phase !== 'title' && !this.isSetpieceActive() && !CINE_LENS.isActive();
    const checkPos = (p: THREE.Vector3) => on && this.mayBeOccluded(p.x, p.y, p.z);
    if (h) setActorOcc(h.a.root, (h.alive || this.proFalling) && checkPos(h.pos) ? 1 : 0);
    for (const f of this.foes) setActorOcc(f.a.root, f.st !== 'dead' && !f.mem.hidden && checkPos(f.pos) ? 2 : 0);
    if (this.allyGen) setActorOcc(this.allyGen.a.root, this.allyGen.active && checkPos(this.allyGen.a.root.position) ? 1 : 0);
    for (const n of this.npcs) setActorOcc(n.a.root, on && this.mayBeOccluded(n.x, 0, n.z) ? 1 : 0);
    // act-129 / act-132: route boards now use crisp GreaterDepth see-through plaque face (no messy wireframe silhouettes!)
    setPropOcc(this.stele?.g, this.stele?.g && checkPos(this.stele.g.position) ? 1 : 0);
    setPropOcc(this.exitSign, this.exitSign && checkPos(this.exitSign.position) ? 1 : 0);
    if (this.yard) for (const p of this.yard.plinths) {
      const occ = checkPos(p.actor.root.position) ? 1 : 0;
      setActorOcc(p.actor.root, occ); setPropOcc(p.sign, occ);
    }
    if (this.stations) {
      if (this.stations.merchant) setActorOcc(this.stations.merchant.root, checkPos(this.stations.merchant.root.position) ? 1 : 0);
      for (const s of this.stations.list) { const k = !s.done && checkPos(s.g.position) ? 1 : 0; setPropOcc(s.g, k); setPropOcc(s.sign, k); }
      for (const f of this.stations.fires) setPropOcc(f, checkPos(f.position) ? 1 : 0);
    }
  }
  /** act-165 / act-199: render MoveStage's live 3D Mini-World inside its scissor bay before L.renderText */
  renderMiniWorld(renderer: THREE.WebGLRenderer) {
    if (this.pause.on) this.pause.renderMiniWorld(renderer);
    else this.cards.renderMiniWorld(renderer);
  }
  /** act-165: true whenever any interactive modal/cutscene/menu is open and must capture all player input */
  private isUiModalOpen(): boolean {
    return !!this.adModal?.on || this.cards.on || this.phase === 'pick' || this.dialogue.on || this.phase === 'talk' || this.phase === 'cine' || this.timeline.on || this.pause.on;
  }
  /** act-165: true whenever live combat enemies (excluding wooden training dummies) are active — blocks NPC/facility interactions */
  private inCombat(): boolean {
    return this.entering.length > 0 || this.bossDrops.length > 0 || this.foes.some(f => f.st !== 'dead' && f.kind !== 'dummy');
  }
  private findHideoutNear(h: Hero): string | null {
    let near: string | null = null, nd = 1.9;
    for (const n of this.npcs) { const d = Math.hypot(n.x - h.pos.x, n.z - h.pos.z); if (d < nd) { nd = d; near = n.id; } }
    if (this.duwuMemorialMesh) { const d = Math.hypot(HIDEOUT.people.duwu.x - h.pos.x, HIDEOUT.people.duwu.z - h.pos.z); if (d < Math.min(nd, 2.0)) { nd = d; near = 'duwu_memorial'; } }
    for (const [zid] of this.zoneMonuments) {
      const zm = HIDEOUT_ZONES[zid].monument;
      const d = Math.hypot(zm.x - h.pos.x, zm.z + 0.55 - h.pos.z);
      if (d < Math.min(nd, 2.2)) { nd = d; near = 'zone_' + zid; }
    }
    if (this.weaponRackMesh) { const d = Math.hypot(HIDEOUT.weaponRack.x - h.pos.x, HIDEOUT.weaponRack.z + 0.85 - h.pos.z); if (d < Math.min(nd, 2.0)) { nd = d; near = 'weaponRack'; } }
    if (this.keepsakeBoxMesh) { const d = Math.hypot(HIDEOUT.keepsakeBox.x - h.pos.x, HIDEOUT.keepsakeBox.z + 0.7 - h.pos.z); if (d < Math.min(nd, 1.65)) { nd = d; near = 'keepsakeBox'; } }
    if (this.lanternMesh) { const d = Math.hypot(HIDEOUT.lantern.x - h.pos.x, HIDEOUT.lantern.z - h.pos.z); if (d < Math.min(nd, 1.75)) { nd = d; near = 'lantern'; } }
    if (this.trialSteleMesh) { const d = Math.hypot(HIDEOUT.trialStele.x - h.pos.x, HIDEOUT.trialStele.z - h.pos.z); if (d < Math.min(nd, 1.8)) { nd = d; near = 'trialStele'; } }
    if (this.northGateMesh && !hideoutProgress(profile(), this.dbgAllWeapons).northUnlocked) {
      const nz = (HIDEOUT.northExit.z0 + HIDEOUT.northExit.z1) * 0.5;
      const d = Math.hypot(HIDEOUT.northExit.x + 0.55 - h.pos.x, nz - h.pos.z);
      if (d < Math.min(nd, 2.3)) { nd = d; near = 'north_gate_locked'; }
    }
    if (this.gardenMeshes.length > 0) {
      for (let gi = 0; gi < HIDEOUT.gardenPlots.length; gi++) {
        const gp = HIDEOUT.gardenPlots[gi], d = Math.hypot(gp.x - h.pos.x, gp.z - h.pos.z);
        if (d < Math.min(nd, 1.8)) { nd = d; near = 'garden_' + gi; }
      }
    }
    return near;
  }
  /** act-180: single-source-of-truth WeChat Game Club visibility & placement (title corner / peaceful hideout top-right / pause main) */
  private syncGameClub() {
    if (!this.gameClub) return;
    let placement: GameClubPlacement = { kind: 'none' };
    const blocked = bladeBusy() || bladeWorking() || !!this.adModal?.on || this.cards.on || this.dialogue.on || this.timeline.on || this.labOn || this.demo.on;
    if (!blocked) {
      if (this.pause.on) {
        if (this.pause.page === 'main') placement = { kind: 'pause' };
      } else if (this.phase === 'title') {
        const tc = titleClubAnchor();
        if (tc.active) placement = { kind: 'title', menuSide: tc.side };
      } else if (this.phase === 'yard' && !this.inCombat() && !this.donningHat && !this.departAnim && !this.noTalk) {
        placement = { kind: 'yard' };
      }
    }
    this.gameClub.sync(placement);
  }
  private wasUiModal = false;
  private frame(dt: number, rdt: number) {
    // 11-19: cutscenes and conversations scale the art pixel with how near the shot is (director.ts CINE_PX)
    CINE_PX.on = this.phase === 'cine' || this.phase === 'talk' || this.donningHat; CINE_PX.ref.d = Math.hypot(TUNE.camH, TUNE.camD); CINE_PX.ref.fov = TUNE.camFov;
    // Keep using the walk through the gate and the blade's arrival. roomSteps takes ownership before foreground work.
    if (this.ahead.length && (this.phase === 'doors' || this.phase === 'leaving' || this.phase === 'pick' ||
      (this.phase === 'yard' && !this.foes.some(f => f.kind !== 'dummy' && f.st !== 'dead')))) this.workAhead();
    if (this.proAhead) this.workPro();
    if (bladeBusy()) return;
    this.seeThrough();
    this.storySkipFrame();
    // act-128: smoothly dim the 3D world behind all selection UIs (Cards3D) and PauseMenu while keeping the 3D UI layer full brightness
    const hideFieldHero = !this.ultOn && !this.previewOn && (
      (this.pause.on && this.pause.page === 'build') ||
      (this.cards.on && !this.demo.on)
    );
    {
      const uiDt = PAUSE.on ? PAUSE.rdt : rdt;
      const isFramelessPause = this.pause.on && !this.pause.fromTitle && !this.cards.on && !this.adModal?.on
        && (this.pause.page === 'main' || this.pause.page === 'ask' || this.pause.page === 'askTitle');
      const wantDim = isFramelessPause ? 0 : (this.cards.on || this.pause.on || this.adModal?.on) ? 1 : 0;
      UI_LOOK.modalDim += (wantDim - UI_LOOK.modalDim) * Math.min(1, uiDt * 12);
      if (Math.abs(wantDim - UI_LOOK.modalDim) < 0.004) UI_LOOK.modalDim = wantDim;

      const wantPauseDim = isFramelessPause ? 1 : 0;
      GRADE.pauseDim += (wantPauseDim - GRADE.pauseDim) * Math.min(1, uiDt * 10);
      if (Math.abs(wantPauseDim - GRADE.pauseDim) < 0.004) GRADE.pauseDim = wantPauseDim;

      let wantCamKind: 'none' | 'forge' | 'altar' | 'hearth' | 'horizon' | 'pauseHero' = 'none';
      if (!this.ultOn && !this.previewOn && !this.demo.on && this.phase !== 'title' && this.phase !== 'opening') {
        if (this.pause.on && this.pause.page === 'build') wantCamKind = 'horizon';
        else if (isFramelessPause) wantCamKind = 'pauseHero';
        else if (this.pause.on && !this.pause.fromTitle) wantCamKind = 'horizon';
        else if (this.cards.on && this.menuCamTarget !== 'none') wantCamKind = this.menuCamTarget;
        else if (this.cards.on && (this.cards.isManualDojo || this.cards.isBoonSlabs)) wantCamKind = 'horizon';
      }
      if (wantCamKind === 'pauseHero' && this.hero) {
        if (this.pauseSavedYaw == null) this.pauseSavedYaw = this.hero.a.root.rotation.y;
        if (!this.pauseShot) this.pauseShot = this.pickPauseHeroShot(this.hero);
        GRADE.pauseDepth = this.pauseShot.depth;
        const targetYaw = this.pauseShot.targetYaw;
        const diff = ((targetYaw - this.hero.a.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        this.hero.a.root.rotation.y += diff * Math.min(1, uiDt * 12);
      } else if (!this.pause.on) {
        this.pauseShot = null;
        if (this.pauseSavedYaw != null) {
          if (this.hero) this.hero.a.root.rotation.y = this.pauseSavedYaw;
          this.pauseSavedYaw = null;
        }
      }
      if (wantCamKind !== 'none') this.menuCamKind = wantCamKind;
      const wantCamK = wantCamKind !== 'none' ? 1 : 0;
      this.menuCamK += (wantCamK - this.menuCamK) * Math.min(1, uiDt * 9);
      if (Math.abs(wantCamK - this.menuCamK) < 0.003) {
        this.menuCamK = wantCamK;
        if (wantCamK === 0) this.menuCamKind = 'none';
      }

      // Hide field hero avatar, NPCs & live foes behind frameless 3D showcase menus so nobody photobombs the 3D showcase!
      if (this.hero) {
        this.hero.a.root.visible = !hideFieldHero;
        if (hideFieldHero) this.blob.visible = false;
      }
      if (hideFieldHero) {
        for (const n of this.npcs) { n.a.root.visible = false; n.sh.visible = false; }
        if (this.pause.on && this.pause.page === 'build') {
          for (const f of this.foes) if (f.st !== 'dead') f.a.root.visible = false;
          for (const s of this.shadows) s.visible = false;
        }
        this.wasHidingFieldActors = true;
      } else if (this.wasHidingFieldActors) {
        this.wasHidingFieldActors = false;
        for (const n of this.npcs) { n.a.root.visible = true; n.sh.visible = true; }
        for (const f of this.foes) if (f.st !== 'dead' && !f.mem.hidden) f.a.root.visible = true;
      }
    }
    if (PAUSE.on) {
      this.L.text.hide('act.npc');
      this.L.text.hide('act.station.hint');
      this.hideWorldPlates();
      this.banner.hide();
      this.barks?.update(0, true, 0);
      if (this.previewOn && this.demo.on) { this.demo.update(PAUSE.rdt); this.hud.update(PAUSE.rdt, this.inp, []); }   // (11-19: 已得's ghost, on real time)
      else { this.hud.on = false; this.hud.update(PAUSE.rdt, this.inp, []); }
      this.feed.update(PAUSE.rdt, this.hud.feedAt, 0, false);
      return;
    }   // the pause menu runs on its own (real time); the world gets nothing (11-18: a hideout name over the menu's pages hidden)
    // act-109: freeze hold-timer accumulation during hitstop / 一闪 stillness so quick taps never get misread as a 藏锋 hold
    // act-165: snapshot modal UI state BEFORE padScreens so a same-frame UI confirm/close (e.g. Pad A = dash, Space, J) NEVER leaks into hero combat input!
    const uiBefore = this.isUiModalOpen();
    this.inp.frame(rdt, FX.hitstop > 0 || this.iaiHeld);
    this.padScreens(rdt);
    const uiAfter = this.isUiModalOpen();
    const uiLocked = uiBefore || uiAfter;
    if (uiLocked || this.wasUiModal) {
      if (uiBefore !== uiAfter || (this.wasUiModal && !uiAfter)) this.inp.latch(true);
      if (uiLocked) {
        for (const b of Object.values(this.inp.b)) { b.pressed = false; b.down = false; b.released = false; b.held = 0; b.last = 0; }
        this.inp.move.x = this.inp.move.y = 0;
      }
    }
    this.wasUiModal = uiAfter;
    if (this.phase === 'opening' || this.phase === 'title') { this.hideWorldPlates(); return; }   // opening.ts / title.ts run the start screen
    // act-20: a cutscene or a conversation — the timeline / the dialogue run, the people idle, nothing fights
    // (act-26: once a conversation ends the phase moves on at once — the portraits still have to slide out, so keep driving them)
    if (this.phase !== 'cine' && this.phase !== 'talk') { this.dialogue.actionAnchor = this.hud.attackAnchor(); this.dialogue.update(rdt); this.timeline.update(rdt); this.hud.setActionPrompt(this.dialogue.actionState()); }   // (act-36: the letterbox slides back out)
    if (this.phase === 'cine' || this.phase === 'talk' || this.dialogue.on) {
      this.cancelQte(); GRADE.bloodVig = 0; this.syncHeroHat();
      this.hideWorldPlates();
      this.banner.hide();
      if (this.fullRing) this.fullRing.visible = false;
      this.dialogue.actionAnchor = this.hud.attackAnchor();
      if (this.phase === 'cine' || this.phase === 'talk') { this.timeline.update(rdt); this.dialogue.update(rdt); }
      // the bot reads fast: a line every 0.6 s (cutscenes play out)
      if (this.botOn && this.dialogue.on && (this.botTalkT += rdt) > 0.6) { this.botTalkT = 0; this.dialogue.botAdvance(); }
      if (this.phase === 'talk' || this.dialogue.on) {
        this.hero?.a.update(dt); this.hero?.scriptPose?.();
        for (const f of this.foes) f.a.update(dt);
        for (const n of this.npcs) n.a.update(dt);
        this.allyGen?.a.update(dt);
        this.generalEvent?.actor.update(dt);
        this.cuiInspect.frame(dt);
        this.talkTick?.(dt);
        this.leaves?.update(dt, this.cam.x, this.cam.z); this.gates?.update(dt);
      }
      for (const f of this.puppets) if (this.phase === 'talk' && !f.a.root.userData.still) f.a.update(dt);   // (act-30: the dead stay still)
      blood.update(dt);   // (11-18: the prologue's wound bleeds through the cutscene and the talk — the drops fall instead of hanging in the air)
      const prevHud = this.hud.on; this.hud.on = false;
      this.hud.setActionPrompt(this.dialogue.actionState());
      this.hud.update(rdt, this.inp, []); this.feed.update(rdt, this.hud.feedAt, this.hud.k, false);
      if (this.phase !== 'cine' && this.phase !== 'talk') this.hud.on = prevHud;
      this.L.on = true; return;
    }
    this.hud.setActionPrompt(null);
    // act-29 / act-218: prologue Room 4 (崔府) — fallback timer if neither 25% HP climax nor defeat triggered
    if (this.prologue === 4 && this.phase === 'fight' && !this.proFalling && this.foes.some(f => isBoss(f))) { this.proFightT += dt; if (this.proFightT > 70) void this.prologueFall(); }
    if (this.botOn) this.bot();
    // the model page plays 不见刀's QTE by itself (press as the ring closes)
    else if (this.labOn && this.qteT >= 0) { const k = this.qteT / TUNE.qteTime, b = this.inp.b.ult, on = k > 0.85 && k < 1.0; b.pressed = on && !b.down; b.down = on; }
    const h = this.hero; if (!h) return;
    // 11-18: a 刀谱's demonstration — the ghost plays on real time, the HUD shows its presses; she stands still, the world is quiet
    if (this.demo.on) {
      this.demo.update(rdt);
    }
    const busy = uiLocked || this.cards.on || this.phase === 'pick' || this.phase === 'leaving' || (this.ultOn && !this.ultFree) || !!h.scriptPose || this.demo.on || this.duel.locks || !!this.giantHand?.locksInput || !!this.mintSetpiece?.locksInput || !!this.templeSetpiece?.locksInput || !!this.baimenSetpiece?.locksInput || !!this.flagshipSetpiece?.locksInput || !!this.cxHallSetpiece?.locksInput || !!this.kilnSetpiece?.locksInput || !!this.yardSetpiece?.locksInput;   // (act-46: lying on the mat / getting up — no sliding off it) (11-18 QTE: held in a 拼刀 / a 连环) (act-165: uiLocked prevents same-frame close leak)
    this.qteFrame(rdt); this.parryCd -= rdt;
    this.tut.frame(rdt, {
      phase: this.phase, prologue: this.prologue, hero: h, inp: this.inp, foes: this.foes,
      threats: w => { const t = this.threats(w); return t.foes.length + t.arrows.length; },
      onGuarantee: (id, target) => {
        if (id === 'attack' && target) {
          const to = target.pos.clone().sub(h.pos).setY(0), d = to.length();
          if (d > 1.35) { h.pos.addScaledVector(to.normalize(), Math.min(0.55, d - 1.25)); this.clamp(h.pos, h.r); }
        } else if (id === 'dash') {
          const from = target?.pos.clone() ?? h.pos.clone();
          after(0.03, () => { if (this.hero?.alive && this.dodgeCd <= 0) this.perfectDodge(from); }, { real: true });
        } else if (id === 'parry') {
          const from = target?.pos.clone() ?? h.pos.clone();
          h.inv = Math.max(h.inv, 0.55);
          after(0.02, () => { if (this.hero?.alive && this.parryCd <= 0) this.iaiParry(from); }, { real: true });
        }
      },
    }, busy || this.duel.locks || this.qteT >= 0 || this.botOn);
    this.duel.frame(rdt);   // 11-18 拼刀 / 连环破势: reads the attack button before it is cleared below
    this.hud.duelTapActive = this.duel.locks;
    const qteSnap: SetpieceQteInputSnap | undefined = (this.templeSetpiece?.shiftActive || this.mintSetpiece?.shiftActive) ? {
      b: {
        attack: { ...this.inp.b.attack },
        dash: { ...this.inp.b.dash },
        jump: { ...this.inp.b.jump },
        special: { ...this.inp.b.special },
        ult: { ...this.inp.b.ult },
      },
      move: { x: this.inp.move.x, y: this.inp.move.y },
      skipHeld: this.setpieceSkipKey || this.setpieceSkipPtrId !== null || this.padSetpieceSkip,
    } : undefined;
    const templeQteSnap = this.templeSetpiece?.shiftActive ? qteSnap : undefined;
    const mintQteSnap = this.mintSetpiece?.shiftActive ? qteSnap : undefined;
    if (busy) { for (const b of Object.values(this.inp.b)) { b.pressed = false; b.down = false; b.held = 0; } this.inp.move.x = this.inp.move.y = 0; }
    if (this.phase === 'intro') {
      if (this.heardWalk) this.heardWalkFrame(dt);   // 12-05: the black walk — she moves (at a walk), nothing else
      else { this.introT += dt; this.inp.move.x = 0; this.inp.move.y = this.introT < 0.5 ? 0.7 : 0; }
      for (const b of Object.values(this.inp.b)) { b.pressed = false; b.down = false; b.held = 0; }
    }
    this.statusStep(dt, h);
    // (11-18: her blade's aim and the auto-aimed darts don't find a foe out of sight — a 死士 in the shadow, a 水鬼 under the water)
    // (11-19 / act-125: foes climbing in or bosses mid-sky-drop are untargetable until landing)
    this.heroWorld.foes = this.foes.some(f => f.mem.hidden) || this.entering.length || this.bossDrops.length
      ? this.foes.filter(f => !f.mem.hidden && !this.entering.some(e => e.f === f) && !this.bossDrops.some(d => d.f === f))
      : this.foes;
    // act-136 / act-165 / act-181: shop / rest / scroll / roadside Du Wu interact intercept BEFORE h.update (blocked during active combat)
    // PC/Console uses dedicated Interact key (F / RB / LB); mobile touch still uses the big Attack/Talk thumb button!
    const combatNow = this.inCombat();
    const interactPressed = this.inp.interact.pressed || (isTouchLayout() && this.inp.b.attack.pressed);
    if (this.stations && this.phase === 'doors' && !combatNow && !busy && !this.pause.on && !this.dialogue.on && !this.shopOpening && interactPressed) {
      let ns = this.stations.near(h.pos);
      const nearM = !ns && this.stations.nearMerchant(h.pos);
      const rd = this.roadDuwu;
      const rdDist = rd && !rd.talked && !rd.talking ? Math.hypot(rd.pos.x - h.pos.x, rd.pos.z - h.pos.z) : 99;
      const nsDist = ns ? Math.hypot(ns.at.x - h.pos.x, ns.at.z - h.pos.z) : 99;
      const nearRd = !nearM && rdDist < 2.25 && rdDist < nsDist;
      if (nearRd) ns = null;
      if (ns) {
        this.inp.interact.pressed = false;
        if (isTouchLayout()) this.inp.b.attack.pressed = false;
        this.inp.latch(true);
        const noSharp = ns.id.endsWith('sharpen') && !this.sharpenable().length;
        if (ns.price > this.coins || noSharp) {
          cue('deny', 0.45);
          this.banner.show(ns.label, noSharp ? '暂无可精进的已得秘传' : msg`铜钱不足 · 需 ${ns.price} 钱`, 1.2, '#ff9884');
        } else {
          void this.useStation(ns);
        }
      } else if (nearM) {
        this.inp.interact.pressed = false;
        if (isTouchLayout()) this.inp.b.attack.pressed = false;
        this.inp.latch(true);
        void this.shopOverviewMenu();
      } else if (nearRd) {
        this.inp.interact.pressed = false;
        if (isTouchLayout()) this.inp.b.attack.pressed = false;
        this.inp.latch(true);
        void this.talkRoadDuwu();
      }
    }
    // act-165: peaceful hideout NPC/facility interact intercept BEFORE h.update so pressing F/RB (or mobile Attack/Talk) opens cleanly without swinging, and is completely disabled while sparring live foes!
    if (this.phase === 'yard' && !combatNow && !busy && !this.pause.on && !this.dialogue.on && !this.noTalk && interactPressed) {
      const near = this.findHideoutNear(h);
      if (near) {
        this.walkInteract = null;
        this.inp.interact.pressed = false;
        if (isTouchLayout()) this.inp.b.attack.pressed = false;
        this.inp.latch(true);
        this.npcNear = near;
        void this.npcTalk(near);
        return;
      }
    }
    if (this.walkInteract) {
      const wi = this.walkInteract;
      const userInput = Math.hypot(this.inp.move.x, this.inp.move.y) > 0.12
        || this.inp.b.attack.down || this.inp.b.dash.down || this.inp.b.jump.down || this.inp.b.special.down || this.inp.interact.down;
      if (combatNow || busy || this.pause.on || this.dialogue.on || this.noTalk || this.shopOpening || userInput || (this.phase !== 'yard' && this.phase !== 'doors')) {
        this.walkInteract = null;
      } else {
        wi.t += dt;
        const dx = wi.x - h.pos.x, dz = wi.z - h.pos.z, d = Math.hypot(dx, dz);
        if (d <= wi.reach) {
          this.walkInteract = null;
          this.inp.move.x = 0; this.inp.move.y = 0;
          this.executeWorldInteract(wi.target);
          return;
        } else if (wi.t >= 2.8) {
          this.walkInteract = null;
        } else {
          this.inp.move.x = dx / d;
          this.inp.move.y = -dz / d;
        }
      }
    }
    h.update(dt, this.inp, this.heroWorld);
    if (h.alive && !h.airborne && (!this.grid || !this.grid.pitAt(h.pos.x, h.pos.z)) && !this.baimenSetpiece?.onIceFloe(h.pos.x, h.pos.z)) {
      this.heroSafePos.copy(h.pos);
    }
    // act-146: crisp subtle water-step splashes when Liu Bai runs/dashes across shallow flooded stone puddles (Xiapi pools)
    if (this.pools.length && h.y < 0.08 && Math.hypot(h.vel.x, h.vel.z) > 0.65 && this.pools.some(r => h.pos.x > r.x0 && h.pos.x < r.x1 && h.pos.z > r.z0 && h.pos.z < r.z1)) {
      this.wetStepT -= dt;
      if (this.wetStepT <= 0) {
        this.wetStepT = h.st === 'dash' ? 0.09 : 0.24;
        const fp = h.pos.clone().setY(0.05);
        fxRing(fp, 0x9ec4d4, 0.55, { life: 0.32 } as never);
        for (let k = 0; k < 3; k++) addBlock(fp.clone().add(V3(R(-0.14, 0.14), 0.04, R(-0.14, 0.14))), { size: 0.045, col: 0xb8dce8, glow: false, life: 0.22, shrink: 0.1, v: V3(R(-0.8, 0.8), R(0.9, 1.7), R(-0.8, 0.8)) });
      }
    } else this.wetStepT = Math.max(0, this.wetStepT - dt);
    this.hud.setAim(h.aiming ? { x: h.aimDir.x, y: -h.aimDir.z } : null);   // act-29: the dart button leans to the aim
    if (h.aiming) { const pv = h.aimPreview(this.heroWorld), L = TUNE.dartRange, al = this.aimLine;
      al.visible = true; al.position.set(h.pos.x, h.pos.y + 0.07, h.pos.z); al.rotation.y = Math.atan2(pv.dir.x, pv.dir.z); al.scale.set(1, 1, L);
      const cap = al.getObjectByName('cap')!; cap.scale.set(1, 1, 1 / L); (al.material as THREE.MeshBasicMaterial).color.set(pv.onFoe ? 0xffd27a : 0xe8eeff); }
    else this.aimLine.visible = false;
    if (this.departAnim) {
      const da = this.departAnim;
      this.departZoom += (1 - this.departZoom) * Math.min(1, rdt * 6.0);
      if (da.freezeK == null) {
        da.t += dt;
        const k = Math.min(1, da.t / da.dur);
        if (!da.lifted && k >= 0.14) { da.lifted = true; cue('whoosh', 0.45); }
        if (!da.seated && k >= 0.68) {
          da.seated = true;
          cue('click', 0.48); cue('snowWind', 0.35);
          this.leaves?.blast(h.pos.x, h.pos.z, 1.8, 3.2);
        }
        if (da.t >= da.dur + da.hold) {
          const done = da.resolve;
          this.departAnim = null;
          done();
        }
      }
      h.vel.set(0, 0, 0); motionOf(h.a).run = 0;
    } else if (this.departZoom > 0.001 && this.phase !== 'leaving') {
      this.departZoom = Math.max(0, this.departZoom - rdt * 4.5);
    }
    h.a.update(dt); h.deathPose(); h.scriptPose?.(); for (const a of this.lineupActors) a.update(dt);
    if (this.labFn) { this.labT += dt; this.labFn(dt, this.labT); }
    const fw = this.foeWorld; fw.foes = this.foes; fw.arrows = this.arrows; fw.heroPos.copy(h.pos); fw.heroAlive = h.alive && (this.phase === 'fight' || this.phase === 'yard'); fw.heroY = h.y; fw.heroBaseY = h.pos.y; fw.heroDodge = h.dodgeWin; fw.heroYaw = h.a.yaw; fw.pools = this.pools;
    // act-20 / act-135 / act-154: the hideout's people, roadside actors, 落成工碑 monuments & spring pop-in animations
    for (const n of this.npcs) n.a.update(dt);
    for (const a of this.roadActors) if (!this.roadStill.has(a)) a.update(dt);
    this.tickSpringAnims(dt);
    if (this.phase === 'yard') {
      this.extraAnimT += dt;
      this.lanternTick?.(this.extraAnimT);
      this.decorTick?.(this.extraAnimT);
      if (combatNow) {
        this.npcNear = null;
        this.hideHideoutLabels();
        this.npcMarks(dt, null);
      } else {
        const near = this.findHideoutNear(h);
        this.npcNear = near;
        this.npcMarks(dt, near);
      }
    } else { this.npcNear = null; this.hideHideoutLabels(); }
    // the yard: slabs summon sparring partners, south/west mountain trails branch seamlessly into chapters
    if (this.phase === 'yard' && this.yard) {
      const ev = this.yard.update(dt, h.pos, h.y, this.foes.filter(f => f.st !== 'dead' && f.kind !== 'dummy').length);
      if (ev.summon) {
        const at = SPAWN_AT(), f = spawnFoe(ev.summon, at, h.pos.clone()); this.foes.push(f);
        fxSmoke(at.clone().add(V3(0, 0.3, 0)), 0x6a6a74, 10, { r: 0.7, spd: 1.2, up: 0.6, s: 0.4, life: 0.7 }); cue(isBoss(f) ? 'roar' : 'summon', 0.6);   // wp/foes: isBoss
        if (isBoss(f)) f.a.roar();
      }
      if (!combatNow && ev.wear && ev.plinth) {
        const old = this.wearing; this.wear(ev.wear); this.yard.swap(ev.plinth, old);
        h.pos.z = ev.plinth.z + 1.1; h.a.yaw = 0; fxSmoke(h.pos.clone().setY(0.6), 0x8a8a94, 10, { r: 0.6, spd: 1.2, up: 0.8, s: 0.4, life: 0.6 });
        this.banner.show(ev.wear.name, ev.wear.role || '', 1.2);
      }
      this.updateHideoutTrails(dt);
    }
    this.decoyStep(dt); this.pinStep(dt); this.markStep(); this.dodgeGhostStep(rdt);
    // 乘风 (swiftWind) 叠层衰减 & 护体 (wardQi) 周期护盾再生
    if (this.swiftT > 0) {
      this.swiftT = Math.max(0, this.swiftT - dt);
      if (this.swiftT <= 0 && this.swiftStacks > 0) { this.swiftStacks = 0; this.syncHeroMods(); }
    }
    if (hasBoon(this.perks, 'wardQi') && (this.phase === 'fight' || this.phase === 'yard') && h.alive) {
      this.wardCd -= dt;
      const cap = Math.round(v(this.perks, 'wardQi') * (archTier(this.perks, 'gale') >= 2 ? 1.3 : 1));
      if (this.wardCd <= 0 && this.wardShield < cap) {
        this.wardShield = cap;
        this.wardCd = 12;
        fxRing(h.pos.clone().setY(0.12), 0x76e8c4, 1.9, { life: 0.42 } as never);
        popPix('护体', h.a.head().add(V3(0, 0.46, 0)), { tier: 'dot', color: '#a8ffea', h: 0.48, life: 0.7 });
      }
    } else if (!hasBoon(this.perks, 'wardQi')) {
      this.wardShield = 0;
    }
    if (this.comboT > 0) { this.comboT = Math.max(0, this.comboT - dt); if (this.comboT <= 0) this.resetCombo(); else this.hud.combo = { hits: this.comboHits, bonus: this.comboStyle().dmgPct, frac: this.comboT / 3.2 }; }
    this.drainWaveQueue(dt); this.enterStep(dt); this.bridgeLeapStep(dt); this.bossDropStep(dt); this.fleeStep(rdt);
    if (this.movesPreviewOn) {
      if (h.hp < 15) h.hp = 60;
      for (const f of this.foes) {
        if (f.mem.passive) f.cd = Math.max(f.cd, 99);
        if (f.mem.immortal && f.st !== 'dead' && f.hp < f.maxHp * 0.35) f.hp = f.maxHp;
      }
    }
    for (const f of this.foes) {
      if (__DEBUG_UI__ && (f.mem.barrier ?? 0) > 0) { const b = this.fightLog.bosses.find(x => x.uid === f.uid); if (b) b.gate += dt; }
      const ent = !this.ultOn ? this.entering.find(e => e.f === f) : undefined;
      if (!this.ultOn && (ent || this.bossDrops.some(d => d.f === f))) {
        f.a.update(dt);
        if (ent && ent.posePhase) poseWallVault(f.a, ent.posePhase, ent.poseU);
        continue;
      }
      if (this.kneelingBoss && this.kneelingBoss.f === f && !this.kneelingBoss.executed) {
        this.kneelingBoss.t += dt;
        f.a.update(dt);
        if (f.kind === 'ly_boss') bossDefiantPose(f.a, this.kneelingBoss.t);
        else bossKneelDefeatPose(f.a, this.kneelingBoss.t);
        continue;
      }
      if (this.duel.holds(f)) this.duel.holdFoe(f, dt);   // 11-18 QTE: the duel moves the foe it has (held in the bind / its string's beats)
      else if (!this.ultOn && !this.giantHand?.active && !this.mintSetpiece?.shiftActive && !this.templeSetpiece?.shiftActive && !this.baimenSetpiece?.shiftActive && !this.flagshipSetpiece?.shiftActive && !this.cxHallSetpiece?.shiftActive && !this.kilnSetpiece?.shiftActive && !this.yardSetpiece?.shiftActive) {
        // 11-18 留影 / act-138 守关劫民: foes redirected to afterimage decoy OR un-aggro'd raiders storming the village chokepoint!
        const rTgt = !this.decoyFor(f) ? this.generalEvent?.raiderTarget(f) : null;
        if (this.decoyFor(f)) {
          const d = this.decoy!, hp = fw.heroPos.clone(), hy = fw.heroY, hd = fw.heroDodge, hurt = fw.hurtHero;
          fw.heroPos.copy(d.pos); fw.heroY = 0; fw.heroDodge = false; fw.hurtHero = () => this.dropDecoy();
          updateFoe(f, fw, dt);
          fw.heroPos.copy(hp); fw.heroY = hy; fw.heroDodge = hd; fw.hurtHero = hurt;
        } else if (rTgt) {
          const hp = fw.heroPos.clone(), hy = fw.heroY, hd = fw.heroDodge, hurt = fw.hurtHero;
          fw.heroPos.copy(rTgt.pos); fw.heroY = 0; fw.heroDodge = false; fw.hurtHero = (dmg: number) => rTgt.onHit(dmg);
          updateFoe(f, fw, dt);
          fw.heroPos.copy(hp); fw.heroY = hy; fw.heroDodge = hd; fw.hurtHero = hurt;
        } else updateFoe(f, fw, dt);
        if (f.mem.justBrokeBarrier) {
          f.mem.justBrokeBarrier = 0;
          popPix('破阵', f.a.head().add(V3(0, 0.65, 0)), { tier: 'highlight', color: '#fff8cc', accent: '#ffd258', h: 0.96, life: 1.15 });
          hitstop(0.09 * TUNE.hitstop); shake(0.32 * TUNE.shake); this.splitScreen(0.55);
        }
      }
      f.a.update(dt);
    }
    this.duel.flush();   // 11-18 拼刀: a blow 破势 met in the loop above locks blades now (not a frame later)
    // act-114 三国友军名将（赵云 / 陆逊）并肩作战与交锋名将（吕布 / 夏侯惇）计时收招
    if (this.allyGen && this.allyGen.active && this.phase === 'fight') {
      const allyHost: AllyHost = {
        foes: this.foes, heroPos: h.pos, clamp: (p, r) => this.clamp(p, r),
        hitFoe: (f, dmg, from, _col) => this.hitFoe(f, dmg, from, { knock: 0.7, heavy: false, kind: 'ally' }),
        say: (head, line) => { if (this.phase === 'fight') this.barks?.say(head, line); },
      };
      this.allyGen.update(dt, allyHost);
    }
    if (this.duelGen && !this.duelGen.done && this.phase === 'fight') {
      this.duelGen.t += dt;
      if (this.duelGen.t >= 22) void this.finishDuelGeneral();
    }
    if (this.generalEvent && this.phase === 'fight') this.generalEvent.update(dt);
    this.reelStep(dt); this.flatStep(dt); this.dropStep(dt);   // 11-18 牵红's cord, 踏顶's flattened, the dead coming down out of the air
    this.separate();   // act-37: bodies don't pass through each other
    this.pitFalls(dt);   // 11-18 打出界
    for (let i = this.foes.length - 1; i >= 0; i--) if (this.foes[i].st === 'dead' && !this.foes[i].a.root.parent) this.foes.splice(i, 1);
    for (const a of this.arrows) if (!this.duel.holdsArrow(a)) a.update(dt, fw);
    for (let i = this.arrows.length - 1; i >= 0; i--) if (this.arrows[i].dead) this.arrows.splice(i, 1);
    for (const w of this.waves) {
      // the light flies on real time: the hit-stop of the blow that sent it freezes the world, not the light leaving it
      const live = w.live, p0 = w.step(rdt); if (!live) continue;
      for (const f of this.foes) if (f.st !== 'dead' && !w.hit.has(f.uid) && w.sweeps(p0, f.pos, f.d.r)) {
        w.hit.add(f.uid);
        const wMul = this.hero?.moves.hs_wave ? 1.65 : this.hero?.moves.bl_cleave ? 1.50 : 0.65;
        this.hitFoe(f, Math.round(TUNE.finDmg * 0.78 * wMul), p0, { knock: 1.0, heavy: !!this.hero?.moves.hs_wave || !!this.hero?.moves.bl_cleave, kind: 'wind', poiseMul: 1.35 });
        // the light cuts through: a short white bar across the body and a spray of jade sparks
        const c = f.a.chest(), side = V3(w.fwd.z, 0, -w.fwd.x);
        trailSeg(c.clone().addScaledVector(side, -0.6).add(V3(0, 0.25, 0)), c.clone().addScaledVector(side, 0.6).add(V3(0, -0.15, 0)), 0xe8fff2, 0.12, { life: 0.16, bright: 3, spark: 0.6 });
        fxSparks(c, 0xc8ffe0, 12, 5); this.feel('wind', false, 1, w.fwd.clone(), c);
      }
      // arrows in its way are cut out of the air; far-shore puzzle ropes / bells can also be sliced by blade waves!
      for (const a of this.arrows) if (!a.dead && !a.friendly && w.sweeps(p0, a.p, 0.2)) { fxSparks(a.p.clone(), 0xe8fff2, 8, 4); a.kill(); }
      this.pieces?.hitByDart(p0, w.p);
    }
    this.waves = this.waves.filter(w => !w.dead);
    // darts: fly straight; the first foe in the way takes it (small damage, no stagger); walls stop them
    for (const d of this.darts) {
      if (d.stuck) { if (!d.ride(dt) || (d.stuck as Foe).st === 'dead') d.stop(false); continue; }
      const hand = h.pos.clone().add(V3(0, 1.2 + h.y, 0));
      if (d.returning) d.homeTo(hand, TUNE.dartSpeed * 1.1, dt);
      const p0 = d.step(dt);
      // 11-18 秘传 折返: out to its end (or a wall), it turns and flies back to her left hand; a foe can be struck going and coming
      if (d.back > 0 && !d.returning && (d.life <= 0 || (() => { const q = d.p.clone(); this.clampAir(q, 0); return Math.hypot(q.x - d.p.x, q.z - d.p.z) > 0.3; })())) d.turnBack();
      if (d.returning && (d.p.distanceTo(hand) < 0.6 || d.life <= 0 || !h.alive)) { if (h.alive) { fxSparks(hand, 0xe8f0ff, 4, 1.5); cue('dartThrow', 0.25); } d.stop(false); continue; }
      if (this.props && !d.returning) {
        const q = d.p, hit = this.props.logic.near(q.x, q.z, 0.18).find(pp => pp.state === 'idle' || pp.kind === 'pillar');
        const hitBaseY = hit && this.grid ? this.grid.groundAt(hit.x, hit.z) : 0;
        const hitH = hit ? (hit.kind === 'pillar' ? (hit.state === 'fallen' ? 0.68 : 2.8) : 1.35) : 0;
        if (hit && q.y >= hitBaseY - 0.15 && q.y < hitBaseY + hitH) {
          if (hit.state === 'idle') this.applyProps(this.props.logic.hit(hit, { src: 'dart', dir: [d.p.x - p0.x, d.p.z - p0.z] }, this.targets()));
          if (d.back > 0) d.turnBack(); else d.stop();
          continue;
        }
      }
      if (this.pieces && !d.returning && this.pieces.hitByDart(p0, d.p)) { if (d.back > 0) d.turnBack(); else d.stop(); continue; }
      if (this.generalEvent && !d.returning && this.generalEvent.hitByDart(d.p.x, d.p.z)) { if (d.back > 0) d.turnBack(); else d.stop(); continue; }
      for (const f of this.foes) {
        if (f.st === 'dead' || d.p.y > f.pos.y + 2.4 || d.p.y < f.pos.y - 0.2 || d.passed.has(f.uid)) continue;
        // act-219: when locked onto a distant winding-up or backline ranged target, let the dart pass cleanly past a non-winding front-row grunt standing right in hero's face (< 2.5m)!
        if (!d.returning && d.aimTarget && d.aimTarget !== f && d.aimTarget.st !== 'dead' && d.dist < 2.5 && f.st !== 'windup') continue;
        const ab = d.p.clone().sub(p0).setY(0), L2 = Math.max(1e-6, ab.lengthSq()), t = Math.max(0, Math.min(1, f.pos.clone().sub(p0).setY(0).dot(ab) / L2)), q = p0.clone().addScaledVector(ab, t);
        if (Math.hypot(f.pos.x - q.x, f.pos.z - q.z) < f.d.r + 0.2) {
          const wasWindup = f.st === 'windup';
          this.hitFoe(f, d.dmg * (d.returning ? d.back : 1), p0, { knock: 0.12, heavy: false, kind: 'dart', stagger: 0 }); cue('dartHit', 0.7);
          // 回息 (quickBreath): 暗器命中额外积攒杀意
          if (hasBoon(this.perks, 'quickBreath') && (this.phase === 'fight' || this.phase === 'yard')) {
            this.addIntent(0.08 * (1 + v2(this.perks, 'quickBreath') / 100), true);
          }
          // 飞镖打断敌人蓄力/施法：默认触发「断招」；持有秘传「截脉」时升级为武侠「点穴」长时间原地定身控制！
          if (wasWindup && (f.st as string) !== 'dead') {
            if (hasBoon(this.perks, 'pin')) {
              this.hero?.gainQi(0.28);
              this.pinFoe(f, isBoss(f));
            } else if (!isBoss(f)) {
              interruptFoe(f, 0.85);
              this.hero?.gainQi(0.22);
              cue('parry', 0.62);
              fxSparks(f.a.chest(), 0xeef4ff, 10, 4.8);
              fxRing(f.pos.clone().setY(0.1), 0x98b4ff, 1.35, { life: 0.34 } as never);
              popPix('断招', f.a.head().add(V3(0, 0.56, 0)), { tier: 'highlight', slash: 'gold', color: '#eef4ff', accent: '#7aa8ff', life: 0.95 });
            }
          }
          if (d.link && d.link !== this.qiVolley) { this.qiVolley = d.link; this.hero.gainQi(QI_LINK); }
          // 满天撒星 (fr_fan) / 回旋霜镖 (fr_return): 命中必留霜影针印记
          if ((f.st as string) !== 'dead' && (this.hero?.moves.fr_fan || this.hero?.moves.fr_return)) {
            f.dartMarkT = Math.max(f.dartMarkT ?? 0, TUNE.chaseWin);
          }
          // 折返穿透留印记，保证寻声/牵红不断档
          if (d.back > 0) { if ((f.st as string) !== 'dead') f.dartMarkT = TUNE.chaseWin; d.passed.add(f.uid); continue; }
          if ((f.st as string) !== 'dead') d.stickIn(f, TUNE.chaseWin); else d.stop(); break;
        }
      }
      if (d.dead || d.stuck || d.returning) continue;
      // (a 折返 dart that has run out of range turned above; one that hit the floor still stops)
      const q = d.p.clone(); this.clampAir(q, 0); if (d.back <= 0 && (q.distanceTo(d.p) > 0.3 || d.life <= 0) || d.p.y < 0.05) d.stop(d.life > 0);
    }
    this.darts = this.darts.filter(d => !d.dead);
    this.hitArcs.update(rdt, h.pos);
    const setpieceNow = this.isSetpieceActive();
    if (setpieceNow && !this.setpieceUiHidden) {
      this.setpieceUiHidden = true;
      this.barks?.clear();
      this.banner.hide();
      this.hideWorldPlates();
      setPopsVisible(false);
    } else if (!setpieceNow && this.setpieceUiHidden) {
      this.setpieceUiHidden = false;
      if (!this.pause.on) setPopsVisible(true);
    }
    (this.barks ??= new Barks(this.L)).update(rdt, setpieceNow || (this.phase as string) === 'talk' || (this.phase as string) === 'cine' || this.dialogue.on || this.cards.on || this.pause.on || this.duel.on || this.qteT >= 0, this.banner.bottomY);
    if (this.props && this.phase !== 'pick') this.applyProps(this.props.update(dt, this.targets()), true);   // act-19: fuses, fires, the falling pillars
    this.blocks.update(dt);
    if (this.giantHand?.active) {
      this.giantHand.update(dt);
      if (this.giantHand?.active && this.hero) {
        this.giantHandCam = this.giantHand.camPose(this.hero.pos, rdt);
        // Clean reveal shot (t < 2.85) & pitch-black ending without HUD clutter; HUD returns during playable Drops 2-4!
        this.hud.on = !this.giantHand.blackedOut && this.giantHand.t >= 2.85;
        this.banner.hide();
      }
    }
    if (this.mintSetpiece) {
      const wasIntro = this.mintSetpiece.introActive;
      const wasShift = this.mintSetpiece.shiftActive;
      const skipIntro = !bladeBusy() && this.mintSetpiece.introActive && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      // Do not consume intro reveal time behind the loading blade / bamboo curtain transition!
      if (!bladeBusy() || this.mintSetpiece.shiftActive) this.mintSetpiece.update(rdt, skipIntro, mintQteSnap);
      if (this.mintSetpiece.consumeCameraCut()) shot('act', () => this.camPose(), { cut: true, speed: 8 });
      if (this.mintSetpiece.introActive) {
        this.hud.on = false;
      } else if (wasIntro) {
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.mintSetpiece.shiftActive) {
        this.hud.on = false;
        this.hud.setSetpieceQte(this.mintSetpiece.qteHudState());
      } else if (wasShift) {
        this.hud.setSetpieceQte(null);
        this.setpieceSkipPtrId = null;
        this.setpieceSkipKey = false;
        this.padSetpieceSkip = false;
        this.hud.on = true;
        this.inp.latch(false);
      }
      if (this.pendingMintPoiseBreak && !this.mintSetpiece.shiftActive) {
        const boss = this.foes.find(f => isBoss(f) && f.st !== 'dead');
        if (!boss) {
          this.pendingMintPoiseBreak = false;
        } else if (boss.st !== 'roar' && !(boss.mem.barrier > 0)) {
          this.pendingMintPoiseBreak = false;
          boss.poise = 0;
          boss.brokenT = POISE_BREAK_DUR;
          boss.brokenStags = 0;
          dropTeles(boss);
          boss.attacking = false;
          boss.lunge = null;
          boss.combo = 0;
          setFoeState(boss, 'stagger', 1.25);
          boss.a.play(new Action('hurt', 1.0, 0.1, { power: 1.7 }));
          boss.a.tint(0xfff0b0, 0.95);
          cue('guardBreak', 1);
          const at = boss.pos.clone().setY(0.16);
          fxRing(at, 0xffe488, 3.2, { life: 0.55, width: 0.28, fill: 0.08 } as never);
          fxSparks(boss.a.chest(), 0xffe896, 22, 6.8, { life: 0.5 });
          fxChips(boss.a.chest(), [0xf2c248, 0xffe896, 0x4b5262], 12, { speed: 5.8, up: 3.8, size: 0.10, glow: 0.8 });
          popPix('破势', boss.a.head().add(V3(0, 0.58, 0)), { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 1.15 });
        }
      }
    }
    if (this.demoFireRig) {
      this.demoFireRig.front.update(rdt, true);
      this.demoFireRig.acc += rdt;
      if (this.demoFireRig.acc >= 0.035) {
        this.demoFireRig.acc = 0;
        for (let k = 0; k < 3; k++) {
          this.demoFireRig.sparks.emit(this.demoFireRig.front.sampleFrontPoint(Math.random()), { count: 2, spread: 0.9, size: 0.10, life: 1.9 });
        }
      }
      this.demoFireRig.sparks.update(rdt);
      this.demoFireRig.smoke.update(rdt);
    }
    if (this.templeSetpiece) {
      const wasIntro = this.templeSetpiece.introActive;
      const wasShift = this.templeSetpiece.shiftActive;
      const skipIntro = !bladeBusy() && this.templeSetpiece.introActive && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.templeSetpiece.shiftActive) this.templeSetpiece.update(rdt, skipIntro, templeQteSnap);
      if (this.templeSetpiece.consumeCameraCut()) shot('act', () => this.camPose(), { cut: true, speed: 8 });
      if (this.templeSetpiece.introActive) {
        this.hud.on = false;
      } else if (wasIntro) {
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.templeSetpiece.shiftActive) {
        this.hud.on = false;
        this.hud.setSetpieceQte(this.templeSetpiece.qteHudState());
      } else if (wasShift) {
        this.hud.setSetpieceQte(null);
        this.setpieceSkipPtrId = null;
        this.setpieceSkipKey = false;
        this.padSetpieceSkip = false;
        this.hud.on = true;
        // Release-latch action buttons so held Beat 4 / skip keys never leak or stick in Phase-2 combat!
        this.inp.latch(false);
      }
      // 4/4 QTE Reward: apply existing Poise Break right after Phase-2 begins (and after boss roar/barrier reform finishes!)
      if (this.pendingTemplePoiseBreak && !this.templeSetpiece.shiftActive) {
        const boss = this.foes.find(f => isBoss(f) && f.st !== 'dead');
        if (!boss) {
          this.pendingTemplePoiseBreak = false;
        } else if (boss.st !== 'roar' && !(boss.mem.barrier > 0)) {
          this.pendingTemplePoiseBreak = false;
          boss.poise = 0;
          boss.brokenT = POISE_BREAK_DUR;
          boss.brokenStags = 0;
          dropTeles(boss);
          boss.attacking = false;
          boss.lunge = null;
          boss.combo = 0;
          setFoeState(boss, 'stagger', 1.25);
          boss.a.play(new Action('hurt', 1.0, 0.1, { power: 1.7 }));
          boss.a.tint(0xfff0b0, 0.95);
          cue('guardBreak', 1);
          const at = boss.pos.clone().setY(0.16);
          fxRing(at, 0xffe488, 3.2, { life: 0.55, width: 0.28, fill: 0.08 } as never);
          fxSparks(boss.a.chest(), 0xffe896, 22, 6.8, { life: 0.5 });
          fxChips(boss.a.chest(), [0xf2c248, 0xffe896, 0x4b5262], 12, { speed: 5.8, up: 3.8, size: 0.10, glow: 0.8 });
          popPix('破势', boss.a.head().add(V3(0, 0.58, 0)), { tier: 'highlight', slash: 'gold', color: '#fff4c4', accent: '#ffd258', life: 1.15 });
        }
      }
    }
    if (this.baimenSetpiece) {
      const wasIntro = this.baimenSetpiece.introActive;
      const wasShift = this.baimenSetpiece.shiftActive;
      const skip = !bladeBusy() && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.baimenSetpiece.shiftActive) this.baimenSetpiece.update(rdt, skip);
      if (this.baimenSetpiece.introActive) {
        this.hud.on = false;
      } else if (wasIntro) {
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.baimenSetpiece.shiftActive) {
        this.hud.on = false;
      } else if (wasShift) {
        this.hud.on = true;
      }
    }
    if (this.flagshipSetpiece) {
      const wasIntro = this.flagshipSetpiece.introActive;
      const wasShift = this.flagshipSetpiece.shiftActive;
      const skip = !bladeBusy() && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.flagshipSetpiece.shiftActive) this.flagshipSetpiece.update(rdt, skip);
      if (this.flagshipSetpiece.introActive) {
        this.hud.on = false;
        this.banner.hide();
      } else if (wasIntro) {
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.flagshipSetpiece.shiftActive) {
        this.hud.on = false;
      } else if (wasShift) {
        this.hud.on = true;
      }
    }
    if (this.cxHallSetpiece) {
      const wasIntro = this.cxHallSetpiece.introActive;
      const wasShift = this.cxHallSetpiece.shiftActive;
      const skip = !bladeBusy() && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.cxHallSetpiece.shiftActive) this.cxHallSetpiece.update(rdt, skip);
      if (this.cxIntroCui) this.cxIntroCui.update(rdt);
      if (this.cxHallSetpiece.introActive) {
        this.hud.on = false;
        this.banner.hide();
      } else if (wasIntro) {
        if (this.cxIntroCui) { this.cxIntroCui.dispose(); this.cxIntroCui = null; }
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.cxHallSetpiece.shiftActive) {
        this.hud.on = false;
      } else if (wasShift) {
        this.hud.on = true;
      }
    }
    if (this.kilnSetpiece) {
      const wasIntro = this.kilnSetpiece.introActive;
      const wasShift = this.kilnSetpiece.shiftActive;
      const skip = !bladeBusy() && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.kilnSetpiece.shiftActive) this.kilnSetpiece.update(rdt, skip);
      if (this.kilnIntroBoss) this.kilnIntroBoss.update(rdt);
      if (this.kilnSetpiece.introActive) {
        this.hud.on = false;
        this.banner.hide();
      } else if (wasIntro) {
        if (this.kilnIntroBoss) { this.kilnIntroBoss.dispose(); this.kilnIntroBoss = null; }
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.kilnSetpiece.shiftActive) {
        this.hud.on = false;
      } else if (wasShift) {
        this.hud.on = true;
      }
    }
    if (this.yardSetpiece) {
      const wasIntro = this.yardSetpiece.introActive;
      const wasShift = this.yardSetpiece.shiftActive;
      const skip = !bladeBusy() && (this.inp.b.attack.pressed || this.inp.b.dash.pressed || this.inp.b.jump.pressed || this.inp.b.special.pressed);
      if (!bladeBusy() || this.yardSetpiece.shiftActive) this.yardSetpiece.update(rdt, skip);
      if (this.yardIntroBoss) this.yardIntroBoss.update(rdt);
      if (this.yardSetpiece.introActive) {
        this.hud.on = false;
        this.banner.hide();
      } else if (wasIntro) {
        if (this.yardIntroBoss) { this.yardIntroBoss.dispose(); this.yardIntroBoss = null; }
        this.hud.on = true;
        if (this.phase === 'intro' && !this.heardWalk) {
          this.phase = 'fight';
          if (!this.tryGeneralEncounter()) this.spawnWave();
        }
      }
      if (this.yardSetpiece.shiftActive) {
        this.hud.on = false;
      } else if (wasShift) {
        this.hud.on = true;
      }
    }
    this.gates?.update(dt);
    if (this.pieces && this.hero) {
      const bodies = this.pieces.plates.length ? this.foes.filter(f => f.st !== 'dead').map(f => ({ pos: f.pos, r: f.d.r })) : [];
      const calm = !this.foes.some(f => f.st !== 'dead' && f.kind !== 'dummy');
      const pillars = this.pieces.plates.length && this.props ? this.props.fallenPillars() : [];
      const frame = { foes: bodies, heroRadius: this.hero.r, heroHeight: this.hero.y, waitZone: this.waitZone, pillars };
      for (const e of this.pieces.update(dt, this.hero.pos, calm, frame)) if (e.k === 'reward') void this.reward(e.tier);
      // act-202: backup oil-jar respawn (3.5s) while any barricade X stays sealed so early detonation never soft-locks the puzzle
      if (this.props && this.pieces.pieces.some(p => p.kind === 'barricade' && !p.open && p.t < 0)) {
        const spots = this.pieces.sp.fixed?.props;
        if (spots) {
          for (const sp of spots) {
            if (sp.kind !== 'oil') continue;
            const key = `${sp.x.toFixed(2)},${sp.z.toFixed(2)}`;
            if (this.props.hasOilNear(sp.x, sp.z, 4.0)) { this.oilRespawn.delete(key); continue; }
            const distHero = Math.hypot(this.hero.pos.x - sp.x, this.hero.pos.z - sp.z);
            const t = (this.oilRespawn.get(key) ?? 0) + dt;
            if (t >= 3.5 && distHero > 1.15) {
              this.oilRespawn.delete(key);
              this.props.spawnOil(sp.x, sp.z);
            } else {
              this.oilRespawn.set(key, t);
            }
          }
        }
      } else if (this.oilRespawn.size) {
        this.oilRespawn.clear();
      }
      // 11-18 定死的屋子: she walked into the next piece of the floor — its wave
      if (this.waitZone >= 0 && this.phase === 'fight' && this.pieces.zoneAt(this.hero.pos.x, this.hero.pos.z) === this.waitZone) { this.waitZone = -1; after(0.35, () => { if (this.phase === 'fight') this.spawnWave(); }); }
    }
    // a rainy or stormy room: lightning lights everything for a beat, the thunder a moment later
    tickSkyFlash(rdt);
    if ((this.spec?.weather === 'rain' || this.spec?.weather === 'storm') && (this.phase as string) !== 'opening') {
      const storm = this.spec.weather === 'storm';
      this.lightningT -= rdt;
      if (this.lightningT <= 0) {
        this.lightningT = storm ? 3.8 + Math.random() * 4.5 : 7 + Math.random() * 9;
        flashSky(storm ? 1.25 : 1);
        after(0.14, () => flashSky(storm ? 0.9 : 0.7));
        const d = storm ? 0.2 + Math.random() * 0.45 : 0.35 + Math.random() * 0.8;
        after(d, () => cue('thunder', storm ? 0.52 : 0.32));
      }
    }
    if (this.leaves) {
      this.leaves.update(dt, this.cam.x, this.cam.z);
      blood.update(dt);
      if (h.st === 'dash' && !h.airborne) { const speed = Math.hypot(h.vel.x, h.vel.z) || 1; this.leaves.kick(h.pos.x, h.pos.z, 0.8, h.vel.x / speed, h.vel.z / speed, 3.4); }
      // the guiding wind: every few seconds a gust from the hero's feet toward each open gate (11-18 屋子形态: when a walled-off block
      // or a pit stands between, toward the way round instead — the leaves show which way to go)
      if (this.phase === 'doors' && this.gates) { this.gustT -= dt; if (this.gustT <= 0) { this.gustT = 3.2; for (const t of this.gates.targets()) { const wd = this.grid?.way(h.pos.x, h.pos.z, t.x, t.z, 0.4); if (wd) this.leaves.gust(h.pos.x, h.pos.z, h.pos.x + wd[0] * 5, h.pos.z + wd[1] * 5); else this.leaves.gust(h.pos.x, h.pos.z, t.x, t.z); } cue('exitChime', 0.25); } }
    }
    // copper coins fly in; act-136 Scheme A stations (clear overhead iron-wood price plaques + J interact + merchant overview)
    { const got = this.coinsFx.update(dt, h.pos); if (got) { this.coins += got; cue('coin', 0.3); this.feed.push('coins', n => msg`铜钱 +${n}`, got); } const prof = profile(); this.hud.coins = this.coins; this.hud.iron = prof.iron; this.hud.herb = prof.herb; }
    const worldUiClear = !this.cards.on && !this.pause.on && !this.dialogue.on && !combatNow;
    const minPlateY = this.banner.bottomY > 0 ? this.banner.bottomY + 8 : 10;
    this.L.text.hide('act.station.hint');
    if (this.stations && this.phase === 'doors' && worldUiClear) {
      const moving = Math.hypot(h.vel.x, h.vel.z) > 0.8;
      const canPay = (st: Station) => st.price <= this.coins && (!st.id.endsWith('sharpen') || this.sharpenable().length > 0);
      this.stations.update(dt, h.pos, moving, canPay);
      this.stations.setPurse(this.coins);
      let ns = this.stations.near(h.pos);
      const nearMerch = !ns && this.stations.nearMerchant(h.pos);
      const rd = this.roadDuwu;
      const rdAvail = !!rd && !rd.talked && !rd.talking;
      const rdDist = rdAvail ? Math.hypot(rd.pos.x - h.pos.x, rd.pos.z - h.pos.z) : 99;
      const nsDist = ns ? Math.hypot(ns.at.x - h.pos.x, ns.at.z - h.pos.z) : 99;
      const nearRd = !nearMerch && rdAvail && rdDist < 2.25 && rdDist < nsDist;
      if (nearRd) ns = null;
      this.stationNear = ns;
      this.merchantNear = nearMerch;
      this.roadDuwuNear = nearRd;
      if (rd) {
        const wantYaw = Math.atan2(h.pos.x - rd.pos.x, h.pos.z - rd.pos.z);
        let dy = wantYaw - rd.actor.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        rd.actor.yaw += dy * Math.min(1, dt * 4);
        if (rd.exclaim) {
          rd.exclaim.visible = rdAvail;
          if (rdAvail) {
            const pulse = 0.5 + 0.5 * Math.sin(clock.rtime * 4.4);
            rd.exclaim.position.set(rd.pos.x, 2.25 + 0.06 * pulse, rd.pos.z);
            rd.exclaim.rotation.y = clock.rtime * 1.4;
          }
        }
      }
      // act-176: 走近任意摊位、行商或杜五时隐去其余空闲摊签；漫步时按距离排序并做屏幕防重叠剔除
      const stPlaced: Array<{ x: number; y: number }> = [];
      const stKk = Math.max(0.75, Math.min(2.2, Math.min(this.L.w / 1280, this.L.h / 720)));
      const stList = [...this.stations.list].sort((a, b) =>
        Math.hypot(a.at.x - h.pos.x, a.at.z - h.pos.z) - Math.hypot(b.at.x - h.pos.x, b.at.z - h.pos.z)
      );
      for (const st of stList) {
        if (st.done || st === ns || !!ns || nearMerch || nearRd) {
          this.worldPlates.hide('st.tag.' + st.id);
          continue;
        }
        const pt = worldToUi(V3(st.at.x, 1.9, st.at.z));
        if (pt.z >= 1 || stPlaced.length >= 4 || stPlaced.some(p => Math.abs(pt.x - p.x) < 104 * stKk && Math.abs(pt.y - p.y) < 38 * stKk)) {
          this.worldPlates.hide('st.tag.' + st.id);
          continue;
        }
        const poor = st.price > this.coins;
        this.worldPlates.setTag('st.tag.' + st.id, {
          text: st.label, price: st.price, poor, icon: st.icon,
          color: poor ? '#ffb4a4' : '#f4ecd8', accent: poor ? '#b83c32' : '#c8984e',
          x: pt.x, y: pt.y, minY: minPlateY, visible: true,
        });
        stPlaced.push({ x: pt.x, y: pt.y });
      }
      if (rdAvail && !ns && !nearMerch && !nearRd && rdDist < 8.5) {
        const dp = rd.actor.head();
        const pt = worldToUi(V3(dp.x, dp.y + 0.52, dp.z));
        if (pt.z < 1 && !stPlaced.some(p => Math.abs(pt.x - p.x) < 104 * stKk && Math.abs(pt.y - p.y) < 38 * stKk)) {
          this.worldPlates.setTag('st.duwu.tag', {
            text: rd.ri === 0 ? '杜五 · 热汤' : '杜五 · 胡饼', icon: 'talk',
            color: '#ffe29c', accent: '#d89a44',
            x: pt.x, y: pt.y, minY: minPlateY, visible: true,
          });
        } else {
          this.worldPlates.hide('st.duwu.tag');
        }
      } else {
        this.worldPlates.hide('st.duwu.tag');
      }
      if (ns) {
        const pt = worldToUi(V3(ns.at.x, 2.2, ns.at.z));
        const noSharp = ns.id.endsWith('sharpen') && !this.sharpenable().length;
        const action = noSharp ? '暂无可升阶秘传' : ns.poor ? '铜钱不足' : ns.id.startsWith('buy_') ? '购买' : ns.id === 'scroll' ? '研读' : '择取';
        const acc = ns.id.startsWith('rest_') ? '#ff9e4a' : ns.id === 'scroll' ? '#88e8c0' : '#e0b058';
        this.worldPlates.setInteract('st.active', {
          title: ns.label, sub: ns.desc, price: ns.price, poor: ns.poor, disabled: noSharp,
          action, icon: ns.icon, accent: acc, x: pt.x, y: pt.y, minY: minPlateY, visible: pt.z < 1,
        });
        this.worldPlates.hide('st.merchant');
        this.worldPlates.hide('st.duwu');
      } else {
        this.worldPlates.hide('st.active');
        if (nearMerch && this.stations.merchant) {
          const mp = this.stations.merchant.head();
          const pt = worldToUi(V3(mp.x, mp.y + 0.65, mp.z));
          this.worldPlates.setInteract('st.merchant', {
            title: '行商', sub: '四摊百货 · 一览选购', action: '看货', icon: 'coin',
            accent: '#ffd27a', x: pt.x, y: pt.y, minY: minPlateY, visible: pt.z < 1,
          });
          this.worldPlates.hide('st.duwu');
        } else if (nearRd && rd) {
          const dp = rd.actor.head();
          const pt = worldToUi(V3(dp.x, dp.y + 0.65, dp.z));
          this.worldPlates.setInteract('st.duwu', {
            title: '杜五', sub: rd.ri === 0 ? '热汤回血 · 另赠 25 铜钱' : '热胡饼回血 · 杀意 +1',
            action: '叙旧', icon: 'talk',
            accent: '#ffd27a', x: pt.x, y: pt.y, minY: minPlateY, visible: pt.z < 1,
          });
          this.worldPlates.hide('st.merchant');
        } else {
          this.worldPlates.hide('st.merchant');
          this.worldPlates.hide('st.duwu');
        }
      }
    } else {
      this.stationNear = null;
      this.merchantNear = false;
      this.roadDuwuNear = false;
      if (this.roadDuwu?.exclaim) this.roadDuwu.exclaim.visible = false;
      this.worldPlates.hidePrefix('st.');
    }
    // act-136: Occluded-treasure full-res UI marker badges (always clear stale indices from prior rooms first!)
    this.worldPlates.hidePrefix('tr.');
    if (this.pieces && worldUiClear) {
      this.pieces.rewards.forEach((r, idx) => {
        if (r.taken || this.pieces!.isRewardHidden(r)) return;
        const pt = worldToUi(V3(r.x, r.baseY + (r.tier === 'mythic' ? 1.85 : 1.65), r.z));
        this.worldPlates.setTag('tr.' + idx, {
          text: r.tier === 'mythic' ? '传世秘藏' : '秘藏',
          icon: r.tier === 'mythic' ? 'mythic' : 'chest',
          color: r.tier === 'mythic' ? '#ffcf88' : '#ffe890',
          accent: r.tier === 'mythic' ? '#ff6e30' : '#d8a64e',
          x: pt.x, y: pt.y, minY: minPlateY, visible: pt.z < 1,
        });
      });
    }
    // act-202: Restrained, device-adaptive, out-of-combat puzzle prompts (0 clutter during combat; max 1 focused puzzle nearby + fleeting ①②③ bell demo)
    this.worldPlates.hidePrefix('pz.');
    if (this.pieces && worldUiClear && !this.stationNear && !this.merchantNear && !this.roadDuwuNear) {
      const pieces = this.pieces;
      const touchUi = isTouchLayout();
      const keyTag = (a: 'attack' | 'special') => touchUi ? '' : PAD.device === 'pad' ? `[${actPad(a)}] ` : `[${actKey(a)}] `;
      const atkKey = keyTag('attack');
      const dartKey = keyTag('special');
      const bothKey = touchUi ? '' : PAD.device === 'pad'
        ? `[${actPad('attack')}/${actPad('special')}] `
        : `[${actKey('attack')}/${actKey('special')}] `;

      const onScreen = (pt: { x: number; y: number; z: number }) =>
        pt.z < 1 && pt.x > 24 && pt.x < this.L.w - 24 && pt.y > minPlateY && pt.y < this.L.h - 48;

      // Fleeting ① / ② / ③ numeral above the bell currently chiming its sequence demo, plus ✓ on already-solved bells (only when bell is on-screen)
      if (pieces.bells.length) {
        if (pieces.seqShowIdx >= 0 && pieces.seqShowNum >= 1 && pieces.seqShowNum <= 3) {
          const b = pieces.bells[pieces.seqShowIdx];
          if (b) {
            const pt = worldToUi(V3(b.x, b.baseY + 2.55, b.z));
            if (onScreen(pt)) {
              const numSym = pieces.seqShowNum === 1 ? '①' : pieces.seqShowNum === 2 ? '②' : '③';
              this.worldPlates.setTag('pz.bell.demo', {
                text: numSym, icon: 'star', color: '#fff2b0', accent: '#f0b840',
                x: pt.x, y: pt.y, minY: minPlateY, visible: true,
              });
            }
          }
        }
        const bp = pieces.bellProgress();
        if (bp.got > 0 && bp.got < bp.total) {
          pieces.bells.forEach((b, idx) => {
            if (!pieces.isBellSolved(idx)) return;
            const pt = worldToUi(V3(b.x, b.baseY + 2.45, b.z));
            if (onScreen(pt)) {
              this.worldPlates.setTag('pz.bell.ok.' + idx, {
                text: '◆', color: '#ffe492', accent: '#c89a42',
                x: pt.x, y: pt.y, minY: minPlateY, visible: true,
              });
            }
          });
        }
      }

      type PzCand = { score: number; x: number; y: number; z: number; text: string; icon: MiniIcon; color: string; accent: string; pillarHint?: { x: number; y: number; z: number } };
      let best: PzCand | null = null;
      const consider = (c: PzCand) => { if (!best || c.score < best.score) best = c; };
      const gy = (x: number, z: number) => this.grid ? this.grid.groundAt(x, z) : 0;

      // 1. Sealed barricades & nearby oil jars
      const sealedBars = pieces.pieces.filter(p => p.kind === 'barricade' && !p.open && p.t < 0);
      for (const p of sealedBars) {
        const bx = (p.rect.x0 + p.rect.x1) * 0.5, bz = (p.rect.z0 + p.rect.z1) * 0.5;
        const d = Math.hypot(bx - h.pos.x, bz - h.pos.z);
        if (d <= 4.5) {
          consider({ score: d, x: bx, y: gy(bx, bz) + 2.05, z: bz, text: '火油引爆', icon: 'fire', color: '#ffd699', accent: '#ff8a2a' });
        }
      }
      if (sealedBars.length && this.props) {
        for (const oil of this.props.liveOils()) {
          const dHero = Math.hypot(oil.x - h.pos.x, oil.z - h.pos.z);
          if (dHero > 3.8) continue;
          const nearBar = sealedBars.some(p => Math.hypot((p.rect.x0 + p.rect.x1) * 0.5 - oil.x, (p.rect.z0 + p.rect.z1) * 0.5 - oil.z) <= 11.5);
          if (nearBar) {
            consider({ score: dHero - 0.35, x: oil.x, y: gy(oil.x, oil.z) + 1.55, z: oil.z, text: msg`${atkKey}击飞轰木栅`, icon: 'fire', color: '#ffd699', accent: '#ff8a2a' });
          }
        }
      }

      // 2. Raised drawbridge & far-shore rope post
      for (const dr of pieces.drops) {
        if (dr.down || dr.t >= 0) continue;
        const dPost = Math.hypot(dr.post[0] - h.pos.x, dr.post[1] - h.pos.z);
        const cx = (dr.rect.x0 + dr.rect.x1) * 0.5, cz = (dr.rect.z0 + dr.rect.z1) * 0.5;
        const dBridge = Math.hypot(cx - h.pos.x, cz - h.pos.z);
        if (dPost <= 9.5 || dBridge <= 4.8) {
          consider({ score: Math.min(dPost * 0.65, dBridge), x: dr.post[0], y: dr.postY + 2.0, z: dr.post[1], text: msg`${dartKey}飞镖断绳`, icon: 'dart', color: '#c6f0ff', accent: '#5cc8f2' });
        }
      }

      // 3. Sluice wheel
      for (const w of pieces.wheels) {
        if (w.drain >= 0) continue;
        const d = Math.hypot(w.x - h.pos.x, w.z - h.pos.z);
        if (d <= 4.2) {
          const hits = pieces.wheelHits(w);
          consider({ score: d, x: w.x, y: w.baseY + 2.1, z: w.z, text: msg`${bothKey}连击开闸 · 还差 ${Math.max(1, WHEEL_HITS - hits)} 击`, icon: 'blade', color: '#c6f0ff', accent: '#5cc8f2' });
        }
      }

      // 4. Locked gates (plate-linked vs bell-linked)
      for (const g of pieces.pieces) {
        if (g.kind !== 'gate' || g.open || g.t >= 0) continue;
        const gx = (g.rect.x0 + g.rect.x1) * 0.5, gz = (g.rect.z0 + g.rect.z1) * 0.5;
        const d = Math.hypot(gx - h.pos.x, gz - h.pos.z);
        if (d > 4.5) continue;
        if (pieces.isPlateGate(g)) {
          const linked = pieces.plates.filter(p => p.gate === g);
          const lit = linked.filter(p => p.down || p.grace > 0).length;
          consider({ score: d, x: gx, y: gy(gx, gz) + 2.2, z: gz, text: msg`镇石机关门 · 已砸沉 ${lit}/${linked.length}`, icon: 'lock', color: '#b8f6e4', accent: '#58caa8' });
        } else if (pieces.bells.length) {
          if (!this.bellGateReplay.has(g)) { this.bellGateReplay.add(g); pieces.replayBellsNow(); }
          const bp = pieces.bellProgress();
          consider({ score: d, x: gx, y: gy(gx, gz) + 2.2, z: gz, text: msg`听音依序敲铃 · ${bp.got}/${bp.total}`, icon: 'lock', color: '#ffe8a6', accent: '#e0b04c' });
        }
      }

      // 5. Heavy Slam Plates (must aerial plunge 跳+斩 to depress, or pin with toppled pillar)
      for (const pl of pieces.plates) {
        if (pl.gate.latched || pl.gate.open || pl.gate.t >= 0) continue;
        const d = Math.hypot(pl.x - h.pos.x, pl.z - h.pos.z);
        if (d > 4.2) continue;
        const linked = pieces.plates.filter(p => p.gate === pl.gate);
        const lit = linked.filter(p => p.down || p.grace > 0).length;
        const slamKey = PAD.device === 'touch' ? '跳起下劈' : PAD.device === 'pad' ? `${actPad('jump')}+${actPad('attack')} 劈山` : `[${actKey('jump')}]+[${actKey('attack')}] 劈山`;
        const text = linked.length <= 1
          ? msg`${slamKey} · 砸沉镇石`
          : lit === 0 ? msg`${slamKey}砸沉 · ${lit}/${linked.length}` : msg`速砸另一块 · ${lit}/${linked.length}`;
        let pillarHint: { x: number; y: number; z: number } | undefined;
        if (!pl.down && this.props) {
          let bestPilDist = 3.2;
          for (const pil of this.props.intactPillars()) {
            const dp = Math.hypot(pil.x - pl.x, pil.z - pl.z);
            if (dp < bestPilDist) { bestPilDist = dp; pillarHint = { x: pil.x, y: gy(pil.x, pil.z) + 2.2, z: pil.z }; }
          }
        }
        consider({ score: d, x: pl.x, y: pl.baseY + 1.45, z: pl.z, text, icon: 'star', color: '#ffe6a8', accent: '#e0a848', pillarHint });
      }

      // 6. Unsolved three-tone bells
      if (pieces.bells.length) {
        const bp = pieces.bellProgress();
        if (bp.got < bp.total) {
          pieces.bells.forEach((b, idx) => {
            if (pieces.isBellSolved(idx)) return;
            const d = Math.hypot(b.x - h.pos.x, b.z - h.pos.z);
            if (d > 3.8) return;
            const text = pieces.bellWrongT > 0 ? '音序有误 · 再听一遍' : msg`依序敲铃 · ${bp.got}/${bp.total}`;
            consider({ score: d, x: b.x, y: b.baseY + 2.25, z: b.z, text, icon: 'star', color: pieces.bellWrongT > 0 ? '#ffb4a0' : '#ffe8a6', accent: pieces.bellWrongT > 0 ? '#d8563c' : '#e0b04c' });
          });
        }
      }

      // 7. Unbroken hollow walls (very close listening range)
      for (const p of pieces.pieces) {
        if (p.kind !== 'hollow' || p.open || p.t >= 0) continue;
        const hx = (p.rect.x0 + p.rect.x1) * 0.5, hz = (p.rect.z0 + p.rect.z1) * 0.5;
        const d = Math.hypot(hx - h.pos.x, hz - h.pos.z);
        if (d <= 3.0) {
          const text = p.hits === 0 ? '墙内空响 · 挥刀试探' : msg`空心暗墙 · 再劈 ${Math.max(1, 3 - p.hits)} 刀`;
          consider({ score: d + 0.3, x: hx, y: gy(hx, hz) + 1.95, z: hz, text, icon: 'blade', color: '#eaf0f8', accent: '#a4b8d0' });
        }
      }

      if (best) {
        const b = best as PzCand;
        const pt = worldToUi(V3(b.x, b.y, b.z));
        if (onScreen(pt)) {
          this.worldPlates.setTag('pz.main', {
            text: b.text, icon: b.icon, color: b.color, accent: b.accent,
            x: pt.x, y: pt.y, minY: minPlateY, visible: true,
          });
        }
        if (b.pillarHint) {
          const pp = worldToUi(V3(b.pillarHint.x, b.pillarHint.y, b.pillarHint.z));
          if (onScreen(pp)) {
            this.worldPlates.setTag('pz.pillar', {
              text: '斩断压板', icon: 'blade', color: '#ffe6b0', accent: '#d89a44',
              x: pp.x, y: pp.y, minY: minPlateY, visible: true,
            });
          }
        }
      }
    }
    // act-218: Broken-bridge traversal cue stays visible even when North-Bank foes are alive (combatNow = true)
    const gapCueNow = this.arena?.shape?.fixed?.gapCue;
    if (gapCueNow && !this.cards.on && !this.pause.on && !this.dialogue.on && !this.stationNear && !this.merchantNear && !this.roadDuwuNear) {
      const dGap = Math.hypot(gapCueNow[0] - h.pos.x, gapCueNow[1] - h.pos.z);
      if (dGap <= 6.2 && h.pos.z >= gapCueNow[1] - 1.0) {
        const gapGy = this.grid ? this.grid.groundAt(gapCueNow[0], gapCueNow[1]) : 0;
        const gpt = worldToUi(V3(gapCueNow[0], gapGy + 1.75, gapCueNow[1] - 1.35));
        if (gpt.z < 1 && gpt.x > 24 && gpt.x < this.L.w - 24 && gpt.y > minPlateY && gpt.y < this.L.h - 48) {
          const gapKey = PAD.device === 'touch' ? '跳 + 闪身' : PAD.device === 'pad' ? `${actPad('jump')}+${actPad('dash')}` : `[${actKey('jump')}]+[${actKey('dash')}]`;
          this.worldPlates.setTag('pz.gap', {
            text: msg`${gapKey} · 飞跃断桥`, icon: 'star', color: '#d4f0ff', accent: '#62c4ff',
            x: gpt.x, y: gpt.y, minY: minPlateY, visible: true,
          });
        }
      }
    }
    // doors: the boards rise + wuxia-flavored title + plain-language payoff subtitle cleanly above open exit gates
    this.worldPlates.hidePrefix('door.');
    if (this.phase === 'doors') {
      const archPlain = (a: Archetype) => (
        a === 'blood' ? '流血斩杀' :
        a === 'poise' ? '碎甲爆发' :
        a === 'shadow' ? '点穴追影' :
        '护体提速'
      );
      const doorTags: Array<{ idx: number; title: string; sub: string; ico: MiniIcon; acc: string; x: number; y: number }> = [];
      this.doors.forEach((d, i) => {
        d.lift = Math.min(1, d.lift + dt * 2.2); d.g.position.y = -2.4 * (1 - d.lift) ** 2;
        const plan = this.nextRooms[i];
        if (worldUiClear && plan && d.lift > 0.35) {
          const info = roomInfo(plan.type, plan.region ?? this.region, this.route);
          const rw = plan.reward;
          const archKey = rw?.k === 'boon' ? rw.arch : undefined;
          const arch = archKey ? ARCH_INFO[archKey] : null;
          const ap = archKey ? archPlain(archKey) : '';
          let title = info.name;
          let sub = '';
          let ico: MiniIcon = 'door';
          let acc = '#d6a856';
          if (this.prologue === 2 && rw?.k === 'manual') {
            title = i === 0 ? '刀谱 · 刀芒裂地' : '刀谱 · 追步断云';
            sub = i === 0 ? '习得刀光横扫与地裂剑气' : '习得二段居合与升龙断云';
            ico = 'blade'; acc = i === 0 ? '#74e0c4' : '#f0c458';
          } else if (this.prologue === 3 && plan.type === 'boss') {
            title = '崔府正庭'; sub = '直面崔玄 · 雪夜决战'; ico = 'boss'; acc = '#e84838';
          } else if (plan.type === 'boss') {
            title = '关底首领'; sub = '通往下一章'; ico = 'boss'; acc = '#e84838';
          } else if (plan.type === 'elite') {
            title = arch ? msg`死士 · ${arch.name}珍绝` : '死士 · 珍绝秘传';
            sub = ap ? msg`高阶${ap}秘传` : '高阶流派秘传';
            ico = archKey ?? 'scroll'; acc = arch ? arch.col : '#e85840';
            if (rw?.k === 'meta') { title = msg`死士 · 残铁+${rw.iron} 药引+${rw.herb}`; sub = '大量锻刀与参悟材料'; ico = 'meta'; acc = '#c8a8ff'; }
            else if (rw?.k === 'coins') { title = msg`死士 · 铜钱 +${rw.n}`; sub = '大量行商采买铜钱'; ico = 'coin'; acc = '#ffd258'; }
          } else if (plan.type === 'event') {
            title = info.name; sub = '常驻加护'; ico = 'star'; acc = '#f0bc48';
          } else if (plan.type === 'boon') {
            const sg = this.scrollGives(plan.region ?? this.region);
            title = sg === 'manual' ? '古卷刀谱' : sg === 'up' ? '秘卷 · 秘传升阶' : '稀世秘卷';
            sub = sg === 'manual' ? '领悟佩刀新招' : sg === 'up' ? '精进已得秘传' : '高阶流派秘传';
            ico = sg === 'manual' ? 'blade' : 'scroll'; acc = sg === 'manual' ? '#ffe488' : '#64d8ac';
          } else if (plan.type === 'shop') {
            title = '行商'; sub = '铜钱买秘传或疗伤'; ico = 'coin'; acc = '#f0b848';
          } else if (plan.type === 'rest') {
            title = '歇脚'; sub = '疗伤回血或精进秘传'; ico = 'fire'; acc = '#ff9848';
          } else if (rw?.k === 'boon') {
            title = arch ? msg`${arch.name}秘传` : '流派秘传';
            sub = ap ? msg`${ap}秘传` : '流派秘传三选一';
            ico = archKey ?? 'scroll'; acc = arch ? arch.col : '#ffd27a';
          } else if (rw?.k === 'coins') {
            title = msg`铜钱 +${rw.n}`; sub = '可供行商采买'; ico = 'coin'; acc = '#ffd258';
          } else if (rw?.k === 'maxHp') {
            title = msg`气血上限 +${rw.n}`; sub = '提升气血上限并疗伤'; ico = 'heal'; acc = '#72e298';
          } else if (rw?.k === 'meta') {
            title = msg`残铁+${rw.iron} 药引+${rw.herb}`; sub = '归窑锻刀与参悟材料'; ico = 'meta'; acc = '#c8a8ff';
          } else if (rw?.k === 'heal') {
            title = '回气疗伤'; sub = '回复两成气血'; ico = 'heal'; acc = '#68e498';
          } else if (rw?.k === 'manual') {
            title = '武器刀谱'; sub = '习得佩刀新招'; ico = 'blade'; acc = '#ffe488';
          }
          const pt = worldToUi(V3(d.g.position.x, d.g.position.y + 4.35, d.g.position.z));
          if (pt.z < 1) {
            // Keep compact title-only on tight mobile viewports so two frameless sumi exit washes breathe cleanly across top-center!
            const showSub = this.L.w >= 960;
            doorTags.push({ idx: i, title, sub: showSub ? sub : '', ico, acc, x: pt.x, y: pt.y });
          }
        }
        if (this.phase !== 'doors') return;
        const p = h.pos, l = d.ex.lane, bk = d.ex.dir[1] < 0, out = bk ? p.z < PLAY.z0 - 1.2 : d.ex.dir[0] < 0 ? p.x < PLAY.x0 - 1.2 : p.x > PLAY.x1 + 1.2;
        if (this.gates?.onGlow(p, d.ex.id) || (out && p.x > l.x0 - 0.4 && p.x < l.x1 + 0.4 && p.z > l.z0 - (bk ? 6 : 0.4) && p.z < l.z1 + 0.4)) this.leave(i);
      });
      if (doorTags.length) {
        doorTags.sort((a, b) => a.x - b.x);
        let prevRight = 0;
        for (const dtg of doorTags) {
          // Natural gate projection (no forced horizontal dodge away from HP bar); underUi layers signposts cleanly underneath the 3D HP bar!
          const reqMinX = prevRight > 0 ? prevRight + 10 : 0;
          this.worldPlates.setTag('door.' + dtg.idx, {
            text: dtg.title, sub: dtg.sub || undefined, icon: dtg.ico, emblem: true, frameless: true, underUi: true,
            color: '#fff6da', accent: dtg.acc, x: dtg.x, y: dtg.y, minX: reqMinX, minY: minPlateY, visible: true,
          });
          const rect = this.worldPlates.getRect('door.' + dtg.idx);
          if (rect) prevRight = Math.max(prevRight, rect.x + rect.w);
        }
      }
    }
    // the camera: follows the hero with a little lead, held inside the room
    // the lead follows the run, capped at running speed (a dash or a knock-back no longer throws the view forward)
    const vel = h.vel.clone().setY(0), vl = vel.length(); if (vl > TUNE.heroSpeed) vel.multiplyScalar(TUNE.heroSpeed / vl);
    // 11-18 镜头取景 (用户：「3C总之都要再加强」): in a fight the view leans toward the foes she is fighting (their middle, a fifth of the
    // way, at most 2.2 m) and draws back a little when they crowd round her, in again when one or two are left
    let fx = 0, fz = 0, fn = 0;
    if (this.phase === 'fight') for (const f of this.foes) if (f.st !== 'dead' && f.kind !== 'dummy') { const dx = f.pos.x - h.pos.x, dz = f.pos.z - h.pos.z; if (dx * dx + dz * dz < 81) { fx += dx; fz += dz; fn++; } }
    const lean = fn ? V3(fx / fn, 0, fz / fn).multiplyScalar(0.22) : V3(); if (lean.length() > 2.2) lean.setLength(2.2);
    this.frameLean.lerp(lean, 1 - Math.exp(-2.2 * rdt)); this.crowd += (Math.max(0, Math.min(1, (fn - 2) / 4)) - this.crowd) * Math.min(1, rdt * 1.2);
    this.bossLookT = Math.max(0, this.bossLookT - rdt); this.bossLook += ((this.bossLookT > 0 ? 1 : 0) - this.bossLook) * Math.min(1, rdt * (this.bossLookT > 0 ? 2.2 : 1.2));
    // (11-20 用户：「镜头前移值有点过大，高速来回移动的时候会有点晕」: less lead, and the lead itself eases (≈0.45 s) — turning back
    //  and forth no longer swings the view across with every reversal)
    this.camLeadV.lerp(vel.multiplyScalar(TUNE.camLead), 1 - Math.exp(-2.2 * rdt));
    const lead = this.camLeadV, want = h.pos.clone().add(lead).add(this.frameLean);
    // enemies come from the back of the room: the view sits a little ahead of the hero
    // held inside the room: 2.7 m in from the side edges, 2 m from the back, 3.2 m from the front (on the 2x stage it roams much more)
    const nr = this.yard?.near ?? 0, xc = (PLAY.x0 + PLAY.x1) / 2;
    const yardOut = (this.phase === 'yard' || (this.phase === 'leaving' && this.room === -1)) && (h.pos.z > 6.2 || h.pos.x < -13.5);
    const lookNorthStairs = yardOut && h.pos.x < -15.0 && h.pos.z < -6.0;
    const xr = (PLAY.x1 - PLAY.x0) / 2 - (yardOut ? 1.0 : 2.7) + 1.0 * nr;
    want.z -= lookNorthStairs ? 2.6 : yardOut ? 0.35 : 0.9 * (1 - nr); want.x = Math.max(xc - xr, Math.min(xc + xr, want.x)); want.z = Math.max(PLAY.z0 + (lookNorthStairs ? -2.2 : yardOut ? 0.8 : 2.0), Math.min(yardOut ? PLAY.z1 - 0.6 : this.room < 0 ? PLAY.z1 - 3.2 : camSouthLimit(this.grid, PLAY.z1, h.pos.z), want.z)); want.y = 0;
    this.cam.lerp(want, 1 - Math.exp(-5 * rdt)); followShadow(this.cam.x, this.cam.z); this.camSprings(rdt);
    // the charge: the gold ring round the feet fills, sparks off the blade's point (faster as it fills), a flash when full
    const ch = h.charge; this.ring.visible = ch > 0.01;
    if (this.ring.visible) {
      // 11-17 屏息: full, the ring runs back down as the breath is held; the last 0.4 s it trembles and dims, then she lets it go
      const br = h.breath, left = br * TUNE.stanceHold, warn = ch >= 1 && left < 0.4 ? 1 - left / 0.4 : 0;
      const k = Math.round((ch < 1 ? ch : Math.max(0.02, br)) * 48) / 48;
      if (k !== this.ringK) { this.ringK = k; this.ring.geometry.dispose(); this.ring.geometry = new THREE.RingGeometry(0.62, 0.74, 48, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.01, k)).rotateX(-Math.PI / 2); }
      this.ring.position.set(h.pos.x + (Math.random() - 0.5) * 0.07 * warn, 0.05 + h.y, h.pos.z + (Math.random() - 0.5) * 0.07 * warn);
      const m = this.ring.material as THREE.MeshBasicMaterial; m.opacity = ch >= 1 ? (0.55 + 0.15 * Math.sin(clock.rtime * 14)) * (1 - 0.45 * warn * (0.5 + 0.5 * Math.sin(clock.rtime * 45))) : 0.5; m.color.setHex(ch >= 1 ? 0xffe7a0 : 0xffc848); if (warn > 0) m.color.lerp(new THREE.Color(0x8a6a48), 0.7 * warn);
      this.sparkT -= rdt; if (this.sparkT <= 0) { this.sparkT = 0.13 - 0.08 * ch; fxSparks(h.a.bones.weapon ? h.a.bones.weapon.localToWorld(V3(0, 0, (h.def.tip ?? 13) * CELL)) : h.a.chest(), 0xffd070, ch >= 1 ? 4 : 2, 1.5 + 2 * ch, { life: 0.3 }); }
    } else this.ringK = -1;
    if (h.fullT > 0.34) { fxRing(h.pos.clone().setY(0.08), 0xffe7a0, 1.3, { life: 0.3 } as never); shake(0.06 * TUNE.shake); this.camPunch(0.025); fxSparks(h.a.local(0.12, 0.95, 0.05), 0xfff6dc, 14, 4); this.flashScreen(0.1, 0xfff0c8); }
    // 11-18 藏锋: the blade hums in its sheath as the stance fills (and swells like a pulse while the breath is held); the world dims a little
    // (11-18 拼刀: while blades are locked the same steel drone is the edges grinding — higher and louder as it gets harder)
    { const ch = h.st === 'charge' ? h.charge : 0, dh = this.duel.hum; audio.hum(dh >= 0 ? dh : ch > 0 ? Math.min(1, 0.25 + 0.75 * ch) : 0, dh >= 0 ? 0 : ch >= 1 ? 1 : 0); this.dimTo(Math.max(ch > 0 ? 0.35 + 0.65 * ch : 0, this.tut.dim), rdt); }
    // (11-19 用户：「画面的颜色也没有变」: a lesson drains the colour out of the world, so it reads as time held)
    if (this.tut.k > 0.003) { const tk = this.tut.k; GRADE.desat = Math.max(GRADE.desat, 0.78 * tk); if (this.vigBase >= 0) GRADE.vig = Math.max(GRADE.vig, this.vigBase + 0.6 * tk); }
    this.tutCam += (this.tut.k - this.tutCam) * Math.min(1, rdt * 5);
    this.flashStep(rdt);
    this.hud.btns.attack.charge = ch;
    const nowCue = h.st === 'charge' && (this.threats(TUNE.iaiWin).foes.length > 0 || this.threats(TUNE.iaiWin).arrows.length > 0);
    const ab = this.hud.btns.attack as { now?: boolean }; ab.now = nowCue;
    if (nowCue && this.ring.visible) { const m = this.ring.material as THREE.MeshBasicMaterial; m.color.setHex(0xffffff); m.opacity = 0.95; }
    // the counter is waiting: gold sparks off the point, the cut button's rim lit
    this.dodgeCd -= rdt; this.hud.btns.attack.hot = h.counterT > 0;
    this.tut.post(h, this.hud.btns as never, n => this.hud.btnKick(n, 0.6));
    // 12-05 the black walk: if she has stood a while and hardly walked, the quiet prompt plate (WASD / 拖动摇杆 + 移动)
    if (this.heardWalk && this.heard && !this.botOn) { const ho = this.heard, a = ho.walked < 1.2 ? Math.min(1, (ho.t - 4.6) / 0.5) : Math.max(0, Math.min(1, (ho.still - 3.5) / 0.5)); this.tut.hint('move', a); }   // (the place card has gone by 4.6 s)
    if (h.counterT > 0) { this.sparkT -= rdt; if (this.sparkT <= 0) { this.sparkT = 0.06; fxSparks(h.a.bones.weapon ? h.a.bones.weapon.localToWorld(V3(0, 0, (h.def.tip ?? 13) * CELL)) : h.a.chest(), 0xffd060, 3, 2.5, { life: 0.3 }); } }
    // the landing spot under a jump (follows deck elevation on platforms & ramps!)
    const hGroundY = this.grid ? this.grid.groundAt(h.pos.x, h.pos.z) : 0;
    if (hideFieldHero) { h.a.root.visible = false; }
    this.blob.visible = (h.alive || h.y > 0.03) && h.a.root.visible; this.blob.position.set(h.pos.x, hGroundY + 0.03, h.pos.z); this.blob.scale.setScalar(0.62 * Math.max(0.6, 1 - h.y * 0.22)); (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.78 - Math.min(0.3, h.y * 0.12);
    // the foes' contact shadows (a pool, one per live foe; the dummies stand on their own stone feet)
    const softOnly = OPT.bakedShadows && QUALITY.tier === 'low';
    if (softOnly && this.stage && !this.propContacts) this.propContacts = new ContactBatch(this.stage.root);
    const groupFoes = OPT.foeContacts && QUALITY.tier === 'mid';
    if (groupFoes && this.stage && !this.foeContacts) this.foeContacts = new ContactBatch(this.stage.root, contactMaterial());
    this.foeContacts?.begin(); this.propContacts?.begin();
    if (softOnly && this.propContacts) { debrisContacts(this.propContacts); this.props?.contacts(this.propContacts); this.pieces?.contacts(this.propContacts); }
    let si = 0;
    for (const f of this.foes) {
      if (f.st === 'dead' || f.kind === 'dummy' || f.mem.hidden) continue;
      const fGroundY = this.grid ? this.grid.groundAt(f.pos.x, f.pos.z) : 0;
      if (softOnly && this.propContacts) { this.propContacts.add(f.pos.x, f.pos.z, f.d.r * 1.55); continue; }
      if (groupFoes && this.foeContacts) { this.foeContacts.add(f.pos.x, f.pos.z, f.d.r * 1.55, f.d.r * 1.55, fGroundY + 0.03); continue; }
      let m = this.shadows[si]; if (!m) { m = contactShadow(); scene.add(m); this.shadows.push(m); }
      m.visible = true; m.position.set(f.pos.x, fGroundY + 0.03, f.pos.z); m.scale.setScalar(f.d.r * 1.55); si++;
    }
    this.foeContacts?.end(); this.propContacts?.end();
    for (; si < this.shadows.length; si++) this.shadows[si].visible = false;
    // HUD
    const B = this.hud.btns; void B;
    // the dart button shows no cool-down (a third of a second would only flicker)
    // the dart button: dark and sinking while the three reload; the lamps show the darts left
    this.hud.showMeta = this.phase === 'yard';
    this.hud.ultLabel = weaponDef(h.weaponId).ult.name;
    this.hud.setCooldowns({ attack: 0, jump: 0, ult: 0, dash: Math.max(0, h.dashCd / TUNE.dashCd), special: h.dartReload > 0 ? h.dartReload / TUNE.dartReload : 0 });
    this.hud.setPips('special', h.dartAmmo, TUNE.dartCharges);
    // 11-17 气: the yard (试剑坪) fills it back by itself (practise 破势 without building it first)
    if (this.phase === 'yard' && h.st !== 'charge') h.qi = Math.min(Hero.QI_MAX, h.qi + rdt * 1.5);
    this.hud.setQi(h.qi, Hero.QI_MAX, h.st === 'charge');
    this.syncHeroHat();
    this.fullAuraStep(rdt, h);
    if (h.qiDenied) {
      h.qiDenied = false;
      this.hud.denyAttack();
      popPix('气竭', h.a.chest().add(V3(0.58, 0.16, 0)), { tier: 'warn', color: '#ffe6dc', accent: '#c8342a', life: 0.80 });
      cue('drySheathe', 0.85);
    }
    if (h.dartDenied) {
      h.dartDenied = false;
      this.hud.denyDart();
      popPix('空匣', h.a.chest().add(V3(0.58, 0.30, 0)), { tier: 'warn', color: '#ffe6dc', accent: '#c8342a', life: 0.80 });
      cue('emptyQuiver', 0.85);
    }
    if (h.dartReloaded) {
      h.dartReloaded = false;
      this.hud.btnKick('special', 0.65, 0xffe498);
      cue('bladeRing', 0.26, 1.55);
    }
    // Cinema-grade edge-hugging arterial crimson low-HP heartbeat vignette (GRADE.bloodVig)
    const hpFrac = h.hp / Math.max(1, h.maxHp);
    const lowFight = this.phase === 'fight' && h.alive && hpFrac <= 0.35 && !this.cards.on && !this.pause.on;
    const lowDoors = this.phase === 'doors' && h.alive && hpFrac <= 0.25 && !this.cards.on && !this.pause.on;
    if (lowFight || lowDoors) {
      const urg = Math.max(0, Math.min(1, (0.35 - hpFrac) / 0.25));
      const sev = (lowFight ? 0.72 + 0.38 * urg : 0.48 + 0.24 * urg);
      const hz = 1.0 + 0.38 * urg;
      if (lowFight) {
        this.lowBeatT -= rdt;
        if (this.lowBeatT <= 0) { this.lowBeatT = 1 / hz; cue('land', 0.24 + 0.12 * urg); }
      }
      const ph = (clock.rtime * hz) % 1;
      const beat = Math.min(1, Math.exp(-Math.pow((ph - 0.14) / 0.085, 2)) + 0.64 * Math.exp(-Math.pow((ph - 0.33) / 0.095, 2)));
      const wantVig = (0.44 + 0.68 * beat) * sev;
      this.lowVigK += (wantVig - this.lowVigK) * Math.min(1, rdt * 10);
    } else {
      this.lowBeatT = 0;
      this.lowVigK += (0 - this.lowVigK) * Math.min(1, rdt * 7);
      if (this.lowVigK < 0.005) this.lowVigK = 0;
    }
    GRADE.bloodVig = this.lowVigK;
    this.L.text.hide('act.tip');
    if (h.exhaled) { h.exhaled = false; const at = h.a.head().add(h.a.fwd().multiplyScalar(0.25)); fxSmoke(at, 0xe6eef2, 12, { r: 0.12, spd: 1.7, up: 0.6, s: 0.24, life: 0.8 }); fxRing(h.pos.clone().setY(0.06), 0xb8a888, 0.9, { life: 0.3 } as never); }
    // the move links open right now, shown on the buttons (act-18): 追影 > 穿风斩 > 下劈 > 反击 on the cut button
    { const fighting = this.phase === 'fight' || this.phase === 'yard', acting = fighting || this.phase === 'doors', chase = fighting && !!h.moves.fr_chase && !!this.chaseTarget();
      const atk = isTouchLayout() && ((this.npcNear && !this.noTalk) || this.stationNear || this.merchantNear || this.roadDuwuNear) ? 'talk' : !acting ? null : chase ? 'chase' : h.canDashCut ? 'dcut' : fighting && h.canKeep ? 'keep' : fighting && h.canPause ? 'pause' : fighting && h.canAirCut ? 'acut' : (h.st === 'air' && h.airborne) ? 'plunge' : fighting && h.counterT > 0 ? 'counter' : null;
      // (11-18 四本新刀谱: 断云 on the cut button, 牵红 on the dart button, 踏顶 on the jump button, 掠地 on the dash button)
      const hints = { attack: atk, special: !fighting ? null : h.canBackDart ? 'back' : h.canReel ? 'reel' : h.canCutDart ? 'cdart' : null, jump: !acting ? null : fighting && h.canLaunch ? 'launch' : fighting && h.canKick ? 'kick' : fighting && h.canStomp ? 'stomp' : h.canDoubleJump ? 'dbl' : null,
        dash: fighting && h.canSwoop ? 'swoop' : null } as const;
      if (!this.demo.on) { this.hud.setHints(hints); this.teach(hints); } }   // (the demonstration drives the buttons' links itself)
    this.hud.heroAt.copy(h.pos);
    // (11-18: a foe out of sight — a 死士 in the shadow, a 水鬼 under the water — shows no bar over its head)
    const wasHudOn = this.hud.on;
    if (this.cards.on && this.phase !== 'pick') this.hud.on = false;
    this.hud.cinemaBarH = this.duel.barH;
    this.hud.inDuel = this.duel.on;
    if (this.duel.on) this.banner.hide();
    const hideFoeBars = this.isSetpieceActive();
    const visibleFoes = hideFoeBars ? [] : (this.foes.some(f => f.mem.hidden && !isBoss(f)) ? this.foes.filter(f => !f.mem.hidden || isBoss(f)) : this.foes);
    this.hud.update(rdt, this.inp, visibleFoes); this.cards.update(rdt); this.banner.update(rdt); this.feed.update(rdt, this.hud.feedAt, this.hud.k, this.hud.on && !this.cards.on && !hideFoeBars);
    this.templeSetpiece?.renderQteOverlay(this.hud.btnAnchors());
    this.mintSetpiece?.renderQteOverlay(this.hud.btnAnchors());
    if (this.cards.on && this.phase !== 'pick' && !this.hud.on) this.hud.on = wasHudOn;
    this.L.on = true;
  }
  // ------------------------------------------------------------ input
  private readonly aimRay = new THREE.Raycaster();
  private readonly aimNdc = new THREE.Vector2();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly aimHit = new THREE.Vector3();
  /** Raycast desktop mouse cursor onto the hero's ground plane for smooth 360° dart aiming (hold RMB). */
  private mouseAimWorld(): THREE.Vector3 | null {
    if (!this.hero || this.L.w <= 0 || this.L.h <= 0) return null;
    this.aimNdc.set((this.inp.mousePos.x / this.L.w) * 2 - 1, -(this.inp.mousePos.y / this.L.h) * 2 + 1);
    this.aimRay.setFromCamera(this.aimNdc, camera);
    this.aimPlane.constant = -(this.hero.pos.y + 0.65);
    if (!this.aimRay.ray.intersectPlane(this.aimPlane, this.aimHit)) return null;
    const dx = this.aimHit.x - this.hero.pos.x, dz = this.aimHit.z - this.hero.pos.z;
    const d = Math.hypot(dx, dz);
    return d > 0.25 ? V3(dx / d, 0, dz / d) : null;
  }
  private hideoutTargetPos(id: string): { x: number; z: number } | null {
    const npc = this.npcs.find(n => n.id === id);
    if (npc) return { x: npc.x, z: npc.z };
    if (id === 'duwu_memorial') return { x: HIDEOUT.people.duwu.x, z: HIDEOUT.people.duwu.z };
    if (id === 'weaponRack') return { x: HIDEOUT.weaponRack.x, z: HIDEOUT.weaponRack.z };
    if (id === 'keepsakeBox') return { x: HIDEOUT.keepsakeBox.x, z: HIDEOUT.keepsakeBox.z };
    if (id === 'lantern') return { x: HIDEOUT.lantern.x, z: HIDEOUT.lantern.z };
    if (id === 'trialStele') return { x: HIDEOUT.trialStele.x, z: HIDEOUT.trialStele.z };
    if (id === 'north_gate_locked') return { x: HIDEOUT.northExit.x + 0.3, z: (HIDEOUT.northExit.z0 + HIDEOUT.northExit.z1) * 0.5 };
    if (id.startsWith('zone_')) {
      const zdef = HIDEOUT_ZONES[id.slice(5) as HideoutZoneId];
      return zdef ? { x: zdef.monument.x, z: zdef.monument.z } : null;
    }
    if (id.startsWith('garden_')) {
      const gp = HIDEOUT.gardenPlots[Number(id.slice(7))];
      return gp ? { x: gp.x, z: gp.z } : null;
    }
    return null;
  }

  /** Hit-test visible overhead interaction bubbles first, then 3D NPC bodies projected to screen CSS space. */
  private hitWorldInteract(x: number, y: number, touch: boolean): { kind: 'hideout'; id: string } | { kind: 'station'; id: string } | { kind: 'merchant' } | { kind: 'roadDuwu' } | null {
    if (this.inCombat() || this.noTalk || this.shopOpening || this.dialogue.on || this.cards.on || this.pause.on || this.timeline.on || this.donningHat || this.departAnim) return null;
    const pad = touch ? 12 : 6;
    const h = this.hero;
    if (this.phase === 'yard') {
      const hitKey = this.worldPlates.hitVisible(x, y, pad, k =>
        k === 'ho.active' || k.startsWith('ho.npc.') || k.startsWith('ho.zone_') || k.startsWith('ho.garden_')
        || k === 'ho.weaponRack' || k === 'ho.keepsakeBox' || k === 'ho.lantern' || k === 'ho.trialStele' || k === 'ho.duwuMemorial',
      );
      if (hitKey) {
        if (hitKey === 'ho.active') {
          const nearId = this.npcNear ?? (h ? this.findHideoutNear(h) : null);
          if (nearId) return { kind: 'hideout', id: nearId };
        } else if (hitKey.startsWith('ho.npc.')) {
          return { kind: 'hideout', id: hitKey.slice(7) };
        } else if (hitKey === 'ho.duwuMemorial') {
          return { kind: 'hideout', id: 'duwu_memorial' };
        } else {
          return { kind: 'hideout', id: hitKey.slice(3) };
        }
      }
      // 3D NPC body & overhead 3D ! marker screen-projected hitboxes
      let bestId: string | null = null;
      let bestDist = 1e9;
      for (const n of this.npcs) {
        if (h && Math.hypot(n.x - h.pos.x, n.z - h.pos.z) > 14.5) continue;
        const bot = worldToUi(V3(n.x, 0.08, n.z));
        const top = worldToUi(V3(n.x, (n.a.height ?? 1.8) + 0.62, n.z));
        if (bot.z >= 1 || top.z >= 1) continue;
        const cy = (bot.y + top.y) * 0.5;
        const cx = (bot.x + top.x) * 0.5;
        const bodyH = Math.abs(bot.y - top.y);
        const halfW = Math.max(touch ? 34 : 26, bodyH * 0.34);
        const halfH = Math.max(touch ? 48 : 38, bodyH * 0.55);
        if (Math.abs(x - cx) <= halfW && Math.abs(y - cy) <= halfH) {
          const d = Math.hypot(x - cx, y - cy);
          if (d < bestDist) { bestDist = d; bestId = n.id; }
        }
      }
      if (bestId) return { kind: 'hideout', id: bestId };
      if (this.duwuMemorialMesh) {
        const mx = HIDEOUT.people.duwu.x, mz = HIDEOUT.people.duwu.z;
        const bot = worldToUi(V3(mx, 0.1, mz)), top = worldToUi(V3(mx, 2.0, mz));
        if (bot.z < 1 && top.z < 1) {
          const cx = (bot.x + top.x) * 0.5, cy = (bot.y + top.y) * 0.5;
          if (Math.abs(x - cx) <= (touch ? 36 : 28) && Math.abs(y - cy) <= (touch ? 44 : 36)) {
            return { kind: 'hideout', id: 'duwu_memorial' };
          }
        }
      }
      return null;
    }
    if (this.phase === 'doors' && this.stations) {
      const hitKey = this.worldPlates.hitVisible(x, y, pad, k =>
        k === 'st.active' || k === 'st.merchant' || k === 'st.duwu' || k === 'st.duwu.tag' || k.startsWith('st.tag.'),
      );
      if (hitKey) {
        if (hitKey === 'st.merchant') return { kind: 'merchant' };
        if (hitKey === 'st.duwu' || hitKey === 'st.duwu.tag') return { kind: 'roadDuwu' };
        if (hitKey === 'st.active' && this.stationNear) return { kind: 'station', id: this.stationNear.id };
        if (hitKey.startsWith('st.tag.')) return { kind: 'station', id: hitKey.slice(7) };
      }
      if (this.stations.merchant && this.stations.list.some(s => !s.done)) {
        const mp = this.stations.merchantPos;
        const bot = worldToUi(V3(mp.x, 0.1, mp.z)), top = worldToUi(V3(mp.x, 2.3, mp.z));
        if (bot.z < 1 && top.z < 1) {
          const cx = (bot.x + top.x) * 0.5, cy = (bot.y + top.y) * 0.5;
          const halfW = Math.max(touch ? 36 : 28, Math.abs(bot.y - top.y) * 0.36);
          const halfH = Math.max(touch ? 48 : 38, Math.abs(bot.y - top.y) * 0.56);
          if (Math.abs(x - cx) <= halfW && Math.abs(y - cy) <= halfH) return { kind: 'merchant' };
        }
      }
      const rd = this.roadDuwu;
      if (rd && !rd.talked && !rd.talking) {
        const bot = worldToUi(V3(rd.pos.x, 0.1, rd.pos.z)), top = worldToUi(V3(rd.pos.x, 2.2, rd.pos.z));
        if (bot.z < 1 && top.z < 1) {
          const cx = (bot.x + top.x) * 0.5, cy = (bot.y + top.y) * 0.5;
          const halfW = Math.max(touch ? 36 : 28, Math.abs(bot.y - top.y) * 0.36);
          const halfH = Math.max(touch ? 48 : 38, Math.abs(bot.y - top.y) * 0.56);
          if (Math.abs(x - cx) <= halfW && Math.abs(y - cy) <= halfH) return { kind: 'roadDuwu' };
        }
      }
    }
    return null;
  }

  private executeWorldInteract(target: { kind: 'hideout'; id: string } | { kind: 'station'; id: string } | { kind: 'merchant' } | { kind: 'roadDuwu' }) {
    if (this.inCombat() || this.noTalk || this.shopOpening || this.dialogue.on || this.cards.on || this.pause.on) return;
    this.inp.latch(true);
    if (target.kind === 'hideout') {
      if (this.phase !== 'yard') return;
      this.npcNear = target.id;
      void this.npcTalk(target.id);
      return;
    }
    if (this.phase !== 'doors' || !this.stations) return;
    if (target.kind === 'merchant') {
      if (this.stations.list.some(s => !s.done)) void this.shopOverviewMenu();
      return;
    }
    if (target.kind === 'roadDuwu') {
      if (this.roadDuwu && !this.roadDuwu.talked && !this.roadDuwu.talking) void this.talkRoadDuwu();
      return;
    }
    const st = this.stations.list.find(s => s.id === target.id && !s.done);
    if (!st) return;
    const noSharp = st.id.endsWith('sharpen') && !this.sharpenable().length;
    if (st.price > this.coins || noSharp) {
      cue('deny', 0.45);
      this.banner.show(st.label, noSharp ? '暂无可精进的已得秘传' : msg`铜钱不足 · 需 ${st.price} 钱`, 1.2, '#ff9884');
    } else {
      void this.useStation(st);
    }
  }

  private triggerWorldInteract(target: { kind: 'hideout'; id: string } | { kind: 'station'; id: string } | { kind: 'merchant' } | { kind: 'roadDuwu' }) {
    const h = this.hero;
    if (!h) return;
    if (target.kind === 'hideout') {
      const pos = this.hideoutTargetPos(target.id);
      if (!pos) return;
      const dist = Math.hypot(pos.x - h.pos.x, pos.z - h.pos.z);
      if (target.id === this.npcNear || dist <= 3.8) {
        cue('click', 0.35);
        this.walkInteract = null;
        this.executeWorldInteract(target);
      } else if (dist <= 14.5) {
        cue('click', 0.25);
        fxRing(V3(pos.x, 0.08, pos.z), 0xffe08a, 1.15, { life: 0.42 } as never);
        this.walkInteract = { target, x: pos.x, z: pos.z, reach: 2.35, t: 0 };
      }
      return;
    }
    if (target.kind === 'merchant' && this.stations) {
      const mp = this.stations.merchantPos;
      const dist = Math.hypot(mp.x - h.pos.x, mp.z - h.pos.z);
      if (this.merchantNear || dist <= 3.4) {
        cue('click', 0.35);
        this.walkInteract = null;
        this.executeWorldInteract(target);
      } else if (dist <= 12.0) {
        cue('click', 0.25);
        fxRing(V3(mp.x, 0.08, mp.z), 0xffe08a, 1.15, { life: 0.42 } as never);
        this.walkInteract = { target, x: mp.x, z: mp.z + 1.1, reach: 2.1, t: 0 };
      }
      return;
    }
    if (target.kind === 'roadDuwu' && this.roadDuwu) {
      const rp = this.roadDuwu.pos;
      const dist = Math.hypot(rp.x - h.pos.x, rp.z - h.pos.z);
      if (this.roadDuwuNear || dist <= 3.4) {
        cue('click', 0.35);
        this.walkInteract = null;
        this.executeWorldInteract(target);
      } else if (dist <= 12.0) {
        cue('click', 0.25);
        fxRing(V3(rp.x, 0.08, rp.z), 0xffe08a, 1.15, { life: 0.42 } as never);
        this.walkInteract = { target, x: rp.x, z: rp.z, reach: 2.1, t: 0 };
      }
      return;
    }
    if (target.kind === 'station' && this.stations) {
      const st = this.stations.list.find(s => s.id === target.id && !s.done);
      if (!st) return;
      const dist = Math.hypot(st.at.x - h.pos.x, st.at.z - h.pos.z);
      if (this.stationNear === st || dist <= 3.1) {
        cue('click', 0.35);
        this.walkInteract = null;
        this.executeWorldInteract(target);
      } else if (dist <= 12.0) {
        cue('click', 0.25);
        fxRing(V3(st.at.x, 0.08, st.at.z), 0xffe08a, 1.15, { life: 0.42 } as never);
        this.walkInteract = { target, x: st.at.x, z: st.at.z, reach: 1.9, t: 0 };
      }
    }
  }

  private pointer(type: string, id: number, x: number, y: number, touch = false) {
    if (!touch) this.inp.setMousePos(x, y);
    // (11-20 用户：「切场景过后上个场景的移动输入事件没结束，角色会自动跑」: a finger let go during a transition / a scene / a dialogue
    //  never reached the HUD, so the stick stayed held into the next room — free it on any intercepting branch, while letting normal
    //  HUD up events reach hud.pointer() first so portrait tap → onPause still fires!)
    const lift = () => { if (type === 'up' || type === 'cancel') { this.worldTap = null; this.hud.lift(id, this.inp); if (!touch) this.inp.mouseRelease(0); } };
    if (this.adModal?.on) { lift(); this.adModal.pointer(type, x, y); return; }
    if (bladeBusy()) { lift(); return; }
    if (this.pause.on) { lift(); this.pause.pointer(type, x, y, touch); return; }
    if (this.phase === 'title') { lift(); if (touch && type === 'down') PAD.device = 'touch'; titlePointer(type, x, y); return; }
    if (this.timeline.on) { lift(); this.timeline.pointer(type); return; }
    if (this.dialogue.on) {
      lift();
      if (touch && type === 'down') PAD.device = 'touch';
      this.dialogue.pointer(type, x, y);
      return;
    }
    if (this.cards.on) { lift(); if (touch && type === 'down') PAD.device = 'touch'; this.cards.pointer(type, x, y); return; }
    // the demonstration: a tap anywhere skips it
    if (this.demo.on) { lift(); return; }   // (11-19: the demonstration plays to the end — no skipping)
    // 12-05 the black walk on a phone: the HUD is off, so a finger anywhere is the stick
    if (this.heardWalk && touch) {
      if (type === 'down') { PAD.device = 'touch'; if (this.inp.stick.id === null) { this.inp.stick.r = 56; this.inp.stickDown(id, x, y, true); } }
      else if (type === 'move') this.inp.stickMove(id, x, y);
      else lift();
      return;
    }
    if (!this.hud.on && this.hud.setpieceQteActive) {
      if (this.setpieceSkipPtrId === id && (type === 'up' || type === 'cancel')) {
        this.setpieceSkipPtrId = null;
        return;
      }
      if (this.setpieceSkipPtrId === id && type === 'move') return;
      const used = this.hud.pointer(type, id, x, y, this.inp, touch);
      if (!used && !touch && !isTouchLayout()) {
        if (type === 'down') this.inp.mousePress(0);
        else if (type === 'up' || type === 'cancel') this.inp.mouseRelease(0);
      } else if (!touch && (type === 'up' || type === 'cancel')) {
        this.inp.mouseRelease(0);
      } else if (!used && (touch || isTouchLayout())) {
        if (type === 'down' && this.setpieceSkipPtrId === null) this.setpieceSkipPtrId = id;
        if (type === 'up' || type === 'cancel') this.inp.releaseAll(id);
      }
      return;
    }
    if (!this.hud.on) { lift(); return; }
    // Direct tap/click on an NPC body or overhead interaction bubble (yields cleanly to HUD buttons & joystick drags!)
    if (type === 'down' && !this.worldTap && !this.hud.hitsControl(x, y)) {
      const hit = this.hitWorldInteract(x, y, touch);
      if (hit) {
        if (touch) PAD.device = 'touch';
        this.worldTap = { id, target: hit, x0: x, y0: y, touch };
        return;
      }
    } else if (this.worldTap && this.worldTap.id === id) {
      if (type === 'move') {
        if (Math.hypot(x - this.worldTap.x0, y - this.worldTap.y0) > 14) {
          const wt = this.worldTap;
          this.worldTap = null;
          this.hud.pointer('down', id, wt.x0, wt.y0, this.inp, wt.touch);
          this.hud.pointer('move', id, x, y, this.inp, wt.touch);
        }
        return;
      }
      if (type === 'up') {
        const wt = this.worldTap;
        this.worldTap = null;
        this.triggerWorldInteract(wt.target);
        return;
      }
      if (type === 'cancel') {
        this.worldTap = null;
        return;
      }
    }
    if (type === 'down' && this.ultHud && this.ultFree) this.ultHudBack();   // (A19: the closing shot hides the HUD; this touch gets its button)
    const used = this.hud.pointer(type, id, x, y, this.inp, touch);
    // Desktop mouse playfield click -> LMB (`mouse0`) drives attack / hold-charge 藏锋 seamlessly!
    if (!used && !touch && !isTouchLayout()) {
      if (type === 'down') this.inp.mousePress(0);
      else if (type === 'up' || type === 'cancel') this.inp.mouseRelease(0);
    } else if (!touch && (type === 'up' || type === 'cancel')) {
      this.inp.mouseRelease(0);
    }
  }
  /** the UI's skin: 漆器 → 竹简 → 铁器 (U key, the tuning panel, __dh.skin(id)) */
  cycleSkin(to?: SkinId) {
    const next = to ?? SKINS[(SKINS.indexOf(SKIN.id) + 1) % SKINS.length]; setSkin(next);
    this.hud.reskin(); this.banner.dispose(); this.banner = new SkinBanner(this.L, next, () => this.hud.bossOn);
    this.banner.show(SKIN_NAME[next], '界面风格 · U 键或调参面板切换', 1.4);
  }
  private key(e: KeyboardEvent) {
    if (this.adModal?.on) { this.adModal.key(e); return; }
    if (bladeBusy()) return;
    if (this.demo.on && !this.pause.on) return;   // (11-19: the demonstration plays to the end)
    if (this.timeline.on && e.key === 'Escape') { e.preventDefault(); this.timeline.key(true); return; }
    if ((this.templeSetpiece?.shiftActive || this.mintSetpiece?.shiftActive) && e.key === 'Escape') { e.preventDefault(); this.setpieceSkipKey = true; return; }
    if (e.key === 'Escape' && !e.repeat && this.canPause()) { e.preventDefault(); this.pauseGame(); e.stopImmediatePropagation(); return; }   // (the menu must not take the same Esc as its 返回)
    if (e.key === 'Tab' && !e.repeat && !this.dialogue.on && (this.canPause() || (this.cards.on && this.phase === 'pick' && this.room >= 0 && !this.pause.on)) && this.room >= -1) { e.preventDefault(); this.openOwnedQuick(); e.stopImmediatePropagation(); return; }
    if (this.dialogue.on) {
      const lk = e.key.toLowerCase();
      if (e.key === 'Escape') { e.preventDefault(); this.dialogue.holdSkip(true); return; }
      if (e.key === 'Tab' && !e.repeat) {
        e.preventDefault();
        const on = this.dialogue.toggleAuto();
        this.banner.show('自动对话', on ? '已开启' : '已关闭', 1.1);
        return;
      }
      if (this.dialogue.inAction && this.dialogue.actionSwipe) {
        const dir: SwipeDir | null =
          lk === 'd' || lk === 'arrowright' ? 'right' :
          lk === 'a' || lk === 'arrowleft' ? 'left' :
          lk === 'w' || lk === 'arrowup' ? 'up' :
          lk === 's' || lk === 'arrowdown' ? 'down' : null;
        if (dir) {
          e.preventDefault();
          this.dialogue.swipeKey(dir, true);
          return;
        }
      }
      if (this.dialogue.inChoice && !e.repeat) {
        if (lk === 'w' || lk === 'arrowup') { e.preventDefault(); this.dialogue.nav('up'); return; }
        if (lk === 's' || lk === 'arrowdown') { e.preventDefault(); this.dialogue.nav('down'); return; }
        if (lk === '1' || lk === '2' || lk === '3') { e.preventDefault(); this.dialogue.nav(Number(lk) - 1); if (!this.dialogue.on) this.inp.latch(true); return; }
      }
      const isConfirm = e.key === 'Enter' || e.key === ' ' || lk === 'j' || BIND.key.attack.includes(lk) || BIND.key.interact.includes(lk);
      if (isConfirm) {
        e.preventDefault();
        if (this.dialogue.inAction) this.dialogue.holdAction(true);
        if (!e.repeat) { this.dialogue.advance(); if (!this.dialogue.on) this.inp.latch(true); }
      }
      return;
    }
    if (!this.cards.on) return;
    if ((e.key === 'Escape' || e.key === 'Backspace') && !e.repeat && this.cards.leave()) { e.preventDefault(); this.inp.latch(true); return; }
    if ((e.key === 'h' || e.key === 'H' || e.key === '?' || e.key === '/') && !e.repeat && this.cards.toggleGlossary()) { e.preventDefault(); return; }
    const k = ({ arrowleft: 'left', a: 'left', arrowup: 'up', w: 'up', arrowright: 'right', d: 'right', arrowdown: 'down', s: 'down', enter: 'ok', ' ': 'ok', j: 'ok', q: 'tabPrev', e: 'tabNext', f: 'sub', t: 'expand', tab: 'alt' } as const)[e.key.toLowerCase() as 'a'];
    if (k && !e.repeat) { e.preventDefault(); this.cards.key(k); if (!this.cards.on) this.inp.latch(true); }
  }
  private keyUp(e: KeyboardEvent) {
    const lk = e.key.toLowerCase();
    if (e.key === 'Escape') {
      this.timeline.key(false);
      this.dialogue.holdSkip(false);
      this.setpieceSkipKey = false;
    }
    const dir: SwipeDir | null =
      lk === 'd' || lk === 'arrowright' ? 'right' :
      lk === 'a' || lk === 'arrowleft' ? 'left' :
      lk === 'w' || lk === 'arrowup' ? 'up' :
      lk === 's' || lk === 'arrowdown' ? 'down' : null;
    if (dir) this.dialogue.swipeKey(dir, false);
    if (e.key === 'Enter' || e.key === ' ' || lk === 'j' || BIND.key.attack.includes(lk) || BIND.key.interact.includes(lk)) this.dialogue.holdAction(false);
  }
  // ------------------------------------------------------------ the pad on the screens that are menus; the pause
  /** the pad on the cards, the conversations, the cutscenes, the opening; Start pauses (act-30 之后) */
  private padScreens(rdt: number) {
    const n = padNav.poll(rdt);
    if (this.phase === 'opening') { if (n.any) openingPadTap(); return; }
    if (this.phase === 'title') return;   // title.ts reads the pad itself
    // a cutscene: B held = the long press that skips (the ring at the bottom right fills)
    if (this.timeline.on) { if (n.back) { this.padSkip = true; this.timeline.key(true); } else if (this.padSkip && !n.backHeld) { this.padSkip = false; this.timeline.key(false); } }
    else if (this.dialogue.on) {
      if (n.back) { this.padSkip = true; this.dialogue.holdSkip(true); }
      else if (this.padSkip && !n.backHeld) { this.padSkip = false; this.dialogue.holdSkip(false); }
    } else this.padSkip = false;
    if (this.templeSetpiece?.shiftActive || this.mintSetpiece?.shiftActive) {
      const gp = activePad();
      // Hold Start (9) or Select/View (8) on gamepad to skip QTE setpiece (never B/1 which is Jump!)
      this.padSetpieceSkip = !!(gp && (gp.buttons[9]?.pressed || gp.buttons[8]?.pressed));
    } else {
      this.padSetpieceSkip = false;
    }
    if (this.dialogue.on) {
      if (this.dialogue.inAction && this.dialogue.actionSwipe) {
        const gp = activePad();
        let px = 0, py = 0;
        if (gp) {
          const lx = gp.axes[0] ?? 0, ly = gp.axes[1] ?? 0;
          const rx = gp.axes[2] ?? 0, ry = gp.axes[3] ?? 0;
          const dx = (gp.buttons[15]?.pressed ? 1 : 0) - (gp.buttons[14]?.pressed ? 1 : 0);
          const dy = (gp.buttons[13]?.pressed ? 1 : 0) - (gp.buttons[12]?.pressed ? 1 : 0);
          const cands: Array<[number, number]> = [[lx, ly], [rx, ry], [dx, dy]];
          let bestM = 0;
          for (const [cx, cy] of cands) {
            const m = Math.hypot(cx, cy);
            if (m > bestM) { bestM = m; px = cx; py = cy; }
          }
          if (bestM > 0.35) PAD.device = 'pad';
        }
        this.dialogue.swipePad(px, py);
        if (n.ok || n.x) this.dialogue.advance();
        return;
      }
      this.dialogue.swipePad(0, 0);
      if (this.dialogue.inChoice) {
        if (n.up) this.dialogue.nav('up');
        else if (n.down) this.dialogue.nav('down');
        else if (n.ok || n.x) this.dialogue.nav('ok');
      } else {
        if (n.ok || n.x) this.dialogue.advance();
      }
      return;
    }
    this.dialogue.swipePad(0, 0);
    if (this.cards.on) {
      if (n.left) this.cards.key('left');
      else if (n.right) this.cards.key('right');
      else if (n.up) this.cards.key('up');
      else if (n.down) this.cards.key('down');
      else if (n.ok) this.cards.key('ok');
      else if (n.x) this.cards.key('sub');
      else if (n.y) this.cards.key('alt');
      else if (n.lb) this.cards.key('tabPrev');
      else if (n.rb) this.cards.key('tabNext');
      else if (n.rs) this.cards.toggleGlossary();
      else if (n.select && this.room >= 0) this.openOwnedQuick();
      else if (n.back) this.cards.leave();
      return;
    }
    if (n.select && this.canPause() && this.room >= -1) { this.openOwnedQuick(); return; }
    if (n.start && this.canPause()) this.pauseGame();
  }
  /** the world can stand still here: walking about or fighting (not the start screen, a cutscene, a conversation, the cards, a wipe) */
  canPause() {
    return !this.adModal?.on && !this.pause.on && !this.labOn && !this.cards.on && !this.ultOn && !this.duel.locks && !this.dialogue.on && !this.timeline.on && !this.mintSetpiece?.active && !this.templeSetpiece?.active && !this.baimenSetpiece?.active && !this.flagshipSetpiece?.active && !this.cxHallSetpiece?.active && !this.kilnSetpiece?.active && !this.yardSetpiece?.active && (['yard', 'intro', 'fight', 'doors'] as Phase[]).includes(this.phase);
  }
  pauseGame() {
    if (!this.canPause() || this.botOn) return;
    this.pauseHud = this.hud.on; this.hud.on = false; this.hud.update(0, this.inp, []); this.aimLine.visible = false;
    this.banner.hide(); this.hideHideoutLabels(); this.hideWorldPlates(); setPopsVisible(false);
    this.pause.open('main');
  }
  /** act-146 / act-199: one-key [Tab] / [View] opens the 刀客 panel (even while peeking from an active 遗卷刀谱 / 流派秘传 pick!) */
  openOwnedQuick() {
    const overPick = this.cards.on && !this.pause.on && this.phase === 'pick';
    if ((!this.canPause() && !overPick) || this.botOn) return;
    if (overPick) this.cards.setHidden(true);
    this.pauseHud = this.hud.on; this.hud.on = false; this.hud.update(0, this.inp, []); this.aimLine.visible = false;
    this.banner.hide(); this.hideHideoutLabels(); this.hideWorldPlates(); setPopsVisible(false);
    this.pause.open('build', { quickClose: true });
  }
  private unpaused() {
    this.cards.setHidden(false);
    setPopsVisible(true);
    this.pauseShot = null;
    GRADE.pauseDim = 0;
    if (this.pauseSavedYaw != null && this.hero) {
      this.hero.a.root.rotation.y = this.pauseSavedYaw;
      this.pauseSavedYaw = null;
    }
    if (this.pauseHud == null) return;   // the menu was over the start screen
    this.hud.on = this.pauseHud; this.pauseHud = null; this.inp.latch();
  }
  /** 回据点 from the pause menu: out on a run (not the yard, not the prologue's scripted fights) */
  private canGiveUp() { return !this.prologue && (['intro', 'fight', 'doors'] as Phase[]).includes(this.phase); }
  private giveUp() { if (!this.hero.alive) return; this.hero.giveUp(); this.dead(); }
  /** 存盘回主画面 from the pause menu — mid-run saves the room checkpoint so 继续游戏 resumes seamlessly; hideout returns straight to title */
  private backToTitle() {
    this.cancelQte(); GRADE.bloodVig = 0; GRADE.pauseDim = 0; this.pauseShot = null;
    if (this.canGiveUp() && this.hero?.alive) this.flushRunSave();
    audio.stopMusic(0.8); this.hud.on = false;
    void wipeTransit(() => { this.title(1); });
  }
  // ------------------------------------------------------------ a bot (captures / smoke tests)
  private botT = 0; private cardT = 0; private botStuckT = 0; private botLast = V3(); private botUnstick = 0; private botSide = 1;
  /** the bot stays in the yard and spars (captures of the yard) instead of walking out */
  botStay = false;
  /** 11-18 captures: she can't die (the flask fills back up), so a whole boss fight can be watched (__dh.act().god = true) */
  god = false;
  /** 11-18 测关卡用 (the tune panel): every 刀谱 move on in a run */
  dbgAllMoves = false;
  private botYard() { return this.botStay; }
  private bot() {
    const h = this.hero, I = this.inp; if (!h) return;
    // 11-18 QTE: the bot mashes a 拼刀 and presses a 连环's beats (else the smoke run would stand in the bind)
    if (this.duel.locks) { for (const n of ['dash', 'special', 'jump'] as const) { const b = I.b[n]; b.pressed = false; b.down = false; b.held = 0; } I.move.x = I.move.y = 0; this.duel.bot(I.b.attack, clock.rdt); return; }
    if (this.qteT >= 0) { const k = this.qteT / TUNE.qteTime; const b = I.b.ult; const on = k > 0.85 && k < 1.0; b.pressed = on && !b.down; b.down = on; return; }
    if (this.cards.on) { this.cardT += clock.rdt; if (this.cardT > 1.2) { this.cardT = 0; this.cards.key('ok'); } return; } else this.cardT = 0;
    const live = this.foes.filter(f => f.st !== 'dead' && f.kind !== 'dummy' && !f.mem.hidden);   // (11-18: the bot can't see the hidden ones either)
    const set = (n: 'attack' | 'dash' | 'special' | 'jump', on: boolean) => { const b = I.b[n]; b.pressed = on && !b.down; b.down = on; b.held = on ? b.held + clock.rdt : 0; };
    if ((this.phase === 'doors' || this.phase === 'yard') && this.doors.length && !(this.phase === 'yard' && this.botYard())) {
      // act-19: follow the road's points in turn (the gate's mouth, through the gate, out) — a straight line ran into the wall
      const wk = this.doors[0].ex.walk; let wi = this.botWp; while (wi < wk.length - 1 && Math.hypot(wk[wi][0] - h.pos.x, wk[wi][1] - h.pos.z) < 1.0) wi++;
      this.botWp = wi;
      const d = wk[wi]; const v = V3(d[0] - h.pos.x, 0, d[1] - h.pos.z).normalize();
      // 11-18 屋子形态: the way round the walled-off blocks and the pits to the gate's mouth (the floor grid), straight once it is in sight
      if (this.grid && wi === 0) { const wd = this.grid.way(h.pos.x, h.pos.z, d[0], d[1], h.r); if (wd) v.set(wd[0], 0, wd[1]); }
      // step round the floor's cover and props in the way
      for (const so of this.solids.list) if (so.on) { const o = V3(so.x - h.pos.x, 0, so.z - h.pos.z), l = o.length(), rr = Math.max(so.hx, so.hz, so.r) + 0.9; if (l < rr + 0.6 && o.dot(v) > l * 0.3) { const side = V3(v.z, 0, -v.x); v.addScaledVector(side, side.dot(o) > 0 ? -1.4 : 1.4).normalize(); } }
      // step round a dummy in the way
      for (const f of this.foes) if (f.kind === 'dummy') { const o = f.pos.clone().sub(h.pos).setY(0), l = o.length(); if (l < 1.6 && o.dot(v) > l * 0.5) { const side = V3(v.z, 0, -v.x); v.addScaledVector(side, side.dot(o) > 0 ? -1.2 : 1.2).normalize(); } }
      // pinned (against a wall by a crate, say): cut what's in front and step aside, the other side each time
      this.botStuckT += clock.rdt;
      if (this.botStuckT > 0.9) { const moved = h.pos.distanceTo(this.botLast); this.botLast.copy(h.pos); this.botStuckT = 0; if (moved < 0.35) { this.botUnstick = 0.7; this.botSide *= -1; } }
      if (this.botUnstick > 0) { this.botUnstick -= clock.rdt; v.addScaledVector(V3(v.z, 0, -v.x), 1.4 * this.botSide).normalize(); set('attack', this.botUnstick > 0.35 && this.botUnstick < 0.6); }
      I.move.x = v.x; I.move.y = -v.z; set('jump', false); return;
    }
    if (!live.length && this.waitZone >= 0 && this.pieces && this.grid) {
      // 11-18 定死的屋子: on through the opened door to the next piece of the floor
      const zb = this.pieces.zoneBox(this.waitZone), tx = (zb.x0 + zb.x1) / 2, tz = (zb.z0 + zb.z1) / 2, wd = this.grid.way(h.pos.x, h.pos.z, tx, tz, h.r);
      const v = wd ? V3(wd[0], 0, wd[1]) : V3(tx - h.pos.x, 0, tz - h.pos.z).normalize(); I.move.x = v.x; I.move.y = -v.z; set('attack', false); return;
    }
    if (!live.length) { I.move.x = I.move.y = 0; set('attack', false); return; }
    const pool = live.some(f => !(f.mem.barrier > 0)) ? live.filter(f => !(f.mem.barrier > 0)) : live;
    const totems = pool.filter(f => f.kind.startsWith('totem_'));
    const pickFrom = totems.length ? totems : pool;
    const near = pickFrom.slice().sort((a, b) => a.pos.distanceTo(h.pos) - b.pos.distanceTo(h.pos))[0], d = near.pos.clone().sub(h.pos).setY(0), l = d.length();
    // a dog's lunge or the chief's slam aimed here: jump it (and come down cutting); other blows: dash away
    const low = live.some(f => f.st === 'windup' && f.t / f.dur > 0.7 && lowAttack(f) /* wp/foes */ && f.pos.distanceTo(h.pos) < 6);
    if (low && !h.airborne) { set('jump', true); set('attack', false); return; }
    set('jump', false);
    // 11-18 新刀谱 (smoke tests reach them): up in the air, 踏顶 a head beside her, 断云 the one 挑云 threw, 掠地 at someone a few metres
    // off on the way down; 挑云 after a cut lands. (牵红 comes by itself: a dart press while one is stuck in someone a way off)
    if (h.airborne) {
      if (this.grid?.pitAt(h.pos.x, h.pos.z)) {
        I.move.x = d.x / Math.max(l, 1e-3); I.move.y = -d.z / Math.max(l, 1e-3);
        set('dash', h.vy < 0.8); set('jump', h.vy < -0.5); set('attack', false); return;
      }
      if (h.canStomp) { set('jump', true); return; }
      if (h.canSwoop && !h.canAirCut && h.vy < 0 && l > 2 && l < 4.2) { I.move.x = d.x / l; I.move.y = -d.z / l; set('dash', true); set('attack', false); return; }
      set('dash', false); set('attack', h.canAirCut || (h.vy < 0 && l < 2.5)); return;
    }
    if (h.canLaunch && l < 2.4) { set('jump', true); set('attack', false); return; }
    // in a dash: a cut through if someone is ahead, darts back otherwise
    if (h.st === 'dash') { const ahead = d.clone().normalize().dot(h.a.fwd().setY(0).normalize()) > 0.7 && l < 4; set('attack', ahead); set('special', !ahead); return; }
    // a dart is sticking in someone a way off: follow it
    if (this.chaseTarget() && l > 2.2) { set('attack', true); set('special', false); return; }
    const threat = live.some(f => f.st === 'windup' && f.t / f.dur > 0.6 && f.pos.distanceTo(h.pos) < 4.5);
    if (threat && h.dashCd <= 0) { const away = d.clone().normalize().multiplyScalar(-1); I.move.x = away.z; I.move.y = away.x; set('dash', true); set('attack', false); return; }
    set('dash', false);
    // 11-18 覆铁重盾: the shield takes a blade from the front — the bot goes round him (a quick dash round when it can), cuts from behind
    if (near.role === 'ly_shield' && !(near.mem.stunT > 0) && l < 4) {
      const fy = near.yaw, toHero = Math.atan2(h.pos.x - near.pos.x, h.pos.z - near.pos.z); let da = toHero - fy; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) < 1.35) {
        const s = da >= 0 ? 1 : -1, t = V3(-d.z, 0, d.x).multiplyScalar(s / Math.max(l, 1e-3)), want = t.addScaledVector(d, (l - 1.7) / Math.max(l, 1e-3));
        I.move.x = want.x; I.move.y = -want.z; set('attack', false); if (h.dashCd <= 0 && l < 2.6) set('dash', true); return;
      }
    }
    const nearInPit = !!(this.grid && this.grid.pitAt(near.pos.x, near.pos.z));
    // darts while closing in on someone a few metres off (or while boss is wading through molten copper)
    set('special', (l > 3.2 && l < 8.5) || (nearInPit && l < 11));
    // (11-18 屋子形态: the way round a wall / a pit to the nearest foe; across a 1–2 cell island gap, jump + air-dash!)
    const wd = this.grid && l > 1.6 ? this.grid.way(h.pos.x, h.pos.z, near.pos.x, near.pos.z, h.r) : null;
    if (wd) { I.move.x = wd[0]; I.move.y = -wd[1]; set('attack', false); }
    else if (l > 1.6) {
      I.move.x = d.x / l; I.move.y = -d.z / l; set('attack', false);
      if (!nearInPit && this.grid && this.grid.pitAt(h.pos.x + (d.x / l) * 1.15, h.pos.z + (d.z / l) * 1.15)) {
        set('jump', true);
      }
    }
    else { I.move.x = d.x / l * 0.2; I.move.y = -d.z / l * 0.2; this.botT += clock.rdt; set('attack', this.botT % 0.3 < 0.12); }
    void FX;
  }
}
