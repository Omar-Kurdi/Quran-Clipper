import { describe, expect, it } from 'vitest';
import { publicReciters } from './publicReciters';

const listed = [
  { id: 'qf-2', name: 'Abdul Basit', arabicName: 'عبد الباسط', style: 'Murattal' },
  { id: 'qf-1', name: 'Abdul Basit (Mujawwad)', arabicName: 'عبد الباسط (مجوّد)', style: 'Mujawwad' },
  { id: 'qfc-1', name: 'Some Surahs', arabicName: 'أ', style: 'Murattal' },
  { id: 'qfc-2', name: 'None Yet', arabicName: 'ب', style: 'Murattal' },
];

describe('publicReciters', () => {
  it('names a person once with every style, says how much is ready, and leaves out one with nothing', () => {
    expect(publicReciters(listed, { 'qfc-1': [1, 67], 'qfc-2': [] })).toEqual([
      { name: 'Abdul Basit', arabicName: 'عبد الباسط', styles: ['Murattal', 'Mujawwad'] },
      { name: 'Some Surahs', arabicName: 'أ', styles: ['Murattal'], surahs: 2 },
    ]);
  });

  it('lists a Hafs reciter again for their Warsh recitation, each with its own surahs', () => {
    const warsh = { id: 'warsh-a', folder: 'warsh-a', riwayah: 'warsh' as const, name: 'Abdul Basit', arabicName: 'عبد الباسط', style: 'Murattal' };
    expect(publicReciters([listed[0], warsh], { 'warsh-a': [1, 36] })).toEqual([
      { name: 'Abdul Basit', arabicName: 'عبد الباسط', styles: ['Murattal'] },
      { name: 'Abdul Basit', arabicName: 'عبد الباسط', styles: ['Murattal'], riwayah: 'warsh', surahs: 2 },
    ]);
  });

  it('lists everyone where surahs are cut when first used', () => {
    expect(publicReciters(listed)).toHaveLength(3);
  });
});
