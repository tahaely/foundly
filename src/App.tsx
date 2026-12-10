import { useI18n } from './i18n'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { appPath, description, homeTitle, languages, localeUrl, socialDescription, socialLocales } from './i18n/config'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, isConfigured, useAuth } from './lib'
import { AuthPage, Browse, Home, ItemDetail, Layout, Publish, SubmitClaim } from './site'
import { ClaimPage, Dashboard, MessagesPage, ProfilePage } from './claims'

function Protected({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const { loading, user } = useAuth()
  const location = useLocation()
  if (loading) return <p className="container muted" role="status">{t("Checking your session…")}</p>
  if (!user) return <Navigate replace to="/login" state={{ from: appPath(location.pathname) }} />
  return children
}

const titles: Record<string, string> = {
  '/browse': 'Browse found items',
  '/publish': 'Report a found item',
  '/login': 'Log in',
  '/register': 'Create an account',
  '/dashboard': 'Claim management',
  '/messages': 'Messages',
  '/profile': 'Profile and notifications',
}

function PageMetadata() {
  const { language, t } = useI18n()
  const { pathname } = useLocation()
  const path = appPath(pathname)
  useEffect(() => {
    const itemPath = path.startsWith('/items/')
    const privatePath = /\/(claim|claims|dashboard|login|register|messages|profile|publish)(\/|$)/.test(path)
    const title = titles[path] ?? (
      path.endsWith('/claim') ? 'Verify your ownership'
        : itemPath ? 'Found item'
        : path.startsWith('/claims/') ? 'Ownership claim' : 'Bring it home'
    )
    document.title = path === '/' ? t(homeTitle) : t(title) + ' | Foundly'
    const url = localeUrl(language, path)
    for (const [selector, content] of [
      ['meta[name="description"]', t(description)],
      ['meta[name="robots"]', privatePath ? 'noindex, nofollow' : 'index, follow'],
      ['meta[property="og:title"]', document.title],
      ['meta[property="og:description"]', t(socialDescription)],
      ['meta[property="og:url"]', url],
      ['meta[property="og:locale"]', socialLocales[language]],
      ['meta[property="og:image:alt"]', t('Keys and a green key fob resting on a wooden bench')],
      ['meta[name="twitter:title"]', document.title],
      ['meta[name="twitter:description"]', t(socialDescription)],
      ['meta[name="twitter:image:alt"]', t('Keys and a green key fob resting on a wooden bench')],
    ]) {
      document.querySelector(selector)?.setAttribute('content', content)
    }
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', url)
    for (const alternate of [...languages, 'x-default'] as const) {
      document.querySelector(`link[hreflang="${alternate}"]`)?.setAttribute('href', localeUrl(alternate === 'x-default' ? 'en' : alternate, path))
    }
    for (const alternate of document.querySelectorAll('meta[property="og:locale:alternate"]')) alternate.remove()
    for (const alternate of languages.filter(value => value !== language)) {
      const meta = document.createElement('meta')
      meta.setAttribute('property', 'og:locale:alternate')
      meta.content = socialLocales[alternate]
      document.head.append(meta)
    }
  }, [language, path, t])
  return null
}

function pagesFor(t: ReturnType<typeof useI18n>['t']) {
  return <>
    <Route index element={<Home />} />
    <Route path="browse" element={<Browse />} />
    <Route path="items/:id" element={<ItemDetail />} />
    <Route path="items/:id/claim" element={<Protected><SubmitClaim /></Protected>} />
    <Route path="publish" element={<Protected><Publish /></Protected>} />
    <Route path="login" element={<AuthPage />} />
    <Route path="register" element={<AuthPage />} />
    <Route path="dashboard" element={<Protected><Dashboard /></Protected>} />
    <Route path="messages" element={<Protected><MessagesPage /></Protected>} />
    <Route path="profile" element={<Protected><ProfilePage /></Protected>} />
    <Route path="claims/:id" element={<Protected><ClaimPage /></Protected>} />
    <Route path="*" element={<section className="container panel stack"><h1>{t('Page not found')}</h1><Link to="/browse">{t('Browse found items')}</Link></section>} />
  </>
}

export default function App() {
  const { t } = useI18n()
  const pages = pagesFor(t)
  return (
    <AuthProvider>
      <BrowserRouter>
        <PageMetadata />
        {!isConfigured && <p role="status" className="container muted">{t('Backend setup is in progress. Listings and accounts are temporarily unavailable.')}</p>}
        <Routes>
          <Route element={<Layout />}>
            {pages}
            <Route path="ar">{pages}</Route>
            <Route path="fr">{pages}</Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
