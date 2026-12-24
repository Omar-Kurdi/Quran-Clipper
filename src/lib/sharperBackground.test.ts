import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const open = vi.hoisted(() => vi.fn());
vi.mock('./videoFrames', () => ({ openBackgroundClip: open }));
import { openExportBackground } from './sharperBackground';

const HD = 'https://videos.pexels.com/video-files/1/2_1080_1920_30fps.mp4';
const UHD = 'https://videos.pexels.com/video-files/1/3_2160_3840_30fps.mp4';
const FRAME = { width: 2160, height: 3840 };
const clip = (readsBy: string) => ({ readsBy, close: vi.fn() });
const lookup = vi.fn();

beforeEach(() => {
  open.mockReset().mockResolvedValue(clip('decoder'));
  lookup.mockReset().mockResolvedValue({ ok: true, json: async () => ({ url: UHD }) });
  vi.stubGlobal('fetch', lookup);
});
afterEach(() => vi.unstubAllGlobals());

const opened = () => open.mock.calls.map(call => call[0]);

describe('openExportBackground', () => {
  it('opens the sharper file for a 4K frame', async () => {
    await openExportBackground(HD, FRAME, false);
    expect(opened()).toEqual([UHD]);
  });

  it('asks for nothing at 1080p, under a blur, or for an upload', async () => {
    await openExportBackground(HD, { width: 1080, height: 1920 }, false);
    await openExportBackground(HD, FRAME, true);
    await openExportBackground('blob:upload', FRAME, false);
    expect(lookup).not.toHaveBeenCalled();
    expect(opened()).toEqual([HD, HD, 'blob:upload']);
  });

  it('keeps the file it has when the lookup fails', async () => {
    lookup.mockRejectedValue(new Error('offline'));
    await openExportBackground(HD, FRAME, false);
    expect(opened()).toEqual([HD]);
  });

  it('goes back to it when the sharper one will not open, or only by seeking', async () => {
    const seeking = clip('seeking');
    open.mockResolvedValueOnce(null).mockResolvedValueOnce(clip('decoder')).mockResolvedValueOnce(seeking);
    await openExportBackground(HD, FRAME, false);
    await openExportBackground(HD, FRAME, false);
    expect(opened()).toEqual([UHD, HD, UHD, HD]);
    expect(seeking.close).toHaveBeenCalled();
  });
});
