'use client';

import React, { useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import { useT } from './LocaleProvider';

/** The name the server gave the fetched file, or a plain one when it gave none it could read. */
function fetchedFileName(header: string | null): string {
  try {
    return decodeURIComponent(header || '') || 'recording.mp3';
  } catch {
    // Not URI-encoded, so not a name this server wrote.
    return 'recording.mp3';
  }
}

/** The link's audio, downloaded by this studio's server (`/api/audio/url`), as a file to take as an upload is. */
async function fetchLinkAudio(link: string): Promise<File> {
  const res = await fetch('/api/audio/url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'quranclipper' },
    body: JSON.stringify({ url: link }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `HTTP ${res.status}`);
  return new File([await res.blob()], fetchedFileName(res.headers.get('x-audio-name')), { type: 'audio/mpeg' });
}

/**
 * A recitation from a link -- YouTube, SoundCloud, or any page or file the
 * server's yt-dlp can read -- beside uploading one. Only its audio is
 * downloaded, and the file is taken as an upload is.
 */
export const UrlImport: React.FC<{ onFile: (file: File) => void }> = ({ onFile }) => {
  const t = useT();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const link = url.trim();
    if (!link || busy) return;
    setBusy(true);
    setError(null);
    fetchLinkAudio(link)
      .then(file => { setUrl(''); onFile(file); })
      .catch(err => setError(t.source.urlFailed((err as Error).message)))
      .finally(() => setBusy(false));
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <label htmlFor="recitation-url" className="text-[13px] font-semibold text-slate-200">{t.source.urlLabel}</label>
      <div className="flex gap-2">
        <input
          id="recitation-url" type="url" inputMode="url" dir="ltr" placeholder="https://"
          value={url} onChange={event => setUrl(event.target.value)} disabled={busy} aria-describedby="recitation-url-help"
          className="min-w-0 flex-1 h-9 px-3 rounded-lg border border-slate-700 bg-slate-950/70 text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60"
        />
        <button
          type="submit" disabled={busy || !url.trim()}
          className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-700 text-[13px] font-semibold text-slate-200 hover:border-amber-500/60 hover:text-amber-300 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin text-amber-400" /> : <Link2 className="w-4 h-4 text-amber-400" />}
          {busy ? t.source.urlFetching : t.source.urlFetch}
        </button>
      </div>
      <span id="recitation-url-help" className="text-[11px] leading-relaxed text-slate-400">{t.source.urlHelp}</span>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </form>
  );
};
