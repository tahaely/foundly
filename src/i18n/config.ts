import messages from './messages.json'

export const languages = ['en', 'fr', 'ar'] as const
export type Language = typeof languages[number]
const translations: Record<string, readonly string[]> = messages

export function isLanguage(value: string | null): value is Language {
  return value === 'en' || value === 'fr' || value === 'ar'
}

export function translate(language: Language, text: string, params: Record<string, string | number> = {}) {
  const localized = language === 'en' ? text : translations[text]?.[language === 'fr' ? 0 : 1] ?? text
  return localized.replace(/\{(\w+)\}/g, (token, key: string) => String(params[key] ?? token))
}

export const origin = 'https://foundly-tau.vercel.app'
export const homeTitle = 'Foundly — Bring it home'
export const description = 'Foundly helps you find lost belongings, verify ownership in private, and bring them home.'
export const socialDescription = 'Browse found belongings and verify ownership privately with the person who found them.'

export function localeUrl(language: Language, path = '/') {
  return origin + (language === 'en' ? '' : '/' + language) + path
}

export const socialLocales: Record<Language, string> = { en: 'en_US', fr: 'fr_FR', ar: 'ar_MR' }

export function appPath(path: string) {
  return path.replace(/^\/(ar|fr)(?=\/|$)/, '') || '/'
}


const states: Record<string, string> = {
  available: 'Available', claimed: 'Claimed', returned: 'Returned', pending: 'Pending',
  accepted: 'Accepted', rejected: 'Rejected', closed: 'Closed',
}

export function stateLabel(status: string) {
  return states[status] ?? status.replace(/_/g, ' ')
}

export function errorLabel(message: string, fallback = 'Something went wrong. Please try again.') {
  return Object.hasOwn(translations, message) ? message : fallback
}
