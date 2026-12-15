import assert from 'node:assert/strict'
import test from 'node:test'
import { S3Client } from '@aws-sdk/client-s3'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resolvePublishedR2Object, signR2Download } from '../server/r2Download'

const appId = '123e4567-e89b-42d3-a456-426614174000'

function fakeSupabase(records: Record<string, Array<{ data: unknown; error: null }>>) {
  const calls: Record<string, number> = {}
  return {
    from(table: string) {
      const query = {
        select() { return query },
        eq() { return query },
        async maybeSingle() {
          const index = calls[table] || 0
          calls[table] = index + 1
          return records[table]?.[index] || { data: null, error: null }
        }
      }
      return query
    }
  } as unknown as SupabaseClient
}

test('resolves a published R2 app file for signed download', async () => {
  const client = fakeSupabase({
    apps: [{
      data: {
        id: appId,
        apk_file_path: `apps/${appId}/apk/app.apk`,
        apk_storage_provider: 'r2',
        apk_file_name: 'app.apk'
      },
      error: null
    }]
  })
  const object = await resolvePublishedR2Object(client, 'app', appId)
  assert.equal(object.key, `apps/${appId}/apk/app.apk`)
  assert.equal(object.fileName, 'app.apk')
})

test('requires a published release and its parent app before issuing a signed URL', async () => {
  const releaseId = '223e4567-e89b-42d3-a456-426614174000'
  const client = fakeSupabase({
    app_releases: [{
      data: {
        id: releaseId,
        app_id: appId,
        file_path: `apps/${appId}/releases/v1.apk`,
        file_storage_provider: 'r2',
        file_name: 'v1.apk'
      },
      error: null
    }],
    apps: [{ data: null, error: null }]
  })
  await assert.rejects(resolvePublishedR2Object(client, 'release', releaseId), /not found/i)
})

test('does not issue R2 links for records still using Supabase storage', async () => {
  const client = fakeSupabase({
    apps: [{
      data: {
        id: appId,
        apk_file_path: `apps/${appId}/apk/legacy.apk`,
        apk_storage_provider: 'supabase',
        apk_file_name: 'legacy.apk'
      },
      error: null
    }]
  })
  await assert.rejects(resolvePublishedR2Object(client, 'app', appId), /not found/i)
})

test('signs a private APK download for a short attachment response', async () => {
  const client = new S3Client({
    region: 'auto',
    endpoint: 'https://test-account.r2.cloudflarestorage.com',
    credentials: { accessKeyId: 'test-access-key', secretAccessKey: 'test-secret-key' }
  })
  const url = new URL(await signR2Download(
    client,
    'abicode-apks',
    `apps/${appId}/apk/app.apk`,
    'my app.apk'
  ))
  assert.equal(url.searchParams.get('X-Amz-Expires'), '300')
  assert.equal(url.searchParams.get('response-content-disposition'), 'attachment; filename="my-app.apk"')
  assert.ok(url.searchParams.has('X-Amz-Signature'))
  client.destroy()
})
