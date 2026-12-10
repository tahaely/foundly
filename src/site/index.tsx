import { useI18n } from '../i18n'
import { LanguageSwitcher } from '../i18n/LanguageSwitcher'
import { errorLabel, stateLabel } from '../i18n/config'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, ArrowRight, Backpack, CreditCard, Headphones, Home as HomeIcon, KeyRound, MapPin, MessageSquare, Package, Plus, Search, ShieldCheck, Shirt, UserRound, Watch } from 'lucide-react'
import { supabase, useAuth } from '../lib'
import { ClaimForm, NotificationBell } from '../claims'
import { errorMessage, formatDate, photoUrl, readCategories, searchListings, withPhotos, type Category, type Item, type Listing } from './data'
import './site.css'

export { AuthPage } from './auth'
export { Publish } from './publish'

type IconName = 'box' | 'search' | 'pin' | 'arrow' | 'plus'
const icons = { box: Package, search: Search, pin: MapPin, arrow: ArrowRight, plus: Plus }

function Icon({ name }: { name: IconName }) {
  const Glyph = icons[name]
  return <Glyph className={name === 'arrow' ? 'fl-directional' : undefined} aria-hidden="true" strokeWidth={1.7} />
}

export function Layout({ children }: { children?: ReactNode }) {
  const { t } = useI18n()
  const { user } = useAuth()
  return (
    <div className="fl-site">
      <a href="#foundly-main" className="fl-skip">{t("Skip to content")}</a>
      <header className="fl-header">
        <div className="fl-wrap fl-header-inner">
          <Link to="/" className="fl-brand"><img src="/favicon.svg" width="32" height="32" alt="" />Foundly</Link>
          <nav className="fl-desktop-nav" aria-label={t("Main navigation")}>
            <NavLink to="/browse">{t("Explore")}</NavLink>
            {user ? <><NavLink to="/dashboard">{t("Claims")}</NavLink><NavLink to="/messages">{t("Messages")}</NavLink><NavLink to="/profile">{t("Profile")}</NavLink></> : <NavLink to="/login">{t("Sign in")}</NavLink>}
            <Link to="/publish" className="fl-button fl-primary"><Icon name="plus" />{" "}{t("Report found item")}</Link>
          </nav>
          <div className="fl-header-actions">
            <LanguageSwitcher />
            {user ? <NotificationBell /> : <div className="fl-mobile-header"><Link to="/login" className="fl-text-link">{t('Sign in')}</Link></div>}
          </div>
        </div>
      </header>
      <nav className="fl-mobile-nav" aria-label={t("Mobile navigation")}>
        <NavLink to="/" end><HomeIcon aria-hidden="true" />{t("Home")}</NavLink>
        <NavLink to="/browse"><Search aria-hidden="true" />{t("Explore")}</NavLink>
        <NavLink to="/publish"><Plus aria-hidden="true" />{t("Report")}</NavLink>
        <NavLink to="/messages"><MessageSquare aria-hidden="true" />{t("Messages")}</NavLink>
        <NavLink to="/profile"><UserRound aria-hidden="true" />{t("Profile")}</NavLink>
      </nav>
      <main id="foundly-main" className="fl-main">{children ?? <Outlet />}</main>
      <footer className="fl-footer"><div className="fl-wrap"><Link to="/" className="fl-brand"><img src="/favicon.svg" width="32" height="32" alt="" />Foundly</Link><p>{t("A community lost and found.")}</p><Link to="/browse">{t("Browse items")}{" "}<Icon name="arrow" /></Link></div></footer>
    </div>
  )
}

function useCategories() {
  const [categories, setCategories] = useState<Category[]>([])
  useEffect(() => {
    let active = true
    readCategories().then(data => { if (active) setCategories(data) }).catch(() => {})
    return () => { active = false }
  }, [])
  return categories
}

