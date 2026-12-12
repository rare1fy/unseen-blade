// Local screening controls. The gameplay instance for each take is built by
// the regular room loader, with an in-memory profile and no cross-take state.
const titles = ['序章 · 寒山坞', '南一 · 石雷', '南二 · 阎虎', '南三 · 封寒', '南四 · 周默',
  '南五 · 崔玄', '北一 · 厉锋', '北二 · 殷毒', '北三 · 铁镇', '北四 · 谢渊'];
const beats = ['脚步搭世界','裂殿升云','巨首破甲','穿城逃洪','断桅换船','落刀见雪','囚营突围','雾散见山','破墙见火','玄台熄灯'];

export function reviewQuery(search: string) {
  const q = new URLSearchParams(search);
  const id = q.get('cinema');
  if (id == null || !/^[0-9]?$/.test(id)) return null;
  const n = Number(id);
  const last = q.get('beat') === '3' && (n === 5 || n === 9);
  const room = q.get('room') || '0';
  return { n, route: n > 5 ? 'north' as const : 'south' as const, region: Math.max(0, n > 5 ? n-6 : n-1),
    shift: last || q.get('beat') === '2', last, room: /^[0-5]$/.test(room) ? Number(room) : 0,
    road: n !== 0 && q.get('beat') === 'road' };
}

export function reviewControls(take: NonNullable<ReturnType<typeof reviewQuery>>, rooms: string[]) {
  const { n } = take;
  const host = document.createElement('div');
  host.id = 'ub-screening';
  host.style.cssText = 'position:fixed;right:10px;top:44px;z-index:100000;touch-action:manipulation';
  const panel = host.attachShadow({mode:'open'});
  panel.innerHTML = `<style>
    :host{font:13px/1.5 system-ui;color:#f3e5c9}
    details{max-width:min(91vw,430px);border:1px solid #b49a6955;border-radius:4px;background:#121712ed}
    summary{padding:6px 10px;cursor:pointer;font-weight:600;color:#f3cf93;user-select:none}
    details:not([open]){opacity:.52}details:hover{opacity:1}
    div{padding:2px 10px 12px;max-height:calc(100vh - 110px);overflow:auto}
    a{display:inline-block;padding:7px 9px;color:#e9e4d4;border:1px solid #80725366;margin:3px 3px 1px 0;text-decoration:none;border-radius:3px}
    a:hover,a[aria-current=true]{background:#5d452e;color:#fff2be}
    p{margin:8px 0 2px;color:#b6c8c4}b{color:#efd497}
  </style><details><summary>试映　${titles[n]}　⌄</summary><div>
  <p><b>开场与九人登场</b>　每场独立载入，演练防止战败，不写入正式存档。</p>
  ${titles.map((text,i)=>`<a href="?cinema=${i}" aria-current="${i===n && !take.shift && !take.road}">${text}</a>`).join('')}
  <p><b>关键段落</b>　调到转阶段血量，囚营和药坞缩短等待。破墙需引铁镇冲向墙面。</p>
  ${beats.map((text,i)=>`<a href="?cinema=${i}&beat=2" aria-current="${i===n && take.shift && !take.last}">${text}</a>`).join('')}
  <a href="?cinema=5&beat=3" aria-current="${n===5 && take.last}">崔玄 · 静</a>
  <a href="?cinema=9&beat=3" aria-current="${n===9 && take.last}">谢渊 · 末手</a>
  ${rooms.length ? '<p><b>本章沿途</b>　短镜头中可以移动。</p>' : ''}
  ${rooms.map((title,i)=>`<a href="?cinema=${n}&beat=road&room=${i}" aria-current="${take.road && take.room===i}">${i+1}　${title}</a>`).join('')}
  <p>自行移动、对话和作战。转场时长按 Esc 可跳过。</p>
  <a href="?cinema=${(n+1)%10}">下一场</a><a href="?title=1">返回正常游戏</a>
  </div></details>`;
  for (const type of ['pointerdown','pointerup','touchstart','touchend','click','keydown']) {
    host.addEventListener(type, e => e.stopPropagation());
  }
  document.body.appendChild(host);
}
