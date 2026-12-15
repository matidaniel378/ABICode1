import { DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import {
  ApiError, assertObjectKey, createR2Client, getRequestBody, isUuid, requireAdmin,
  requirePost, sendApiError, type ApiRequest, type ApiResponse
} from '../../server/r2.js'
import {
  ABICODE_STORAGE_BUCKET, getSupabaseIconStoragePath, isSafeSupabaseStoragePath
} from '../../server/appDeletion.js'

type AppAsset = { key: string; provider: 'r2' | 'supabase'; label: string }

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requirePost(req, res)) return
  try {
    const supabase = await requireAdmin(req)
    const { appId } = getRequestBody(req)
    if (!isUuid(appId)) throw new ApiError(400, 'Application ID is invalid.')

    const [appResult, releasesResult] = await Promise.all([
      supabase.from('apps')
        .select('id, name, icon_url, apk_file_path, apk_storage_provider')
        .eq('id', appId)
        .maybeSingle(),
      supabase.from('app_releases')
        .select('id, version, file_path, file_storage_provider')
        .eq('app_id', appId)
    ])
    if (appResult.error || releasesResult.error) {
      throw new ApiError(500, 'Could not load the application and its associated files.')
    }
    const app = appResult.data
    if (!app) throw new ApiError(404, 'Application not found.')
    const releases = releasesResult.data || []
    const supabaseUrl = process.env.VITE_SUPABASE_URL
    if (!supabaseUrl) throw new ApiError(500, 'Supabase server configuration is incomplete.')
    const r2Storage = createR2Client()

    const assets: AppAsset[] = []
    const addAsset = (key: unknown, provider: 'r2' | 'supabase', label: string) => {
      if (key == null || key === '') return
      if (provider === 'r2') {
        const objectKey = assertObjectKey(key)
        if (!objectKey.startsWith(`apps/${appId}/`)) {
          throw new ApiError(400, 'An associated R2 object does not belong to this application.')
        }
        assets.push({ key: objectKey, provider, label })
        return
      }
      if (!isSafeSupabaseStoragePath(key)) {
        throw new ApiError(400, `The stored path for ${label} is invalid; no files were removed.`)
      }
      assets.push({ key, provider, label })
    }

    addAsset(app.apk_file_path, app.apk_storage_provider === 'r2' ? 'r2' : 'supabase', 'Application APK')
    for (const release of releases) {
      addAsset(
        release.file_path,
        release.file_storage_provider === 'r2' ? 'r2' : 'supabase',
        `Release ${release.version}`
      )
    }
    const iconPath = getSupabaseIconStoragePath(app.icon_url, supabaseUrl, ABICODE_STORAGE_BUCKET)
    if (iconPath) addAsset(iconPath, 'supabase', 'Application icon')

    let continuationToken: string | undefined
    do {
      const page = await r2Storage.client.send(new ListObjectsV2Command({
        Bucket: r2Storage.bucket,
        Prefix: `apps/${appId}/`,
        ContinuationToken: continuationToken
      }))
      for (const object of page.Contents || []) {
        if (!object.Key) continue
        const key = assertObjectKey(object.Key)
        if (!key.startsWith(`apps/${appId}/`)) {
          throw new ApiError(500, 'R2 returned an object outside the application scope.')
        }
        assets.push({ key, provider: 'r2', label: 'Application R2 asset' })
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
      if (page.IsTruncated && !continuationToken) {
        throw new ApiError(502, 'Could not page through all application R2 objects; no files were removed.')
      }
    } while (continuationToken)

    const uniqueAssets = [...new Map(assets.map(asset => [`${asset.provider}:${asset.key}`, asset])).values()]
    const candidatePaths = [...new Set(uniqueAssets.map(asset => asset.key))]
    const [appReferences, releaseReferences, iconReferences] = await Promise.all([
      candidatePaths.length
        ? supabase.from('apps').select('id, apk_file_path').in('apk_file_path', candidatePaths)
        : Promise.resolve({ data: [], error: null }),
      candidatePaths.length
        ? supabase.from('app_releases').select('app_id, file_path').in('file_path', candidatePaths)
        : Promise.resolve({ data: [], error: null }),
      candidatePaths.length
        ? supabase.from('apps').select('id, icon_url').neq('id', appId)
        : Promise.resolve({ data: [], error: null })
    ])
    if (appReferences.error || releaseReferences.error || iconReferences.error) {
      throw new ApiError(500, 'Could not verify whether any associated files are shared; nothing was removed.')
    }

    const sharedPaths = new Set<string>()
    for (const reference of appReferences.data || []) {
      if (reference.id !== appId && reference.apk_file_path) sharedPaths.add(reference.apk_file_path)
    }
    for (const reference of releaseReferences.data || []) {
      if (reference.app_id !== appId && reference.file_path) sharedPaths.add(reference.file_path)
    }
    for (const reference of iconReferences.data || []) {
      const sharedIconPath = getSupabaseIconStoragePath(reference.icon_url, supabaseUrl, ABICODE_STORAGE_BUCKET)
      if (sharedIconPath) sharedPaths.add(sharedIconPath)
    }
    const assetsToRemove = uniqueAssets.filter(asset => !sharedPaths.has(asset.key))
    const retainedSharedFiles = uniqueAssets.length - assetsToRemove.length
    const r2Assets = assetsToRemove.filter(asset => asset.provider === 'r2')

    const { data: unpublished, error: unpublishError } = await supabase.from('apps')
      .update({ is_published: false })
      .eq('id', appId)
      .select('id')
      .maybeSingle()
    if (unpublishError) throw new ApiError(500, 'Could not unpublish the application; no files were removed.')
    if (!unpublished) throw new ApiError(404, 'Application not found.')

    const failures: Array<{ file: string; error: string }> = []
    for (const asset of r2Assets) {
      try {
        await r2Storage.client.send(new DeleteObjectCommand({ Bucket: r2Storage.bucket, Key: asset.key }))
      } catch (error) {
        failures.push({
          file: asset.label,
          error: error instanceof Error ? error.message : 'R2 object deletion failed.'
        })
      }
    }

    const supabaseAssets = assetsToRemove.filter(asset => asset.provider === 'supabase')
    for (let index = 0; index < supabaseAssets.length; index += 100) {
      const batch = supabaseAssets.slice(index, index + 100)
      const { error } = await supabase.storage.from(ABICODE_STORAGE_BUCKET).remove(batch.map(asset => asset.key))
      if (error) {
        for (const asset of batch) failures.push({ file: asset.label, error: error.message })
      }
    }

    if (failures.length) {
      res.status(207).json({
        deleted: false,
        unpublished: true,
        message: 'The application is unpublished, but some associated files could not be removed. Resolve the storage issue and retry deletion.',
        failedFiles: failures,
        retainedSharedFiles
      })
      return
    }

    const { data: deleted, error: deleteError } = await supabase.from('apps')
      .delete()
      .eq('id', appId)
      .select('id')
      .maybeSingle()
    if (deleteError) {
      throw new ApiError(500, 'Associated files were cleaned, but the application record remains unpublished. Retry deletion.')
    }
    if (!deleted) throw new ApiError(404, 'Application record was not deleted; it remains unpublished.')

    res.status(200).json({ deleted: true, retainedSharedFiles })
  } catch (error) {
    sendApiError(res, error)
  }
}
