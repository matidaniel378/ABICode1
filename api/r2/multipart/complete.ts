import { CompleteMultipartUploadCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import type { CompletedPart } from '@aws-sdk/client-s3'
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
    if (!Array.isArray(body.parts) || body.parts.length < 1 || body.parts.length > 10000) {
      throw new ApiError(400, 'Multipart part list is invalid.')
    }
    const parts: CompletedPart[] = body.parts.map((part: unknown, index: number) => {
      if (!part || typeof part !== 'object') throw new ApiError(400, 'Multipart part data is invalid.')
      const { partNumber, eTag } = part as { partNumber?: unknown; eTag?: unknown }
      if (partNumber !== index + 1 || typeof eTag !== 'string' || !/^"?[a-f0-9-]+"?$/i.test(eTag)) {
        throw new ApiError(400, 'Multipart parts must be complete, ordered, and include valid ETags.')
      }
      return { PartNumber: partNumber, ETag: eTag }
    })
    const { client, bucket } = createR2Client()
    await client.send(new CompleteMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: body.uploadId,
      MultipartUpload: { Parts: parts }
    }))
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    const expectedSize = Number(head.Metadata?.['file-size'])
    if (!Number.isSafeInteger(expectedSize) || head.ContentLength !== expectedSize) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      throw new ApiError(400, 'Completed APK size did not match the initiated upload.')
    }
    const header = await client.send(new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      Range: 'bytes=0-3'
    }))
    const signature = await header.Body?.transformToByteArray()
    if (!signature || signature[0] !== 0x50 || signature[1] !== 0x4b || signature[2] !== 0x03 || signature[3] !== 0x04) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      throw new ApiError(400, 'The uploaded file is not a valid APK archive.')
    }
    res.status(200).json({
      key,
      fileName: head.Metadata?.['file-name'] || key.slice(key.lastIndexOf('/') + 1),
      fileSize: head.ContentLength
    })
  } catch (error) {
    sendApiError(res, error, 'complete')
  }
}
