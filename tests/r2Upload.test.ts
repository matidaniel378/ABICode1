import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { getR2UploadErrorMessage, uploadApkToR2 } from '../src/r2Upload'
import { assertUploadOriginAllowed, sendApiError, type ApiResponse } from '../server/r2'

const originalFetch = globalThis.fetch
const originalXhr = globalThis.XMLHttpRequest
const appId = '123e4567-e89b-42d3-a456-426614174000'

let partUrlAttempts: Map<number, number>
let completedParts: Array<{ partNumber: number; eTag: string }> = []
let cleanupRequests = 0
let expectedCompleteSize = 0
let failPartTwoOnce = false
let holdXhrOpen = false
let openedXhrCount = 0
let failInitiate: { status: number; body: Record<string, unknown> } | null = null

test('allows uploads only from configured origins', () => {
  const previousAllowedOrigins = process.env.R2_ALLOWED_ORIGINS
  const previousAppUrl = process.env.VITE_APP_URL
  process.env.R2_ALLOWED_ORIGINS = 'https://abicode.example'
  delete process.env.VITE_APP_URL
  try {
    assert.equal(assertUploadOriginAllowed('https://abicode.example'), 'https://abicode.example')
    assert.equal(assertUploadOriginAllowed('http://localhost:5173'), 'http://localhost:5173')
    assert.throws(() => assertUploadOriginAllowed('https://attacker.example'), /not allowed/i)
    assert.throws(() => assertUploadOriginAllowed('https://abicode.example/path'), /origin is invalid/i)
  } finally {
    if (previousAllowedOrigins === undefined) delete process.env.R2_ALLOWED_ORIGINS
    else process.env.R2_ALLOWED_ORIGINS = previousAllowedOrigins
    if (previousAppUrl === undefined) delete process.env.VITE_APP_URL
    else process.env.VITE_APP_URL = previousAppUrl
  }
})

test('returns a safe categorized error with the failing multipart stage', () => {
  let status = 0
  let responseBody: unknown
  const logged: unknown[][] = []
  const originalConsoleError = console.error
  console.error = (...args: unknown[]) => { logged.push(args) }
  const response: ApiResponse = {
    setHeader() {},
    status(code) { status = code; return this },
    json(body) { responseBody = body; return this }
  }
  const providerError = Object.assign(
    new Error('test-only secret https://r2.invalid/?X-Amz-Signature=dummy must not be logged'),
    { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }
  )

  try {
    sendApiError(response, providerError, 'complete')
  } finally {
    console.error = originalConsoleError
  }

  assert.equal(status, 500)
  assert.deepEqual(responseBody, {
    error: 'R2 denied the request to complete the APK upload. Verify the bucket-scoped token permissions.',
    category: 'r2_access_denied',
    stage: 'complete'
  })
  assert.equal(JSON.stringify(logged).includes('test-only secret'), false)
  assert.equal(JSON.stringify(logged).includes('X-Amz-Signature'), false)
  assert.deepEqual(logged[0][1], {
    stage: 'complete',
    category: 'r2_access_denied',
    providerCode: 'AccessDenied',
    upstreamStatus: 403
  })
})

class MockXhr {
  upload: XMLHttpRequestUpload = { onprogress: null } as XMLHttpRequestUpload
  status = 0
  timeout = 0
  onload: ((event: ProgressEvent) => void) | null = null
  onerror: ((event: ProgressEvent) => void) | null = null
  ontimeout: ((event: ProgressEvent) => void) | null = null
  onabort: ((event: ProgressEvent) => void) | null = null
  private url = ''

  open(_method: string, url: string) { this.url = url }
  send(blob: Blob) {
    openedXhrCount += 1
    if (holdXhrOpen) return
    const [, part, attempt] = this.url.match(/\/upload\/(\d+)\/(\d+)$/) || []
    setTimeout(() => {
      if (failPartTwoOnce && Number(part) === 2 && Number(attempt) === 1) {
        this.status = 503
      } else {
        this.status = 200
        this.upload.onprogress?.call(this as unknown as XMLHttpRequest, {
          lengthComputable: true,
          loaded: blob.size,
          total: blob.size
        } as ProgressEvent)
      }
      this.onload?.({} as ProgressEvent)
    }, 0)
  }
  abort() { this.onabort?.({} as ProgressEvent) }
  getResponseHeader(name: string) { return name.toLowerCase() === 'etag' ? '"etag-1234"' : null }
}

