import { notFound } from 'next/navigation';
import { GuidePage } from '@/components/landing/GuidePage';
import { GUIDES } from '@/components/landing/guideCopy';
import { isGuideSlug, pageMetadata } from '@/lib/site';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  if (!isGuideSlug(slug)) return {};
  const { title, description } = GUIDES.ar[slug];
  return pageMetadata({ path: `/guides/${slug}`, locale: 'ar', title: `${title} | Quran-Clipper`, description });
}

export default async function ArabicGuide({ params }: Props) {
  const { slug } = await params;
  if (!isGuideSlug(slug)) notFound();
  return <GuidePage slug={slug} />;
}
