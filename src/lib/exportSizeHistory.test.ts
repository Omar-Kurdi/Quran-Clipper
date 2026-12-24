import { describe, expect, it } from 'vitest';
import { expectedBytes, recordExportSize } from './exportSizeHistory';

const memory = () => {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } };
};

describe('export size history', () => {
  it('knows nothing until an export of that tier has been made', () => {
    expect(expectedBytes('max', 231_000_000, memory())).toBeUndefined();
  });

  it('expects what the last export of the tier came to, in proportion', () => {
    const storage = memory();
    // The 4K Short planned at 231 MB that came out at 69 MB.
    recordExportSize('max', 231_000_000, 69_000_000, storage);
    expect(expectedBytes('max', 462_000_000, storage)).toBe(138_000_000);
    expect(expectedBytes('high', 100_000_000, storage)).toBeUndefined();
  });

  it('moves toward each new export rather than jumping to it', () => {
    const storage = memory();
    recordExportSize('standard', 100, 20, storage);
    recordExportSize('standard', 100, 60, storage);
    const expected = expectedBytes('standard', 100, storage)!;
    expect(expected).toBeGreaterThan(20);
    expect(expected).toBeLessThan(60);
  });

  it('never expects more than the ceiling, and ignores an export with nothing to compare', () => {
    const storage = memory();
    recordExportSize('high', 100, 0, storage);
    expect(expectedBytes('high', 100, storage)).toBeUndefined();
    recordExportSize('high', 100, 150, storage);
    expect(expectedBytes('high', 100, storage)).toBe(100);
  });
});
