export const ABICODE_STORAGE_BUCKET = 'app-releases'

export function isSafeSupabaseStoragePath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024) return false
  if (value.startsWith('/') || value.includes('\\') || /[\u0000-\u001f\u007f?#]/.test(value)) return false
  return value.split('/').every(segment => segment && segment !== '.' && segment !== '..')
}

export function getSupabaseIconStoragePath(
  iconUrl: unknown,
  supabaseUrl: string,
  bucket: string
): string | null {
  if (typeof iconUrl !== 'string') return null
  try {
    const url = new URL(iconUrl)
    const projectOrigin = new URL(supabaseUrl).origin
    const prefix = `/storage/v1/object/public/${bucket}/`
    if (url.origin !== projectOrigin || !url.pathname.startsWith(prefix)) return null
    const path = decodeURIComponent(url.pathname.slice(prefix.length))
    return path.startsWith('icons/') && isSafeSupabaseStoragePath(path) ? path : null
  } catch {
    return null
  }
}
