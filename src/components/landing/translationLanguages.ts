import type { Locale } from '@/lib/i18n';

/**
 * The languages the studio's translation list offers: code, English name,
 * Arabic name, and the language's name for itself, which is how someone
 * looking for it searches. Written out rather than read from the upstream, so
 * the guide does not empty when that is down. Taken from
 * `/api/quran/translations` on 2026-12-28.
 */
const LANGUAGES: readonly (readonly [code: string, en: string, ar: string, own: string])[] = [
  ['aa', 'Afar', 'العفرية', 'Qafar'],
  ['sq', 'Albanian', 'الألبانية', 'Shqip'],
  ['zgh', 'Amazigh', 'الأمازيغية', 'ⵜⴰⵎⴰⵣⵉⵖⵜ'],
  ['am', 'Amharic', 'الأمهرية', 'አማርኛ'],
  ['tw', 'Asante', 'الأشانتية', 'Asante Twi'],
  ['as', 'Assamese', 'الأسامية', 'অসমীয়া'],
  ['az', 'Azerbaijani', 'الأذربيجانية', 'Azərbaycan'],
  ['bm', 'Bambara', 'البامبارا', 'Bamanakan'],
  ['bn', 'Bengali', 'البنغالية', 'বাংলা'],
  ['ceb', 'Bisaya', 'البيسايا', 'Bisaya'],
  ['bs', 'Bosnian', 'البوسنية', 'Bosanski'],
  ['bg', 'Bulgarian', 'البلغارية', 'Български'],
  ['ce', 'Chechen', 'الشيشانية', 'Нохчийн'],
  ['zh', 'Chinese', 'الصينية', '中文'],
  ['hr', 'Croatian', 'الكرواتية', 'Hrvatski'],
  ['cs', 'Czech', 'التشيكية', 'Čeština'],
  ['fa-AF', 'Dari', 'الدارية', 'دری'],
  ['dv', 'Divehi', 'المالديفية', 'ދިވެހި'],
  ['nl', 'Dutch', 'الهولندية', 'Nederlands'],
  ['en', 'English', 'الإنجليزية', 'English'],
  ['fi', 'Finnish', 'الفنلندية', 'Suomi'],
  ['fr', 'French', 'الفرنسية', 'Français'],
  ['ff', 'Fula', 'الفولانية', 'Fulfulde'],
  ['ka', 'Georgian', 'الجورجية', 'Ქართული'],
  ['de', 'German', 'الألمانية', 'Deutsch'],
  ['gu', 'Gujarati', 'الغوجاراتية', 'ગુજરાતી'],
  ['ha', 'Hausa', 'الهوسا', 'Hausa'],
  ['he', 'Hebrew', 'العبرية', 'עברית'],
  ['hi', 'Hindi', 'الهندية', 'हिन्दी'],
  ['id', 'Indonesian', 'الإندونيسية', 'Bahasa Indonesia'],
  ['it', 'Italian', 'الإيطالية', 'Italiano'],
  ['ja', 'Japanese', 'اليابانية', '日本語'],
  ['kn', 'Kannada', 'الكانادا', 'ಕನ್ನಡ'],
  ['kk', 'Kazakh', 'الكازاخية', 'Қазақ тілі'],
  ['km', 'Khmer', 'الخميرية', 'ខ្មែរ'],
  ['rw', 'Kinyarwanda', 'الكينيارواندية', 'Ikinyarwanda'],
  ['rn', 'Kirundi', 'الكيروندية', 'Ikirundi'],
  ['ko', 'Korean', 'الكورية', '한국어'],
  ['ckb', 'Kurdish', 'الكردية', 'کوردی'],
  ['ky', 'Kyrgyz', 'القيرغيزية', 'Кыргызча'],
  ['ln', 'Lingala', 'اللينغالا', 'Lingála'],
  ['lt', 'Lithuanian', 'الليتوانية', 'Lietuvių'],
  ['lg', 'Luganda', 'اللوغندية', 'Luganda'],
  ['mk', 'Macedonian', 'المقدونية', 'Македонски'],
  ['mdh', 'Maguindanaon', 'الماغينداناو', 'Maguindanaon'],
  ['ms', 'Malay', 'الملايوية', 'Bahasa Melayu'],
  ['ml', 'Malayalam', 'المالايالامية', 'മലയാളം'],
  ['mrw', 'Maranao', 'الماراناو', 'Maranao'],
  ['mr', 'Marathi', 'الماراثية', 'मराठी'],
  ['mos', 'Moore', 'الموري', 'Mooré'],
  ['ne', 'Nepali', 'النيبالية', 'नेपाली'],
  ['no', 'Norwegian', 'النرويجية', 'Norsk'],
  ['om', 'Oromo', 'الأورومية', 'Afaan Oromoo'],
  ['ps', 'Pashto', 'البشتو', 'پښتو'],
  ['fa', 'Persian', 'الفارسية', 'فارسی'],
  ['pl', 'Polish', 'البولندية', 'Polski'],
  ['pt', 'Portuguese', 'البرتغالية', 'Português'],
  ['pa', 'Punjabi', 'البنجابية', 'ਪੰਜਾਬੀ'],
  ['ro', 'Romanian', 'الرومانية', 'Română'],
  ['ru', 'Russian', 'الروسية', 'Русский'],
  ['sr', 'Serbian', 'الصربية', 'Српски'],
  ['sd', 'Sindhi', 'السندية', 'سنڌي'],
  ['si', 'Sinhala', 'السنهالية', 'සිංහල'],
  ['so', 'Somali', 'الصومالية', 'Soomaali'],
  ['es', 'Spanish', 'الإسبانية', 'Español'],
  ['sw', 'Swahili', 'السواحلية', 'Kiswahili'],
  ['sv', 'Swedish', 'السويدية', 'Svenska'],
  ['fil', 'Tagalog', 'التاغالوغية', 'Tagalog'],
  ['tg', 'Tajik', 'الطاجيكية', 'Тоҷикӣ'],
  ['ta', 'Tamil', 'التاميلية', 'தமிழ்'],
  ['tt', 'Tatar', 'التترية', 'Татар'],
  ['te', 'Telugu', 'التيلوغوية', 'తెలుగు'],
  ['th', 'Thai', 'التايلاندية', 'ไทย'],
  ['tr', 'Turkish', 'التركية', 'Türkçe'],
  ['uk', 'Ukrainian', 'الأوكرانية', 'Українська'],
  ['ur', 'Urdu', 'الأوردية', 'اردو'],
  ['ug', 'Uyghur', 'الأويغورية', 'ئۇيغۇرچە'],
  ['uz', 'Uzbek', 'الأوزبكية', 'Oʻzbek'],
  ['vi', 'Vietnamese', 'الفيتنامية', 'Tiếng Việt'],
  ['yao', 'Yao', 'الياو', 'Yao'],
  ['yo', 'Yoruba', 'اليوروبا', 'Yorùbá'],
];

export interface TranslationLanguage {
  code: string;
  own: string;
  name: string;
}

/** The languages in the reader's alphabetical order. */
export function translationLanguages(locale: Locale): TranslationLanguage[] {
  return LANGUAGES
    .map(([code, en, ar, own]) => ({ code, own, name: locale === 'ar' ? ar : en }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}
