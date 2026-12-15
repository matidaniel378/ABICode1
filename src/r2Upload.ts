import { isValidApk, MAX_APK_SIZE } from './appValidation'

export type R2UploadScope = 'app' | 'release'
export type R2UploadProgress = { uploadedBytes: number; totalBytes: number }
export type R2UploadResult = { key: string; fileName: string; fileSize: number }
export type R2UploadFailureCategory =
  | 'authentication'
  | 'authorization'
  | 'validation'
  | 'configuration'
  | 'r2_access_denied'
  | 'r2_signature'
  | 'r2_configuration'
  | 'r2_multipart'
  | 'r2_unavailable'
  | 'r2_operation'
  | 'request_error'
  | 'http_error'
  | 'network'
  | 'protocol'
  | 'r2_rejected'
  | 'r2_response_headers'
  | 'unknown'
export type R2UploadStage = 'initiate' | 'part-url' | 'upload-part' | 'complete' | 'cleanup' | 'unknown'

const API_ROOT = '/api/r2/multipart'
const MAX_PART_ATTEMPTS = 4

type JsonRecord = Record<string, unknown>
type UploadFailure = Error & {
  retryable?: boolean
  category?: R2UploadFailureCategory
  stage?: R2UploadStage
}

const FAILURE_CATEGORIES: R2UploadFailureCategory[] = [
  'authentication', 'authorization', 'validation', 'configuration', 'r2_access_denied',
  'r2_signature', 'r2_configuration', 'r2_multipart', 'r2_unavailable', 'r2_operation',
  'request_error', 'http_error', 'network', 'protocol', 'r2_rejected',
  'r2_response_headers', 'unknown'
]
const UPLOAD_STAGES: R2UploadStage[] = ['initiate', 'part-url', 'upload-part', 'complete', 'cleanup', 'unknown']

function isFailureCategory(value: unknown): value is R2UploadFailureCategory {
  return typeof value === 'string' && FAILURE_CATEGORIES.includes(value as R2UploadFailureCategory)
}

function isUploadStage(value: unknown): value is R2UploadStage {
  return typeof value === 'string' && UPLOAD_STAGES.includes(value as R2UploadStage)
}

function stageFromPath(path: string): R2UploadStage {
  const stage = path.slice(path.lastIndexOf('/') + 1)
  return isUploadStage(stage) ? stage : 'unknown'
}

export function getR2UploadFailureContext(error: unknown) {
  const category = error && typeof error === 'object' && 'category' in error
    ? (error as { category?: unknown }).category
    : undefined
  const stage = error && typeof error === 'object' && 'stage' in error
    ? (error as { stage?: unknown }).stage
    : undefined
  return {
    category: isFailureCategory(category) ? category : 'unknown',
    stage: isUploadStage(stage) ? stage : 'unknown'
  }
}

export function getR2UploadErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'APK upload failed.'
  const { category, stage } = getR2UploadFailureContext(error)
  if (category === 'unknown' || stage === 'unknown') return error.message
  return `${error.message} (Failure category: ${category}; step: ${stage}.)`
}

async function postJson<T extends JsonRecord>(
  path: string,
  body: JsonRecord,
  accessToken: string,
  signal?: AbortSignal
): Promise<T> {
  const stage = stageFromPath(path)
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal
    })
  } catch (cause) {
    if (signal?.aborted) throw cause
    const error = new Error('Could not reach the upload service. Check your connection and try again.') as UploadFailure
    error.category = 'network'
    error.stage = stage
    error.retryable = true
    throw error
  }
  let result: JsonRecord = {}
  try {
    result = await response.json() as JsonRecord
  } catch {
    if (response.ok) {
      const error = new Error('The upload service returned an invalid response.') as UploadFailure
      error.category = 'protocol'
      error.stage = stage
      throw error
    }
  }
  if (!response.ok) {
    const error = new Error(typeof result.error === 'string' ? result.error : `Upload request failed (${response.status}).`) as UploadFailure
    error.retryable = response.status === 408 || response.status === 429 || response.status >= 500
    error.category = isFailureCategory(result.category)
      ? result.category
      : response.status === 401 ? 'authentication' : response.status === 403 ? 'authorization' : 'http_error'
    error.stage = isUploadStage(result.stage) ? result.stage : stage
    throw error
  }
  return result as T
}

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Upload canceled.', 'AbortError'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, milliseconds)
    const onAbort = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      reject(new DOMException('Upload canceled.', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function putPart(
  url: string,
  blob: Blob,
  signal: AbortSignal,
  onProgress: (loaded: number) => void
) {
  return new Promise<string>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Upload canceled.', 'AbortError'))
      return
    }
    const xhr = new XMLHttpRequest()
    let settled = false
    const finish = (error?: Error, etag?: string) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve(etag || '')
    }
    const abort = () => xhr.abort()
    signal.addEventListener('abort', abort, { once: true })
    xhr.open('PUT', url)
    xhr.timeout = 120000
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded)
    }
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        const error = new Error(`R2 rejected an upload part (${xhr.status}).`) as UploadFailure
        error.retryable = xhr.status === 408 || xhr.status === 429 || xhr.status >= 500
        error.category = 'r2_rejected'
        error.stage = 'upload-part'
        finish(error)
        return
      }
      const etag = xhr.getResponseHeader('ETag')
      if (!etag) {
        const error = new Error('R2 did not return an ETag. Check that the bucket CORS policy exposes the ETag response header.') as UploadFailure
        error.retryable = false
        error.category = 'r2_response_headers'
        error.stage = 'upload-part'
        finish(error)
        return
      }
      onProgress(blob.size)
      finish(undefined, etag)
    }
    xhr.onerror = () => {
      const error = new Error('Network or browser access failure while uploading an APK part.') as UploadFailure
      error.retryable = true
      error.category = 'network'
      error.stage = 'upload-part'
      finish(error)
    }
    xhr.ontimeout = () => {
      const error = new Error('APK part upload timed out.') as UploadFailure
      error.retryable = true
      error.category = 'network'
      error.stage = 'upload-part'
      finish(error)
    }
    xhr.onabort = () => finish(new DOMException('Upload canceled.', 'AbortError'))
    xhr.send(blob)
  })
}

