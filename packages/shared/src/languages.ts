import { z } from 'zod';

/** Languages with text packs. Dialects without TTS fall back via `fallback`. */
export const LANGUAGES = [
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', script: 'Deva', tts: true },
  { code: 'en', name: 'English', native: 'English', script: 'Latn', tts: true },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', script: 'Guru', tts: true },
  { code: 'mr', name: 'Marathi', native: 'मराठी', script: 'Deva', tts: true },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', script: 'Gujr', tts: true },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', script: 'Beng', tts: true },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', script: 'Beng', tts: false },
  // Phase 2 pilot wave 4 (D14)
  { code: 'te', name: 'Telugu', native: 'తెలుగు', script: 'Telu', tts: true },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', script: 'Knda', tts: true },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', script: 'Mlym', tts: true },
] as const;

/** Spoken dialects served by recorded voice notes, with a text fallback. */
export const DIALECTS = [
  { code: 'bho', name: 'Bhojpuri', native: 'भोजपुरी', fallback: 'hi' },
  { code: 'bgc', name: 'Haryanvi', native: 'हरियाणवी', fallback: 'hi' },
  { code: 'bns', name: 'Bundeli', native: 'बुन्देली', fallback: 'hi' },
  { code: 'hne', name: 'Chhattisgarhi', native: 'छत्तीसगढ़ी', fallback: 'hi' },
  { code: 'kha', name: 'Khasi', native: 'Khasi', fallback: 'en' },
  { code: 'lus', name: 'Mizo', native: 'Mizo ṭawng', fallback: 'en' },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export type DialectCode = (typeof DIALECTS)[number]['code'];

export const languageCode = z.enum(
  LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]],
);
export const dialectCode = z.enum(DIALECTS.map((d) => d.code) as [DialectCode, ...DialectCode[]]);
