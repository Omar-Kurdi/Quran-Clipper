/**
 * A file built from a muxer's writes as they come (`mp4-muxer`'s
 * `StreamTarget`), so the finished file is never assembled in one buffer.
 *
 * A muxer mostly appends, but it also goes back: with space reserved for the
 * index at the front (Fast Start), the index is written there at the end. So a
 * write may land on bytes already written, in which case it patches them in
 * place, or past the end, leaving a gap that reads as zeros.
 *
 * The parts are kept as the muxer handed them, each copied once, and joined
 * into a Blob at the end -- one copy of the file in memory while it is made,
 * against the four the single-buffer path cost (`EXPORT_MEMORY_FACTOR`).
 */
export class StreamedFile {
  /** Written stretches, in order of position, none overlapping. */
  private parts: { at: number; data: Uint8Array }[] = [];

  /** One write of the muxer's: `data` at byte `position`. */
  write(data: Uint8Array, position: number): void {
    // Almost every write appends: no need to look through the parts.
    if (position >= this.size) {
      if (data.length) this.parts.push({ at: position, data: data.slice() });
      return;
    }
    let at = position;
    let rest = data;
    // Patch whatever is already written under it, part by part (a copy of the list: pieces are inserted as it goes).
    for (const part of [...this.parts]) {
      if (!rest.length) return;
      const end = part.at + part.data.length;
      if (end <= at || part.at >= at + rest.length) continue;
      if (part.at > at) {
        // A stretch before this part not written yet: a part of its own.
        const before = part.at - at;
        this.insert(at, rest.slice(0, before));
        at += before;
        rest = rest.subarray(before);
      }
      const offset = at - part.at;
      const overlap = Math.min(rest.length, part.data.length - offset);
      part.data.set(rest.subarray(0, overlap), offset);
      at += overlap;
      rest = rest.subarray(overlap);
    }
    if (rest.length) this.insert(at, rest.slice());
  }

  /** The bytes written so far. */
  get size(): number {
    const last = this.parts[this.parts.length - 1];
    return last ? last.at + last.data.length : 0;
  }

  /** The file, gaps as zeros. The parts are let go: it is built once. */
  toBlob(type: string): Blob {
    const pieces: BlobPart[] = [];
    let at = 0;
    for (const part of this.parts) {
      if (part.at > at) pieces.push(new Uint8Array(part.at - at));
      pieces.push(part.data as Uint8Array<ArrayBuffer>);
      at = part.at + part.data.length;
    }
    this.parts = [];
    return new Blob(pieces, { type });
  }

  private insert(at: number, data: Uint8Array): void {
    let i = this.parts.length;
    while (i > 0 && this.parts[i - 1].at > at) i--;
    this.parts.splice(i, 0, { at, data });
  }
}
