import { LANGUAGES } from '@sonara/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resources, type Messages } from './resources';

export type Language = (typeof LANGUAGES)[number];
const KEY = 'sonara:lang';

const isLanguage = (v: unknown): v is Language =>
  typeof v === 'string' && (LANGUAGES as readonly string[]).includes(v);

/** Last chosen language on this device, else the browser's, else English. */
function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLanguage(saved)) return saved;
  } catch {
    /* storage blocked */
  }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  for (const tag of nav) {
    const base = tag?.slice(0, 2).toLowerCase();
    if (isLanguage(base)) return base;
  }
  return 'en';
}

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(
    Object.entries(resources).map(([lng, messages]) => [lng, { translation: messages }]),
  ),
  lng: initialLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  interpolation: { escapeValue: false }, // React escapes
  returnNull: false,
  initAsync: false,
});
if (typeof document !== 'undefined') document.documentElement.lang = i18n.language;

/** Switches the UI language (account preference or a local choice) and updates <html lang>. */
export function setLanguage(lng: string): void {
  if (!isLanguage(lng) || i18n.language === lng) return;
  void i18n.changeLanguage(lng);
  document.documentElement.lang = lng;
  try {
    localStorage.setItem(KEY, lng);
  } catch {
    /* ignore */
  }
}

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Messages };
  }
}

export { i18n };
