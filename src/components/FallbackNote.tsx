'use client';

import React from 'react';
import type { ExportHealth } from '@/lib/exportHealth';
import { useT } from './LocaleProvider';

/** Says that a finished file is a recording made because the encoder failed, and at what size; nothing otherwise. */
export const FallbackNote: React.FC<{ fallback: ExportHealth['fallback'] }> = ({ fallback }) => {
  const t = useT();
  if (!fallback) return null;
  return (
    <p role="alert" className="mt-1.5 text-[11px] leading-relaxed text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
      {t.exportModal.fallbackWarning(`${fallback.width}×${fallback.height}`)}
    </p>
  );
};
