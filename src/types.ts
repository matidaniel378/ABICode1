export type DeliveryType = 'web' | 'android' | 'web_android'

export type AppRecord = {
  id: string
  name: string
  slug: string
  delivery_type?: DeliveryType
  tagline: string
  description: string
  category: string
  platform: string[]
  icon_url: string | null
  cover_url: string | null
  website_url: string | null
  apk_file_path?: string | null
  apk_storage_provider?: 'supabase' | 'r2' | null
  apk_file_name?: string | null
  apk_file_size?: number | null
  apk_download_url?: string | null
  is_published: boolean
  created_at: string
  updated_at: string
  releases?: ReleaseRecord[]
}
export type ReleaseRecord = {
  id: string
  app_id: string
  version: string
  build_number: number
  release_notes: string
  file_path: string | null
  file_storage_provider?: 'supabase' | 'r2' | null
  file_name: string | null
  file_size: number | null
  is_latest: boolean
  is_published: boolean
  created_at: string
}
