import {
  ApiError, createR2Client, getPublicSupabaseClient, getRequestBody, isUuid,
  requirePost, sendApiError, type ApiRequest, type ApiResponse
} from '../../server/r2.js'
import { resolvePublishedR2Object, signR2Download } from '../../server/r2Download.js'

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requirePost(req, res)) return
  try {
    const { scope, recordId } = getRequestBody(req)
    if (!isUuid(recordId) || (scope !== 'app' && scope !== 'release')) {
      throw new ApiError(400, 'Download reference is invalid.')
    }
    const supabase = await getPublicSupabaseClient()
    const { key, fileName } = await resolvePublishedR2Object(supabase, scope, recordId)
    const { client, bucket } = createR2Client()
    const signedUrl = await signR2Download(client, bucket, key, fileName || 'application.apk')
    res.status(200).json({ signedUrl })
  } catch (error) {
    sendApiError(res, error)
  }
}
