// 独立开发页。沿用正式版角色、镜头与渲染循环，不启动 ActShow、关卡或存档。
import { dh } from './debug/dh';
import { initPlatform } from './platform';
import './present/act/blind2'; // 注册用户编辑过的 fine_hat 等模型
import { PILOT_MOVE_ORDER, type LabEntryId } from './present/act/fightMoves';
import { openMoveLab, type MoveLabHost } from './present/act/moveLab';
import { BattleActor } from './present/bestiary/battle';
import { installVoxEdits } from './present/bestiary/voxEdit';
import { CAM, createGfx } from './present/engine/gfx';
import { initQuality } from './present/look/quality';

function startLab() {
  const platform = initPlatform();
  const edited = installVoxEdits();
  initQuality(platform);
  const gfx = createGfx(platform, platform.createCanvas());
  const reopen = document.querySelector<HTMLButtonElement>('#reopen')!;
  const host: MoveLabHost = {
    // 练功房原来会相对主场景偏移 80 米，独立页将演出台落在原点。
    home: { x: -80, z: -80 },
    make: def => new BattleActor(def),
    cam(base, look, fov = 36) {
      if (!base || !look) return;
      CAM.base.fromArray(base);
      CAM.look.fromArray(look);
      CAM.fov = fov;
    },
    onClose() {
      reopen.hidden = false;
      reopen.focus();
    },
  };
  const moveLab = (id?: LabEntryId) => {
    reopen.hidden = true;
    return openMoveLab(host, id);
  };
  const initial = [...PILOT_MOVE_ORDER, 'E1' as const].find(id => id === platform.query('move'));
  reopen.onclick = () => moveLab(initial);
  dh.add({ moveLab, voxEdited: () => edited, stats: () => ({ ...gfx.stats }) });
  dh.install();
  moveLab(initial);
  gfx.start(() => {}, () => {});
  dh.ready();
}

if (__DEV__ && __DEBUG_UI__) {
  try { startLab(); }
  catch (error) { dh.fail(error); throw error; }
}
