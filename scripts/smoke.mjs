import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
assert(url && key, 'Load the project URL and publishable key')
const client = () => createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
})
const anon = client()
const [finder, owner, stranger] = [client(), client(), client()]
const nonce = process.env.FOUNDLY_TEST_RUN ?? Date.now().toString(36)
assert(/^[a-z0-9]{6,24}$/.test(nonce), 'Use a short alphanumeric test run ID')
console.log('Test run:', nonce)
const password = crypto.randomUUID()
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9/8AAAAASUVORK5CYII=', 'base64')

function ok({ data, error }) {
  assert.equal(error, null, error?.message)
  return data
}

async function account(api, role) {
  if (process.env.FOUNDLY_GUEST_MODE === '1') {
    const guest = ok(await api.auth.signInAnonymously({
      options: { data: { display_name: `Foundly guest ${role}`, foundly_smoke_run: nonce } },
    }))
    assert(guest.session && guest.user?.is_anonymous, 'Guest sign-in must create an anonymous session')
    return guest.user.id
  }
  const email = process.env[`FOUNDLY_${role.toUpperCase()}_EMAIL`] ?? `foundly-${role}-${nonce}@example.com`
  const supplied = process.env[`FOUNDLY_${role.toUpperCase()}_PASSWORD`]
  const credentials = { email, password: supplied ?? password }
  if (!supplied) {
    const registered = ok(await api.auth.signUp({ ...credentials, options: { data: { display_name: `Foundly ${role}` } } }))
    assert(registered.session, 'Email confirmation is enabled. Set credentials for three existing confirmed test accounts.')
  }
  return ok(await api.auth.signInWithPassword(credentials)).user.id
}

const itemTitle = `Smoke test keyring ${nonce}`
const finderId = await account(finder, 'finder')
const ownerId = await account(owner, 'owner')
await account(stranger, 'stranger')
if (process.env.FOUNDLY_CHECK_AI_FALLBACK === '1') {
  const endpoint = new URL('/functions/v1/listing-assistant', url)
  const headers = { apikey: key, 'Content-Type': 'application/json' }
  const payload = JSON.stringify({ image: `data:image/png;base64,${image.toString('base64')}` })
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: payload })).status, 401)
  const session = ok(await finder.auth.getSession()).session
  assert(session)
  const response = await fetch(endpoint, {
    method: 'POST', headers: { ...headers, Authorization: `Bearer ${session.access_token}` }, body: payload,
  })
  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /unavailable/i)
  console.log('PASS Edge Function authentication and missing-provider fallback')
}

const path = `${finderId}/${nonce}.png`
const photos = finder.storage.from('item-photos')
assert((await stranger.storage.from('item-photos').upload(path, image, { contentType: 'image/png' })).error)
ok(await photos.upload(path, image, { contentType: 'image/png' }))
const uploaded = await fetch(photos.getPublicUrl(path).data.publicUrl)
assert(uploaded.ok)

const itemResult = ok(await finder.rpc('publish_item', {
  p_title: itemTitle,
  p_description: 'A set of keys found on a bench.',
  p_category_id: 'keys',
  p_tags: ['keyring'],
  p_location: 'Market plaza',
  p_found_on: new Date().toISOString().slice(0, 10),
  p_images: [path],
  p_details: 'Tiny red paper tag under the ring',
}))
const item = itemResult?.id ?? itemResult?.[0]?.id ?? itemResult
const results = ok(await anon.rpc('search_items', {
  p_query: nonce,
  p_category: 'keys',
  p_location: 'Market',
  p_status: 'available',
}))
assert(results.some(row => row.id === item))
assert(results.every(row => !Object.hasOwn(row, 'details')))
const authMode = process.env.FOUNDLY_GUEST_MODE === '1' ? 'guest sign-in' : 'registration and login'
console.log(`PASS ${authMode}, upload authorization, public storage, publishing, and full-text search`)

const claimPayload = {
  p_item_id: item,
  p_explanation: 'I lost my keyring on my way through the market.',
  p_details: 'There is a tiny red paper tag under the ring.',
  p_evidence: 'I can identify the unusually shaped spare key.',
}
assert((await finder.rpc('submit_claim', claimPayload)).error)
const claimResult = ok(await owner.rpc('submit_claim', claimPayload))
const claim = claimResult?.id ?? claimResult?.[0]?.id ?? claimResult
const rivalResult = ok(await stranger.rpc('submit_claim', { ...claimPayload, p_details: 'My ring has a blue tag.' }))
const rival = rivalResult?.id ?? rivalResult?.[0]?.id ?? rivalResult
assert.equal(ok(await finder.from('claims').select('id').eq('item_id', item)).length, 2)
assert.equal(ok(await owner.from('claims').select('id').eq('item_id', item)).length, 1)
assert.equal(ok(await finder.from('item_private_details').select('item_id').eq('item_id', item)).length, 1)
assert((await stranger.rpc('send_message', { p_claim_id: claim, p_body: 'Intrusion attempt' })).error)
assert((await owner.rpc('decide_claim', { p_claim_id: claim, p_decision: 'accepted' })).error)
console.log('PASS self-claim rejection, claim comparison, and transition authorization')

