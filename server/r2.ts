import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { S3Client } from '@aws-sdk/client-s3'

export interface ApiRequest {
  method?: string
  headers: { authorization?: string; origin?: string }
  body?: unknown
}

export interface ApiResponse {
  setHeader(name: string, value: string): void
  status(code: number): ApiResponse
  json(body: unknown): ApiResponse
}

export const MAX_APK_SIZE = 500 * 1024 * 1024
export const MULTIPART_PART_SIZE = 16 * 1024 * 1024
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const OBJECT_KEY_PATTERN = /^apps\/([0-9a-f-]{36})\/(apk|releases)\/[a-zA-Z0-9._-]{1,180}$/

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
  }
}

export type ApiFailureStage = 'initiate' | 'part-url' | 'complete' | 'cleanup' | 'unknown'
export type ApiFailureCategory =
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

export function getRequestBody(req: ApiRequest): Record<string, unknown> {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw new ApiError(400, 'A JSON request body is required.')
  }
  return req.body as Record<string, unknown>
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function makeObjectKey(appId: string, scope: 'app' | 'release', fileName: string) {
  if (!isUuid(appId)) throw new ApiError(400, 'Application ID is invalid.')
  const safeName = fileName.toLowerCase().endsWith('.apk')
    ? fileName.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-120)
    : ''
  if (!safeName || safeName === '.apk') throw new ApiError(400, 'Choose a valid APK filename.')
  const directory = scope === 'app' ? 'apk' : 'releases'
  return `apps/${appId}/${directory}/${crypto.randomUUID()}-${safeName}`
}

export function assertObjectKey(value: unknown) {
  if (typeof value !== 'string' || !OBJECT_KEY_PATTERN.test(value)) {
    throw new ApiError(400, 'The R2 object key is invalid.')
  }
  return value
}

export function createR2Client() {
  const endpoint = process.env.R2_ENDPOINT
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  if (!process.env.R2_ACCOUNT_ID || !endpoint || !accessKeyId || !secretAccessKey || !process.env.R2_BUCKET_NAME) {
    throw new ApiError(500, 'R2 server configuration is incomplete.')
  }
  let endpointUrl: URL
  try {
    endpointUrl = new URL(endpoint)
  } catch {
    throw new ApiError(500, 'R2 endpoint configuration is invalid.')
  }
  if (endpointUrl.protocol !== 'https:') throw new ApiError(500, 'R2 endpoint must use HTTPS.')
  return {
    client: new S3Client({
      region: 'auto',
      endpoint: endpointUrl.origin,
      credentials: { accessKeyId, secretAccessKey }
    }),
    bucket: process.env.R2_BUCKET_NAME
  }
}

export function assertUploadOriginAllowed(originHeader: string | undefined) {
  if (!originHeader) throw new ApiError(400, 'The browser upload origin is missing.')
  let origin: string
  try {
    const parsedOrigin = new URL(originHeader)
    if (parsedOrigin.origin !== originHeader || (parsedOrigin.protocol !== 'https:' && parsedOrigin.hostname !== 'localhost' && parsedOrigin.hostname !== '127.0.0.1')) {
      throw new Error('Unsupported origin.')
    }
    origin = parsedOrigin.origin
  } catch {
    throw new ApiError(400, 'The browser upload origin is invalid.')
  }
  const allowedOrigins = [
    ...(process.env.R2_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
    process.env.VITE_APP_URL || '',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ].filter(Boolean).map(value => {
    try { return new URL(value).origin } catch { return '' }
  })
  if (!allowedOrigins.includes(origin)) throw new ApiError(403, 'This website origin is not allowed to upload APKs.')
  return origin
}

export async function requireAdmin(req: ApiRequest): Promise<SupabaseClient> {
  const authorization = req.headers.authorization
  if (!authorization?.startsWith('Bearer ')) throw new ApiError(401, 'Sign in as an ABICode administrator.')
  const token = authorization.slice('Bearer '.length)
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) throw new ApiError(500, 'Supabase server configuration is incomplete.')

  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  })
  const { data: userData, error: userError } = await client.auth.getUser(token)
  if (userError || !userData.user) throw new ApiError(401, 'Your sign-in has expired. Sign in again.')
  const { data: admin, error: adminError } = await client
    .from('abicode_admins')
    .select('user_id')
    .eq('user_id', userData.user.id)
    .maybeSingle()
  if (adminError) {
    console.error('R2 administrator verification failed.', { category: 'supabase_admin_query_failed' })
    throw new ApiError(500, 'Could not verify publisher access.')
  }
  if (!admin) throw new ApiError(403, 'Only an ABICode administrator can upload APK files.')
  return client
}

