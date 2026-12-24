/**
 * What exports from this browser actually weigh against their ceiling
 * (`ExportPlan.estimatedBytes`), so the size shown before a render is the one
 * likely, not only the most it could be.
 *
 * An encoder spends what a frame needs up to the bitrate asked for: detailed
 * footage at 4K comes out at the ceiling, text on a still or soft background
 * well under it. How much less depends on the encoder and on the look, which stay much the same from one export to the
 * next, so the share each tier came to is kept, a running average, per tier.
 */
import type { QualityTier } from './exportPresets';

const KEY = 'qc.exportSizeShare';
/** How much the newest export counts against the ones before it. */
const WEIGHT = 0.4;

type Shares = Partial<Record<QualityTier, number>>;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const store = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

function shares(storage: Store | null): Shares {
  try {
    const read = JSON.parse(storage?.getItem(KEY) ?? '{}');
    return read && typeof read === 'object' ? read : {};
  } catch {
    return {};
  }
}

/** An export finished: `bytes` against the `ceiling` its plan gave. */
export function recordExportSize(tier: QualityTier, ceiling: number, bytes: number, storage: Store | null = store()): void {
  if (!(ceiling > 0) || !(bytes > 0) || !storage) return;
  const share = Math.min(1, bytes / ceiling);
  const known = shares(storage);
  const before = known[tier];
  known[tier] = before === undefined ? share : before * (1 - WEIGHT) + share * WEIGHT;
  try {
    storage.setItem(KEY, JSON.stringify(known));
  } catch (err) {
    // Storage full or refused: the next estimate shows the ceiling alone, as before any export.
    console.warn('The export size was not kept for the next estimate:', err);
  }
}

/** The likely size of a render of this tier with this ceiling, or undefined until one has been made. */
export function expectedBytes(tier: QualityTier, ceiling: number, storage: Store | null = store()): number | undefined {
  const share = shares(storage)[tier];
  return typeof share === 'number' && share > 0 ? Math.round(ceiling * share) : undefined;
}
