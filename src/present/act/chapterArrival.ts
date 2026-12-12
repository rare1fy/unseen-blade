import * as THREE from 'three';
import { cue, type Cue } from '../../audio/cues';
import { FLOOR, type FloorGrid } from '../asm/roomShape';
import type { RouteId } from './regionDef';
import type { RoomPlan } from './run';

// Score the six approaches to a boss separately. Quiet visits reuse the camp
// map so the key includes the visit, not just the scenery identifier.
type Accent = 'bell' | 'cinder' | 'ice' | 'rigging' | 'bamboo' | 'links' | 'herbs' | 'march' | 'stones';
type Score = [accent: Accent, sounds: Cue[], tracks: number[], color: number, light: number, sweep: number];
const score: Score[] = [
  ['bell', ['heardStep','bell','splash','spThunderFar','spThunderMid','bell'], [1,2,1,3,4,1], 0xc08432,0xffde91, .65],
  ['cinder', ['armor','fire','pillarFall','clack','guardBreak','fuse'], [2,3,4,1,5,1], 0xe84d16,0xffc053,-1],
  ['ice', ['freeze','needleZing','splash','iceShatter','bridgeDrop','splash'], [1,3,1,4,5,2], 0x5085b2,0xbaf6ff,.85],
  ['rigging', ['bridgeDrop','clack','snowWind','ropeSnap','warHorn','fire'], [2,4,1,5,3,1], 0xe26325,0xffecae,-1.2],
  ['bamboo', ['doorOpen','snowWind','heardStep','clack','bladeChorus','snowWind'], [2,4,3,1,5,1], 0x82a79c,0xe9fbfe,.45],
  ['links', ['clack','heardStep','armor','ropeSnap','gateOpen','hollow'], [1,3,1,4,5,2], 0x927353,0xffcc76,-.75],
  ['herbs', ['poison','potBreak','breath','snowWind','bell','heardBreath'], [2,3,1,4,5,1], 0x3e9973,0xd4e498,1],
  ['march', ['foeHeavy','armor','clack','warHorn','foeHeavy','armor'], [1,2,1,3,4,1], 0x8e412d,0xffb54c,-.7],
  ['stones', ['stoneCarve','heardStep','snowWind','clack','bladeRing','bell'], [2,3,1,4,5,1], 0x646983,0xe9faff,.5],
];

export function roomMotif(route: RouteId, region: number, visit: number, plan: RoomPlan) {
  if (!plan.map || !Number.isInteger(visit) || visit < 0 || visit > 5 || !Number.isInteger(region) ||
      region < 0 || region >= (route === 'north' ? 4 : 5) || !['fight', 'elite', 'rest', 'shop'].includes(plan.type)) return null;
  const [accent, sounds, tracks, color, light, sweep] = score[region + (route === 'north' ? 5 : 0)];
  const quiet = plan.type === 'rest' || plan.type === 'shop';
  return { accent, sound: sounds[visit], tracks: tracks[visit], color, light, quiet, visit,
    duration: quiet ? 2.15 : plan.type === 'elite' ? 3.15 : 2.55,
    sweep: sweep * (visit % 2 ? -1 : 1) * (quiet ? .42 : 1),
    key: 'arrival_' + route + '_' + region + '_' + visit + '_' + plan.map };
}
type Motif = NonNullable<ReturnType<typeof roomMotif>>;
type Camera = { base: THREE.Vector3; look: THREE.Vector3; fov: number };
const sat = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => sat(n) ** 2 * (3 - 2 * sat(n));

// A single indexed mesh, also on WebGL 1. No separate lights, shadows, shader
// permutations, tick registrations or per-voxel allocations in the frame loop.
const N = 192;
const corners = [-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1];
const faces = [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,2,3,7,2,7,6,1,2,6,1,6,5,0,4,7,0,7,3];

