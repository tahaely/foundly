import { useI18n } from '../i18n'
import { errorLabel, stateLabel } from '../i18n/config'
import { Bell, MessageSquare, ShieldCheck, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, NavLink, useParams } from 'react-router'
import { supabase, useAuth } from '../lib'
import { ProfileControls } from '../site/profile'
import './claims.css'

type Claim = {
  id: string
  item_id: string
  claimant_id: string
  explanation: string
  details: string
  evidence: string | null
  status: string
  created_at: string
}

type Item = { id: string; finder_id: string; title: string; status: string }
type Message = { id: string; claim_id: string; sender_id: string; body: string; created_at: string }
type Notification = {
  id: string
  claim_id: string
  kind: string
  read_at: string | null
  created_at: string
}
type Profile = { id: string; display_name: string | null }
type Result<T> = { data: T | null; error: { message: string } | null }

const claimColumns = 'id,item_id,claimant_id,explanation,details,evidence,status,created_at'
const itemColumns = 'id,finder_id,title,status'
const displayDate = (value: string, language: string) => new Date(value).toLocaleString(language)

function resultData<T>({ data, error }: Result<T>) {
  if (error) throw new Error(error.message)
  return data
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

type Subscription = {
  table: 'claims' | 'messages' | 'notifications' | 'items'
  filter?: string
}

function useLiveData<T>(
  scope: string | null,
  load: (scope: string) => Promise<T>,
  getSubscriptions: (scope: string) => Subscription[],
) {
  const channelId = useId()
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ scope: string; data?: T; error?: string }>()
  const reload = () => setRevision((value) => value + 1)

  useEffect(() => {
    if (!scope) return
    let active = true
    let latestRequest = 0
    const refresh = async () => {
      const request = ++latestRequest
      try {
        const data = await load(scope)
        if (active && request === latestRequest) setState({ scope, data })
      } catch (error) {
        if (active && request === latestRequest) {
          setState((previous) => ({
            scope,
            data: previous?.scope === scope ? previous.data : undefined,
            error: errorText(error),
          }))
        }
      }
    }

    void refresh()
    const channel = supabase.channel(`foundly-claims:${channelId}:${scope}:${revision}`, {
      config: { postgres_changes_options: { wait: true } },
    })
    for (const subscription of getSubscriptions(scope)) {
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', ...subscription }, refresh)
      channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', ...subscription }, refresh)
    }
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') void refresh()
    })

    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [channelId, getSubscriptions, load, revision, scope])

  const current = state?.scope === scope ? state : undefined
  return { data: current?.data, error: current?.error, reload }
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (
    action: () => PromiseLike<{ error: { message: string } | null }>,
    onSuccess: () => void,
  ) => {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const { error } = await action()
      if (error) throw new Error(error.message)
      onSuccess()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function ClaimForm({ itemId, finderId, status }: {
  itemId: string
  finderId: string
  status: string
}) {
  const { t } = useI18n()
  const { user, loading } = useAuth()
  if (loading || user?.id === finderId || status !== 'available') {
    return null
  }
  if (!user) return <p className="muted">{t("Sign in to submit a claim.")}</p>
  return <ClaimFields key={`${user.id}:${itemId}`} itemId={itemId} />
}

function ClaimFields({ itemId }: { itemId: string }) {
  const { t } = useI18n()
  const [submitted, setSubmitted] = useState(false)
  const [validationError, setValidationError] = useState('')
  const { busy, error, run } = useAction()

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const explanation = String(fields.get('explanation')).trim()
    const details = String(fields.get('details')).trim()
    const evidence = String(fields.get('evidence')).trim()
    if (!explanation || !details) {
      setValidationError('Enter an explanation and identifying details.')
      return
    }
    setValidationError('')

    void run(() => supabase.rpc('submit_claim', {
      p_item_id: itemId,
      p_explanation: explanation,
      p_details: details,
      p_evidence: evidence,
    }), () => setSubmitted(true))
  }

  if (submitted) {
    return <p role="status">{t("Claim submitted.")}{" "}<Link to="/dashboard">{t("Track it in your dashboard.")}</Link></p>
  }

  return (
    <form className="panel stack claims-form" onSubmit={submit}>
      <h2 className="claims-lock"><ShieldCheck aria-hidden="true" />{" "}{t("Private ownership evidence")}</h2>
      <label>{t("Why do you think this item is yours?")}<textarea name="explanation" required rows={3} />
      </label>
      <label>{t("Private identifying details")}<textarea name="details" required rows={3} placeholder={t("Describe a mark, engraving, or other detail only you would know.")} />
      </label>
      <label>{t("Supporting evidence (optional)")}<textarea name="evidence" rows={2} />
      </label>
      {(validationError || error) && <p className="error" role="alert">{t(errorLabel(validationError || error))}</p>}
      <button className="button primary" disabled={busy}>{busy ? t("Submitting…") : t("Submit claim")}</button>
    </form>
  )
}

