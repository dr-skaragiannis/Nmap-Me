// Language switching. Lesson content has a full Greek edition per chapter
// (src/course/el/); UI strings inside components use t('English', 'Ελληνικά').
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'el';
const KEY = 'nmaplab:lang';

function readLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'en' || v === 'el') return v;
  } catch { /* storage unavailable */ }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('el') ? 'el' : 'en';
}

interface LangCtx { lang: Lang; setLang: (l: Lang) => void }
const Ctx = createContext<LangCtx>({ lang: 'en', setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* session only */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);

/** Pick the string for the current language: t('Message', 'Μήνυμα'). */
export function useT(): (en: string, el: string) => string {
  const { lang } = useContext(Ctx);
  return useCallback((en: string, el: string) => (lang === 'el' ? el : en), [lang]);
}

/** Locale for number/date formatting. */
export const useLocale = () => (useContext(Ctx).lang === 'el' ? 'el-GR' : 'en-US');
