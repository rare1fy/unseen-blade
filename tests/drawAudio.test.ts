import { expect, it, vi } from 'vitest';
import { audio } from '../src/audio/audio';
import { cue } from '../src/audio/cues';

it('普通拔刀只播两条短音，冷包优先主包，连续出招不叠响也不吞挥刀和剧情声', () => {
  let now = 10000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  const play = vi.spyOn(audio, 'play').mockReturnValue(null);
  const scene = vi.spyOn(audio, 'playSetpiece').mockReturnValue(null);
  const loaded = new Set(['ub_draw_1', 'ub_draw_3']);
  vi.spyOn(audio.buf, 'has').mockImplementation(name => loaded.has(name));
  try {
    cue('draw');
    loaded.add('ub_draw_2');
    now += 120; cue('draw'); cue('swishHeavy'); cue('courtDraw');
    expect(scene).toHaveBeenCalledWith('ub_draw_1', expect.anything());
    expect(play.mock.calls.some(([name]) => name.startsWith('ub_sw_heavy_'))).toBe(true);
    now += 390; cue('draw');
    now += 40; cue('draw');
    random.mockReturnValue(.999);
    now += 550; cue('draw');
    expect(play.mock.calls.map(([name]) => name).filter(name => name.startsWith('ub_draw_')))
      .toEqual(['ub_draw_1', 'ub_draw_2', 'ub_draw_1']);
  } finally { vi.restoreAllMocks(); }
});
