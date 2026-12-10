import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Globe2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { useI18n } from './index'
import { languages } from './config'
import type { Language } from './config'

const names: Record<Language, string> = { en: 'English', fr: 'Français', ar: 'العربية' }

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const panel = useId()
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const current = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    current.current?.focus()
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function selectLanguage(next: Language) {
    setLanguage(next)
    const params = new URLSearchParams(location.search)
    const prefix = location.pathname.split('/')[1]
    if (prefix === 'ar' || prefix === 'fr' || params.has('lang')) {
      if (next === prefix) params.delete('lang')
      else params.set('lang', next)
      navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, {
        replace: true, state: location.state, preventScrollReset: true,
      })
    }
    close()
  }

  return <div className="fl-language-menu" ref={container}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        close()
      } else if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const options = Array.from(container.current?.querySelectorAll<HTMLButtonElement>('.fl-language-options button') ?? [])
        if (!options.length) return
        event.preventDefault()
        const index = options.indexOf(document.activeElement as HTMLButtonElement)
        const direction = event.key === 'ArrowDown' ? 1 : -1
        options[(index + direction + options.length) % options.length]?.focus()
      }
    }}>
    <button type="button" className="fl-language-toggle" ref={trigger}
      aria-label={t('Language: {name}', { name: names[language] })}
      aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}>
      <Globe2 aria-hidden="true" />
      <bdi className="fl-language-name" lang={language}>{names[language]}</bdi>
      <span className="fl-language-short" aria-hidden="true">{language.toUpperCase()}</span>
      <ChevronDown className="fl-language-chevron" aria-hidden="true" />
    </button>
    <div id={panel} className="fl-language-options" hidden={!open}
      role="group" aria-label={t('Language')}>
      {languages.map(value => <button key={value} type="button"
        ref={value === language ? current : undefined} aria-pressed={value === language}
        onClick={() => selectLanguage(value)}>
        <bdi lang={value}>{names[value]}</bdi>
        {value === language && <Check aria-hidden="true" />}
      </button>)}
    </div>
  </div>
}
