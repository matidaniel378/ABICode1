import { AbortMultipartUploadCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import {
  assertObjectKey, createR2Client, getRequestBody, requireAdmin,
  requirePost, sendApiError, type ApiRequest, type ApiResponse
} from '../../../server/r2.js'

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requirePost(req, res)) return
  try {
    await requireAdmin(req)
    const body = getRequestBody(req)
    const key = assertObjectKey(body.key)
    const { client, bucket } = createR2Client()
    if (typeof body.uploadId === 'string' && body.uploadId.length <= 2048) {
      try {
        await client.send(new AbortMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          UploadId: body.uploadId
        }))
      } catch (error) {
        const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
        if (name !== 'NoSuchUpload') throw error
      }
    }
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    res.status(200).json({ ok: true })
  } catch (error) {
    sendApiError(res, error, 'cleanup')
  }
}
