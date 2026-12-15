import { GetObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError, assertObjectKey } from './r2.js'

export async function resolvePublishedR2Object(
  supabase: SupabaseClient,
  scope: 'app' | 'release',
  recordId: string
) {
  let appId: string
  let key: string | null
  let storageProvider: string | null
  let fileName: string | null

  if (scope === 'app') {
    const { data, error } = await supabase.from('apps')
      .select('id, apk_file_path, apk_storage_provider, apk_file_name')
      .eq('id', recordId)
      .eq('is_published', true)
      .maybeSingle()
    if (error) throw new ApiError(500, 'Could not verify the published APK.')
    if (!data) throw new ApiError(404, 'Published APK not found.')
    appId = data.id
    key = data.apk_file_path
    storageProvider = data.apk_storage_provider
    fileName = data.apk_file_name
  } else {
    const { data, error } = await supabase.from('app_releases')
      .select('id, app_id, file_path, file_storage_provider, file_name')
      .eq('id', recordId)
      .eq('is_published', true)
      .maybeSingle()
    if (error) throw new ApiError(500, 'Could not verify the published release.')
    if (!data) throw new ApiError(404, 'Published APK not found.')
    const { data: app, error: appError } = await supabase.from('apps')
      .select('id')
      .eq('id', data.app_id)
      .eq('is_published', true)
      .maybeSingle()
    if (appError) throw new ApiError(500, 'Could not verify the published application.')
    if (!app) throw new ApiError(404, 'Published APK not found.')
    appId = app.id
    key = data.file_path
    storageProvider = data.file_storage_provider
    fileName = data.file_name
  }

  if (storageProvider !== 'r2' || !key) throw new ApiError(404, 'Published APK not found.')
  assertObjectKey(key)
  if (!key.startsWith(`apps/${appId}/`)) throw new ApiError(404, 'Published APK not found.')
  return { key, fileName }
}

export async function signR2Download(
  client: S3Client,
  bucket: string,
  key: string,
  fileName: string
) {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-')
  return getSignedUrl(client, new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${safeName}"`
  }), { expiresIn: 300 })
}