function useListings(query: string, category: string, location: string, status: string, since?: string) {
  const [state, setState] = useState<{ items: Listing[]; error: string; loading: boolean }>({ items: [], error: '', loading: true })
  useEffect(() => {
    let active = true
    setState({ items: [], error: '', loading: true })
    searchListings({ query, category, location, status, since }).then(items => {
      if (active) setState({ items, error: '', loading: false })
    }).catch(error => {
      if (active) setState({ items: [], error: errorMessage(error, 'Could not load listings.'), loading: false })
    })
    return () => { active = false }
  }, [query, category, location, status, since])
  return state
}

function Status({ item }: { item: Item }) {
  const { t } = useI18n()
  return <div className="fl-statuses"><span className={`fl-status ${item.status}`}>{t(stateLabel(item.status))}</span>{item.is_demo && <span className="fl-demo">{t("Demo listing")}</span>}</div>
}

const categoryIcons = { electronics: Headphones, accessories: Watch, bags: Backpack, cards: CreditCard, keys: KeyRound, clothing: Shirt }

function CategoryIcon({ category }: { category: string }) {
  const Glyph = categoryIcons[category as keyof typeof categoryIcons]
  return Glyph ? <Glyph aria-hidden="true" strokeWidth={1.25} /> : <Icon name="box" />
}

const demoPhotos: Record<string, string> = {
  '20000000-0000-4000-8000-000000000001': '/demo/earbuds.webp',
  '20000000-0000-4000-8000-000000000002': '/demo/keys.webp',
  '20000000-0000-4000-8000-000000000003': '/demo/tote.webp',
  '20000000-0000-4000-8000-000000000004': '/demo/scarf.webp',
  '20000000-0000-4000-8000-000000000005': '/demo/backpack.webp',
  '20000000-0000-4000-8000-000000000006': '/demo/bottle.webp',
  '20000000-0000-4000-8000-000000000007': '/demo/glasses.webp',
  '20000000-0000-4000-8000-000000000008': '/demo/headphones.webp',
}

function listingPhoto(item: Listing, index = 0) {
  const stored = item.photos[index]
  return stored ? photoUrl(stored.path) : item.is_demo ? demoPhotos[item.id] : undefined
}

function ItemCards({ items, categories }: { items: Listing[]; categories: Category[] }) {
  const { t, language } = useI18n()
  return <div className="fl-grid">{items.map(item => {
    const photo = listingPhoto(item)
    return <Link className="fl-card" key={item.id} to={`/items/${item.id}`}>
      <div className="fl-card-image">
        {photo ? <img src={photo} alt="" loading="lazy" /> : <CategoryIcon category={item.category_id} />}
        <Status item={item} />
      </div>
      <div className="fl-card-body">
        <span className="fl-kicker">{t(categories.find(category => category.id === item.category_id)?.name ?? "Found item")}</span>
        <h3><bdi>{item.title}</bdi></h3>
        <p><Icon name="pin" /> <bdi>{item.location}</bdi></p>
        <time dateTime={item.found_on}>{formatDate(item.found_on, language)}</time>
        {item.tags?.length > 0 && <div className="fl-tags">{item.tags.slice(0, 3).map((tag, index) => <span key={`${tag}-${index}`}>{tag}</span>)}</div>}
      </div>
    </Link>
  })}</div>
}

