import type { Locale } from '@/lib/i18n';
import type { GuideSlug } from '@/lib/site';

export interface GuideStep {
  title: string;
  body: string;
  /** One of the front page's recordings of the studio, shown under the step. */
  video?: 'passage' | 'captions' | 'style' | 'export';
}

export interface Guide {
  /** The question the page answers, as someone would search it. */
  title: string;
  description: string;
  intro: string;
  steps: GuideStep[];
  questions: { q: string; a: string }[];
  /** Whether the page ends with the languages a translation can be shown in. */
  languages?: true;
}

export const GUIDE_FRAME = {
  en: {
    heading: 'Guides',
    open: 'Open the studio',
    questions: 'Good to know',
    more: 'More guides',
    languages: 'Languages you can choose',
    languagesIntro: 'Several of these have more than one translation. The list in the studio shows each translator by name.',
    reciters: 'Reciters',
    recitersIntro:
      'These recitations are built into the studio. Most come from the Quran Foundation; the credits page names the rest. Choose a reciter and a passage and the captions arrive already timed, starting and ending on the ayahs you picked. Those marked Warsh are still in testing, with some surahs from each reciter.',
    partial: (count: number) => `${count} ${count === 1 ? 'surah' : 'surahs'} so far`,
    warsh: 'Warsh, in testing',
    styles: {} as Record<string, string>,
    recitersOwn: 'Your reciter is not here? Upload a recitation you have permission to use, and the studio finds the ayahs and times them for you.',
    recitersOwnLink: 'How to caption your own recitation',
  },
  ar: {
    heading: 'أدلة',
    open: 'افتح الاستوديو',
    questions: 'من المفيد أن تعرف',
    more: 'أدلة أخرى',
    languages: 'اللغات المتاحة',
    languagesIntro: 'لعدد من هذه اللغات أكثر من ترجمة، وتجد أسماء المترجمين في قائمة الاستوديو.',
    reciters: 'القرّاء',
    recitersIntro:
      'هذه التلاوات مدمجة في الاستوديو. معظمها من Quran Foundation، وصفحة «الشكر والمصادر» تذكر الباقي. اختر قارئًا ومقطعًا فتأتي الآيات مضبوطة التوقيت، تبدأ وتنتهي عند الآيات التي اخترتها. وما كُتب عليه «رواية ورش» ما زال قيد التجربة، ولكل قارئ منه بعض السور.',
    partial: (count: number) => `المتاح من سوره حتى الآن: ${count}`,
    warsh: 'رواية ورش، قيد التجربة',
    styles: { Murattal: 'مرتّل', Mujawwad: 'مجوّد', Muallim: 'معلّم' } as Record<string, string>,
    recitersOwn: 'لم تجد قارئك؟ ارفع تلاوة لديك إذن باستعمالها، فيعرف الاستوديو آياتها ويضبط توقيتها.',
    recitersOwnLink: 'كيف تضع الآيات على تلاوتك',
  },
} satisfies Record<Locale, unknown>;

