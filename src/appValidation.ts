export const MAX_APK_SIZE = 512 * 1024 * 1024
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function slugFromName(name: string) {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname)
  } catch {
    return false
  }
}

export function isValidApk(file: File) {
  const allowedTypes = [
    '', 'application/vnd.android.package-archive', 'application/octet-stream',
    'application/x-android-package-archive'
  ]
  return file.name.toLowerCase().endsWith('.apk')
    && allowedTypes.includes(file.type)
    && file.size > 0
    && file.size <= MAX_APK_SIZE
}