const body = `Can you describe the spare key? ${nonce}`
let deliver
let notify
let strangerSawMessage = false
const delivered = new Promise(resolve => { deliver = resolve })
const notified = new Promise(resolve => { notify = resolve })
for (const api of [owner, stranger]) {
  const session = ok(await api.auth.getSession()).session
  assert(session)
  await api.realtime.setAuth(session.access_token)
}

const waitForPostgres = { config: { postgres_changes_options: { wait: true, timeout: 15_000 } } }
const messageFilter = { event: 'INSERT', schema: 'public', table: 'messages', filter: `claim_id=eq.${claim}` }
const authorizedChannel = owner.channel(`smoke-${nonce}`, waitForPostgres)
  .on('postgres_changes', messageFilter, event => deliver(event.new))
  .on('postgres_changes', {
    event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${ownerId}`,
  }, event => notify(event.new))
const unrelatedChannel = stranger.channel(`smoke-unrelated-${nonce}`, waitForPostgres)
  .on('postgres_changes', messageFilter, () => { strangerSawMessage = true })

function bounded(promise, description) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(description)), 25_000)
    promise.then(value => { clearTimeout(timer); resolve(value) }, error => { clearTimeout(timer); reject(error) })
  })
}

function subscribe(channel) {
  return bounded(new Promise((resolve, reject) => channel.subscribe((status, error) => {
    if (status === 'SUBSCRIBED') resolve()
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(error ?? new Error(status))
  })), 'Realtime subscription timed out')
}

try {
  await Promise.all([subscribe(authorizedChannel), subscribe(unrelatedChannel)])
  ok(await finder.rpc('send_message', { p_claim_id: claim, p_body: body }))
  const [incoming, notification] = await bounded(Promise.all([delivered, notified]), 'Realtime message or notification did not arrive')
  assert.equal(incoming.body, body)
  assert.equal(notification.kind, 'message_sent')
  assert.equal(notification.claim_id, claim)
  ok(await owner.rpc('send_message', { p_claim_id: claim, p_body: 'The spare key is rectangular.' }))
  const history = ok(await owner.from('messages').select('body').eq('claim_id', claim))
  assert.equal(history.length, 2)
  assert(ok(await owner.from('notifications').select('id').eq('claim_id', claim).eq('user_id', ownerId)).length >= 1)
  ok(await owner.rpc('mark_notifications_read'))
  assert.equal(ok(await owner.from('notifications').select('id').eq('user_id', ownerId).is('read_at', null)).length, 0)
  assert.equal(strangerSawMessage, false)
} finally {
  await Promise.all([owner.removeChannel(authorizedChannel), stranger.removeChannel(unrelatedChannel)])
  owner.realtime.disconnect()
  stranger.realtime.disconnect()
}
for (const api of [anon, stranger]) {
  for (const [table, column, value] of [
    ['claims', 'id', claim],
    ['messages', 'claim_id', claim],
    ['notifications', 'claim_id', claim],
    ['item_private_details', 'item_id', item],
  ]) {
    const { data, error } = await api.from(table).select('*').eq(column, value)
    assert(error?.code === '42501' || (!error && data.length === 0), `Private rows exposed or unexpected error: ${table}`)
  }
}
console.log('PASS participant messaging, Realtime delivery, persisted notifications, and private row isolation')

ok(await finder.rpc('decide_claim', { p_claim_id: claim, p_decision: 'accepted' }))
assert((await finder.rpc('decide_claim', { p_claim_id: rival, p_decision: 'accepted' })).error)
assert((await owner.rpc('return_item', { p_item_id: item })).error)
ok(await finder.rpc('return_item', { p_item_id: item }))
assert.equal(ok(await anon.from('items').select('status').eq('id', item).single()).status, 'returned')
assert(['closed', 'rejected'].includes(ok(await stranger.from('claims').select('status').eq('id', rival).single()).status))
console.log('PASS exclusive acceptance, finder-only resolution, and closure of competing claim')

if (process.env.FOUNDLY_CLEAN_TEST_PHOTO === '1') ok(await photos.remove([path]))

console.log('Smoke test finished')
