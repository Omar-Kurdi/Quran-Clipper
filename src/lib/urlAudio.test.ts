import { describe, expect, it } from 'vitest';
import { MAX_URL_AUDIO_SEC, fetchedName, isPrivateAddress, mediaUrl, ytDlpArgs, ytDlpError } from './urlAudio';

describe('a link to fetch a recitation from', () => {
  it('takes web links from any site', () => {
    expect(mediaUrl('https://www.youtube.com/watch?v=abc')?.hostname).toBe('www.youtube.com');
    expect(mediaUrl('  https://soundcloud.com/someone/surah-al-mulk  ')?.hostname).toBe('soundcloud.com');
    expect(mediaUrl('http://example.org/recitation.mp3')?.pathname).toBe('/recitation.mp3');
  });

  it('refuses anything that is not one', () => {
    for (const raw of ['', 'not a link', 'file:///etc/passwd', 'ftp://example.org/a.mp3', 'javascript:alert(1)', 'https://user:pw@example.org/', 42, null]) {
      expect(mediaUrl(raw)).toBeNull();
    }
  });
});

describe('addresses on this machine or its network', () => {
  it('are private', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', 'not-an-ip']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  it('are told apart from public ones', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '142.250.72.14', '2607:f8b0:4005::200e', '::ffff:8.8.8.8']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe('how yt-dlp is run', () => {
  const args = ytDlpArgs(new URL('https://youtu.be/x'), '/tmp/d', '/usr/bin/ffmpeg');

  it('downloads the audio only, as an MP3', () => {
    expect(args.join(' ')).toContain('-f bestaudio/best -x --audio-format mp3');
    expect(args).toContain('/tmp/d/audio.%(ext)s');
  });

  it('never a playlist, a live stream, or more than the studio takes', () => {
    expect(args).toContain('--no-playlist');
    expect(args[args.indexOf('--match-filters') + 1]).toBe(`!is_live & duration <=? ${MAX_URL_AUDIO_SEC}`);
  });

  it('ends its options before the link, so a link is never read as one', () => {
    expect(args.slice(-2)).toEqual(['--', 'https://youtu.be/x']);
  });

  it('reads YouTube with the Node the studio runs on', () => {
    const withNode = ytDlpArgs(new URL('https://youtu.be/x'), '/tmp/d', null, '/usr/bin/node');
    expect(withNode[withNode.indexOf('--js-runtimes') + 1]).toBe('node:/usr/bin/node');
  });

  it('leaves ffmpeg to be found when the server has none of its own', () => {
    expect(ytDlpArgs(new URL('https://youtu.be/x'), '/tmp/d', null)).not.toContain('--ffmpeg-location');
  });
});

describe('what the fetched file is called', () => {
  const url = new URL('https://www.youtube.com/watch?v=abc');
  it('is its title, made safe', () => {
    expect(fetchedName('Surah Al-Mulk | Sheikh / Live?', url)).toBe('Surah Al-Mulk Sheikh Live.mp3');
    expect(fetchedName('سورة الملك', url)).toBe('سورة الملك.mp3');
  });
  it('is the site when there is no title', () => {
    expect(fetchedName('', url)).toBe('youtube.com.mp3');
  });
});

describe('what yt-dlp said went wrong', () => {
  it('is its last error line', () => {
    expect(ytDlpError('[youtube] abc: Downloading\nERROR: [youtube] abc: Video unavailable\n')).toBe('[youtube] abc: Video unavailable');
  });
  it('is plain words when YouTube asks for proof of a person, not advice for a command line', () => {
    const said = ytDlpError('ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.');
    expect(said).toContain('upload the recording');
    expect(said).not.toContain('--cookies');
  });
  it('is something even when it said nothing', () => {
    expect(ytDlpError('')).toBe('The link could not be read.');
  });
});
