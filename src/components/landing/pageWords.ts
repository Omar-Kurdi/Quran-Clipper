import type { Locale } from '@/lib/i18n';

/** The titles and descriptions search results show, in the words people search for. */
export const PAGE_WORDS = {
  en: {
    home: {
      title: 'Quran Video Maker: free captioned clips for Reels, TikTok and Shorts | Quran-Clipper',
      description:
        'Make vertical Quran videos in your browser. Pick a reciter or upload your own recitation, and the ayahs and their translation appear in time with the voice. Free for non-commercial use, no account.',
    },
    studio: {
      title: 'Quran video studio | Quran-Clipper',
      description: 'The Quran-Clipper studio: choose the ayahs and a reciter, or match your own recitation, then style and export the video in your browser.',
    },
    reciters: {
      title: 'Quran reciters you can make a video with | Quran-Clipper',
      description: 'The reciters built into Quran-Clipper, with their styles. Choose one and a passage, and the captions arrive already timed to the recitation.',
    },
  },
  ar: {
    home: {
      title: 'صانع فيديوهات قرآن مجاني: مقاطع ريلز وتيك توك وشورتس | Quran-Clipper',
      description:
        'اصنع فيديوهات قرآن عمودية في متصفحك: اختر قارئًا أو ارفع تلاوتك، فتظهر الآيات وترجمتها مع صوت القارئ. مجاني للاستعمال غير التجاري، بلا حساب.',
    },
    studio: {
      title: 'استوديو فيديوهات القرآن | Quran-Clipper',
      description: 'استوديو Quran-Clipper: اختر الآيات وقارئًا، أو طابِق تلاوتك، ثم نسّق الفيديو وصدّره في متصفحك.',
    },
    reciters: {
      title: 'القرّاء المتاحون لصنع فيديو قرآن | Quran-Clipper',
      description: 'القرّاء المدمجون في Quran-Clipper وأساليب تلاوتهم. اختر قارئًا ومقطعًا، فتأتي الآيات مضبوطة التوقيت على التلاوة.',
    },
  },
} satisfies Record<Locale, unknown>;