async function getProfiles(ids: string[]) {
  if (!ids.length) return new Map<string, string>()
  const result = await supabase.from('profiles').select('id,display_name').in('id', [...new Set(ids)])
  // Display names are optional and may be hidden by the profiles policy.
  const profiles = (result.data ?? []) as Profile[]
  return new Map(profiles.map((profile) => [profile.id, profile.display_name || '']))
}

async function loadDashboard(userId: string) {
  const [ownedResult, claimsResult] = await Promise.all([
    supabase.from('items').select(itemColumns).eq('finder_id', userId),
    supabase.from('claims').select(claimColumns).order('created_at', { ascending: false }),
  ])
  const ownedItems = (resultData(ownedResult) ?? []) as Item[]
  const ownedIds = new Set(ownedItems.map((item) => item.id))
  const claims = ((resultData(claimsResult) ?? []) as Claim[])
    .filter((claim) => claim.claimant_id === userId || ownedIds.has(claim.item_id))
  const otherIds = [...new Set(claims.map((claim) => claim.item_id).filter((id) => !ownedIds.has(id)))]
  const [otherItems, privateDetails, profiles] = await Promise.all([
    otherIds.length
      ? supabase.from('items').select(itemColumns).in('id', otherIds).then((result) => resultData(result) ?? [])
      : [],
    ownedItems.length
      ? supabase.from('item_private_details').select('item_id,details').in('item_id', [...ownedIds])
        .then((result) => resultData(result) ?? [])
      : [],
    getProfiles(claims.map((claim) => claim.claimant_id)),
  ])

  return {
    claims,
    ownedItems,
    items: new Map([...ownedItems, ...(otherItems as Item[])].map((item) => [item.id, item])),
    privateDetails: new Map((privateDetails as { item_id: string; details: string }[])
      .map((row) => [row.item_id, row.details])),
    profiles,
  }
}

const dashboardSubscriptions = (): Subscription[] => [{ table: 'claims' }, { table: 'items' }]