export class ChapterArrival {
  private readonly xyz = new THREE.BufferAttribute(new Float32Array(24 * N), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly rgb = new THREE.BufferAttribute(new Float32Array(24 * N), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({vertexColors:true}));
  private readonly a: THREE.Color;
  private readonly b: THREE.Color;
  private count = 0;
  private time = 0;
  private sounded = 0;
  private size = 1;
  private handed: number;
  constructor(readonly part: Motif, root: THREE.Object3D, private grid: FloorGrid,
      at: THREE.Vector3, private readonly mark: () => void) {
    this.a = new THREE.Color(part.color); this.b = new THREE.Color(part.light);
    this.handed = Math.sign(part.sweep);
    const m = this.mesh, geo = m.geometry;
    m.name = 'arrival_' + part.accent; m.frustumCulled = false; m.userData.noBatch = true;
    m.position.set(at.x, .065, at.z);
    geo.setAttribute('position', this.xyz); geo.setAttribute('color', this.rgb);
    const idx = new Uint16Array(N * faces.length);
    for (let i = 0; i < idx.length; i++) idx[i] = faces[i % faces.length] + 8 * Math.floor(i / faces.length);
    geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.setDrawRange(0, 0); root.add(m);
  }
  private voxel(x:number,y:number,z:number,w:number,h:number,d:number,k:number,yaw=0) {
    if (this.count >= N || w <= .002 || h <= .002 || d <= .002) return;
    const p = this.mesh.position, dir = this.handed;
    if (y < .13 && this.grid.at(p.x + dir*x, p.z + z) !== FLOOR) return;
    const s = Math.sin(yaw)*dir, c = Math.cos(yaw), light = sat(k);
    const a = this.a, b = this.b;
    for (let i=0;i<8;i++) {
      const dx = corners[i*3] * w*.5*this.size, dz = corners[i*3+2]*d*.5*this.size;
      const j = 8*this.count+i, f = corners[i*3+1]>0 ? 1 : .46;
      this.xyz.setXYZ(j, dir*x + dx*c + dz*s, y + corners[i*3+1]*h*.5*this.size, z + dz*c - dx*s);
      this.rgb.setXYZ(j, f*(a.r+(b.r-a.r)*light), f*(a.g+(b.g-a.g)*light), f*(a.b+(b.b-a.b)*light));
    }
    this.count++;
  }
  // No camera takeover. Feather out the lateral move as soon as the first
  // movement is accepted. In a room with its own establishing shot we wait.
  frame(cam: Camera) {
    const k = Math.sin(Math.PI*sat(this.time/this.part.duration)) ** 2;
    cam.base.x += this.part.sweep*k;
    cam.base.z -= .5*k; cam.look.z -= .3*k; cam.fov -= .85*k;
  }
  update(dt: number) {
    const { accent, duration, tracks, quiet, visit } = this.part;
    this.time += Math.min(.08, dt);
    const t = this.time / duration;
    if (t >= 1) { this.dispose(); return true; }
    if (!this.sounded && t > .08) {
      this.mark(); this.sounded = 1;
      cue(this.part.sound, quiet ? .21 : .41);
    }
    if (accent === 'march' && !quiet && this.sounded < Math.min(3, tracks) && t > .08 + this.sounded * .26) {
      cue('armor', .41); this.sounded++;
    }
    const strength = quiet ? .68 : 1;
    this.size = ease(t*8)*ease((1-t)*4)*strength;
    this.count = 0;
    const rows = quiet ? 1 : tracks;
    const span = quiet ? 2.1 : 3 + rows*.37;
    const side = (visit % 3 - 1) * .8;
    for (let i=0;i<rows;i++) {
      const u = sat((t - i*.055) / .77);
      if (u <= 0 || u >= 1) continue;
      const fade = ease((1-u)*4) * ease(u*8);
      const z = -1.85 - i*1.52;
      switch (accent) {
        case 'bell': {
          // A struck brass note travels across puddles in nested square arcs.
          const r = .42 + Math.sqrt(u)*span, zz = -3.3-i*.72;
          for (let j=0;j<6;j++) {
            const offset = (j-2.5)*r/3;
            for (const s of [-1,1]) {
              this.voxel(side+offset,.01,zz+s*r, r*.31,.024,.08*fade,1-u*.75);
              this.voxel(side+s*r,.01,zz+offset, .08*fade,.024,r*.31,1-u*.75);
            }
          }
          break;
        }
        case 'cinder': case 'bamboo': case 'herbs': {
          // Hot updraft, snow stripped from branches, herbs caught in a low eddy.
          for(let j=0;j<22;j++) {
            const q = (j*.618 + i*.13)%1, v = (q + u*.56)*6.283;
            const hot = accent==='cinder', leaf = accent==='herbs';
            const x = hot ? (i%2 ? -1 : 1)*(1.8+q*2) + Math.sin(v)*u :
              leaf ? Math.cos(v)*(.7+u*span) : span*(2*u-1) + (q-.5)*5;
            const y = hot ? .1+u*(1.4+q*3.6) : leaf ? .26+(.5+.45*Math.sin(v))*u : (1-u)*(1.8+q*3.7);
            const w = (hot ? .053 : .115)*fade*(.65+q);
            this.voxel(x,y,z+Math.sin(v)*1.45,w,hot?w*1.8:w*.42,hot?w:w*1.55,hot?1-u:Math.abs(Math.sin(v)),v*1.6);
          }
          break;
        }
        case 'ice': {
          // Branches of the pressure crack creep across, then catch the sky one by one.
          for(let j=0;j<25;j++) {
            const wave = sat(u*1.42-j*.031);
            const x = (i%2 ? -1 : 1)*(j-12)*.32;
            const zz = z+Math.round(Math.sin(j*.4+i)*2)*.14;
            this.voxel(x,.01,zz,.334,.034,fade*wave*.12,1-wave*.6);
            if(j%3===0)this.voxel(x,.05,zz-.22,.074,.11*wave,.36*fade*wave,.92);
          }
          break;
        }
        case 'rigging': {
          // A line of sparks walks the taut rope and falls into the gap.
          for(let j=0;j<24;j++) {
            const lag = u-j*.031;
            if(lag<0 || lag>.33)continue;
            const h = .16+Math.max(0,lag*(5.4-15*lag));
            this.voxel((j-11)*.38,h,z+.6*Math.sin(j*.3),.16*fade,.12,.12,1-lag*3,lag*5);
          }
          break;
        }
        case 'links': {
          // Two dragged trails separate as the iron links fall slack.
          for (let j=0;j<22;j++) {
            const w = sat(u*1.8-j*.052);
            const x = (i%2?-1:1)*(1.05+i*.4 + .32*Math.sin(j*.52)*w);
            this.voxel(x,.06+.16*Math.sin(w*Math.PI),-1-j*.37,.07+.12*(j%2),.048,.26*fade*w,1-w*.72);
          }
          break;
        }
        case 'march': {
          const beat = Math.pow(1-(u*3%1),3);
          for (const s of [-1,1]) for (let j=0;j<9;j++) {
            const x=s*(1.2+i*.82), zz=-1.4-j*.76-.4*u;
            const v = sat(u*1.8-j*.1);
            this.voxel(x,.012,zz,.22*v,.03,.42*fade*v,beat);
            this.voxel(x,.013,zz-.25,.24*v,.03,.055*fade*v,.42+.58*beat);
          }
          break;
        }
        case 'stones': {
          // Ink and snow alternate on the intersections. Keep lines below feet.
          for(let j=-3;j<=3;j++) {
            const w = sat(6*u-Math.abs(j)*.68);
            const y = .5*(1-w)*(1-w);
            if(w<=0)continue;
            this.voxel(j*1.26+side,y,z,.24*fade,.085,.24*fade,(i+j+visit)&1);
            this.voxel(j*1.26+side,.008,z+.51,.026,.016,1.02*w*fade,.51);
            this.voxel(j*1.26+side+.53,.008,z,1.04*w*fade,.016,.026,.51);
          }
          break;
        }
      }
    }
    this.mesh.geometry.setDrawRange(0, this.count * faces.length);
    this.xyz.needsUpdate = this.rgb.needsUpdate = true;
    return false;
  }
  dispose() {
    this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}
