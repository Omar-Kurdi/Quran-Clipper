/** A built-in reciter as the public pages name one: a person once, however many styles they are offered in. */
export interface PublicReciter {
  name: string;
  arabicName: string;
  styles: string[];
  riwayah?: 'warsh';
  /** Surahs offered, where that is fewer than all 114. */
  surahs?: number;
}

interface Listed {
  id: string;
  name: string;
  arabicName: string;
  style?: string;
  folder?: string;
  riwayah?: 'warsh';
}

const bare = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '');

/**
 * The reciters this studio can really offer now.
 *
 * `ready` holds the surahs cut so far for each whole-surah reciter; one with
 * none is left out, as is one who is not the Foundation's (`folder`) and is
 * missing from it. Any other missing from it is recorded ayah by ayah and has them all, as does everyone on a personal studio, which cuts a surah when it is first used. The catalogue lists a person once per style, which is why its
 * length is not a number of reciters.
 */
export function publicReciters(listed: readonly Listed[], ready: Record<string, readonly number[]> = {}): PublicReciter[] {
  const people = new Map<string, PublicReciter>();
  for (const reciter of listed) {
    const surahs = ready[reciter.id]?.length ?? (reciter.folder ? 0 : undefined);
    if (surahs === 0) continue;
    const name = bare(reciter.name);
    // Once for each riwayah they recite: their Warsh recitation is another one, not a style of the Hafs one.
    const person = `${name}|${reciter.riwayah ?? ''}`;
    const known = people.get(person);
    const style = reciter.style ?? '';
    if (known) {
      if (style && !known.styles.includes(style)) known.styles.push(style);
      continue;
    }
    people.set(person, {
      name,
      arabicName: bare(reciter.arabicName),
      styles: style ? [style] : [],
      ...(reciter.riwayah ? { riwayah: reciter.riwayah } : {}),
      ...(surahs !== undefined && surahs < 114 ? { surahs } : {}),
    });
  }
  return [...people.values()];
}