export function Dashboard() {
  const { t } = useI18n()
  const { user, loading } = useAuth()
  const { data, error, reload } = useLiveData(user?.id ?? null, loadDashboard, dashboardSubscriptions)
  if (loading) return <p role="status">{t("Loading dashboard…")}</p>
  if (!user) return <p>{t("Sign in to view your claims dashboard.")}</p>

  return (
    <section className="container stack claims-page">
      <header className="fl-page-heading">
        <h1>{t("Claim management")}</h1>
        <p>{t("Compare ownership evidence and manage returns for the items you found.")}</p>
      </header>
      {error && <LoadError error={error} reload={reload} />}
      {!data && !error && <p role="status">{t("Loading claims…")}</p>}
      {data && (
        <div className="claims-dashboard-grid">
          <section className="stack claims-dashboard-section">
            <h2>{t("Claims on items you found")}</h2>
            {data.ownedItems.length === 0 && <p className="muted">{t("You haven’t reported any found items yet.")}</p>}
            {data.ownedItems.map((item) => {
              const incoming = data.claims.filter((claim) => claim.item_id === item.id)
              return (
                <article className="panel stack" key={item.id}>
                  <h3>{item.title}</h3>
                  <p className="muted claims-status">{t(stateLabel(item.status))}</p>
                  {incoming.length === 0 && <p className="muted">{t("No claims yet.")}</p>}
                  {incoming.map((claim) => (
                    <ClaimReview key={claim.id} claim={claim} item={item} reload={reload}
                      claimant={data.profiles.get(claim.claimant_id) || t("Claimant")}
                      privateDetails={data.privateDetails.get(item.id)} />
                  ))}
                  {item.status === 'claimed' && <ReturnButton itemId={item.id} reload={reload} />}
                </article>
              )
            })}
          </section>
          <section className="stack claims-dashboard-section">
            <h2>{t("Your submitted claims")}</h2>
            {data.claims.filter((claim) => claim.claimant_id === user.id).length === 0 &&
              <p className="muted">{t("You haven’t submitted any claims yet.")}</p>}
            {data.claims.filter((claim) => claim.claimant_id === user.id).map((claim) => (
              <article className="panel stack" key={claim.id}>
                <h3><Link to={`/claims/${claim.id}`}>{data.items.get(claim.item_id)?.title ?? t("View claim")}</Link></h3>
                <p className="claims-status">{t(stateLabel(claim.status))}</p>
                {data.items.get(claim.item_id)?.status === 'returned' && <p>{t("Item returned")}</p>}
                <Link className="fl-text-link" to={`/claims/${claim.id}`}>{t("Open conversation")}</Link>
              </article>
            ))}
          </section>
        </div>
      )}
    </section>
  )
}

function ClaimReview({ claim, item, claimant, privateDetails, reload }: {
  claim: Claim
  item: Item
  claimant: string
  privateDetails?: string
  reload: () => void
}) {
  const { t } = useI18n()
  const { busy, error, run } = useAction()
  const confirmation = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const decide = (decision: 'accepted' | 'rejected') => {
    void run(() => supabase.rpc('decide_claim', {
      p_claim_id: claim.id,
      p_decision: decision,
    }), reload)
  }

  return (
    <section className="stack claims-review">
      <h4><Link to={`/claims/${claim.id}`}>{t("Claim from {name}", { name: claimant })}</Link></h4>
      <p className="claims-status">{t(stateLabel(claim.status))}</p>
      <p className="claims-text" dir="auto">{claim.explanation}</p>
      <dl className="claims-comparison">
        <div><dt>{t("Your private item details")}</dt><dd>{privateDetails || t("No private details recorded.")}</dd></div>
        <div><dt>{t("Claimant’s identifying details")}</dt><dd>{claim.details}</dd></div>
        {claim.evidence && <div><dt>{t("Supporting evidence")}</dt><dd>{claim.evidence}</dd></div>}
      </dl>
      {error && <p className="error" role="alert">{t(errorLabel(error))}</p>}
      {claim.status === 'pending' && item.status === 'available' && (
        <div className="claims-actions">
          <button type="button" className="button primary" disabled={busy} onClick={() => confirmation.current?.showModal()}>{t("Accept claim")}</button>
          <button type="button" className="button" disabled={busy} onClick={() => decide('rejected')}>{t("Reject claim")}</button>
        </div>
      )}
      <dialog className="panel claims-confirmation" ref={confirmation} aria-labelledby={heading}>
        <form method="dialog" className="stack" onSubmit={event => {
          const submitter = (event.nativeEvent as SubmitEvent).submitter
          if (submitter instanceof HTMLButtonElement && submitter.value === 'accept') decide('accepted')
        }}>
          <h3 id={heading}>{t("Accept this ownership claim?")}</h3>
          <p className="muted">{t("The claimant will be notified and other pending claims will be rejected.")}</p>
          <div className="claims-actions">
            <button className="button" value="cancel" autoFocus>{t("Cancel")}</button>
            <button className="button primary" value="accept" disabled={busy}>{t("Confirm and accept")}</button>
          </div>
        </form>
      </dialog>
    </section>
  )
}

