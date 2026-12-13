import { expect, it } from 'vitest';
import { termIdForWord } from '../src/present/act/glossary';
import { baseSkillsForWeapon } from '../src/present/act/skillInfo';
import { layoutPresses } from '../src/present/act/skillFace';

it('识破与破势分别指向弹反和架势，绝技说明使用绝技键', () => {
  expect(termIdForWord('识破')).toBe('parry');
  expect(termIdForWord('破势')).toBe('poise');
  expect(termIdForWord('Parry', true)).toBe('parry');
  expect(termIdForWord('Guard Break', true)).toBe('poise');
  for (const id of ['hanshan', 'blunt', 'thunder', 'frost'] as const) {
    const skills = baseSkillsForWeapon(id, 0);
    expect(skills.find(s => s.id === 'parry')?.name).toBe('识破');
    const ulti = skills.find(s => s.id === 'ult')!;
    const { items } = layoutPresses(ulti.steps, 30, null);
    expect(items.filter(p => p.kind === 'btn').map(p => p.btn)).toEqual(['ult']);
  }
});
