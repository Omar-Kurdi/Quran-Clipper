import type { Metadata } from 'next';
import { LegalPage } from '@/components/landing/LegalPage';

export const metadata: Metadata = {
  title: 'Credits — Quran-Clipper',
  description: 'The fonts, data, recordings and models Quran-Clipper is built on, and their licences.',
};

export default function Credits() {
  return <LegalPage document="credits" />;
}
