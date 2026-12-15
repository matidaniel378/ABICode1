import assert from 'node:assert/strict'
import test from 'node:test'
import { getApkDownloadUrl } from '../src/apkDownloads'

test('keeps existing Supabase APK downloads on the Supabase signer', async () => {
  let signedPath = ''
  const url = await getApkDownloadUrl({
    path: 'releases/app-id/latest.apk',
    provider: 'supabase',
    scope: 'release',
    recordId: 'release-id'
  }, async path => {
    signedPath = path
    return 'https://supabase.test/signed-apk'
  }, async () => {
    throw new Error('R2 endpoint must not be used for Supabase files.')
  })

  assert.equal(signedPath, 'releases/app-id/latest.apk')
  assert.equal(url, 'https://supabase.test/signed-apk')
})

test('requests temporary R2 links using the published record reference', async () => {
  let requestedPath = ''
  let requestedBody = ''
  const url = await getApkDownloadUrl({
    path: 'apps/app-id/apk/app.apk',
    provider: 'r2',
    scope: 'app',
    recordId: '123e4567-e89b-42d3-a456-426614174000'
  }, async () => {
    throw new Error('Supabase signer must not be used for R2 files.')
  }, async (input, init) => {
    requestedPath = String(input)
    requestedBody = String(init?.body)
    return Response.json({ signedUrl: 'https://r2.test/temporary-signed-download' })
  })

  assert.equal(requestedPath, '/api/r2/download')
  assert.deepEqual(JSON.parse(requestedBody), {
    scope: 'app',
    recordId: '123e4567-e89b-42d3-a456-426614174000'
  })
  assert.equal(url, 'https://r2.test/temporary-signed-download')
})
