import { UploadPartCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  ApiError, assertObjectKey, createR2Client, getRequestBody, requireAdmin,
  requirePost, sendApiError, type ApiRequest, type ApiResponse
} from '../../../server/r2.js'

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requirePost(req, res)) return
  try {
    await requireAdmin(req)
    const body = getRequestBody(req)
    const key = assertObjectKey(body.key)
    if (typeof body.uploadId !== 'string' || body.uploadId.length < 8 || body.uploadId.length > 2048) {
      throw new ApiError(400, 'Multipart upload ID is invalid.')
    }
    if (typeof body.partNumber !== 'number' || !Number.isInteger(body.partNumber) || body.partNumber < 1 || body.partNumber > 10000) {
      throw new ApiError(400, 'Multipart part number is invalid.')
    }
    const { client, bucket } = createR2Client()
    const url = await getSignedUrl(client, new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: body.uploadId,
      PartNumber: body.partNumber
    }), { expiresIn: 600 })
    res.status(200).json({ url })
  } catch (error) {
    sendApiError(res, error, 'part-url')
  }
}