export function Home() {
  const { t } = useI18n()
  const navigate = useNavigate()
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = String(new FormData(event.currentTarget).get('q') ?? '').trim()
    const location = String(new FormData(event.currentTarget).get('location') ?? '').trim()
    const filters = new URLSearchParams()
    if (query) filters.set('q', query)
    if (location) filters.set('location', location)
    navigate(filters.size ? `/browse?${filters}` : '/browse')
  }
  const { items, loading, error } = useListings('', '', '', '')
  const categories = useCategories()
  return <>
    <section className="fl-hero-band">
      <div className="fl-wrap fl-hero">
        <div className="fl-hero-copy">
          <span className="fl-trust"><ShieldCheck aria-hidden="true" />{" "}{t("Private ownership verification")}</span>
          <h1>{t("Lost something?")}<br />{t("Let’s bring it home.")}</h1>
          <p>{t("A community helping lost belongings find their way back to their rightful owners.")}</p>
          <form onSubmit={search} className="fl-hero-search" role="search">
            <label className="fl-search-field"><Icon name="search" /><input type="search" name="q" aria-label={t("Search found items")} placeholder={t("What are you looking for?")} /></label>
            <label className="fl-search-field fl-hero-location"><Icon name="pin" /><input name="location" aria-label={t("Location filter")} placeholder={t("All neighborhoods")} /></label>
            <button className="fl-button fl-primary" type="submit">{t("Search")}</button>
          </form>
          <p className="fl-hero-action">{t("Found something nearby?")}{" "}<Link to="/publish" className="fl-text-link">{t("Report a found item")}{" "}<Icon name="arrow" /></Link></p>
        </div>
        <img className="fl-hero-photo" src="/social-preview.jpg" alt={t("Keys and a green key fob resting on a wooden bench")} width="1200" height="630" fetchPriority="high" />
      </div>
    </section>
    {categories.length > 0 && <section className="fl-wrap fl-section fl-category-section">
      <div className="fl-section-head"><h2>{t("Browse by category")}</h2><Link to="/browse" className="fl-text-link">{t("View all items")}</Link></div>
      <div className="fl-category-grid">{categories.map(category => <Link key={category.id} to={`/browse?${new URLSearchParams({ category: category.id })}`}><span><CategoryIcon category={category.id} /></span>{t(category.name)}</Link>)}</div>
    </section>}
    <section className="fl-wrap fl-section">
      <div className="fl-section-head"><div><p className="fl-kicker">{t("Community listings")}</p><h2>{t("Recently found")}</h2></div><Link to="/browse" className="fl-text-link">{t("Browse all")}{" "}<Icon name="arrow" /></Link></div>
      {loading ? <p role="status">{t("Loading listings…")}</p> : error ? <p role="alert" className="fl-error">{t(errorLabel(error, "Could not load listings."))}</p> : items.length ? <ItemCards items={[...items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3)} categories={categories} /> : <div className="fl-empty"><p>{t("No items have been posted yet.")}</p><Link to="/publish" className="fl-text-link">{t("Post a found item")}{" "}<Icon name="arrow" /></Link></div>}
    </section>
    <section className="fl-wrap fl-section">
      <h2>{t("How Foundly works")}</h2>
      <div className="fl-steps">
        <div className="fl-panel"><Search aria-hidden="true" /><h3>{t("Find or report an item")}</h3><p>{t("Search by keyword or neighborhood, or post a found item.")}</p></div>
        <div className="fl-panel"><ShieldCheck aria-hidden="true" /><h3>{t("Verify ownership privately")}</h3><p>{t("Share identifying details with the finder through a private claim.")}</p></div>
        <div className="fl-panel"><MessageSquare aria-hidden="true" /><h3>{t("Arrange the return")}</h3><p>{t("Coordinate the handoff in your private conversation.")}</p></div>
      </div>
    </section>
  </>
}

