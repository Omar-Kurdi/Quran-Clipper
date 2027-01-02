import type { Locale } from '@/lib/i18n';

/** The titles and descriptions search results show, in the words people search for. */
export const PAGE_WORDS = {
  en: {
    home: {
      title: 'Quran Video Maker for Reels, TikTok and Shorts | Quran-Clipper',
      description:
        'Make Quran videos for TikTok, Reels and Shorts in your browser. Pick a reciter or upload your own recitation, and the ayahs and their translation appear in time with the voice. Hafs, and Warsh in testing. Free for non-commercial use, no account.',
    },
    studio: {
      title: 'Quran video studio | Quran-Clipper',
      description: 'The Quran-Clipper studio: choose the ayahs and a reciter, or match your own recitation, then style and export the video in your browser.',
    },
    reciters: {
      title: 'Quran reciters you can make a video with | Quran-Clipper',
      description: 'The reciters built into Quran-Clipper, in Hafs and, in testing, Warsh. Choose one and a passage, and the captions arrive already timed to the recitation.',
    },
    guides: {
      title: 'Guides to making Quran videos | Quran-Clipper',
      description: 'Step-by-step guides: a Quran video for TikTok, Reels or Shorts, captions on your own recitation, and a translation in your language.',
    },
    privacy: {
      title: 'Privacy policy | Quran-Clipper',
      description: 'What the Quran-Clipper studio does with your recordings, your projects and your YouTube access.',
    },
    terms: { title: 'Terms of service | Quran-Clipper', description: 'The terms for using the Quran-Clipper studio.' },
    credits: {
      title: 'Credits | Quran-Clipper',
      description: 'The fonts, data, recordings and models Quran-Clipper is built on, and their licences.',
    },
  },
  ar: {
    home: {
      title: 'صانع فيديوهات قرآن لريلز وتيك توك وشورتس | Quran-Clipper',
      description:
        'اصنع فيديوهات قرآن لتيك توك وريلز وشورتس في متصفحك: اختر قارئًا أو ارفع تلاوتك، فتظهر الآيات وترجمتها مع صوت القارئ. برواية حفص، وورش قيد التجربة. مجاني للاستعمال غير التجاري، بلا حساب.',
    },
    studio: {
      title: 'استوديو فيديوهات القرآن | Quran-Clipper',
      description: 'استوديو Quran-Clipper: اختر الآيات وقارئًا، أو طابِق تلاوتك، ثم نسّق الفيديو وصدّره في متصفحك.',
    },
    reciters: {
      title: 'القرّاء المتاحون لصنع فيديو قرآن | Quran-Clipper',
      description: 'القرّاء المدمجون في Quran-Clipper برواية حفص، وبرواية ورش قيد التجربة. اختر قارئًا ومقطعًا، فتأتي الآيات مضبوطة التوقيت على التلاوة.',
    },
    guides: {
      title: 'أدلة صنع فيديوهات القرآن | Quran-Clipper',
      description: 'أدلة خطوة بخطوة: فيديو قرآن لتيك توك وريلز وشورتس، ووضع الآيات على تلاوتك، وإضافة الترجمة بلغتك.',
    },
    privacy: {
      title: 'سياسة الخصوصية | Quran-Clipper',
      description: 'ما يفعله استوديو Quran-Clipper بتسجيلاتك ومشاريعك وإذن حسابك على YouTube.',
    },
    terms: { title: 'شروط الخدمة | Quran-Clipper', description: 'شروط استعمال استوديو Quran-Clipper.' },
    credits: {
      title: 'الشكر والمصادر | Quran-Clipper',
      description: 'الخطوط والبيانات والتسجيلات والنماذج التي بُني عليها Quran-Clipper، وتراخيصها.',
    },
  },
} satisfies Record<Locale, unknown>;
