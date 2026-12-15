import { CreateMultipartUploadCommand } from '@aws-sdk/client-s3'
import {
  ApiError, assertUploadOriginAllowed, createR2Client, getRequestBody, isUuid, makeObjectKey, MAX_APK_SIZE,
  MULTIPART_PART_SIZE, requireAdmin, requirePost, sendApiError, type ApiRequest, type ApiResponse
} from '../../../server/r2.js'

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requirePost(req, res)) return
  try {
    await requireAdmin(req)
    const body = getRequestBody(req)
    const { appId, scope, fileName, fileSize } = body
    if (!isUuid(appId)) throw new ApiError(400, 'Application ID is invalid.')
    if (scope !== 'app' && scope !== 'release') throw new ApiError(400, 'Upload scope is invalid.')
    if (typeof fileName !== 'string' || !fileName.toLowerCase().endsWith('.apk')) {
      throw new ApiError(400, 'Only APK files can be uploaded.')
    }
    if (typeof fileSize !== 'number' || !Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > MAX_APK_SIZE) {
      throw new ApiError(413, 'APK files must be between 1 byte and 500 MB.')
    }
    assertUploadOriginAllowed(req.headers.origin)
    const { client, bucket } = createR2Client()
    const key = makeObjectKey(appId, scope, fileName)
    const safeName = key.slice(key.lastIndexOf('/') + 1).replace(/^[0-9a-f-]+-/i, '')
    const result = await client.send(new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      ContentType: 'application/vnd.android.package-archive',
      ContentDisposition: `attachment; filename="${safeName}"`,
      Metadata: {
        'app-id': appId,
        'file-size': String(fileSize),
        'file-name': safeName
      }
    }))
    if (!result.UploadId) throw new ApiError(502, 'R2 did not start the multipart upload.')
    res.status(200).json({ uploadId: result.UploadId, key, partSize: MULTIPART_PART_SIZE })
  } catch (error) {
    sendApiError(res, error, 'initiate')
  }
}