export const GUIDES: Record<Locale, Record<GuideSlug, Guide>> = {
  en: {
    'quran-video-for-tiktok-reels-shorts': {
      title: 'How to make a Quran video for TikTok, Reels or Shorts',
      description:
        'Make a vertical Quran video in your browser in four steps: choose the ayahs and a reciter, check the captions, pick a look, and export at the size each platform wants.',
      intro:
        'You need a browser and a passage in mind. The studio lays the recitation down, writes each ayah in time with it, and gives you a finished vertical video to post. There is nothing to install and no account to make.',
      steps: [
        {
          title: 'Choose the ayahs and a reciter',
          body: 'In Source, stay on Built-in reciter. Pick the surah, the first and last ayah, and the reciter, then press Load ayahs & audio. The captions arrive already timed. A passage that makes sense on its own works best, so finish on an ayah that completes the meaning.',
          video: 'passage',
        },
        {
          title: 'Play it through and check the captions',
          body: 'Each caption is a block on the timeline under the recitation. Play the clip once and watch the words. If one changes early or late, drag its edge. If a caption is too long to read, split it.',
          video: 'captions',
        },
        {
          title: 'Pick a look',
          body: 'Presets set the font, colours, card and background in one click, and you can change any of them after. Keep the background calm and the text large: most people will watch on a phone held at arm’s length.',
          video: 'style',
        },
        {
          title: 'Export for your platform',
          body: 'Press Export and choose YouTube Shorts, TikTok or Instagram Reels. The video is made on your own device. Download it and upload it as you would any other. If the clip is longer than the platform you chose accepts, the list says so before you start.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'Is it free?', a: 'Yes, for personal and non-commercial use. Videos made with it must not be monetized: no ad revenue, sponsorship or sales.' },
        { q: 'Which shape should I use?', a: '9:16, the tall one, for TikTok, Reels and Shorts. Square and 4:5 suit the Instagram feed, and 16:9 an ordinary YouTube video.' },
        { q: 'Will the app’s buttons cover the ayah?', a: 'The preview can show where each app draws its buttons and caption, and the text is kept clear of them.' },
      ],
    },
    'caption-your-own-recitation': {
      title: 'How to add Quran captions to your own recitation',
      description:
        'Upload a recording of your recitation and get captions timed to your voice. The studio finds which ayahs you recited and places the Quran text on the audio.',
      intro:
        'Ordinary caption tools guess at the words, which is not acceptable for the Quran. Here the text comes from the Quran itself: the studio works out which ayahs were recited and when each word was said. You still check it before you post.',
      steps: [
        {
          title: 'Upload the recording',
          body: 'In Source, choose My recording and drop in an audio or video file. A quiet room and one voice give the best result. If the file opens with silence or talking, use Trim audio first.',
          video: 'passage',
        },
        {
          title: 'Match it',
          body: 'Press Match recording. You do not need to say which surah it is. The recording goes to the server to be timed and is not kept.',
        },
        {
          title: 'Read every caption against the audio',
          body: 'Captions break where you paused, and an ayah you went back over is shown again when you repeat it. Captions the studio is less sure of are marked for you to check. Play it through once: the text is Quran, so be certain it is the right ayah in the right place.',
          video: 'captions',
        },
        {
          title: 'Choose a look and export',
          body: 'Pick a preset, or keep your own footage as the background if you uploaded a video. Then export at the size you need.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'Which riwayah does it follow?', a: 'Your own recording is matched to Hafs from Asim only. One in Warsh or Qalun would be shown with the wrong text, so please do not upload those. Warsh is available with its own built-in reciters, and is still in testing.' },
        { q: 'Can I use another reciter’s recording?', a: 'Only one you have permission to use.' },
        { q: 'What happens to my recording?', a: 'It is sent to be timed and not stored. Your project stays in your browser. The privacy policy has the details.' },
      ],
    },
    'quran-video-with-translation': {
      languages: true,
      title: 'How to make a Quran video with translation in your language',
      description:
        'Make a Quran video with the translation under each ayah, in English, Urdu, French, Indonesian, Turkish, Bengali and more than 70 other languages, timed to the recitation.',
      intro:
        'A translation lets someone who does not read Arabic follow the recitation. The studio shows it under the Arabic and changes it with each caption. It starts in English, and you can change it to any of more than 80 languages, or show up to three together.',
      steps: [
        {
          title: 'Load a passage',
          body: 'In Source, choose a built-in reciter and your ayahs, or upload your own recitation and match it.',
          video: 'passage',
        },
        {
          title: 'Choose the translation',
          body: 'In Captions, find Translations and press Change. Search by language or by translator, then remove the English if you do not want it. You can show up to three, in the order you pick them, though one is easiest to read on a phone.',
          video: 'captions',
        },
        {
          title: 'Check long ayahs',
          body: 'A long ayah is split into several captions, and its translation is split with it. Word order differs between languages, so read each part, and move the cut a word earlier or later where it reads badly. The published translation itself is never reworded.',
        },
        {
          title: 'Export',
          body: 'Keep the translation smaller than the Arabic but still readable on a phone, then export for the platform you want.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'Which English translation is used?', a: 'Saheeh International to begin with. Others are in the list under English.' },
        { q: 'What about languages written right to left?', a: 'Urdu, Persian, Pashto and the others are set right to left, in a typeface made for that script.' },
        { q: 'Can I show two languages together?', a: 'Yes, for example English and Urdu, or three. They appear in the order you choose them.' },
        { q: 'Can I show the Arabic alone?', a: 'Yes. Turn off Show translations.' },
      ],
    },
  },
  ar: {
    'quran-video-for-tiktok-reels-shorts': {
      title: 'كيف تصنع فيديو قرآن لتيك توك وريلز وشورتس',
      description:
        'اصنع فيديو قرآن عموديًا في متصفحك بأربع خطوات: اختر الآيات والقارئ، وراجع المقاطع، واختر المظهر، ثم صدّر بمقاس المنصة التي تريدها.',
      intro:
        'تحتاج إلى متصفح ومقطع تريده. يضع الاستوديو التلاوة، ويُظهر كل آية مع صوت القارئ، ويعطيك فيديو عموديًا جاهزًا للنشر، بلا تثبيت ولا حساب.',
      steps: [
        {
          title: 'اختر الآيات والقارئ',
          body: 'في «المصدر» ابقَ على «قارئ مدمج». اختر السورة وأول آية وآخر آية والقارئ، ثم اضغط «تحميل الآيات والصوت»، فتأتي المقاطع مضبوطة التوقيت. والأفضل مقطع يكتمل معناه وحده، فاختم عند آية يتم بها المعنى.',
          video: 'passage',
        },
        {
          title: 'شغّله وراجع المقاطع',
          body: 'كل مقطع كتلة على الخط الزمني تحت التلاوة. شغّل الفيديو مرة وتابع الكلمات. إن تقدّم مقطع أو تأخر فاسحب حدّه، وإن طال على القراءة فقسّمه.',
          video: 'captions',
        },
        {
          title: 'اختر المظهر',
          body: 'تضبط القوالب الجاهزة الخط والألوان والبطاقة والخلفية بنقرة واحدة، ولك أن تغيّر أيًّا منها بعد ذلك. اجعل الخلفية هادئة والنص كبيرًا، فأكثر الناس يشاهدون على الهاتف.',
          video: 'style',
        },
        {
          title: 'صدّر لمنصتك',
          body: 'اضغط «تصدير» واختر YouTube Shorts أو TikTok أو Instagram Reels. يُصنع الفيديو على جهازك، فنزّله وارفعه كأي فيديو آخر. وإن كان أطول مما تقبله المنصة التي اخترتها نبّهتك القائمة قبل البدء.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'هل هو مجاني؟', a: 'نعم، للاستعمال الشخصي وغير التجاري. ولا يجوز التربّح من الفيديوهات المصنوعة به: لا إعلانات ولا رعاية ولا بيع.' },
        { q: 'أي مقاس أختار؟', a: 'المقاس الطولي 9:16 لتيك توك وريلز وشورتس، والمربع و4:5 لمنشورات إنستغرام، و16:9 لفيديو يوتيوب العادي.' },
        { q: 'هل تغطي أزرار التطبيق الآية؟', a: 'تستطيع المعاينة أن تُظهر مواضع أزرار كل تطبيق ووصفه، ويبقى النص بعيدًا عنها.' },
      ],
    },
    'caption-your-own-recitation': {
      title: 'كيف تضع الآيات مكتوبة على تلاوتك',
      description:
        'ارفع تسجيل تلاوتك لتظهر الآيات مع صوتك. يعرف الاستوديو الآيات التي تلوتها ويضع نص القرآن على الصوت في موضعه.',
      intro:
        'أدوات الكتابة التلقائية تخمّن الكلمات، وهذا لا يليق بالقرآن. هنا يأتي النص من المصحف نفسه، ويعرف الاستوديو أي الآيات تُليت ومتى نُطقت كل كلمة. وتبقى المراجعة عليك قبل النشر.',
      steps: [
        {
          title: 'ارفع التسجيل',
          body: 'في «المصدر» اختر «تسجيلي» وضع ملف صوت أو فيديو. أفضل النتائج مع مكان هادئ وصوت واحد. وإن بدأ الملف بصمت أو كلام فاستعمل «قص الصوت» أولًا.',
          video: 'passage',
        },
        {
          title: 'طابِقه',
          body: 'اضغط «طابِق التسجيل»، ولا حاجة إلى ذكر السورة. يُرسل التسجيل إلى الخادم لضبط توقيته ولا يُحتفظ به.',
        },
        {
          title: 'راجع كل مقطع على الصوت',
          body: 'تنقسم المقاطع حيث وقفت، وما أعدته من الآية يظهر مرة أخرى عند إعادته. وما كان الاستوديو أقل ثقة به يُعلَّم لتراجعه. شغّله كاملًا مرة: فالنص قرآن، فتأكد أن كل آية في موضعها.',
          video: 'captions',
        },
        {
          title: 'اختر المظهر وصدّر',
          body: 'اختر قالبًا جاهزًا، أو اجعل فيديوك خلفية إن كنت رفعت فيديو، ثم صدّر بالمقاس الذي تريده.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'أي رواية يتبع؟', a: 'يُطابَق تسجيلك مع رواية حفص عن عاصم وحدها، وتسجيل برواية ورش أو قالون سيظهر بنص غير نصه، فلا ترفعه. أما ورش فمتاحة بقرّائها المدمجين، وما زالت قيد التجربة.' },
        { q: 'هل أستعمل تسجيل قارئ آخر؟', a: 'فقط إن كان لديك إذن باستعماله.' },
        { q: 'ماذا يحدث لتسجيلي؟', a: 'يُرسل لضبط توقيته ولا يُخزَّن، ويبقى مشروعك في متصفحك. والتفاصيل في سياسة الخصوصية.' },
      ],
    },
    'quran-video-with-translation': {
      languages: true,
      title: 'كيف تصنع فيديو قرآن مع الترجمة بأي لغة',
      description:
        'اصنع فيديو قرآن تظهر فيه الترجمة تحت كل آية: بالإنجليزية والأردية والفرنسية والإندونيسية والتركية والبنغالية وأكثر من 70 لغة أخرى، مضبوطة على التلاوة.',
      intro:
        'تتيح الترجمة لمن لا يقرأ العربية أن يتابع التلاوة. يعرضها الاستوديو تحت النص العربي وتتغير مع كل مقطع. تبدأ بالإنجليزية، ولك أن تغيّرها إلى أي من أكثر من 80 لغة، أو تعرض حتى ثلاثًا معًا.',
      steps: [
        {
          title: 'حمّل مقطعًا',
          body: 'في «المصدر» اختر قارئًا مدمجًا وآياتك، أو ارفع تلاوتك وطابِقها.',
          video: 'passage',
        },
        {
          title: 'اختر الترجمة',
          body: 'في «المقاطع» ابحث عن «الترجمات» واضغط «تغيير»، ثم ابحث باللغة أو باسم المترجم، وأزِل الإنجليزية إن لم تُردها. يمكنك عرض ثلاث ترجمات بالترتيب الذي تختاره، لكن واحدة أسهل قراءة على الهاتف.',
          video: 'captions',
        },
        {
          title: 'راجع الآيات الطويلة',
          body: 'تنقسم الآية الطويلة إلى مقاطع وتنقسم ترجمتها معها. وترتيب الكلمات يختلف بين اللغات، فاقرأ كل جزء، وقدّم موضع القطع كلمة أو أخّره حيث لا يستقيم. أما الترجمة المنشورة نفسها فلا تُغيَّر.',
        },
        {
          title: 'صدّر',
          body: 'اجعل الترجمة أصغر من النص العربي مع بقائها مقروءة على الهاتف، ثم صدّر للمنصة التي تريدها.',
          video: 'export',
        },
      ],
      questions: [
        { q: 'ما الترجمة الإنجليزية المستعملة؟', a: 'ترجمة Saheeh International في البداية، وغيرها في القائمة تحت الإنجليزية.' },
        { q: 'وماذا عن اللغات التي تُكتب من اليمين؟', a: 'تُكتب الأردية والفارسية والبشتو وغيرها من اليمين إلى اليسار، بخط يناسبها.' },
        { q: 'هل أعرض لغتين معًا؟', a: 'نعم، كالإنجليزية والأردية، أو ثلاثًا، وتظهر بالترتيب الذي تختاره.' },
        { q: 'هل أعرض النص العربي وحده؟', a: 'نعم، أوقف «إظهار الترجمات».' },
      ],
    },
  },
};
