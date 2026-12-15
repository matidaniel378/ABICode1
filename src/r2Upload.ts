import { isValidApk, MAX_APK_SIZE } from './appValidation'

export type R2UploadScope = 'app' | 'release'
export type R2UploadProgress = { uploadedBytes: number; totalBytes: number }
export type R2UploadResult = { key: string; fileName: string; fileSize: number }

const API_ROOT = '/api/r2/multipart'
const MAX_PART_ATTEMPTS = 4

type JsonRecord = Record<string, unknown>

async function postJson<T extends JsonRecord>(
  path: string,
  body: JsonRecord,
  accessToken: string,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body),
    signal
  })
  let result: JsonRecord = {}
  try {
    result = await response.json() as JsonRecord
  } catch {
    if (response.ok) throw new Error('The upload service returned an invalid response.')
  }
  if (!response.ok) {
    const error = new Error(typeof result.error === 'string' ? result.error : `Upload request failed (${response.status}).`) as Error & { retryable?: boolean }
    error.retryable = response.status === 408 || response.status === 429 || response.status >= 500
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
        const error = new Error(`R2 rejected an upload part (${xhr.status}).`) as Error & { retryable?: boolean }
        error.retryable = xhr.status === 408 || xhr.status === 429 || xhr.status >= 500
        finish(error)
        return
      }
      const etag = xhr.getResponseHeader('ETag')
      if (!etag) {
        const error = new Error('R2 did not return an ETag. Ensure the bucket CORS rule exposes the ETag header.') as Error & { retryable?: boolean }
        error.retryable = false
        finish(error)
        return
      }
      onProgress(blob.size)
      finish(undefined, etag)
    }
    xhr.onerror = () => {
      const error = new Error('Network error while uploading an APK part.') as Error & { retryable?: boolean }
      error.retryable = true
      finish(error)
    }
    xhr.ontimeout = () => {
      const error = new Error('APK part upload timed out.') as Error & { retryable?: boolean }
      error.retryable = true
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
    console.error('Could not clean up an incomplete R2 upload:', error)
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

