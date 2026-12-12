// Task 4 #7 · 首领登场：殷毒 · 百草丹炉台（nr2_boss / nr2_boss_kiln）
// - 青铜炉前的墨绿烟气用单个体积包围盒积分，三声近铃后烟气分流露出斗笠与执铃手。
// - 第一波清完后，先听见青铜药铃由远及近三声脆响（每一声荡出一圈越来越近的翡翠声波环）——「先听见、后看见」；
// - 第三声药铃落定，周身 墨绿毒雾被一股无形气浪向外推开一圈并沉散，殷毒缓步走出雾心，举铃显身、名牌亮起；
// - 首次 4.35s（播完直接无缝衔接现成的杜五高潮三段演出）/ 重进 1.65s 直入开打，纯前向 FK + 零硬切平滑跟拍。
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxRing, fxSmoke, fxEmbers } from '../../fx/fx';
import {
  registerBossIntro,
  buildVoxGroup,
  disposeThreeGroup,
  planHeroSafeStop,
  stepHeroForwardTo,
  initHeroForIntro,
  clamp,
  smooth,
  lerp,
  approachAngle,
  rot,
  mov,
  type BossIntroCamPose,
  type BossIntroChoreo,
  type BossIntroMountCtx,
  type BossIntroStartCtx,
} from '../bossIntroSystem';

// nr2_boss_kiln (19×15): 3-story furnace at (0.49, -5.0), open bluestone center z ∈ [-1.5, +4.0], hero at (0, 0, +7.2)
export const YINDU_MIST_CENTER: readonly [number, number, number] = [0.49, 0.0, 0.45];
export const YINDU_HIDE_POS: readonly [number, number, number] = [0.49, 0.0, -0.10];
export const YINDU_STAND_POS: readonly [number, number, number] = [0.49, 0.0, 2.55];

/** Front-to-back integration through one bounded volume. The two texture
 * channels contain consecutive noise slices, so trilinear noise costs one
 * bilinear fetch. No billboard stacks, depth sorting or per-frame allocations. */
