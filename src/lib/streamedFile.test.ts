import { describe, expect, it } from 'vitest';
import { StreamedFile } from './streamedFile';

const bytes = (...values: number[]) => new Uint8Array(values);
const read = async (file: StreamedFile) => [...new Uint8Array(await file.toBlob('video/mp4').arrayBuffer())];

describe('StreamedFile', () => {
  it('joins appended writes in order', async () => {
    const file = new StreamedFile();
    file.write(bytes(1, 2), 0);
    file.write(bytes(3), 2);
    file.write(bytes(4, 5), 3);
    expect(file.size).toBe(5);
    expect(await read(file)).toEqual([1, 2, 3, 4, 5]);
  });

  it('patches bytes already written, across parts, as the index written at the end does', async () => {
    const file = new StreamedFile();
    file.write(bytes(0, 0, 0), 0);
    file.write(bytes(0, 0, 0), 3);
    file.write(bytes(9, 8, 7, 6), 1);
    expect(await read(file)).toEqual([0, 9, 8, 7, 6, 0]);
  });

  it('reads a gap left unwritten as zeros, and fills it when it is written later', async () => {
    const file = new StreamedFile();
    file.write(bytes(1), 0);
    file.write(bytes(5), 4);
    file.write(bytes(2, 3), 1);
    expect(await read(file)).toEqual([1, 2, 3, 0, 5]);
  });

  it('runs a write past the end of what is there into a new part', async () => {
    const file = new StreamedFile();
    file.write(bytes(1, 2), 0);
    file.write(bytes(7, 8, 9), 1);
    expect(await read(file)).toEqual([1, 7, 8, 9]);
  });

  it('keeps its own copy, so a muxer reusing its buffer cannot change what was written', async () => {
    const file = new StreamedFile();
    const buffer = bytes(1, 2);
    file.write(buffer, 0);
    buffer[0] = 9;
    expect(await read(file)).toEqual([1, 2]);
  });
});
