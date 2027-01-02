import type { Locale } from '@/lib/i18n';

/**
 * The words of the landing page and the legal pages' frame, in both of the
 * studio's languages. Kept apart from the studio's dictionary: none of it is
 * shown inside the studio.
 */
/** Asked on a first visit, in both languages at once, as neither is chosen yet (`LanguageChoice`). */
export const LANGUAGE_PROMPT = { en: 'Which language would you like?', ar: 'بأي لغة تريد استخدام الموقع؟' } as const;

export const LANDING_COPY = {
  en: {
    nav: { open: 'Open the studio', language: 'عربي', languageLabel: 'اقرأ هذه الصفحة بالعربية' },
    hero: {
      title: 'Make Quran videos, captioned to the voice.',
      body:
        'Choose a reciter and a passage, or bring a recording of your own. Quran-Clipper times every ayah to the recitation, adds the translation you pick, and makes a vertical video for Shorts, Reels and TikTok — in your browser, free. In Hafs, and now in Warsh, which is still in testing.',
      open: 'Open the studio',
      listen: 'Listen',
      pause: 'Pause',
      demoLabel: 'Al-Mulk 67:1–2 · Abdul Rahman Al-Sudais',
      timelineLabel: 'The studio’s timeline for this clip: one block per caption, laid on the recitation.',
      captionOf: (n: number, total: number) => `Caption ${n} of ${total}`,
    },
    steps: {
      title: 'From recitation to video',
      intro: 'The studio’s side rail runs in the order you work: the recitation, its captions, then the look — and Export when it looks right.',
      items: [
        {
          tab: '1 · Source',
          title: 'Pick the recitation',
          body:
            'A surah, its ayahs and a built-in reciter — or upload your own recording, audio or video. A built-in reciter arrives already timed; your own is matched to the text for you.',
          video: 'passage',
        },
        {
          tab: '2 · Captions',
          title: 'Check each caption',
          body:
            'Captions split where the reciter pauses, at the stop signs. Choose the translations, hide a word, nudge a boundary — the timeline shows each caption on the recitation.',
          video: 'captions',
        },
        {
          tab: '3 · Look',
          title: 'Give it a look',
          body:
            'Twelve ready-made looks, or your own: Quran fonts, colours, layouts and backgrounds, with words lighting up as they are recited and soft motion between captions.',
          video: 'style',
        },
        {
          tab: 'Export',
          title: 'Make the video',
          body:
            'The video is rendered on your own device, in the browser, at the size each platform wants. Download it, or send it straight to your YouTube channel.',
          video: 'export',
        },
      ],
    },
    riwayat: {
      title: 'Two riwayat: Hafs, and now Warsh',
      body:
        'The Quran is recited in more than one transmission, a riwayah, and each has its own spelling and its own count of ayahs. Here each keeps its own text, typeface and reciters, and the studio always names the one you are in.',
      hafs: {
        name: 'Hafs', full: 'Hafs from Asim', status: '', ref: 'Al-Fatihah 1:4', said: 'mālik, “Master”',
        offer: (reciters: number) => `${reciters} reciters, or a recording of your own.`,
      },
      warsh: {
        name: 'Warsh', full: 'Warsh from Nafi', status: 'In testing', ref: 'Al-Fatihah 1:3', said: 'malik, “King”',
        offer: (reciters: number) => `${reciters} reciters, some surahs from each. Recordings of your own cannot be matched in Warsh yet. Check the words against a Warsh mushaf before you post.`,
      },
    },
    reciters: {
      title: 'Reciters, ready ayah by ayah',
      body:
        'Every built-in Hafs recitation is kept one ayah at a time, so the passage you choose starts and ends exactly where it should — or bring any recitation you have permission to use.',
      own: 'Your own recording',
    },
    facts: {
      title: 'What to expect',
      items: [
        { term: 'Made on your device', text: 'The video renders in your browser. Only a recording of your own goes to the server, to be timed, and it is not kept.' },
        { term: 'Sized for each platform', text: 'YouTube Shorts, Instagram Reels, TikTok and Facebook, with their safe areas shown.' },
        { term: 'Translations', text: 'More than 80 languages, up to three at a time under the Arabic of every caption.' },
        { term: 'Arabic and English', text: 'The whole studio, right to left or left to right.' },
        { term: 'No account', text: 'Open it and start. Your projects stay in your browser.' },
        { term: 'Not for monetized videos', text: 'Share what you make freely, but do not monetize it: no ad revenue, sponsorships, paid content or sales. The studio and the speech models that time its captions are licensed for non-commercial use only.' },
      ],
    },
    closing: { title: 'Make your first clip', body: 'It takes a minute with a built-in reciter.', open: 'Open the studio' },
    footer: { privacy: 'Privacy policy', terms: 'Terms of service', credits: 'Credits', youtube: 'YouTube Shorts', source: 'Source code', rights: 'Quran-Clipper', partOf: 'Part of', home: 'https://furqanlabs.com/', brand: 'FurqanLabs' },
  },
  ar: {
    nav: { open: 'افتح الاستوديو', language: 'English', languageLabel: 'Read this page in English' },
    hero: {
      title: 'اصنع فيديوهات قرآن تظهر آياتها مع صوت القارئ.',
      body:
        'اختر قارئًا ومقطعًا، أو ارفع تسجيلًا من عندك. يضبط Quran-Clipper توقيت كل آية على التلاوة، ويضيف الترجمة التي تختارها، ويصنع مقطعًا عموديًا لـ Shorts وReels وTikTok — في متصفحك، مجانًا. برواية حفص، والآن برواية ورش وهي قيد التجربة.',
      open: 'افتح الاستوديو',
      listen: 'استمع',
      pause: 'إيقاف',
      demoLabel: 'الملك ٦٧: ١–٢ · عبد الرحمن السديس',
      timelineLabel: 'الخط الزمني لهذا المقطع في الاستوديو: كتلة لكل مقطع، موضوعة على التلاوة.',
      captionOf: (n: number, total: number) => `المقطع ${n} من ${total}`,
    },
    steps: {
      title: 'من التلاوة إلى الفيديو',
      intro: 'يسير الشريط الجانبي في الاستوديو بترتيب عملك: التلاوة، ثم مقاطعها، ثم المظهر — ثم التصدير حين يعجبك ما تراه.',
      items: [
        {
          tab: '١ · المصدر',
          title: 'اختر التلاوة',
          body:
            'سورة وآياتها وقارئ من القرّاء المدمجين — أو ارفع تسجيلك، صوتًا أو فيديو. تلاوة القارئ المدمج تأتي مضبوطة التوقيت، وتسجيلك يُطابَق مع النص تلقائيًا.',
          video: 'passage',
        },
        {
          tab: '٢ · المقاطع',
          title: 'راجع كل مقطع',
          body:
            'تنقسم المقاطع حيث يقف القارئ، عند علامات الوقف. اختر الترجمات، أخفِ كلمة، حرّك حدًّا — والخط الزمني يُظهر كل مقطع على التلاوة.',
          video: 'captions',
        },
        {
          tab: '٣ · المظهر',
          title: 'اختر المظهر',
          body: 'اثنا عشر مظهرًا جاهزًا، أو مظهرك أنت: خطوط مصحف وألوان وتخطيطات وخلفيات، مع إضاءة الكلمات وهي تُتلى وانتقال هادئ بين المقاطع.',
          video: 'style',
        },
        {
          tab: 'التصدير',
          title: 'اصنع الفيديو',
          body: 'يُصنع الفيديو على جهازك، في المتصفح، بالمقاس الذي تريده كل منصة. نزّله، أو أرسله مباشرة إلى قناتك على YouTube.',
          video: 'export',
        },
      ],
    },
    riwayat: {
      title: 'روايتان: حفص، والآن ورش',
      body: 'للقرآن الكريم أكثر من رواية، ولكل رواية رسمها وعدد آياتها. ولكلٍّ منهما هنا نصها وخطها وقرّاؤها، والاستوديو يكتب دائمًا اسم الرواية التي تعمل بها.',
      hafs: {
        name: 'حفص', full: 'رواية حفص عن عاصم', status: '', ref: 'الفاتحة: 4', said: '«مَالِك» بالألف',
        offer: (reciters: number) => `عدد القرّاء: ${reciters}، أو تسجيلك أنت.`,
      },
      warsh: {
        name: 'ورش', full: 'رواية ورش عن نافع', status: 'قيد التجربة', ref: 'الفاتحة: 3', said: '«مَلِك» بلا ألف',
        offer: (reciters: number) => `عدد القرّاء: ${reciters}، ولكل قارئ بعض السور. ولا يمكن بعدُ مطابقة تسجيلك برواية ورش. راجع الكلمات على مصحف ورش قبل النشر.`,
      },
    },
    reciters: {
      title: 'قرّاء تلاواتهم جاهزة آيةً آية',
      body: 'كل تلاوة مدمجة برواية حفص محفوظة آيةً آية، فيبدأ المقطع الذي تختاره وينتهي حيث يجب تمامًا — أو استعمل أي تلاوة لديك إذن باستعمالها.',
      own: 'تسجيلك أنت',
    },
    facts: {
      title: 'ما الذي تجده',
      items: [
        { term: 'يُصنع على جهازك', text: 'يُصنع الفيديو في متصفحك. لا يُرسل إلى الخادم إلا تسجيلك الخاص، لضبط توقيته، ولا يُحتفظ به.' },
        { term: 'بمقاس كل منصة', text: 'YouTube Shorts وInstagram Reels وTikTok وFacebook، مع إظهار المناطق الآمنة.' },
        { term: 'الترجمات', text: 'أكثر من 80 لغة، تظهر حتى ثلاث منها معًا تحت النص العربي في كل مقطع.' },
        { term: 'بالعربية والإنجليزية', text: 'الاستوديو كله، من اليمين إلى اليسار أو العكس.' },
        { term: 'بلا حساب', text: 'افتحه وابدأ. تبقى مشاريعك في متصفحك.' },
        { term: 'ليس لمقاطع تُحقَّق منها أرباح', text: 'انشر ما تصنعه مجانًا، لكن لا تحقّق منه ربحًا: لا عائدات إعلانات ولا رعاية ولا محتوى مدفوع ولا بيع. الاستوديو ونماذج الكلام التي تضبط توقيت مقاطعه مرخّصة للاستعمال غير التجاري فقط.' },
      ],
    },
    closing: { title: 'اصنع أول مقطع لك', body: 'يستغرق دقيقة مع قارئ مدمج.', open: 'افتح الاستوديو' },
    footer: { privacy: 'سياسة الخصوصية', terms: 'شروط الخدمة', credits: 'الشكر والمصادر', youtube: 'مقاطع يوتيوب', source: 'الشيفرة المصدرية', rights: 'Quran-Clipper', partOf: 'من', home: 'https://furqanlabs.com/ar/', brand: 'فرقان لابز' },
  },
} satisfies Record<Locale, unknown>;

export type LandingCopy = (typeof LANDING_COPY)['en'];
