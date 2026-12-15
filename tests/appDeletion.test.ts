import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getSupabaseIconStoragePath, isSafeSupabaseStoragePath } from '../server/appDeletion'

const supabaseUrl = 'https://project.supabase.co'

test('accepts only safe relative Supabase object paths', () => {
  assert.equal(isSafeSupabaseStoragePath('releases/app-id/171234-app.apk'), true)
  assert.equal(isSafeSupabaseStoragePath('../other-app/app.apk'), false)
  assert.equal(isSafeSupabaseStoragePath('/absolute/path.apk'), false)
  assert.equal(isSafeSupabaseStoragePath('icons\\private.png'), false)
})

test('extracts only ABICode icon paths from this Supabase bucket', () => {
  assert.equal(
    getSupabaseIconStoragePath(
      `${supabaseUrl}/storage/v1/object/public/app-releases/icons/app-mark.png`,
      supabaseUrl,
      'app-releases'
    ),
    'icons/app-mark.png'
  )
  assert.equal(
    getSupabaseIconStoragePath('https://external.example/icons/mark.png', supabaseUrl, 'app-releases'),
    null
  )
  assert.equal(
    getSupabaseIconStoragePath(
      `${supabaseUrl}/storage/v1/object/public/other-bucket/icons/mark.png`,
      supabaseUrl,
      'app-releases'
    ),
    null
  )
  assert.equal(
    getSupabaseIconStoragePath(
      `${supabaseUrl}/storage/v1/object/public/app-releases/icons/%2E%2E/other.png`,
      supabaseUrl,
      'app-releases'
    ),
    null
  )
})