export function Browse() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const location = params.get('location') ?? ''
  const status = params.get('status') ?? ''
  const hasFilters = [...params.keys()].some(key => key !== 'lang')
  const days = params.get('days')
  const since = days === '7' || days === '30'
    ? new Date(Date.now() - (Number(days) - 1) * 86_400_000).toISOString().slice(0, 10)
    : undefined
  const categories = useCategories()
  const { items, loading, error } = useListings(query, category, location, status, since)

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = new URLSearchParams()
    const retainedLanguage = params.get('lang')
    if (retainedLanguage) next.set('lang', retainedLanguage)
    new FormData(event.currentTarget).forEach((value, key) => {
      if (typeof value === 'string' && value.trim()) next.set(key, value.trim())
    })
    setParams(next)
  }

  return <section className="fl-wrap fl-page">
    <div className="fl-page-heading"><p className="fl-kicker">{t("Community listings")}</p><h1>{t("Explore found items")}</h1><p>{t("Search by name or narrow the results by category and location.")}</p></div>
    <div className="fl-explore-layout"><form key={params.toString()} onSubmit={applyFilters} className="fl-filter fl-panel" aria-label={t("Listing filters")}>
      <h2>{t("Filters")}</h2>
      <label>{t("Search")}<input type="search" name="q" defaultValue={query} placeholder={t("What did you lose?")} /></label>
      <label>{t("Category")}<select name="category" defaultValue={category}><option value="">{t("All categories")}</option>{category && !categories.some(entry => entry.id === category) && <option value={category}>{category}</option>}{categories.map(entry => <option value={entry.id} key={entry.id}>{t(entry.name)}</option>)}</select></label>
      <label>{t("Location")}<input name="location" defaultValue={location} placeholder={t("Area or landmark")} /></label>
      <label>{t("Date found")}<select name="days" defaultValue={since ? days ?? '' : ''}><option value="">{t("All time")}</option><option value="7">{t("Last 7 days")}</option><option value="30">{t("Last 30 days")}</option></select></label>
      <label>{t("Status")}<select name="status" defaultValue={status}><option value="">{t("All statuses")}</option><option value="available">{t("Available")}</option><option value="claimed">{t("Claimed")}</option><option value="returned">{t("Returned")}</option></select></label>
      <button className="fl-button fl-primary" type="submit"><Icon name="search" />{" "}{t("Search")}</button>
    </form>
    <div className="fl-explore-results"><div className="fl-results"><p aria-live="polite">{loading ? t("Searching…") : error ? '' : t(items.length === 1 ? "{count} item" : "{count} items", { count: items.length })}</p>{hasFilters && <Link className="fl-text-link" to="/browse">{t("Clear filters")}</Link>}</div>
    {error ? <p className="fl-error" role="alert">{t(errorLabel(error, "Could not load listings."))}</p> : items.length ? <ItemCards items={items} categories={categories} /> : !loading && <div className="fl-empty"><Icon name="search" /><h2>{t("No items found")}</h2><p>{t("Try another search or clear your filters.")}</p>{hasFilters && <Link className="fl-button fl-primary" to="/browse">{t("Clear filters")}</Link>}</div>}
    </div></div>
  </section>
}

export function SubmitClaim() {
  const { id } = useParams()
  return <ItemDetailContent key={id} id={id} claimMode />
}

export function ItemDetail() {
  const { id } = useParams()
  return <ItemDetailContent key={id} id={id} />
}

