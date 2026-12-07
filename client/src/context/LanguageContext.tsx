import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_LABELS,
  MESSAGES,
  directionFor,
  type Languages,
} from '../i18n/messages';

const STORAGE_KEY = 'clinic.language';

interface LanguageContextValue {
  language: Languages;
  dir: 'rtl' | 'ltr';
  t: (key: string, fallback?: string) => string;
  setLanguage: (language: Languages) => void;
  availableLanguages: Array<{ code: Languages; label: string }>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLanguage(): Languages {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY) as Languages | null;
    if (stored && stored in MESSAGES) return stored;
  } catch {
    /* ignore */
  }
  return DEFAULT_LANGUAGE;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Languages>(readStoredLanguage);
  const dir = directionFor(language);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = MESSAGES[language]['app.name'] ?? '';
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = MESSAGES[language]['app.description'] ?? '';
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      /* ignore */
    }
  }, [language, dir]);

  const t = useCallback(
    (key: string, fallback?: string) => {
      const catalog = MESSAGES[language];
      return catalog[key] ?? fallback ?? key;
    },
    [language],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      dir,
      t,
      setLanguage: setLanguageState,
      availableLanguages: (Object.keys(LANGUAGE_LABELS) as Languages[]).map((code) => ({
        code,
        label: LANGUAGE_LABELS[code],
      })),
    }),
    [language, dir, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within a LanguageProvider');
  return context;
}
