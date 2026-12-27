import type { Metadata } from 'next';

/** Opened by the server's own browser, never by a visitor. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function RenderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
