import { describe, expect, it } from 'vitest';
import { pexelsMediaVideo, pickVideoFile, sharperVideoFile } from './pexelsVideo';

const file = (width: number, height: number, megabytes: number) => ({
  link: `https://videos.pexels.com/video-files/1/2_${width}_${height}_30fps.mp4`,
  width, height, file_type: 'video/mp4', size: megabytes * 1e6
});
const TALL = [file(720, 1280, 7), file(2160, 3840, 60), file(1080, 1920, 17), file(1440, 2560, 30)];
const HD = { width: 1080, height: 1920 };

describe('pickVideoFile', () => {
  it('stays at 1080p for the preview, whatever larger there is', () => {
    expect(pickVideoFile(TALL)).toBe(TALL[2].link);
  });
});

describe('pexelsMediaVideo', () => {
  it('reads the id from the folder, not the file name, which can hold another number', () => {
    expect(pexelsMediaVideo('https://videos.pexels.com/video-files/30560632/13088569_2160_3242_30fps.mp4'))
      .toEqual({ id: '30560632', width: 2160, height: 3242 });
    expect(pexelsMediaVideo('https://videos.pexels.com/video-files/18953366/18953366-hd_1080_1920_30fps.mp4'))
      .toEqual({ id: '18953366', width: 1080, height: 1920 });
  });

  it('knows nothing of uploads or other hosts', () => {
    expect(pexelsMediaVideo('blob:http://localhost/abc')).toBeNull();
    expect(pexelsMediaVideo('https://example.com/video-files/1/2_1080_1920_30fps.mp4')).toBeNull();
  });
});

describe('sharperVideoFile', () => {
  it('takes the smallest that covers the frame', () => {
    expect(sharperVideoFile(TALL, HD, 2160, 3840)).toBe(TALL[1].link);
    expect(sharperVideoFile(TALL, HD, 1440, 2560)).toBe(TALL[3].link);
  });

  it('takes the largest when none covers it', () => {
    expect(sharperVideoFile([TALL[2], TALL[3]], HD, 2160, 3840)).toBe(TALL[3].link);
  });

  it('steps down from a file too big to hold in memory, or of no stated size', () => {
    expect(sharperVideoFile([file(2160, 3840, 400), TALL[3]], HD, 2160, 3840)).toBe(TALL[3].link);
    expect(sharperVideoFile([{ ...TALL[1], size: undefined }], HD, 2160, 3840)).toBeNull();
  });

  it('leaves out another crop, and anything past 4K', () => {
    expect(sharperVideoFile([file(2160, 2160, 40), file(4320, 7680, 90)], HD, 2160, 3840)).toBeNull();
  });

  it('is null when the one in use is already the largest', () => {
    expect(sharperVideoFile(TALL, { width: 2160, height: 3840 }, 2160, 3840)).toBeNull();
  });
});