function ItemDetailContent({ id, claimMode = false }: { id?: string; claimMode?: boolean }) {
  const { t, language } = useI18n()
  const { user } = useAuth()
  const [item, setItem] = useState<Listing | null>(null)
  const [photo, setPhoto] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const categories = useCategories()
  const location = useLocation()
  useEffect(() => {
    let active = true
    async function load() {
      if (!id) return
      const { data, error: readError } = await supabase.from('items').select('*').eq('id', id).maybeSingle()
      if (readError) throw readError
      if (!data) return
      const [record] = await withPhotos([data as Item])
      if (active) setItem(record)
    }
    load().catch(failure => { if (active) setError(errorMessage(failure, 'Could not load the item.')) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])
  useEffect(() => {
    if (!item) return
    document.title = (claimMode ? t("Verify your ownership") : item.title) + ' | Foundly'
    for (const selector of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
      document.querySelector(selector)?.setAttribute('content', document.title)
    }
  }, [item, claimMode, t])
  useEffect(() => {
    if (!id) return
    const channel = supabase.channel(`public-item-${id}`, { config: { postgres_changes_options: { wait: true } } })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'items', filter: `id=eq.${id}` }, ({ new: next }) => {
        setItem(current => current ? { ...current, status: (next as Item).status } : current)
      }).subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [id])
  const photoSrc = item ? listingPhoto(item, photo) : undefined
  return <section className="fl-wrap fl-page">
    <Link className="fl-text-link fl-back" to={claimMode ? `/items/${id}` : "/browse"}><ArrowLeft className="fl-directional" aria-hidden="true" />{t(claimMode ? "Back to item" : "Browse items")}</Link>
    {loading ? <p role="status">{t("Loading item…")}</p> : error ? <p role="alert" className="fl-error">{t(errorLabel(error, "Could not load listings."))}</p> : !item ? <div className="fl-empty"><h1>{t("Item not found")}</h1><p>{t("This listing may have been removed.")}</p></div> : claimMode ? <>
      <div className="fl-page-heading"><h1>{t("Verify your ownership")}</h1><p>{t("Private claims are visible only to the finder and claimant.")}</p></div>
      <div className="fl-claim-layout">
        <div>{item.is_demo || user?.id === item.finder_id || item.status !== 'available'
          ? <p className="fl-panel muted">{t("This item is unavailable for claims.")}</p>
          : <ClaimForm itemId={item.id} finderId={item.finder_id} status={item.status} />}</div>
        <aside className="fl-panel stack">
          {photoSrc && <img className="fl-claim-thumbnail" src={photoSrc} alt="" />}
          <h2><bdi>{item.title}</bdi></h2><p className="muted"><bdi>{item.location}</bdi></p><Status item={item} />
        </aside>
      </div>
    </> : <>
      {location.state?.published && <p className="fl-success" role="status">{t("Your item has been published.")} <Link className="fl-text-link" to="/dashboard">{t("View dashboard")}</Link></p>}
      <div className="fl-detail">
        <div>
          <div className="fl-detail-photo">{photoSrc ? <img src={photoSrc} alt={`$<bdi>{item.title}</bdi>, photo ${photo + 1}`} /> : <CategoryIcon category={item.category_id} />}</div>
          {item.photos.length > 1 && <div className="fl-thumbs" aria-label={t("Listing photos")}>{item.photos.map((entry, index) => <button key={entry.id} type="button" aria-label={t('Show photo {number}', { number: index + 1 })} aria-pressed={index === photo} onClick={() => setPhoto(index)}><img src={photoUrl(entry.path)} alt="" /></button>)}</div>}
        </div>
        <div className="fl-detail-info">
          <Status item={item} />
          <p className="fl-kicker">{t(categories.find(category => category.id === item.category_id)?.name ?? "Found item")}</p>
          <h1><bdi>{item.title}</bdi></h1>
          <dl className="fl-facts"><div><dt>{t("Found near")}</dt><dd><bdi>{item.location}</bdi></dd></div><div><dt>{t("Date found")}</dt><dd><time dateTime={item.found_on}>{formatDate(item.found_on, language)}</time></dd></div></dl>
          <h2>{t("About this item")}</h2><p className="fl-description" dir="auto">{item.description}</p>
          {item.tags?.length > 0 && <div className="fl-tags">{item.tags.map((tag, index) => <span key={`${tag}-${index}`}>{tag}</span>)}</div>}
          {item.is_demo ? <p className="muted">{t("This example is for browsing only.")}</p> : item.status === 'available' && user?.id !== item.finder_id && (
            <div className="fl-panel stack fl-claim-prompt">
              <h2>{t("Think this belongs to you?")}</h2><p className="muted">{t("Verify details privately with the person who found it.")}</p>
              <Link className="fl-button fl-primary" to={`/items/${item.id}/claim`}>{t("Verify ownership")}{" "}<Icon name="arrow" /></Link>
            </div>
          )}
        </div>
      </div>
    </>}
  </section>
}
