import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { Camera, Sparkles, X } from 'lucide-react'
import { generateListing } from '../ai'
import { supabase, useAuth } from '../lib'
import { errorMessage, readCategories, type Category } from './data'

type DraftFields = { title: string; description: string; category: string; tags: string }
const formats = ['jpeg', 'png', 'webp', 'gif', 'avif']

function PhotoPreview({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const source = URL.createObjectURL(file)
    setUrl(source)
    return () => URL.revokeObjectURL(source)
  }, [file])
  return url ? <img src={url} alt={file.name} /> : null
}

export function Publish() {
  const { user, loading } = useAuth()
  if (loading) return <p className="fl-wrap fl-page" role="status">Checking your session…</p>
  if (!user) return <Navigate to="/login" state={{ from: '/publish' }} replace />
  return <PublishForm key={user.id} userId={user.id} />
}

function PublishForm({ userId }: { userId: string }) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<DraftFields>({ title: '', description: '', category: '', tags: '' })
  const [photos, setPhotos] = useState<File[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryError, setCategoryError] = useState('')
  const [loadingCategories, setLoadingCategories] = useState(true)
  const [details, setDetails] = useState('')
  const [working, setWorking] = useState<'assist' | 'publish' | null>(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    let active = true
    readCategories().then(values => {
      if (active) setCategories(values)
    }).catch(failure => {
      if (active) setCategoryError(errorMessage(failure, 'Could not load categories.'))
    }).finally(() => {
      if (active) setLoadingCategories(false)
    })
    return () => { active = false }
  }, [])

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setError('')
    const accepted = selected.filter(file => formats.some(format => file.type === `image/${format}`) && file.size > 0 && file.size <= 5 * 1024 * 1024)
    if (accepted.length !== selected.length) setError('Use JPEG, PNG, WebP, GIF, or AVIF photos up to 5 MB each.')
    const available = 5 - photos.length
    if (accepted.length > available) setError('You can add up to five photos.')
    setPhotos(current => [...current, ...accepted.slice(0, available)])
  }

  const assistantPhoto = photos.find(file =>
    ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 4 * 1024 * 1024,
  )

  async function assist() {
    if (working || !assistantPhoto) return
    setWorking('assist')
    setFeedback('')
    setError('')
    try {
      const result = await generateListing(assistantPhoto)
      const categoryName = result.category.trim().toLowerCase()
      const category = categories.find(value => value.id.toLowerCase() === categoryName || value.name.toLowerCase() === categoryName)
      setDraft(current => ({
        title: current.title || result.title.slice(0, 120),
        description: current.description || result.description,
        category: current.category || category?.id || '',
        tags: current.tags || result.tags.join(', '),
      }))
      setDetails(current => current || result.characteristics.join('\n'))
      setFeedback('Draft suggestions added to empty fields. Review them before publishing.')
    } catch (failure) {
      setError(errorMessage(failure, 'Could not generate suggestions. You can still write the listing yourself.'))
    } finally {
      setWorking(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working) return
    const form = new FormData(event.currentTarget)
    const title = draft.title.trim()
    const description = draft.description.trim()
    const location = String(form.get('location') ?? '').trim()
    if (!title || !description || !location || !draft.category) {
      setError('Enter a title, description, category, and location.')
      return
    }
    setWorking('publish')
    setError('')
    setFeedback('')
    const bucket = supabase.storage.from('item-photos')
    const paths: string[] = []
    let canRemovePhotos = true
    try {
      for (const file of photos) {
        const path = `${userId}/${crypto.randomUUID()}.${file.type.split('/')[1]}`
        const { error: uploadError } = await bucket.upload(path, file)
        if (uploadError) throw uploadError
        paths.push(path)
      }
      canRemovePhotos = false
      const { data, error: publishError } = await supabase.rpc('publish_item', {
        p_title: title,
        p_description: description,
        p_category_id: draft.category,
        p_tags: [...new Set(draft.tags.split(',').map(tag => tag.trim()).filter(Boolean))],
        p_location: location,
        p_found_on: String(form.get('found_on')),
        p_images: paths,
        p_details: details.trim(),
      })
      if (publishError) {
        canRemovePhotos = /^[0-9A-Z]{5}$/.test(publishError.code)
        throw publishError
      }
      navigate(typeof data === 'string' ? `/items/${data}` : '/dashboard', { replace: true, state: { published: true } })
    } catch (failure) {
      if (canRemovePhotos && paths.length) await bucket.remove(paths).catch(() => {})
      setError(errorMessage(failure, 'Could not publish the item.'))
    } finally {
      setWorking(null)
    }
  }

  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  return <section className="fl-wrap fl-page fl-publish">
    <Link className="fl-text-link fl-back" to="/browse">← Browse items</Link>
    <div className="fl-page-heading"><p className="fl-kicker">Help someone find it</p><h1>Report a found item</h1><p>Add a photo and describe where you found it.</p></div>
    <form className="fl-form fl-publish-form" onSubmit={submit}>
      <fieldset className="fl-form fl-panel" disabled={working !== null}>
        <div><h2>Item photos</h2><p>Photos are public. Keep identifying marks and personal information out of the frame.</p></div>
        <label className="fl-upload"><Camera aria-hidden="true" /><strong>Add photos</strong><span>Up to five photos, 5 MB each</span><input type="file" aria-label="Add item photos" multiple accept={formats.map(format => `image/${format}`).join(',')} onChange={addPhotos} /></label>
        {photos.length > 0 && <div className="fl-upload-previews">{photos.map((file, index) => <div key={`${file.name}-${index}`}><PhotoPreview file={file} /><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setPhotos(current => current.filter((_, position) => position !== index))}><X aria-hidden="true" size={16} /></button></div>)}</div>}
        <div className="fl-ai-assistant"><div><strong>AI listing assistant</strong><p>Generate editable suggestions from an item photo.</p></div><button type="button" className="fl-button fl-ai-button" disabled={!assistantPhoto || loadingCategories} onClick={assist}><Sparkles size={17} aria-hidden="true" />{working === 'assist' ? 'Generating suggestions…' : 'Generate details with AI'}</button></div>
        {photos.length > 0 && !assistantPhoto && <small>AI drafting needs a JPEG, PNG, or WebP photo up to 4 MB.</small>}
        {feedback && <p className="fl-success" role="status">{feedback}</p>}
      </fieldset>
      <fieldset className="fl-form fl-panel" disabled={working !== null}>
        <h2>Public listing</h2>
        <label>Item title<input required maxLength={120} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="e.g. Navy backpack" /></label>
        <label>Description<textarea required rows={4} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} placeholder="Describe the item in a few words." /></label>
        <div className="fl-field-row">
          <label>Category<select required value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })}><option value="">{loadingCategories ? 'Loading categories…' : 'Choose a category'}</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Date found<input required type="date" name="found_on" defaultValue={today} max={today} /></label>
        </div>
        {categoryError && <p className="fl-error" role="alert">{categoryError}</p>}
        <label>Approximate location<input required name="location" maxLength={160} placeholder="e.g. Central Library" /><small>Use a neighborhood or landmark. Leave out personal addresses.</small></label>
        <label>Tags <small>Optional, separated by commas</small><input value={draft.tags} onChange={event => setDraft({ ...draft, tags: event.target.value })} placeholder="e.g. blue, backpack" /></label>
      </fieldset>
      <fieldset className="fl-form fl-panel" disabled={working !== null}>
        <h2>Private identifying details</h2>
        <label>What details could an owner confirm? <small>Optional. Only you can see these notes.</small><textarea rows={3} value={details} onChange={event => setDetails(event.target.value)} placeholder="e.g. initials inside the front pocket" /></label>
      </fieldset>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <button type="submit" className="fl-button fl-primary" disabled={working !== null || loadingCategories || !categories.length}>{working === 'publish' ? 'Publishing…' : 'Publish item'}</button>
    </form>
  </section>
}