function ReturnButton({ itemId, reload }: { itemId: string; reload: () => void }) {
  const { t } = useI18n()
  const { busy, error, run } = useAction()
  return (
    <div className="stack">
      {error && <p className="error" role="alert">{t(errorLabel(error))}</p>}
      <button type="button" className="button primary" disabled={busy}
        onClick={() => void run(() => supabase.rpc('return_item', { p_item_id: itemId }), reload)}>
        {busy ? t("Marking returned…") : t("Mark item returned")}
      </button>
    </div>
  )
}

function LoadError({ error, reload }: { error: string; reload: () => void }) {
  const { t } = useI18n()
  return (
    <div className="stack">
      <p className="error" role="alert">{t(errorLabel(error))}</p>
      <button type="button" className="button" onClick={reload}>{t("Try again")}</button>
    </div>
  )
}

async function loadClaim(scope: string) {
  const [userId, claimId] = scope.split(':')
  const claim = resultData(await supabase.from('claims').select(claimColumns)
    .eq('id', claimId).maybeSingle()) as Claim | null
  if (!claim) return null

  const item = resultData(await supabase.from('items').select(itemColumns)
    .eq('id', claim.item_id).maybeSingle()) as Item | null
  if (!item || (item.finder_id !== userId && claim.claimant_id !== userId)) return null

  const [messages, profiles] = await Promise.all([
    supabase.from('messages').select('id,claim_id,sender_id,body,created_at')
      .eq('claim_id', claim.id).order('created_at').order('id')
      .then((result) => (resultData(result) ?? []) as Message[]),
    getProfiles([item.finder_id, claim.claimant_id]),
  ])
  return { claim, item, messages, profiles }
}

function claimSubscriptions(scope: string): Subscription[] {
  const claimId = scope.split(':')[1]
  return [
    { table: 'claims', filter: `id=eq.${claimId}` },
    { table: 'messages', filter: `claim_id=eq.${claimId}` },
    { table: 'items' },
  ]
}

async function loadConversations(userId: string) {
  const claims = (resultData(await supabase.from('claims').select('id,item_id,claimant_id,status')
    .order('created_at', { ascending: false })) ?? []) as Pick<Claim, 'id' | 'item_id' | 'claimant_id' | 'status'>[]
  if (!claims.length) return []
  const items = (resultData(await supabase.from('items').select(itemColumns)
    .in('id', [...new Set(claims.map(claim => claim.item_id))])) ?? []) as Item[]
  const byId = new Map(items.map(item => [item.id, item]))
  return claims.flatMap(claim => {
    const item = byId.get(claim.item_id)
    return item && (item.finder_id === userId || claim.claimant_id === userId)
      ? [{ id: claim.id, title: item.title, status: claim.status }]
      : []
  })
}

const conversationSubscriptions = (): Subscription[] => [{ table: 'claims' }]

function ConversationList({ userId }: { userId: string }) {
  const { t } = useI18n()
  const { data, error, reload } = useLiveData(userId, loadConversations, conversationSubscriptions)
  return <nav className="panel claims-inbox" aria-label={t("Conversations")}>
    <h2>{t("Conversations")}</h2>
    {error && <LoadError error={error} reload={reload} />}
    {!data && !error && <p role="status">{t("Loading conversations…")}</p>}
    {data?.length === 0 && <p className="muted">{t("Your claim conversations will appear here.")}</p>}
    {data?.map(conversation => <NavLink key={conversation.id} to={`/claims/${conversation.id}`}>
      <MessageSquare aria-hidden="true" /><span><strong>{conversation.title}</strong><small className="claims-status muted">{t(stateLabel(conversation.status))}</small></span>
    </NavLink>)}
  </nav>
}

export function MessagesPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  if (!user) return null
  return <section className="container stack claims-page">
    <header className="fl-page-heading"><h1>{t("Messages")}</h1><p>{t("Talk privately with the finder or claimant.")}</p></header>
    <div className="claims-inbox-layout">
      <ConversationList userId={user.id} />
      <div className="panel claims-inbox-empty"><MessageSquare aria-hidden="true" /><p>{t("Select a conversation to view messages.")}</p></div>
    </div>
  </section>
}

