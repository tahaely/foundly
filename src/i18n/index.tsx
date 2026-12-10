import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { isLanguage, translate } from './config'
import type { Language } from './config'

function storedLanguage(): Language {
  const explicit = new URLSearchParams(location.search).get('lang')
  if (isLanguage(explicit)) return explicit
  const prefix = location.pathname.split('/')[1]
  if (prefix === 'ar' || prefix === 'fr') return prefix
  try {
    const saved = localStorage.getItem('foundly.language')
    if (isLanguage(saved)) return saved
  } catch { /* Continue with browser preferences. */ }
  const preferred = navigator.languages.map(value => value.split('-')[0]).find(isLanguage)
  return preferred ?? 'en'
}

type Translator = (text: string, params?: Record<string, string | number>) => string
interface Locale {
  language: Language
  setLanguage: (language: Language) => void
  t: Translator
}

const LocaleContext = createContext<Locale>({ language: 'en', setLanguage: () => {}, t: translate.bind(null, 'en') })

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setCurrentLanguage] = useState(storedLanguage)
  const value = useMemo<Locale>(() => ({
    language,
    t: translate.bind(null, language),
    setLanguage(next) {
      try { localStorage.setItem('foundly.language', next) } catch { /* Storage is optional. */ }
      const url = new URL(location.href)
      if (/^\/(ar|fr)(?=\/|$)/.test(url.pathname)) {
        url.searchParams.set('lang', next)
        history.replaceState(history.state, '', url)
      }
      setCurrentLanguage(next)
    },
  }), [language])
  useEffect(() => {
    try { localStorage.setItem('foundly.language', language) } catch { /* Storage is optional. */ }
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
  }, [language])
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useI18n() {
  return useContext(LocaleContext)
}