export async function getPublicSupabaseClient() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) throw new ApiError(500, 'Supabase server configuration is incomplete.')
  return createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  })
}

export function requirePost(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'POST') return true
  res.setHeader('Allow', 'POST')
  res.status(405).json({ error: 'Method not allowed.' })
  return false
}

const providerErrorCategories: Record<string, ApiFailureCategory> = {
  AccessDenied: 'r2_access_denied',
  Forbidden: 'r2_access_denied',
  InvalidAccessKeyId: 'r2_access_denied',
  SignatureDoesNotMatch: 'r2_signature',
  ExpiredToken: 'r2_signature',
  InvalidToken: 'r2_signature',
  CredentialsProviderError: 'configuration',
  NoSuchBucket: 'r2_configuration',
  PermanentRedirect: 'r2_configuration',
  AuthorizationHeaderMalformed: 'r2_configuration',
  NoSuchUpload: 'r2_multipart',
  InvalidPart: 'r2_multipart',
  InvalidPartOrder: 'r2_multipart',
  EntityTooSmall: 'r2_multipart',
  SlowDown: 'r2_unavailable',
  RequestTimeout: 'r2_unavailable',
  ServiceUnavailable: 'r2_unavailable',
  InternalError: 'r2_unavailable',
  ECONNRESET: 'r2_unavailable',
  ETIMEDOUT: 'r2_unavailable',
  ENOTFOUND: 'r2_unavailable'
}

function getErrorField(error: unknown, key: string): unknown {
  if (!error || typeof error !== 'object' || !(key in error)) return undefined
  return (error as Record<string, unknown>)[key]
}

function getProviderErrorCode(error: unknown): string | undefined {
  for (const field of ['name', 'code', 'Code']) {
    const value = getErrorField(error, field)
    if (typeof value === 'string' && providerErrorCategories[value]) return value
  }
  return undefined
}

function getUpstreamStatus(error: unknown): number | undefined {
  const metadata = getErrorField(error, '$metadata')
  const status = metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>).httpStatusCode
    : undefined
  return typeof status === 'number' ? status : undefined
}

function classifyApiError(error: unknown): ApiFailureCategory {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'authentication'
    if (error.status === 403) return 'authorization'
    if (error.status === 400 || error.status === 413) return 'validation'
    if (/configuration|endpoint/i.test(error.message)) return 'configuration'
    return 'request_error'
  }
  const code = getProviderErrorCode(error)
  if (code) return providerErrorCategories[code]
  const status = getUpstreamStatus(error)
  if (status === 401 || status === 403) return 'r2_access_denied'
  if (status && status >= 500) return 'r2_unavailable'
  return 'r2_operation'
}

function getOperationLabel(stage: ApiFailureStage) {
  switch (stage) {
    case 'initiate': return 'start the APK upload'
    case 'part-url': return 'prepare an APK upload part'
    case 'complete': return 'complete the APK upload'
    case 'cleanup': return 'clean up an incomplete APK upload'
    default: return 'perform the requested APK operation'
  }
}

function getSafeFailureMessage(category: ApiFailureCategory, stage: ApiFailureStage) {
  const operation = getOperationLabel(stage)
  switch (category) {
    case 'r2_access_denied':
      return `R2 denied the request to ${operation}. Verify the bucket-scoped token permissions.`
    case 'r2_signature':
      return `R2 could not validate the request to ${operation}. Verify the server-side R2 endpoint and credential configuration.`
    case 'r2_configuration':
      return `R2 rejected the bucket or endpoint configuration while attempting to ${operation}.`
    case 'configuration':
      return `R2 configuration prevented the request to ${operation}. Check the server-side R2 variables and bucket settings.`
    case 'r2_multipart':
      return `R2 rejected the multipart state while attempting to ${operation}. Start a new upload and retry.`
    case 'r2_unavailable':
      return `R2 was unavailable while attempting to ${operation}. Try again.`
    default:
      return `R2 could not ${operation}. Try again.`
  }
}

export function sendApiError(res: ApiResponse, error: unknown, stage: ApiFailureStage = 'unknown') {
  const category = classifyApiError(error)
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message, category, stage })
    return
  }
  const providerCode = getProviderErrorCode(error)
  const upstreamStatus = getUpstreamStatus(error)
  console.error('R2 API operation failed.', { stage, category, providerCode, upstreamStatus })
  res.status(500).json({ error: getSafeFailureMessage(category, stage), category, stage })
}