export function ClaimPage() {
  const { t, language } = useI18n()
  const { id } = useParams<'id'>()
  const { user, loading } = useAuth()
  const validId = id && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
  const scope = user && validId ? `${user.id}:${id}` : null
  const { data, error, reload } = useLiveData(scope, loadClaim, claimSubscriptions)

  if (loading) return <p role="status">{t("Loading claim…")}</p>
  if (!user) return <p>{t("Sign in to view this claim.")}</p>

  return (
    <section className="container stack claims-page">
      <Link to="/messages">{t("All conversations")}</Link>
      {error && <LoadError error={error} reload={reload} />}
      {(!validId || data === null) && <p>{t("This claim is unavailable.")}</p>}
      {validId && data === undefined && !error && <p role="status">{t("Loading claim…")}</p>}
      {data && (
        <div className="claims-inbox-layout claims-thread">
          <ConversationList userId={user.id} />
          <div className="panel stack claims-thread-panel">
          <header className="stack">
            <h1>{data.item.title}</h1>
            <p className="claims-status">{t("Claim")}{" "}{t(stateLabel(data.claim.status))}</p>
            {data.item.status === 'returned' && <p>{t("Item returned")}</p>}
          </header>
          <p className="claims-handoff">{t("Arrange handoffs in a well-lit public place.")}</p>
          <details className="claims-thread-details">
            <summary>{t("Private claim details")}</summary>
            <dl className="claims-comparison">
              <div><dt>{t("Explanation")}</dt><dd>{data.claim.explanation}</dd></div>
              <div><dt>{t("Identifying details")}</dt><dd>{data.claim.details}</dd></div>
              {data.claim.evidence && <div><dt>{t("Supporting evidence")}</dt><dd>{data.claim.evidence}</dd></div>}
            </dl>
          </details>
          <section className="stack">
            <h2>{t("Messages")}</h2>
            {data.messages.length === 0 && <p className="muted">{t("No messages yet.")}</p>}
            <ol className="stack claims-messages" aria-label={t("Claim messages")} aria-live="polite" aria-relevant="additions">
              {data.messages.map((message) => (
                <li key={message.id} className={message.sender_id === user.id ? 'claims-own-message' : undefined}>
                  <div className="claims-message-meta">
                    <strong>{message.sender_id === user.id ? t("You") : data.profiles.get(message.sender_id) || t("Foundly member")}</strong>
                    <time className="muted" dateTime={message.created_at}>{displayDate(message.created_at, language)}</time>
                  </div>
                  <p className="claims-text" dir="auto">{message.body}</p>
                </li>
              ))}
            </ol>
            {data.claim.status !== 'rejected' && (
              <MessageForm key={scope} claimId={data.claim.id} reload={reload} />
            )}
          </section>
          </div>
        </div>
      )}
    </section>
  )
}

function MessageForm({ claimId, reload }: { claimId: string; reload: () => void }) {
  const { t } = useI18n()
  const [body, setBody] = useState('')
  const { busy, error, run } = useAction()

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const message = body.trim()
    if (!message) return
    void run(() => supabase.rpc('send_message', {
      p_claim_id: claimId,
      p_body: message,
    }), () => {
      setBody('')
      reload()
    })
  }

  return (
    <form className="stack claims-form" onSubmit={submit}>
      <label>{t("Write a message")}<textarea value={body} required rows={3} maxLength={4000} disabled={busy}
          onChange={(event) => setBody(event.target.value)} />
      </label>
      {error && <p className="error" role="alert">{t(errorLabel(error))}</p>}
      <button className="button primary" disabled={busy || !body.trim()}>{busy ? t("Sending…") : t("Send message")}</button>
    </form>
  )
}

