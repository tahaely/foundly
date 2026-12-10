import { supabase } from '../lib'

export type Category = { id: string; name: string }
export type Item = {
  id: string
  finder_id: string
  title: string
  description: string
  category_id: string
  tags: string[]
  location: string
  found_on: string
  status: string
  is_demo: boolean
  created_at: string
}
export type ItemImage = { id: string; item_id: string; path: string }
export type Listing = Item & { photos: ItemImage[] }
export type Filters = { query: string; category: string; location: string; status: string; since?: string }

export async function readCategories() {
  const { data, error } = await supabase.from('categories').select('id,name').order('name')
  if (error) throw error
  return (data ?? []) as Category[]
}

export async function withPhotos(items: Item[]): Promise<Listing[]> {
  if (!items.length) return []
  const { data, error } = await supabase.from('item_images').select('id,item_id,path').in('item_id', items.map(item => item.id)).order('id')
  if (error) throw error
  const photos = new Map<string, ItemImage[]>()
  for (const photo of (data ?? []) as ItemImage[]) {
    const group = photos.get(photo.item_id) ?? []
    group.push(photo)
    photos.set(photo.item_id, group)
  }
  return items.map(item => ({ ...item, photos: photos.get(item.id) ?? [] }))
}

export async function searchListings(filters: Filters) {
  const query = supabase.rpc('search_items', {
    p_query: filters.query || null,
    p_category: filters.category || null,
    p_location: filters.location || null,
    p_status: filters.status || null,
  })
  const { data, error } = await (filters.since ? query.gte("found_on", filters.since) : query)
  if (error) throw error
  return withPhotos((data ?? []) as Item[])
}

export function photoUrl(path: string) {
  return supabase.storage.from('item-photos').getPublicUrl(path).data.publicUrl
}

export function formatDate(value: string, language = 'en') {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

export function errorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message
  return fallback
}