async function cleanupUpload(
  key: string,
  uploadId: string,
  accessToken: string
) {
  await postJson(`${API_ROOT}/cleanup`, { key, uploadId }, accessToken).catch(error => {
    console.error('Could not clean up an incomplete R2 upload.', getR2UploadFailureContext(error))
  })
}

export async function uploadApkToR2(
  file: File,
  appId: string,
  scope: R2UploadScope,
  accessToken: string,
  onProgress: (progress: R2UploadProgress) => void,
  signal: AbortSignal
): Promise<R2UploadResult> {
  if (!isValidApk(file)) {
    throw new Error(`Choose a valid .apk file no larger than ${Math.floor(MAX_APK_SIZE / 1024 / 1024)} MB.`)
  }
  const initiated = await postJson<{ uploadId: string; key: string; partSize: number }>(
    `${API_ROOT}/initiate`,
    { appId, scope, fileName: file.name, fileSize: file.size },
    accessToken,
    signal
  )
  const { uploadId, key, partSize } = initiated
  if (typeof uploadId !== 'string' || typeof key !== 'string' || typeof partSize !== 'number' || partSize < 5 * 1024 * 1024) {
    throw new Error('The upload service returned invalid multipart upload details.')
  }

  const parts: Array<{ partNumber: number; eTag: string }> = []
  let completedBytes = 0
  onProgress({ uploadedBytes: 0, totalBytes: file.size })
  try {
    const totalParts = Math.ceil(file.size / partSize)
    for (let partNumber = 1; partNumber <= totalParts; partNumber += 1) {
      const start = (partNumber - 1) * partSize
      const chunk = file.slice(start, Math.min(start + partSize, file.size))
      let etag = ''
      let lastError: unknown
      for (let attempt = 1; attempt <= MAX_PART_ATTEMPTS; attempt += 1) {
        try {
          const { url } = await postJson<{ url: string }>(
            `${API_ROOT}/part-url`,
            { key, uploadId, partNumber },
            accessToken,
            signal
          )
          if (typeof url !== 'string') throw new Error('The upload service did not return a signed part URL.')
          etag = await putPart(url, chunk, signal, loaded => {
            onProgress({ uploadedBytes: Math.min(file.size, completedBytes + loaded), totalBytes: file.size })
          })
          break
        } catch (error) {
          lastError = error
          if (signal.aborted || error instanceof DOMException && error.name === 'AbortError') throw error
          const retryable = (error as Error & { retryable?: boolean }).retryable !== false
          if (!retryable || attempt === MAX_PART_ATTEMPTS) throw error
          await wait(500 * 2 ** (attempt - 1), signal)
        }
      }
      if (!etag) throw lastError instanceof Error ? lastError : new Error('APK part upload failed.')
      parts.push({ partNumber, eTag: etag })
      completedBytes += chunk.size
      onProgress({ uploadedBytes: completedBytes, totalBytes: file.size })
    }
    const completed = await postJson<R2UploadResult>(
      `${API_ROOT}/complete`,
      { key, uploadId, parts },
      accessToken,
      signal
    )
    if (completed.key !== key || typeof completed.fileName !== 'string' || completed.fileSize !== file.size) {
      throw new Error('The upload service returned invalid completion details.')
    }
    return completed
  } catch (error) {
    await cleanupUpload(key, uploadId, accessToken)
    if (signal.aborted || error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('APK upload was canceled.')
    }
    throw error
  }
}

export async function deleteR2Object(key: string, accessToken: string) {
  return postJson<{ ok: boolean }>('/api/r2/multipart/cleanup', { key }, accessToken)
}

