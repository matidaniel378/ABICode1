export type ApkDownloadReference = {
  path: string
  provider?: 'supabase' | 'r2' | null
  scope: 'app' | 'release'
  recordId: string
}

export async function getApkDownloadUrl(
  reference: ApkDownloadReference,
  signSupabasePath: (path: string) => Promise<string | null>,
  request: typeof fetch = fetch
) {
  if (reference.provider !== 'r2') return signSupabasePath(reference.path)
  const response = await request('/api/r2/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: reference.scope, recordId: reference.recordId })
  })
  const result = await response.json() as { signedUrl?: string; error?: string }
  if (!response.ok || !result.signedUrl) {
    throw new Error(result.error || `Could not prepare APK download (${response.status}).`)
  }
  return result.signedUrl
}
