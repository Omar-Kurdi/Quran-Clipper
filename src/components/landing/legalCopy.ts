import type { Locale } from '@/lib/i18n';

/**
 * The privacy policy and the terms of service, in both of the studio's
 * languages. Every statement about data here describes what the code does --
 * keep them true together: an upload's handling is `asr-service/app/audio.py`
 * and `regroup.py`, YouTube's is `youtubeUpload.ts` and `youtubeVault.ts`,
 * TikTok's is `tiktokVault.ts`, `tiktokRoute.ts` and `/api/tiktok`,
 * the cookies are `LOCALE_COOKIE`, `VAULT_COOKIE` and the middleware's, the
 * export count is `exportCounts.ts`.
 *
 * Text is plain; `[label](url)` becomes a link, and `{contact}` where to write.
 */

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
}

export interface LegalDocument {
  title: string;
  updated: string;
  intro: string[];
  sections: LegalSection[];
  /** Said in the Arabic text only: the English one governs where the two differ. */
  governs?: string;
}

export const UPDATED = { en: '1 January 2027', ar: '١ يناير ٢٠٢٧' };

const GOOGLE_PRIVACY = 'https://policies.google.com/privacy';
const YOUTUBE_TERMS = 'https://www.youtube.com/t/terms';
const GOOGLE_PERMISSIONS = 'https://myaccount.google.com/permissions';
const USER_DATA_POLICY = 'https://developers.google.com/terms/api-services-user-data-policy';
const TIKTOK_TERMS = 'https://www.tiktok.com/legal/page/row/terms-of-service/en';
const TIKTOK_PRIVACY = 'https://www.tiktok.com/legal/page/row/privacy-policy/en';
const LICENSE = 'https://github.com/Omar-Kurdi/Quran-Clipper/blob/main/LICENSE';

