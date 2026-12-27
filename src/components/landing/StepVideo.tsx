'use client';

import { useEffect, useRef } from 'react';

/**
 * A recording of the studio doing the step, played while it is on screen and
 * held on its first frame for anyone who asked for less motion.
 */
export function StepVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    }, { threshold: 0.4 });
    seen.observe(video);
    return () => seen.disconnect();
  }, []);
  return (
    <div className="lp-window">
      <video ref={ref} src={`${src}.mp4`} poster={`${src}.jpg`} muted loop playsInline preload="none" aria-hidden />
    </div>
  );
}
