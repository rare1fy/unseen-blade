// 镇守只借本场的战斗规则，不触发原主人的剧情、转阶段镜头或永久地形变化。
import { cue } from '../../audio/cues';
import { V3 } from '../engine/world';
import { fxEmbers, fxRing, fxSparks } from '../fx/fx';
import { PLAY } from '../scenes/props';
import { Thunder, fx_, type Foe, type FoeWorld } from './enemy';
import { GroundBlow } from './foes/r45_ai';
import { isPoolBoss } from './bossPool';
import { TUNE } from './tune';

export function stepGuardianArena(f: Foe, w: FoeWorld, region: number, dt: number) {
  if (!w.heroAlive || !isPoolBoss(f.kind) || f.st === 'dead' || f.st === 'enter' || f.inv > 0) return;
  const x = fx_(f);
  const late = f.phase > 1;
  x.arenaCd = (x.arenaCd ?? 3.5) - dt;
  // 保留破势窗口，不把积压的机关同时补发。
  if (x.arenaCd > 0 || f.st === 'stagger' || f.brokenT > 0) return;
  x.arenaCd = late ? 7.0 : 10.0;
  const at = w.heroPos.clone().setY(0);
  const damage = Math.round((10 + region) * TUNE.enemyDmg);
  const side = (x.arenaSide = -(x.arenaSide || 1));
  switch (region) {
    case 0:
      // 无归属天雷保留铜钟引雷规则，也会劈到追来的镇守。
      cue('thunder', 0.55);
      w.arrows.push(new Thunder(at, damage, 0, 1.08, null, late ? 2.1 : 1.65));
      break;
    case 1:
      // 铜水在预警处溅开，短时封锁一个落脚点，诱敌踩火也有效。
      cue('fire', 0.65);
      w.arrows.push(new GroundBlow(at, { k: 'circle', r: 2.05, ahead: 0 }, 0, damage, 0, 1.1, {
        low: true, foes: true,
        onLand(world) {
          if (f.st === 'dead') return;
          world.ignite?.(at.x, at.z, 1.65, late ? 4 : 2.8);
          fxEmbers(at, 0xff8a28, 14, { up: 1.8 });
          cue('fire', 0.85);
        },
      }));
      break;
    case 2: {
      // 寒潮自北向南扫过，越过低浪免伤。只减速，不叠加冻结。
      const start = V3(at.x, 0, Math.max(PLAY.z0, at.z - 5.5));
      cue('snowWind', 0.65);
      w.arrows.push(new GroundBlow(start, { k: 'rect', len: 11, w: late ? 3.6 : 2.8 }, 0, damage, 0, 1.05, {
        low: true,
        onLand(world, hit) {
          if (hit) world.chill?.(1.2, 0.72);
          fxRing(at.clone().setY(0.12), 0x9ae8ff, 2.8, { life: 0.45 });
          cue('splash', 0.7);
        },
      }));
      break;
    }
    case 3: {
      // 左右舷交替齐射，第二轮两道覆盖之间留一条安全带。
      cue('warHorn', 0.6);
      const yaw = side * Math.PI / 2;
      const origin = side > 0 ? PLAY.x0 : PLAY.x1;
      for (const offset of late ? [0, 4.2 * side] : [0]) {
        const z = at.z + offset;
        if (z < PLAY.z0 || z > PLAY.z1) continue;
        w.arrows.push(new GroundBlow(V3(origin, 0, z), { k: 'rect', len: PLAY.x1 - PLAY.x0, w: 1.6 },
          yaw, damage, offset ? 0.28 : 0, 1.08, {
            foes: true,
            onLand() { cue('arrow', 0.9, -side); fxSparks(V3(at.x, 0.1, z), 0xffc058, 14, 4); },
          }));
      }
      break;
    }
    case 4: {
      // 藏刀阁：第一刀沿起手时双方的连线，第二刀横切旧位置，斜向换位可一次躲开。
      cue('bladeChorus', 0.65);
      const yaw = Math.atan2(at.x - f.pos.x, at.z - f.pos.z);
      const gap = Math.hypot(at.x - f.pos.x, at.z - f.pos.z);
      w.arrows.push(new GroundBlow(f.pos.clone(), { k: 'rect', len: gap + 3, w: 1.65 }, yaw, damage, 0, 0.96,
        { owner: f, onLand() { cue('bladeRing', 0.8); } }));
      if (late) {
        const origin = at.clone().addScaledVector(V3(Math.cos(yaw), 0, -Math.sin(yaw)), -6);
        w.arrows.push(new GroundBlow(origin, { k: 'rect', len: 12, w: 1.85 }, yaw + Math.PI / 2, damage, 0.62, 0.96,
          { owner: f, low: true, onLand() { cue('bladeRing', 0.8); } }));
      }
      break;
    }
  }
}