function installMocks() {
  partUrlAttempts = new Map()
  completedParts = []
  cleanupRequests = 0
  expectedCompleteSize = 0
  openedXhrCount = 0
  failInitiate = null
  globalThis.XMLHttpRequest = MockXhr as unknown as typeof XMLHttpRequest
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'https://abicode.test').pathname
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {}
    if (path.endsWith('/initiate')) {
      if (failInitiate) return Response.json(failInitiate.body, { status: failInitiate.status })
      return Response.json({
        uploadId: 'test-upload-id',
        key: `apps/${appId}/${body.scope === 'release' ? 'releases' : 'apk'}/test-large.apk`,
        partSize: 16 * 1024 * 1024
      })
    }
    if (path.endsWith('/part-url')) {
      const partNumber = Number(body.partNumber)
      const attempt = (partUrlAttempts.get(partNumber) || 0) + 1
      partUrlAttempts.set(partNumber, attempt)
      return Response.json({ url: `https://r2.test/upload/${partNumber}/${attempt}` })
    }
    if (path.endsWith('/complete')) {
      completedParts = body.parts as typeof completedParts
      return Response.json({
        key: body.key,
        fileName: 'test-large.apk',
        fileSize: expectedCompleteSize
      })
    }
    if (path.endsWith('/cleanup')) {
      cleanupRequests += 1
      return Response.json({ ok: true })
    }
    return Response.json({ error: `Unexpected API path: ${path}` }, { status: 404 })
  }) as typeof fetch
}

afterEach(() => {
  globalThis.fetch = originalFetch
  globalThis.XMLHttpRequest = originalXhr
  failPartTwoOnce = false
  holdXhrOpen = false
})

test('uploads a file larger than 50 MB and retries a failed multipart part', async () => {
  installMocks()
  failPartTwoOnce = true
  const size = 55 * 1024 * 1024
  expectedCompleteSize = size
  const file = new File([new Uint8Array(size)], 'test-large.apk', {
    type: 'application/vnd.android.package-archive'
  })
  const progress: number[] = []
  const result = await uploadApkToR2(file, appId, 'app', 'test-token', value => {
    progress.push(value.uploadedBytes)
  }, new AbortController().signal)

  assert.equal(result.fileSize, size)
  assert.equal(result.key, `apps/${appId}/apk/test-large.apk`)
  assert.equal(completedParts.length, 4)
  assert.equal(partUrlAttempts.get(2), 2)
  assert.equal(openedXhrCount, 5)
  assert.equal(cleanupRequests, 0)
  assert.equal(progress.at(-1), size)
})

test('surfaces categorized API failures to the upload form', async () => {
  installMocks()
  failInitiate = {
    status: 500,
    body: {
      error: 'R2 denied the request to start the APK upload. Verify the bucket-scoped token permissions.',
      category: 'r2_access_denied',
      stage: 'initiate'
    }
  }
  const file = new File([new Uint8Array(100)], 'failed.apk', {
    type: 'application/vnd.android.package-archive'
  })

  await assert.rejects(
    uploadApkToR2(file, appId, 'app', 'test-token', () => {}, new AbortController().signal),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /R2 denied the request to start the APK upload/)
      assert.equal((error as Error & { category?: string }).category, 'r2_access_denied')
      assert.equal((error as Error & { stage?: string }).stage, 'initiate')
      assert.match(getR2UploadErrorMessage(error), /Failure category: r2_access_denied; step: initiate/)
      return true
    }
  )
  assert.equal(cleanupRequests, 0)
})

test('uploads an Android release to its R2 release object scope', async () => {
  installMocks()
  expectedCompleteSize = 100
  const file = new File([new Uint8Array(100)], 'release.apk', {
    type: 'application/vnd.android.package-archive'
  })
  const result = await uploadApkToR2(file, appId, 'release', 'test-token', () => {}, new AbortController().signal)
  assert.equal(result.key, `apps/${appId}/releases/test-large.apk`)
  assert.equal(result.fileSize, file.size)
})

test('cancels the active part and cleans up the multipart upload', async () => {
  installMocks()
  holdXhrOpen = true
  const file = new File([new Uint8Array(100)], 'cancel.apk', {
    type: 'application/vnd.android.package-archive'
  })
  const controller = new AbortController()
  const upload = uploadApkToR2(file, appId, 'release', 'test-token', () => {}, controller.signal)
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(openedXhrCount, 1)
  controller.abort()

  await assert.rejects(upload, /canceled/i)
  assert.equal(cleanupRequests, 1)
})