function buildToxicMistStage() {
  const group = new THREE.Group();
  group.name = 'yinduMistIntroStage';
  const VEN = 0x1ee694;
  const data = new Uint8Array(64 * 64 * 4);
  let seed = 29;
  for (let i = 0; i < data.length; i += 4) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    data[i] = seed >>> 24;
  }
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    data[(64 * y + x) * 4 + 1] = data[(64 * ((y + 17) % 64) + (x + 23) % 64) * 4];
  }
  const field = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.magFilter = field.minFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  const uniforms = { field: { value: field }, clock: { value: 0 }, opening: { value: 0 }, pulse: { value: 0 } };
  const mist = new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 7), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      varying vec3 local, ray;
      void main(){
        vec4 v = modelViewMatrix * vec4(position,1.);
        local = position;
        ray = v.xyz * mat3(modelViewMatrix);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying vec3 local, ray;
      uniform sampler2D field;
      uniform float clock, opening, pulse;
      float cloud(vec3 p){
        vec3 f = fract(p);
        f = f*f*(3.-2.*f);
        vec2 uv = floor(p.xy) + f.xy + floor(p.z)*vec2(23.,17.);
        vec2 n = texture2D(field,(uv+.5)/64.).rg;
        return mix(n.r,n.g,f.z);
      }
      void main(){
        vec3 d = normalize(ray);
        vec3 farFace = (sign(d)*vec3(4.5,2.1,3.5) - local) / (d + vec3(.00001));
        float stride = min(farFace.x,min(farFace.y,farFace.z))/16.;
        vec3 p = local + vec3(0.,2.1,0.) + d * (.5*stride);
        vec4 sum = vec4(0.);
        for(int i=0;i<16;i++){
          float h = p.y;
          vec3 q = vec3(abs(p.x)-opening*3.,h,p.z);
          float r = length(q.xz);
          float height = (3.35 - r*.73)*(1.-.79*opening);
          if(h < height+.65 && r < 3.5){
            vec3 wind = vec3(clock*.19,-clock*.36,clock*.11);
            float n = cloud(p*1.16 + wind);
            float eddy = cloud(p*2.85 + wind.yzx + 2.35*n);
            float billow = .68*n + .32*eddy;
            float density = smoothstep(0.,.89,height-h+1.6*(billow-.49))
                          * (1.-smoothstep(1.2,3.5,r)) * smoothstep(.18,.69,billow);
            float rim = clamp(h*.25+.45*eddy+pulse*.33,0.,1.);
            vec3 col = mix(vec3(.009,.031,.035),vec3(.16,.47,.285),rim*rim);
            float a = 1.-exp(-density*stride*2.45*(1.-opening));
            sum += vec4(col*a,a)*(1.-sum.a);
          }
          p += d*stride;
          if(sum.a > .985) break;
        }
        if(sum.a < .004) discard;
        gl_FragColor = vec4(sum.rgb/sum.a,sum.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mist.name = 'yinduKilnVapour';
  mist.position.set(YINDU_MIST_CENTER[0], 2.1, YINDU_MIST_CENTER[2]);
  mist.frustumCulled = false;
  mist.userData.noBatch = true;
  group.add(mist);

  // 殷毒手中青铜药铃（金铜铃身 + 碧绿流苏）
  const wb = new VoxWorld(0.038, true);
  wb.box(0, 3, 0, 0, 6, 0, 0x3b2c1e); // 铃柄
  wb.box(-1, 2, -1, 1, 2, 1, 0xb88c3c); // 铃肩
  wb.box(-2, 0, -2, 2, 1, 2, 0xd8ad46); // 铜铃口
  wb.box(0, -1, 0, 0, -1, 0, VEN, 1); // 翡翠铃舌
  const bellProp = buildVoxGroup(wb, true);
  bellProp.visible = false;
  group.add(bellProp);

  return { group, mist, uniforms, field, bellProp };
}

// ------------------------------------------------------------------ 纯 FK 姿态：雾中潜行摇铃 → 破雾缓步走出 → 举药铃定格
function poseYinDuWalkOut(a: BattleActor, phase: number, walkWeight: number, bellLift: number, bellShake: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const w = clamp(walkWeight, 0, 1);
  const s = Math.sin(phase) * w;
  const lift = smooth(clamp(bellLift, 0, 1));
  mov(b.hips, 0, Math.abs(Math.cos(phase)) * 0.03 * w, 0);
  rot(b.spine, 0.06, -s * 0.08, 0);
  rot(b.chest, 0.04, s * 0.06, 0);
  rot(b.head, 0.08 - 0.12 * lift, Math.sin(bellShake * 0.4) * 0.06, 0); // 压低黑竹笠缓缓抬首
  rot(b.legL, s * 0.42); rot(b.shinL, Math.max(0, -s) * 0.48);
  rot(b.legR, -s * 0.42); rot(b.shinR, Math.max(0, s) * 0.48);
  // 左手缓缓举起青铜药铃微晃，右手斜拄淬毒蛇杖
  rot(b.armL, lerp(-0.38, -1.32, lift), lerp(0.18, 0.24, lift), lerp(0.14, 0.28 + Math.sin(bellShake * 18) * 0.14, lift));
  rot(b.foreL, lerp(-0.62, -0.78, lift), 0, 0);
  rot(b.handL, -0.16 * lift, 0.1, Math.sin(bellShake * 18 + 0.6) * 0.32 * lift);
  rot(b.armR, -0.24 + s * 0.16, -0.18, -0.18);
  plantStance(a, .045, .06, 1 - w);
  rot(b.foreR, -0.58, 0, 0);
}

class YinDuBossIntro implements BossIntroChoreo {
  readonly bossKind = 'nr2_boss' as const;
  readonly roomId = 'nr2_boss_kiln';
  readonly firstDur = 4.35;
  readonly repeatDur = 1.65;

  private stage: ReturnType<typeof buildToxicMistStage> | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private bellCount = 0;
  private partSfxFired = false;
  private finalBellFired = false;
  private bannerFired = false;
  private mistCleared = false;

  private updateMist(partFrac: number, timeS: number) {
    if (!this.stage) return;
    const p = smooth(clamp(partFrac, 0, 1));
    this.stage.mist.visible = p < 0.995;
    const u = this.stage.uniforms;
    u.opening.value = p;
    u.clock.value = timeS;
    const age = timeS - this.watcherT - [0, 0.35, 1.05, 1.72][this.bellCount];
    u.pulse.value = this.bellCount > 0 ? Math.exp(-Math.max(0, age) * 5) : 0;
  }

  private syncBellProp(shakeT: number, show: boolean) {
    if (!this.stage || !this.ctx) return;
    const bp = this.stage.bellProp;
    const a = this.ctx.bossActor;
    const hand = a.bones.handL;
    if (a.bones.offhand) a.bones.offhand.visible = !show;
    bp.visible = show && !!hand;
    if (!bp.visible) return;
    const anchor = this.stage.group.worldToLocal(hand.localToWorld(V3(0, -0.075, 0)));
    bp.rotation.set(Math.sin(shakeT * 18) * 0.26, a.yaw, Math.sin(shakeT * 18 - 0.55) * 0.31);
    bp.position.copy(anchor).sub(V3(0, 0.18, 0).applyQuaternion(bp.quaternion));
  }

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildToxicMistStage();
    mctx.root.add(this.stage.group);

    // Frame 0: 殷毒就藏在厚重墨绿体素毒雾阵内（先听见、后看见，但人从进屋起就在雾中！）
    const w = new BattleActor('nr2_boss');
    w.root.name = 'yinduMistWatcher';
    w.home.set(YINDU_HIDE_POS[0], 0, YINDU_HIDE_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseYinDuWalkOut(w, 0, 0, 0.25, 0);
    // 雾中只隐约透出笠沿与肩背的剪影
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
    this.mistCleared = false;
    this.updateMist(0, 0);
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift && !this.mistCleared;
    if (hiddenForShift || this.mistCleared) return;
    this.watcherT += dt;
    this.updateMist(0, this.watcherT);
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(YINDU_HIDE_POS[0], 0, YINDU_HIDE_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseYinDuWalkOut(w, 0, 0, 0.25, 0);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.bellCount = 0;
    this.partSfxFired = false;
    this.finalBellFired = false;
    this.bannerFired = false;
    this.mistCleared = false;

    if (this.stage) this.stage.group.visible = true;
    if (this.watcher) this.watcher.root.visible = false;

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [YINDU_STAND_POS[0], YINDU_STAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.3,
      safeZ: 7.2,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [YINDU_MIST_CENTER[0], YINDU_MIST_CENTER[2]],
    );

    const startZ = sctx.repeat ? 0.55 : YINDU_HIDE_POS[2];
    sctx.bossPos.set(YINDU_HIDE_POS[0], 0, startZ);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseYinDuWalkOut(sctx.bossActor, 0, 0, 0.35, 0);
    this.updateMist(sctx.repeat ? 0.12 : 0, this.watcherT);
  }

  step(dt: number, t: number, dur: number): string {
    const s = this.ctx;
    if (!s) return 'done';
    const bp = s.bossPos;
    const ba = s.bossActor;

    stepHeroForwardTo(
      s.heroPos,
      s.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      t,
      this.heroPlan.walkDur,
      dt,
      bp,
    );

    const rep = s.repeat;
    const tPartStart = rep ? 0.28 : 1.92;
    const tPartEnd = rep ? 1.15 : 3.25;

    ba.setRunning(false);
    let phase = 'hidden_bells';

    if (t < tPartStart) {
      phase = 'hidden_bells';
      // 首次：三声由远及近的青铜药铃（0.35s / 1.05s / 1.72s），每声从雾里荡出越来越宽的翡翠声波环！
      const bellTimes = rep ? [0.12] : [0.35, 1.05, 1.72];
      while (this.bellCount < bellTimes.length && t >= bellTimes[this.bellCount]) {
        const idx = this.bellCount;
        this.bellCount++;
        const vol = rep ? 0.85 : [0.40, 0.70, 1.00][idx];
        const note = rep ? 2 : idx;
        cue('bell', vol, note);
        if (PADD) {
          const rad = rep ? 3.8 : [2.3, 3.5, 4.9][idx];
          fxRing(V3(YINDU_MIST_CENTER[0], 0.14 + idx * 0.06, YINDU_MIST_CENTER[2] + idx * 0.25), 0x4ef686, rad, {
            life: 0.72, width: 0.10, bright: 1.4,
          });
          fxEmbers(V3(YINDU_MIST_CENTER[0], 0.8, YINDU_MIST_CENTER[2]), 0x38e878, 5 + idx * 3, { r: 1.4, up: 1.5, life: 0.7 });
        }
      }

      // 雾中缓步贴近雾沿（烟气内先听其铃再辨其形）
      const creepU = smooth(clamp(t / Math.max(0.05, tPartStart), 0, 1));
      const z = lerp(rep ? 0.55 : YINDU_HIDE_POS[2], 0.75, creepU);
      bp.set(YINDU_HIDE_POS[0], 0, z);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, creepU * Math.PI * 1.4, 0.5, 0.55, t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.updateMist(rep ? 0.12 + 0.10 * creepU : 0.06 * creepU, this.watcherT + t);
      this.syncBellProp(t, true);
    } else if (t < tPartEnd) {
      phase = 'mist_part_emerge';
      if (!this.partSfxFired) {
        this.partSfxFired = true;
        cue('poison', 0.78);
        cue('whoosh', 0.62);
        if (PADD) {
          fxRing(V3(YINDU_MIST_CENTER[0], 0.18, YINDU_MIST_CENTER[2] + 0.5), 0x62ffa0, 5.8, { life: 0.85, width: 0.16, bright: 1.6 });
          fxSmoke(V3(YINDU_MIST_CENTER[0], 0.85, YINDU_MIST_CENTER[2] + 0.5), 0x266246, 12, { r: 2.0, spd: 3.2, up: 0.9, s: 0.52, life: 0.85, alpha: 0.45 });
        }
      }
      const u = clamp((t - tPartStart) / Math.max(0.05, tPartEnd - tPartStart), 0, 1);
      const ease = smooth(u);
      // 毒雾从他身边推开一圈并沉散，殷毒缓步踏出雾心！
      this.updateMist(clamp(0.10 + u * 0.92, 0, 1), this.watcherT + t);
      const z = lerp(0.75, YINDU_STAND_POS[2], ease);
      bp.set(YINDU_STAND_POS[0], 0, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 4.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, ease * Math.PI * 3.0, u < 0.88 ? 1.0 : (1 - u) / 0.12, lerp(0.55, 0.95, ease), t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.syncBellProp(t, true);
    } else {
      phase = 'bell_banner';
      const u = clamp((t - tPartEnd) / Math.max(0.05, dur - tPartEnd), 0, 1);
      if (!this.finalBellFired) {
        this.finalBellFired = true;
        cue('bell', 0.92, 2);
        if (PADD) {
          fxRing(V3(YINDU_STAND_POS[0], 0.12, YINDU_STAND_POS[2]), 0x4ef686, 3.1, { life: 0.72, width: 0.09, bright: 1.4 });
        }
      }
      if (!this.bannerFired && u >= 0.18) {
        this.bannerFired = true;
        s.onBanner();
      }
      this.updateMist(1.0, this.watcherT + t);
      this.mistCleared = true;
      bp.set(YINDU_STAND_POS[0], 0, YINDU_STAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, 0, 0, 1.0 - 0.15 * u, t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.syncBellProp(t, true);
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（正南略偏东低拍）：浓密墨绿体素毒雾阵与后方三层高青铜大丹炉，声波环自雾中荡出
    const k0Base = V3(2.55, 2.26, 6.24);
    const k0Look = V3(YINDU_MIST_CENTER[0], 1.45, YINDU_MIST_CENTER[2] - 0.4);
    const k0Fov = 45;

    // 关键帧 1（推近破雾瞬间）：体素毒雾环向四周推开，黑竹笠与发光翡翠葫芦在炉火前现身
    const k1Base = V3(2.15, 2.15, 5.85);
    const k1Look = V3(YINDU_STAND_POS[0], 1.32, lerp(0.5, 2.2, smooth(clamp((t - 1.9) / 1.3, 0, 1))));
    const k1Fov = 41;

    // 关键帧 2（举药铃显身 + 名牌定格，后方巍峨青铜大丹炉完整入画）
    const k2Base = V3(2.45, 2.35, 6.75);
    const k2Look = V3(YINDU_STAND_POS[0], 1.38, 1.85);
    const k2Fov = 43;

    if (s.repeat) {
      if (t < 0.30) {
        const p = smooth(t / 0.30);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.18) {
        const p = smooth((t - 0.30) / 0.88);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.18) / Math.max(0.05, dur - 1.18));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.55) {
      const p = smooth(t / 0.55);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.95) {
      const p = smooth((t - 0.55) / 2.40);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.70) {
      const p = smooth((t - 2.95) / 0.75);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.70) / Math.max(0.05, dur - 3.70));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    this.mistCleared = true;
    this.updateMist(1.0, 0);
    if (this.stage) {
      this.stage.bellProp.visible = false;
      this.stage.group.visible = false;
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(YINDU_STAND_POS[0], 0, YINDU_STAND_POS[2]);
    if (s.bossActor.bones.offhand) s.bossActor.bones.offhand.visible = true;
    s.bossActor.home.copy(s.bossPos);
    s.bossActor.off.set(0, 0, 0);
    s.bossActor.body.rotation.set(0, 0, 0);
    s.bossActor.yaw = Math.atan2(s.heroPos.x - s.bossPos.x, s.heroPos.z - s.bossPos.z);
    s.bossActor.root.position.copy(s.bossPos);
    s.bossActor.root.rotation.y = s.bossActor.yaw;
    s.heroActor.yaw = Math.atan2(s.bossPos.x - s.heroPos.x, s.bossPos.z - s.heroPos.z);
    s.heroActor.root.rotation.y = s.heroActor.yaw;
  }

  dispose() {
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    this.stage?.field.dispose();
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('nr2_boss', () => new YinDuBossIntro());