export const PRIVACY: Record<Locale, LegalDocument> = {
  en: {
    title: 'Privacy policy',
    updated: 'Last updated ' + UPDATED.en,
    intro: [
      'Quran-Clipper (“we”) is a free web studio for making Quran recitation videos. This policy explains what information the studio handles when you use it at this address, why, and what you can do about it.',
    ],
    sections: [
      {
        heading: 'In short',
        list: [
          'There is no account. We do not ask who you are.',
          'There are no ads, no analytics and no tracking cookies, and we sell nothing to anyone. We count how many videos are exported, and nothing about who exported them.',
          'Your projects are kept in your own browser, and your videos are made in your browser.',
          'A recording of your own is sent to our server only to time it, and it is not stored.',
          'If you post to YouTube, the studio can upload videos to your channel and do nothing else with your Google account.',
          'If you send a video to TikTok, the studio can put it in your TikTok drafts and do nothing else with your TikTok account.',
        ],
      },
      {
        heading: 'What you send us',
        paragraphs: [
          'Your own recordings. When you match a recording of your own, the file is sent to our server, where it is decoded and aligned with the Quran text so that the captions follow it. It touches the server’s disk only as a temporary file while it is decoded, and that file is deleted at once. The decoded audio is then held in the server’s memory, so that you can re-split captions without uploading again; the server holds about thirty minutes of audio from all visitors together and drops the oldest first, and anything held is gone when the server restarts. Your recording is never written to permanent storage, shown to anyone else or used for anything but your match.',
          'Background links. If you paste a link to a video on Pexels as a background, our server reads that Pexels page to find the video file to play.',
          'Built-in reciters. The built-in recitations are public recordings, most of them the Quran Foundation’s, one file per ayah, which our server keeps and joins into the passage you choose before passing it to your browser. Nothing of yours is in them.',
          'When an export finishes, your browser tells our server that one was made, with its surah, its length and its shape (such as 9:16). We keep that, with the time, to know how many videos the studio makes. Nothing in it identifies you or your device: no IP address, no identifier and no cookie, and the video and its file name are not sent.',
        ],
      },
      {
        heading: 'What stays on your device',
        paragraphs: [
          'Your captions, project settings and drafts are saved in your browser’s local storage, as are preferences such as the colour scheme, the volume and whether you have seen the guided tour. We do not receive them. Clearing this site’s data in your browser deletes them.',
          'The video itself is rendered by your browser, on your device. It is not uploaded to us to be made.',
        ],
      },
      {
        heading: 'What is sent automatically',
        paragraphs: [
          'Like every website, your browser sends our server your IP address and the details of each request. The studio uses your IP address only in memory, to share the matching queue fairly between visitors, and does not record it. The studio keeps no log of who visited.',
          'Cookies. The studio sets only these, and none for advertising or tracking:',
        ],
        list: [
          '`qc-lang`: the language you chose. Kept for a year.',
          '`qc_youtube`: only if you stay signed in to YouTube. Your encrypted Google sign-in, sent only to the studio’s YouTube routes. Kept for a year from its last use, or until you disconnect.',
          '`qc_tiktok`: only if you sign in to TikTok. Your encrypted TikTok sign-in, sent only to the studio’s TikTok routes. Kept as long as TikTok lets the sign-in last (about six months), or until you disconnect.',
          '`qc_tiktok_state`: for ten minutes while you sign in to TikTok, to check that the answer is to your own sign-in.',
          '`studio_token`: only on a private studio protected by its owner’s password.',
          '`stats_token`: only for the studio’s owner, to open the export counts.',
        ],
      },
      {
        heading: 'Google and YouTube',
        paragraphs: [
          'Posting to YouTube is optional. If you choose it, you sign in with Google and grant the studio a single permission: to upload videos to your YouTube channel (the `youtube.upload` scope). The studio does not ask for your email address, your contacts or anything else in your Google account, and it cannot read, change or delete your existing videos.',
          'How it is used. Only to upload the video you chose, with the title, description, tags and visibility you entered, when you press upload. The video goes from your browser straight to YouTube.',
          'How it is kept. If you are not kept signed in, the access Google gives the studio lives in your browser for up to an hour and never reaches our server. Where the studio keeps you signed in, Google gives our server a refresh token, which it encrypts (AES-256-GCM) and returns to your browser in a cookie only our server can read. Our server keeps no copy; it can use the token only when your browser sends it to make an upload you asked for.',
          'How it is shared. It is not. Your Google data is not sold, not shared with anyone, not used for advertising and not used to train any AI model. Quran-Clipper’s use and transfer of information received from Google APIs will adhere to the [Google API Services User Data Policy](' + USER_DATA_POLICY + '), including the Limited Use requirements.',
          'How to remove it. Choose Disconnect in the studio’s YouTube panel: the studio revokes its access with Google and deletes the cookie. You can also remove the studio’s access at any time in your [Google account permissions](' + GOOGLE_PERMISSIONS + ').',
          'Uploading uses YouTube API Services. By posting to YouTube you agree to the [YouTube Terms of Service](' + YOUTUBE_TERMS + '), and Google’s handling of your data is described in the [Google Privacy Policy](' + GOOGLE_PRIVACY + ').',
        ],
      },
      {
        heading: 'TikTok',
        paragraphs: [
          'Sending a video to TikTok is optional. If you choose it, you sign in with TikTok and grant the studio two permissions: `user.info.basic`, which TikTok requires for any sign-in, and `video.upload`, to put a video in your TikTok drafts. The studio does not read your profile, your followers, your videos or your messages, and it cannot publish, change or delete anything on your account.',
          'How it is used. Only to send the video you chose to your TikTok inbox as a draft, when you press the button. Nothing is posted: you finish the draft in the TikTok app, write its caption there and decide whether to post it. The video passes through our server on its way to TikTok, in pieces held in memory only as long as it takes to pass each one on; it is never stored.',
          'How it is kept. TikTok gives our server an access token and a refresh token, which it encrypts (AES-256-GCM) and returns to your browser in a cookie only our server can read. Our server keeps no copy; it can use them only when your browser sends them to make an upload you asked for.',
          'How it is shared. It is not. Your TikTok data is not sold, not shared with anyone, not used for advertising and not used to train any AI model.',
          'How to remove it. Choose Disconnect in the studio’s TikTok panel: the studio revokes its access with TikTok and deletes the cookie. You can also remove the studio’s access at any time in the TikTok app’s settings, among the apps connected to your account.',
          'Sending uses TikTok’s Login Kit and Content Posting API. By sending a video to TikTok you agree to the [TikTok Terms of Service](' + TIKTOK_TERMS + '), and TikTok’s handling of your data is described in the [TikTok Privacy Policy](' + TIKTOK_PRIVACY + ').',
        ],
      },
      {
        heading: 'Services the studio relies on',
        list: [
          'Quran.com and the Quran Foundation API, for the Quran text, translations and recitation timings. Our server asks them; your browser does not.',
          'The Quran Foundation’s public recitation audio servers (verses.quran.com and quranicaudio.com), from which our server downloads most of the built-in recordings.',
          'Google Fonts: your browser loads the studio’s typefaces from Google, which receives your IP address when it does.',
          'Pexels, if you pick a Pexels background: your browser loads that video from Pexels.',
          'Google’s Gemini API, only where a studio offers the Gemini matcher and you choose it: your recording is then sent to Google to be matched.',
          'YouTube, as above, only if you post to it.',
          'TikTok, as above, only if you send a video to it.',
        ],
      },
      {
        heading: 'Children',
        paragraphs: [
          'The studio is not directed at children under 13, and we do not knowingly collect personal information from them.',
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          'The studio is served over HTTPS. Your YouTube and TikTok sign-ins are encrypted and readable only by our server, and your recordings are never written to permanent storage. No system is perfectly secure, and we cannot promise that information sent over the internet will never be intercepted.',
        ],
      },
      {
        heading: 'Changes',
        paragraphs: [
          'If this policy changes, the new version will be posted here with a new date. A change in what the studio does with Google or TikTok user data will be stated here before it takes effect.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: ['Questions about this policy: {contact}.'],
      },
    ],
  },
  ar: {
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث ' + UPDATED.ar,
    governs: 'هذه ترجمة للنص الإنجليزي، وعند الاختلاف يُعتمد النص الإنجليزي.',
    intro: [
      'Quran-Clipper («نحن») استوديو مجاني على الويب لصنع فيديوهات التلاوة القرآنية. توضّح هذه السياسة ما يتعامل معه الاستوديو من معلومات حين تستعمله على هذا العنوان، ولماذا، وما الذي يمكنك فعله.',
    ],
    sections: [
      {
        heading: 'باختصار',
        list: [
          'لا يوجد حساب، ولا نسألك من أنت.',
          'لا إعلانات ولا تحليلات ولا ملفات تعريف ارتباط للتتبّع، ولا نبيع شيئًا لأحد. نعدّ الفيديوهات التي تُصدَّر، ولا شيء عمّن صدّرها.',
          'تُحفظ مشاريعك في متصفحك أنت، وتُصنع فيديوهاتك في متصفحك.',
          'لا يُرسل تسجيلك الخاص إلى خادمنا إلا لضبط توقيته، ولا يُخزَّن.',
          'إن نشرت على YouTube، فبإمكان الاستوديو رفع الفيديوهات إلى قناتك، ولا شيء غير ذلك في حسابك على Google.',
          'إن أرسلت فيديو إلى TikTok، فبإمكان الاستوديو وضعه في مسوّداتك على TikTok، ولا شيء غير ذلك في حسابك على TikTok.',
        ],
      },
      {
        heading: 'ما ترسله إلينا',
        paragraphs: [
          'تسجيلاتك الخاصة. حين تطابق تسجيلًا من عندك، يُرسل الملف إلى خادمنا، فيُفكّ ترميزه ويُطابَق مع نص القرآن لتتبعه المقاطع. لا يمسّ قرص الخادم إلا ملفًا مؤقتًا أثناء فكّ الترميز، ويُحذف فورًا. ثم يُبقى الصوت في ذاكرة الخادم لتتمكن من إعادة تقسيم المقاطع دون رفعه مجددًا؛ ويحتفظ الخادم بنحو ثلاثين دقيقة من صوت جميع الزوار معًا ويحذف الأقدم أولًا، ويزول كل ذلك عند إعادة تشغيل الخادم. لا يُكتب تسجيلك أبدًا في تخزين دائم، ولا يُعرض على أحد، ولا يُستعمل لغير مطابقتك.',
          'روابط الخلفيات. إن ألصقت رابط فيديو من Pexels خلفيةً، يقرأ خادمنا تلك الصفحة ليجد ملف الفيديو.',
          'القرّاء المدمجون. التلاوات المدمجة تسجيلات عامة، معظمها من Quran Foundation، ملف لكل آية، يحتفظ بها خادمنا ويضمّها في المقطع الذي تختاره ثم يمرّرها إلى متصفحك. ولا شيء منك فيها.',
          'حين يكتمل تصدير، يُعلم متصفحك خادمنا بأن فيديو قد صُنع، مع سورته ومدته وشكله (مثل 9:16). نحتفظ بذلك مع الوقت لنعرف كم فيديو يصنع الاستوديو. لا شيء فيه يدل عليك أو على جهازك: لا عنوان IP ولا مُعرِّف ولا ملف تعريف ارتباط، ولا يُرسل الفيديو ولا اسم ملفه.',
        ],
      },
      {
        heading: 'ما يبقى على جهازك',
        paragraphs: [
          'تُحفظ مقاطعك وإعدادات مشروعك ومسوّداتك في التخزين المحلي لمتصفحك، وكذلك تفضيلات مثل نظام الألوان ومستوى الصوت وما إذا رأيت الجولة الإرشادية. لا نتلقّى شيئًا منها، ومسح بيانات هذا الموقع من متصفحك يحذفها.',
          'الفيديو نفسه يصنعه متصفحك على جهازك، ولا يُرفع إلينا لصنعه.',
        ],
      },
      {
        heading: 'ما يُرسل تلقائيًا',
        paragraphs: [
          'كما في كل موقع، يرسل متصفحك إلى خادمنا عنوان IP وتفاصيل كل طلب. يستعمل الاستوديو عنوان IP في الذاكرة فقط، لتقسيم دور المطابقة بعدل بين الزوار، ولا يسجّله. ولا يحتفظ الاستوديو بسجل لمن زاره.',
          'ملفات تعريف الارتباط. لا يضع الاستوديو إلا هذه، وليس منها شيء للإعلانات أو التتبّع:',
        ],
        list: [
          '`qc-lang`: اللغة التي اخترتها. تبقى سنة.',
          '`qc_youtube`: فقط إن بقيت متصلًا بـ YouTube. تسجيل دخولك إلى Google مشفّرًا، ولا يُرسل إلا إلى مسارات YouTube في الاستوديو. يبقى سنة من آخر استعمال، أو حتى تقطع الاتصال.',
          '`qc_tiktok`: فقط إن سجّلت الدخول بـ TikTok. تسجيل دخولك إلى TikTok مشفّرًا، ولا يُرسل إلا إلى مسارات TikTok في الاستوديو. يبقى ما دام TikTok يُبقي تسجيل الدخول صالحًا (نحو ستة أشهر)، أو حتى تقطع الاتصال.',
          '`qc_tiktok_state`: عشر دقائق أثناء تسجيل دخولك بـ TikTok، للتحقق من أن الردّ يخص تسجيل دخولك أنت.',
          '`studio_token`: فقط في استوديو خاص يحميه صاحبه بكلمة سر.',
          '`stats_token`: لصاحب الاستوديو فقط، لفتح أعداد التصدير.',
        ],
      },
      {
        heading: 'Google وYouTube',
        paragraphs: [
          'النشر على YouTube اختياري. إن اخترته، تسجّل الدخول بـ Google وتمنح الاستوديو إذنًا واحدًا: رفع الفيديوهات إلى قناتك على YouTube (نطاق `youtube.upload`). لا يطلب الاستوديو بريدك الإلكتروني ولا جهات اتصالك ولا أي شيء آخر في حسابك، ولا يستطيع قراءة فيديوهاتك الموجودة أو تغييرها أو حذفها.',
          'كيف يُستعمل. لرفع الفيديو الذي اخترته فقط، بالعنوان والوصف والوسوم ومستوى الظهور التي أدخلتها، حين تضغط زر الرفع. ويذهب الفيديو من متصفحك إلى YouTube مباشرة.',
          'كيف يُحفظ. إن لم تبقَ متصلًا، يبقى الإذن الذي تمنحه Google للاستوديو في متصفحك مدة أقصاها ساعة ولا يصل إلى خادمنا. وحيث يُبقيك الاستوديو متصلًا، تعطي Google خادمنا رمز تحديث، فيشفّره (AES-256-GCM) ويعيده إلى متصفحك في ملف تعريف ارتباط لا يقرؤه إلا خادمنا. لا يحتفظ خادمنا بنسخة منه، ولا يستطيع استعماله إلا حين يرسله متصفحك لرفع طلبته أنت.',
          'كيف يُشارك. لا يُشارك. لا تُباع بياناتك على Google ولا تُعطى لأحد ولا تُستعمل للإعلانات ولا لتدريب أي نموذج ذكاء اصطناعي. يلتزم Quran-Clipper في استعمال المعلومات المتلقّاة من واجهات Google ونقلها بـ [سياسة بيانات المستخدم لخدمات واجهات Google](' + USER_DATA_POLICY + ')، بما فيها متطلبات الاستعمال المحدود.',
          'كيف تزيله. اختر «قطع الاتصال» في لوحة YouTube في الاستوديو: يُلغي الاستوديو إذنه لدى Google ويحذف ملف تعريف الارتباط. ويمكنك أيضًا إزالة إذن الاستوديو متى شئت من [أذونات حسابك على Google](' + GOOGLE_PERMISSIONS + ').',
          'الرفع يستعمل خدمات واجهة YouTube البرمجية. بالنشر على YouTube توافق على [شروط خدمة YouTube](' + YOUTUBE_TERMS + ')، وتعامل Google مع بياناتك موضّح في [سياسة خصوصية Google](' + GOOGLE_PRIVACY + ').',
        ],
      },
      {
        heading: 'TikTok',
        paragraphs: [
          'إرسال فيديو إلى TikTok اختياري. إن اخترته، تسجّل الدخول بـ TikTok وتمنح الاستوديو إذنين: `user.info.basic` الذي يشترطه TikTok لأي تسجيل دخول، و`video.upload` لوضع فيديو في مسوّداتك على TikTok. لا يقرأ الاستوديو ملفك الشخصي ولا متابعيك ولا فيديوهاتك ولا رسائلك، ولا يستطيع نشر أي شيء في حسابك أو تغييره أو حذفه.',
          'كيف يُستعمل. لإرسال الفيديو الذي اخترته فقط إلى صندوق الوارد في TikTok كمسوّدة، حين تضغط الزر. لا يُنشر شيء: تكمل المسوّدة في تطبيق TikTok، وتكتب وصفها هناك، وتقرّر هل تنشرها. يمرّ الفيديو عبر خادمنا في طريقه إلى TikTok، على أجزاء تبقى في الذاكرة فقط ريثما يُمرَّر كل جزء، ولا يُحفظ أبدًا.',
          'كيف يُحفظ. يعطي TikTok خادمنا رمز وصول ورمز تحديث، فيشفّرهما (AES-256-GCM) ويعيدهما إلى متصفحك في ملف تعريف ارتباط لا يقرؤه إلا خادمنا. لا يحتفظ خادمنا بنسخة منهما، ولا يستطيع استعمالهما إلا حين يرسلهما متصفحك لرفع طلبته أنت.',
          'كيف يُشارك. لا يُشارك. لا تُباع بياناتك على TikTok ولا تُعطى لأحد ولا تُستعمل للإعلانات ولا لتدريب أي نموذج ذكاء اصطناعي.',
          'كيف تزيله. اختر «قطع الاتصال» في لوحة TikTok في الاستوديو: يُلغي الاستوديو إذنه لدى TikTok ويحذف ملف تعريف الارتباط. ويمكنك أيضًا إزالة إذن الاستوديو متى شئت من إعدادات تطبيق TikTok، بين التطبيقات المتصلة بحسابك.',
          'الإرسال يستعمل Login Kit وواجهة Content Posting API من TikTok. بإرسال فيديو إلى TikTok توافق على [شروط خدمة TikTok](' + TIKTOK_TERMS + ')، وتعامل TikTok مع بياناتك موضّح في [سياسة خصوصية TikTok](' + TIKTOK_PRIVACY + ').',
        ],
      },
      {
        heading: 'خدمات يعتمد عليها الاستوديو',
        list: [
          'Quran.com وواجهة Quran Foundation، لنص القرآن والترجمات وتوقيتات التلاوة. يسألها خادمنا، لا متصفحك.',
          'خوادم صوت التلاوة العامة لـ Quran Foundation (verses.quran.com وquranicaudio.com)، التي ينزّل منها خادمنا معظم التسجيلات المدمجة.',
          'Google Fonts: يحمّل متصفحك خطوط الاستوديو من Google، فتتلقّى Google عنوان IP الخاص بك حينها.',
          'Pexels، إن اخترت خلفية من Pexels: يحمّل متصفحك ذلك الفيديو من Pexels.',
          'واجهة Gemini من Google، فقط حيث يقدّم استوديو مطابِق Gemini وتختاره: يُرسل تسجيلك حينها إلى Google لمطابقته.',
          'YouTube، كما سبق، فقط إن نشرت عليه.',
          'TikTok، كما سبق، فقط إن أرسلت إليه فيديو.',
        ],
      },
      {
        heading: 'الأطفال',
        paragraphs: ['الاستوديو غير موجّه للأطفال دون الثالثة عشرة، ولا نجمع عن علم معلومات شخصية منهم.'],
      },
      {
        heading: 'الأمان',
        paragraphs: [
          'يُقدَّم الاستوديو عبر HTTPS. تسجيل دخولك إلى YouTube وTikTok مشفّر ولا يقرؤه إلا خادمنا، وتسجيلاتك لا تُكتب أبدًا في تخزين دائم. ولا يوجد نظام آمن تمامًا، ولا نستطيع أن نعد بألّا يُعترض ما يُرسل عبر الإنترنت.',
        ],
      },
      {
        heading: 'التغييرات',
        paragraphs: [
          'إن تغيّرت هذه السياسة، تُنشر النسخة الجديدة هنا بتاريخ جديد. وأي تغيير فيما يفعله الاستوديو ببيانات مستخدمي Google أو TikTok يُذكر هنا قبل أن يسري.',
        ],
      },
      {
        heading: 'التواصل',
        paragraphs: ['للأسئلة عن هذه السياسة: {contact}.'],
      },
    ],
  },
};

export const TERMS: Record<Locale, LegalDocument> = {
  en: {
    title: 'Terms of service',
    updated: 'Last updated ' + UPDATED.en,
    intro: [
      'These terms apply when you use Quran-Clipper (“the studio”) at this address. By using it you agree to them. If you do not agree, please do not use the studio.',
    ],
    sections: [
      {
        heading: 'The studio',
        paragraphs: [
          'Quran-Clipper is a free tool for making Quran recitation videos: it times captions to a recitation, adds translations and renders a video in your browser. It is offered as it is, without an account, and it may change, be limited or stop at any time.',
        ],
      },
      {
        heading: 'Your content',
        paragraphs: [
          'You keep every right you have in recordings, images and videos you bring to the studio. You let us process them only as far as needed to do what you asked — for example, to time a recording you upload — as described in the [privacy policy](/privacy).',
          'You are responsible for having the right to use what you bring, and for what you publish with the videos you make.',
        ],
      },
      {
        heading: 'Recitations, texts and translations',
        paragraphs: [
          'The built-in recitations belong to their reciters and publishers. Most are the Quran Foundation’s public recordings; the credits page names the others. All are played from this server. The Quran text, the translations and the recitation timings come from Quran.com and the Quran Foundation, and each translation belongs to its translator. They are made available here for making recitation videos; when you publish a video, it is up to you to respect the terms of the recordings and translations it uses.',
        ],
      },
      {
        heading: 'Use it with care',
        paragraphs: ['Please do not use the studio:'],
        list: [
          'to break the law or infringe anyone’s rights;',
          'to present altered or misattributed Quran text, recitations or translations as genuine;',
          'to mock, insult or misuse the Quran or its recitation;',
          'to overload, scrape, probe or attack the studio or its server, or to get around its limits.',
        ],
      },
      {
        heading: 'Check before you publish',
        paragraphs: [
          'Caption timings are made automatically and can be wrong. Read through your captions, the Quran text and the translation before you publish a video; you are responsible for what you post.',
        ],
      },
      {
        heading: 'YouTube',
        paragraphs: [
          'Posting to YouTube uses YouTube API Services. By using it you agree to be bound by the [YouTube Terms of Service](' + YOUTUBE_TERMS + '), and Google’s handling of your information is described in the [Google Privacy Policy](' + GOOGLE_PRIVACY + '). You can withdraw the studio’s access at any time, as the privacy policy explains.',
        ],
      },
      {
        heading: 'TikTok',
        paragraphs: [
          'Sending a video to TikTok uses TikTok’s Login Kit and Content Posting API, and puts the video in your TikTok drafts; posting it is up to you, in the TikTok app. By using it you agree to be bound by the [TikTok Terms of Service](' + TIKTOK_TERMS + '), and TikTok’s handling of your information is described in the [TikTok Privacy Policy](' + TIKTOK_PRIVACY + '). You can withdraw the studio’s access at any time, as the privacy policy explains.',
        ],
      },
      {
        heading: 'The software',
        paragraphs: [
          'The studio’s source code is published under the [Quran Clipper Personal & Non-Commercial License](' + LICENSE + '). These terms cover using the studio at this address; the licence covers the code.',
        ],
      },
      {
        heading: 'No warranty',
        paragraphs: [
          'The studio is provided “as is” and “as available”, without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and uninterrupted availability. To the fullest extent the law allows, we are not liable for any indirect, incidental or consequential loss, or for any loss of data, content or opportunity, arising from your use of the studio.',
        ],
      },
      {
        heading: 'Changes',
        paragraphs: [
          'We may update these terms. The current version is always here, with its date, and using the studio after a change means you accept the new terms.',
        ],
      },
      {
        heading: 'Contact',
        paragraphs: ['Questions about these terms: {contact}.'],
      },
    ],
  },
  ar: {
    title: 'شروط الخدمة',
    updated: 'آخر تحديث ' + UPDATED.ar,
    governs: 'هذه ترجمة للنص الإنجليزي، وعند الاختلاف يُعتمد النص الإنجليزي.',
    intro: [
      'تسري هذه الشروط حين تستعمل Quran-Clipper («الاستوديو») على هذا العنوان، وباستعماله توافق عليها. إن لم توافق، فلا تستعمل الاستوديو من فضلك.',
    ],
    sections: [
      {
        heading: 'الاستوديو',
        paragraphs: [
          'Quran-Clipper أداة مجانية لصنع فيديوهات التلاوة القرآنية: يضبط توقيت المقاطع على التلاوة، ويضيف الترجمات، ويصنع الفيديو في متصفحك. يُقدَّم كما هو، دون حساب، وقد يتغيّر أو يُقيَّد أو يتوقف في أي وقت.',
        ],
      },
      {
        heading: 'محتواك',
        paragraphs: [
          'تحتفظ بكل حق لك في التسجيلات والصور والفيديوهات التي تأتي بها إلى الاستوديو. وتأذن لنا بمعالجتها بالقدر اللازم لفعل ما طلبته فقط — كضبط توقيت تسجيل ترفعه — كما في [سياسة الخصوصية](/ar/privacy).',
          'أنت مسؤول عن امتلاك حق استعمال ما تأتي به، وعما تنشره بالفيديوهات التي تصنعها.',
        ],
      },
      {
        heading: 'التلاوات والنصوص والترجمات',
        paragraphs: [
          'التلاوات المدمجة ملك لقرّائها وناشريها. معظمها تسجيلات Quran Foundation العامة، وصفحة «الشكر والمصادر» تذكر غيرها، وتُشغّل كلها من هذا الخادم. ونص القرآن والترجمات وتوقيتات التلاوة من Quran.com وQuran Foundation، وكل ترجمة ملك لمترجمها. وهي متاحة هنا لصنع فيديوهات التلاوة؛ وحين تنشر فيديو، فعليك احترام شروط التسجيلات والترجمات التي يستعملها.',
        ],
      },
      {
        heading: 'استعمله بعناية',
        paragraphs: ['من فضلك لا تستعمل الاستوديو:'],
        list: [
          'لمخالفة القانون أو التعدّي على حقوق أحد؛',
          'لعرض نص قرآني أو تلاوة أو ترجمة محرّفة أو منسوبة إلى غير أصحابها على أنها صحيحة؛',
          'للسخرية من القرآن أو تلاوته أو الإساءة إليه أو استعماله في غير موضعه؛',
          'لإثقال الاستوديو أو خادمه أو كشطه أو فحصه أو مهاجمته، أو للالتفاف على حدوده.',
        ],
      },
      {
        heading: 'راجع قبل أن تنشر',
        paragraphs: [
          'توقيتات المقاطع تُصنع آليًا وقد تخطئ. راجع مقاطعك ونص القرآن والترجمة قبل نشر أي فيديو؛ فأنت مسؤول عما تنشره.',
        ],
      },
      {
        heading: 'YouTube',
        paragraphs: [
          'النشر على YouTube يستعمل خدمات واجهة YouTube البرمجية، وباستعماله توافق على الالتزام بـ [شروط خدمة YouTube](' + YOUTUBE_TERMS + ')، وتعامل Google مع معلوماتك موضّح في [سياسة خصوصية Google](' + GOOGLE_PRIVACY + '). ويمكنك سحب إذن الاستوديو في أي وقت كما توضّح سياسة الخصوصية.',
        ],
      },
      {
        heading: 'TikTok',
        paragraphs: [
          'إرسال فيديو إلى TikTok يستعمل Login Kit وواجهة Content Posting API من TikTok، ويضع الفيديو في مسوّداتك على TikTok؛ ونشره قرارك أنت في تطبيق TikTok. وباستعماله توافق على الالتزام بـ [شروط خدمة TikTok](' + TIKTOK_TERMS + ')، وتعامل TikTok مع معلوماتك موضّح في [سياسة خصوصية TikTok](' + TIKTOK_PRIVACY + '). ويمكنك سحب إذن الاستوديو في أي وقت كما توضّح سياسة الخصوصية.',
        ],
      },
      {
        heading: 'البرنامج',
        paragraphs: [
          'الشيفرة المصدرية للاستوديو منشورة بموجب [رخصة Quran Clipper للاستعمال الشخصي وغير التجاري](' + LICENSE + '). تغطّي هذه الشروط استعمال الاستوديو على هذا العنوان، والرخصة تغطّي الشيفرة.',
        ],
      },
      {
        heading: 'لا ضمان',
        paragraphs: [
          'يُقدَّم الاستوديو «كما هو» و«حسب توفّره»، دون ضمانات من أي نوع، صريحة أو ضمنية، بما فيها الملاءمة لغرض معيّن والدقة واستمرار التوفّر. وإلى أقصى حد يسمح به القانون، لسنا مسؤولين عن أي خسارة غير مباشرة أو عرضية أو تبعية، أو عن فقدان بيانات أو محتوى أو فرص، ينشأ عن استعمالك للاستوديو.',
        ],
      },
      {
        heading: 'التغييرات',
        paragraphs: [
          'قد نحدّث هذه الشروط. النسخة الحالية موجودة هنا دائمًا بتاريخها، واستعمالك للاستوديو بعد أي تغيير يعني قبولك للشروط الجديدة.',
        ],
      },
      {
        heading: 'التواصل',
        paragraphs: ['للأسئلة عن هذه الشروط: {contact}.'],
      },
    ],
  },
};

const QUL = 'https://qul.tarteel.ai/resources';

/**
 * Who made what the studio is built on, with the credit line and the licence
 * page each source asks for. Keep it to what this studio serves: the QUL
 * fonts and data `scripts/qul-import.mjs` installs, the models the sidecar
 * loads, and the services the privacy policy lists. The QUL credit lines are
 * the ones its licence pages give (`?tab=licence`), word for word.
 */
export const CREDITS: Record<Locale, LegalDocument> = {
  en: {
    title: 'Credits',
    updated: 'Last updated 1 January 2027',
    intro: [
      'Quran-Clipper is built on the work of others, freely given. This page names them and the terms their work comes under. Each belongs to its makers, not to this studio.',
    ],
    sections: [
      {
        heading: 'Quran text, translations and recitations',
        list: [
          'The Quran text, the translations, the word-by-word glosses and the recitation timings come from [Quran.com](https://quran.com) and the [Quran Foundation API](https://api-docs.quran.foundation). Each translation belongs to its translator and publisher.',
          'Most built-in recitations are the Quran Foundation’s recordings ([QuranicAudio](https://quranicaudio.com) and verses.quran.com). Each belongs to its reciter and publisher.',
          'Alaa Aqel’s recitation is published by Rawafed Media, which holds its rights. Obaida Muafaq’s is shared for anyone to post and may not be sold. Abdullah Almusa’s and Mukhtar Al Hajj’s are their own published recordings.',
          'The Warsh recitations come from [mp3quran.net](https://mp3quran.net/eng/privacy), which lets visitors and developers copy its material. Each belongs to its reciter.',
          'The Warsh text is the King Fahd Glorious Quran Printing Complex’s own, version 3.0, unchanged, from its [developer platform](https://qurancomplex.gov.sa/quran-developer-platform).',
        ],
      },
      {
        heading: 'Mushaf fonts',
        paragraphs: [
          'From Tarteel’s [Quranic Universal Library](https://qul.tarteel.ai) (QUL). Each links to its licence. The Warsh font is not from QUL.',
        ],
        list: [
          `QPC V2 Font by King Fahd Glorious Quran Printing Complex. [Licence](${QUL}/font/qpc-v2-font?tab=licence)`,
          `Digital Khatt V2 Font by Amine Anane and DigitalKhatt contributors, under the SIL Open Font License. [Licence](${QUL}/font/digital-khatt-v2-font?tab=licence)`,
          `Digital Khatt Indopak font by Amine Anane and DigitalKhatt contributors, under the SIL Open Font License. [Licence](${QUL}/font/digital-khatt-indopak-font?tab=licence)`,
          `Indopak Nastaleeq font by Ayman Siddiqui and R. Siddiqua, made for [QuranWBW.com](https://quranwbw.com) and Quran.com as Sadaqa-e-Jaria. [Licence](${QUL}/font/indopak-nastaleeq-font?tab=licence)`,
          'KFGQPC Warsh font, version 3.0, by King Fahd Glorious Quran Printing Complex, unchanged, from its [developer platform](https://qurancomplex.gov.sa/quran-developer-platform).',
          `Surah name fonts v4, Quranic Universal Library. [Licence](${QUL}/font/surah-name-fonts-v4?tab=licence)`,
        ],
      },
      {
        heading: 'Word data',
        list: [
          `Word root, Word lemma and Word stem by Kais Dukes, [Quranic Arabic Corpus](https://corpus.quran.com), with corrections by Mustafa Jibaly and QUL. [Licence](${QUL}/morphology/quran-word-roots?tab=licence)`,
          `Mutashabihat ul Quran, Quranic Universal Library, from [Quran_Mutashabihat_Data](https://github.com/Waqar144/Quran_Mutashabihat_Data). [Licence](${QUL}/mutashabihat/mutashabihat-ul-quran?tab=licence)`,
        ],
      },
      {
        heading: 'Speech models',
        paragraphs: [
          'The models that find a passage in a recording and time its words are Muno459’s [fastconformer-quran](https://huggingface.co/Muno459/fastconformer-quran) and [zipformer_p-quran](https://huggingface.co/Muno459/zipformer_p-quran), under the Quran-Lab No-Profit License. fastconformer-quran is fine-tuned from NVIDIA’s stt_ar_fastconformer_hybrid_large_pcd_v1.0 (CC BY 4.0) and trained in part on Tarteel’s EveryAyah; the zipformers are built on [k2-fsa/icefall](https://github.com/k2-fsa/icefall).',
        ],
      },
      {
        heading: 'Everything else',
        list: [
          'Background videos from [Pexels](https://www.pexels.com), each credited where it is chosen.',
          'Amiri, IBM Plex, Inter, Cormorant Garamond and Noto Naskh Arabic from [Google Fonts](https://fonts.google.com), under the SIL Open Font License.',
          `The studio’s own code: [its licence](${LICENSE}).`,
        ],
      },
      {
        heading: 'Something missing or wrong?',
        paragraphs: ['If your work is used here and is not credited as you would like: {contact}.'],
      },
    ],
  },
  ar: {
    title: 'الشكر والمصادر',
    updated: 'آخر تحديث ١ يناير ٢٠٢٧',
    governs: 'هذه ترجمة للنص الإنجليزي، وعند الاختلاف يُعتمد النص الإنجليزي.',
    intro: [
      'بُني Quran-Clipper على أعمال قدّمها أصحابها بسخاء. تذكرهم هذه الصفحة وتذكر الشروط التي تأتي بها أعمالهم، وكل عمل ملك لأصحابه لا لهذا الاستوديو.',
    ],
    sections: [
      {
        heading: 'نص القرآن والترجمات والتلاوات',
        list: [
          'نص القرآن والترجمات ومعاني الكلمات وتوقيتات التلاوة من [Quran.com](https://quran.com) و[واجهة Quran Foundation البرمجية](https://api-docs.quran.foundation). وكل ترجمة ملك لمترجمها وناشرها.',
          'معظم التلاوات المدمجة تسجيلات Quran Foundation ‏([QuranicAudio](https://quranicaudio.com) وverses.quran.com)، وكل تلاوة ملك لقارئها وناشرها.',
          'تلاوة علاء عقل من نشر روافد ميديا (Rawafed Media) وحقوقها لها. وتلاوة عبيدة موفق متاحة للجميع لمشاركتها ولا يجوز بيعها. وتلاوتا عبد الله الموسى ومختار الحاج من تسجيلاتهما المنشورة.',
          'تلاوات ورش من [mp3quran.net](https://mp3quran.net/eng/privacy) الذي يسمح للزوار والمطوّرين بنسخ مواده، وكل تلاوة ملك لقارئها.',
          'نص رواية ورش هو نص مجمع الملك فهد لطباعة المصحف الشريف، الإصدار 3.0، كما نشره دون تغيير، من [منصة المطوّرين](https://qurancomplex.gov.sa/quran-developer-platform).',
        ],
      },
      {
        heading: 'خطوط المصحف',
        paragraphs: [
          'من [المكتبة القرآنية الشاملة](https://qul.tarteel.ai) ‏(QUL) التي تنشرها Tarteel، ولكل خط رابط إلى ترخيصه. أما خط ورش فليس منها.',
        ],
        list: [
          `QPC V2 Font by King Fahd Glorious Quran Printing Complex — خط مجمع الملك فهد لطباعة المصحف الشريف. [الترخيص](${QUL}/font/qpc-v2-font?tab=licence)`,
          `Digital Khatt V2 Font by Amine Anane and DigitalKhatt contributors — برخصة SIL Open Font License. [الترخيص](${QUL}/font/digital-khatt-v2-font?tab=licence)`,
          `Digital Khatt Indopak font by Amine Anane and DigitalKhatt contributors — برخصة SIL Open Font License. [الترخيص](${QUL}/font/digital-khatt-indopak-font?tab=licence)`,
          `Indopak Nastaleeq font by Ayman Siddiqui and R. Siddiqua — صُنع لموقعي [QuranWBW.com](https://quranwbw.com) وQuran.com صدقةً جارية. [الترخيص](${QUL}/font/indopak-nastaleeq-font?tab=licence)`,
          'KFGQPC Warsh — خط رواية ورش من مجمع الملك فهد لطباعة المصحف الشريف، الإصدار 3.0، دون تغيير، من [منصة المطوّرين](https://qurancomplex.gov.sa/quran-developer-platform).',
          `Surah name fonts v4 — المكتبة القرآنية الشاملة. [الترخيص](${QUL}/font/surah-name-fonts-v4?tab=licence)`,
        ],
      },
      {
        heading: 'بيانات الكلمات',
        list: [
          `الجذور والأصول (اللِّمّات) والسيقان لكايس دوكس، [Quranic Arabic Corpus](https://corpus.quran.com)، بتصحيحات مصطفى جبالي وQUL. [الترخيص](${QUL}/morphology/quran-word-roots?tab=licence)`,
          `المتشابهات (Mutashabihat ul Quran) من المكتبة القرآنية الشاملة، عن [Quran_Mutashabihat_Data](https://github.com/Waqar144/Quran_Mutashabihat_Data). [الترخيص](${QUL}/mutashabihat/mutashabihat-ul-quran?tab=licence)`,
        ],
      },
      {
        heading: 'نماذج الكلام',
        paragraphs: [
          'النموذجان اللذان يجدان المقطع في التسجيل ويوقّتان كلماته هما [fastconformer-quran](https://huggingface.co/Muno459/fastconformer-quran) و[zipformer_p-quran](https://huggingface.co/Muno459/zipformer_p-quran) من Muno459، برخصة Quran-Lab No-Profit License. والأول مضبوط على نموذج NVIDIA ‏stt_ar_fastconformer_hybrid_large_pcd_v1.0 ‏(CC BY 4.0) ومدرَّب جزئيًا على بيانات EveryAyah من Tarteel، والثاني مبني على [k2-fsa/icefall](https://github.com/k2-fsa/icefall).',
        ],
      },
      {
        heading: 'وغير ذلك',
        list: [
          'مقاطع الخلفية من [Pexels](https://www.pexels.com)، ويُذكر صاحب كل مقطع حين يُختار.',
          'خطوط Amiri وIBM Plex وInter وCormorant Garamond وNoto Naskh Arabic من [Google Fonts](https://fonts.google.com)، برخصة SIL Open Font License.',
          `شيفرة الاستوديو نفسه: [ترخيصها](${LICENSE}).`,
        ],
      },
      {
        heading: 'هل نسينا أحدًا؟',
        paragraphs: ['إن كان عملك مستعملًا هنا ولم يُذكر كما تحب: {contact}.'],
      },
    ],
  },
};