const notificationLabels: Record<string, string> = {
  claim_submitted: 'New claim submitted',
  claim_accepted: 'Your claim was accepted',
  claim_rejected: 'Your claim was rejected',
  message_sent: 'New claim message',
  item_returned: 'Item marked returned',
}

async function loadNotifications(userId: string) {
  const result = await supabase.from('notifications').select('id,claim_id,kind,read_at,created_at')
    .eq('user_id', userId).order('created_at', { ascending: false })
  return (resultData(result) ?? []) as Notification[]
}

const notificationSubscriptions = (userId: string): Subscription[] => [
  { table: 'notifications', filter: `user_id=eq.${userId}` },
]

export function NotificationBell() {
  const { user } = useAuth()
  return user ? <Notifications key={user.id} userId={user.id} /> : null
}

function Notifications({ userId }: { userId: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const feed = useLiveData(userId, loadNotifications, notificationSubscriptions)
  const unread = feed.data?.filter(notification => !notification.read_at).length ?? 0

  return (
    <div className="claims-notifications" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        setOpen(false)
        event.currentTarget.querySelector('button')?.focus()
      }
    }}>
      <button className="button" type="button" aria-expanded={open} aria-controls={panelId}
        aria-label={unread ? t("Notifications, {count} unread", { count: unread }) : t("Notifications")}
        onClick={() => setOpen(value => !value)}>
        <Bell size={18} aria-hidden="true" />{unread > 0 && <span aria-hidden="true">{unread}</span>}
      </button>
      <div id={panelId} className="panel claims-notification-panel" hidden={!open}>
        {open && <NotificationFeed feed={feed} onFollow={() => setOpen(false)} />}
      </div>
    </div>
  )
}

export function ProfilePage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const feed = useLiveData(user?.id ?? null, loadNotifications, notificationSubscriptions)
  if (!user) return null
  return <section className="container stack claims-page">
    <header className="fl-page-heading"><h1><UserRound aria-hidden="true" />{" "}{t("Profile")}</h1><p>{t("Manage your account and keep up with your claims.")}</p></header>
    <div className="claims-dashboard-grid">
      <section className="stack claims-dashboard-section"><h2>{t("Your activity")}</h2>
        <ProfileControls key={user.id} userId={user.id} />
        <Link className="button" to="/dashboard">{t("Manage your claims")}</Link>
        <Link className="button" to="/messages">{t("Open your conversations")}</Link>
      </section>
      <section className="panel"><NotificationFeed feed={feed} /></section>
    </div>
  </section>
}

function NotificationFeed({ feed, onFollow }: {
  feed: { data?: Notification[]; error?: string; reload: () => void }
  onFollow?: () => void
}) {
  const { t, language } = useI18n()
  const { data, error, reload } = feed
  const markRead = useAction()
  const unread = data?.filter((notification) => !notification.read_at).length ?? 0

  return (
        <div className="stack">
          <h2>{t("Notifications")}</h2>
          {unread > 0 && (
            <button className="button" type="button" disabled={markRead.busy}
              onClick={() => void markRead.run(() => supabase.rpc('mark_notifications_read'), reload)}>
              {markRead.busy ? t("Marking as read…") : t("Mark all as read")}
            </button>
          )}
          {markRead.error && <p className="error" role="alert">{t(errorLabel(markRead.error))}</p>}
          {error && <LoadError error={error} reload={reload} />}
          {!data && !error && <p role="status">{t("Loading notifications…")}</p>}
          {data?.length === 0 && <p className="muted">{t("No notifications yet.")}</p>}
          {data && data.length > 0 && (
            <ul className="claims-notification-list">
              {data.map((notification) => (
                <li key={notification.id}>
                  <Link to={`/claims/${notification.claim_id}`} onClick={onFollow}>
                    {t(notificationLabels[notification.kind] ?? stateLabel(notification.kind))}
                  </Link>
                  <time className="muted" dateTime={notification.created_at}>{displayDate(notification.created_at, language)}</time>
                  {!notification.read_at && <strong>{t("Unread")}</strong>}
                </li>
              ))}
            </ul>
          )}
    </div>
  )
}
