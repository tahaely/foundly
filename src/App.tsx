import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, isConfigured, useAuth } from './lib'
import { AuthPage, Browse, Home, ItemDetail, Layout, Publish, SubmitClaim } from './site'
import { ClaimPage, Dashboard, MessagesPage, ProfilePage } from './claims'

function Protected({ children }: { children: ReactNode }) {
  const { loading, user } = useAuth()
  const location = useLocation()
  if (loading) return <p className="container muted" role="status">Checking your session…</p>
  if (!user) return <Navigate replace to="/login" state={{ from: location.pathname }} />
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

function PageTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const title = titles[pathname] ?? (
      pathname.startsWith('/items/') ? 'Found item' : pathname.startsWith('/claims/') ? 'Ownership claim' : 'Bring it home'
    )
    document.title = pathname === '/' ? 'Foundly — Bring it home' : title + ' | Foundly'
  }, [pathname])
  return null
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <PageTitle />
        {!isConfigured && <p role="status" className="container muted">Backend setup is in progress. Listings and accounts are temporarily unavailable.</p>}
        <Routes>
          <Route element={<Layout />}>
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
            <Route path="*" element={<section className="container panel stack"><h1>Page not found</h1><Link to="/browse">Browse found items</Link></section>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
