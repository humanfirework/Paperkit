import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import zhCN from './locales/zh-CN';
import en from './locales/en';

// src/i18n/config.ts
// i18next initialization. Imported once from main.tsx before createRoot so the
// `useTranslation` hook is ready when the React tree mounts. Language detection
// prefers the persisted settings store value (via useSettings.setLanguage →
// i18n.changeLanguage) and falls back to localStorage / navigator.

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      'zh-CN': { translation: zhCN },
      // Alias so settings store value 'zh' resolves to the same bundle.
      zh: { translation: zhCN },
      en: { translation: en },
    },
    fallbackLng: 'zh-CN',
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
  });

export default i18n;
