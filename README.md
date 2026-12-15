# ABICode

ABICode is a responsive software publishing website with a public application directory and an authenticated publisher dashboard. It is designed to publish Android APK releases, show version notes, and generate a QR code for each app page.

## Included

- Responsive ABICode homepage and application directory
- App detail pages with release notes and QR code
- Publisher sign-in through Supabase Auth
- Admin dashboard to create/edit web, Android, and combined apps; upload app APKs and releases to private Cloudflare R2 storage
- Supabase SQL migration with RLS policies and public APK storage bucket
- SVG brand mark, wordmark, favicon and touch icon
- Vercel SPA rewrite configuration

## 1. Requirements

- Node.js 20 LTS (or a current supported Node.js release)
- npm
- A dedicated Supabase project for ABICode (recommended)

Do not connect this platform to the IdeaMine production Supabase project unless you deliberately want both products to share one backend. The included migration creates ABICode-specific tables and a storage bucket.

## 2. Install and run

```bash
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

Without Supabase credentials, the site runs without published app data. The admin dashboard and actual publishing are disabled until Supabase is configured.

`npm run dev` starts Vite only; its `/api/` requests return 404. To test APK uploads and other serverless API routes locally, install and authenticate the Vercel CLI, then run `npm run dev:vercel` from the repository root. This serves the frontend and API routes at `http://localhost:3000`.

## 3. Configure Supabase

1. Create a new Supabase project for ABICode.
2. Open **Project Settings → API** (or API Keys).
3. Copy the Project URL and the publishable/anon client key.
4. Put them in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```

Only use the public anon/publishable key in this browser application. **Never put a service-role key or secret key in `VITE_` variables.**

5. Open the Supabase SQL Editor.
6. Paste and run `supabase/migrations/20261214000100_abicode_platform.sql`.
7. In Supabase **Authentication → Users**, create an account for `matidaniel378@gmail.com` and confirm the email. If the account already exists, confirm it before continuing.
8. Apply `supabase/migrations/20261214000200_configure_abicode_owner.sql` in the SQL Editor. It idempotently adds only the confirmed account matching the owner email to `abicode_admins`, and fails clearly if that account does not exist or is not confirmed. If you have not applied the initial schema yet, apply `20261214000100_abicode_platform.sql` first.
9. Apply `supabase/migrations/20261214000300_secure_abicode_admin_read.sql` in the SQL Editor to grant authenticated users read access only to their own admin record. This migration grants no user write access to the admin table.
10. Apply `supabase/migrations/20261215000100_app_delivery_and_slug_rules.sql` to align slug validation and add delivery metadata. It reuses the existing `app-releases` bucket and does not change storage or database security policies.
11. Apply `supabase/migrations/20261216000100_r2_apk_metadata.sql` to add R2 provider metadata. Existing Supabase storage paths remain unchanged.
12. Sign in at `/admin`. The admin role is stored against the Supabase Auth user ID, so it persists across sign-outs and refreshes. No UUID lookup or password in SQL is needed.

Only the verified account matching the configured owner email is promoted by this migration. It does not grant admin access during public signup. Database RLS policies, existing Supabase Storage policies, and server-side R2 admin checks enforce publishing access; frontend checks only control dashboard presentation.

## 4. Configure private R2 APK storage

APK uploads and downloads use a private Cloudflare R2 bucket. Keep the bucket private; the site issues five-minute signed download URLs only after checking that the application or release is published.

Create or reuse the `abicode-apks` bucket, then create an R2 API token with **Object Read & Write** scoped to that bucket. The API does not change bucket configuration, so the token does not need account-wide Admin permissions. Configure CORS manually as described below. Do not put R2 credentials in `VITE_` variables or commit them.

Set these variables in the local `.env` and in Vercel Project Settings → Environment Variables. The server requires the five `R2_*` credentials/configuration values below and the Supabase URL and anon key above. `R2_ALLOWED_ORIGINS` is strongly recommended; `VITE_APP_URL` is also accepted as an origin. `R2_PUBLIC_BASE_URL` is optional and unused (downloads use signed URLs).

```env
R2_ACCOUNT_ID=<cloudflare-account-id>
R2_ACCESS_KEY_ID=<bucket-scoped-access-key-id>
R2_SECRET_ACCESS_KEY=<bucket-scoped-secret-access-key>
R2_BUCKET_NAME=abicode-apks
R2_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com
R2_PUBLIC_BASE_URL=
R2_ALLOWED_ORIGINS=https://abicode1.vercel.app,https://abicode-apk.vercel.app,https://abicode-apk-abicode1.vercel.app,https://abicode-apk-git-main-abicode1.vercel.app,http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000
```

The production aliases above were verified on the linked Vercel project; deployment-specific URLs change and are intentionally not listed. Add any custom domain or preview origin that administrators will actually use. Origins must be exact (scheme and host, no trailing slash). Local Vite development uses port 5173; `vercel dev` uses port 3000.

Configure this CORS policy in the R2 bucket's **Settings → CORS Policy**. The API checks the request origin against `R2_ALLOWED_ORIGINS`, but does not change bucket configuration. The `ETag` response header is required to complete multipart uploads:

```json
[
  {
    "AllowedOrigins": [
      "https://abicode1.vercel.app",
      "https://abicode-apk.vercel.app",
      "https://abicode-apk-abicode1.vercel.app",
      "https://abicode-apk-git-main-abicode1.vercel.app",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:3000",
      "http://127.0.0.1:3000"
    ],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Apply `supabase/migrations/20261216000100_r2_apk_metadata.sql` in the Supabase SQL Editor before publishing any R2-backed records. It adds provider metadata with a `supabase` default, leaving existing storage paths and APK metadata unchanged.

Vercel automatically discovers the root-level `api/` TypeScript files as Node.js Functions. The routes include `/api/apps/delete`, `/api/r2/multipart/initiate`, `/api/r2/multipart/part-url`, `/api/r2/multipart/complete`, `/api/r2/multipart/cleanup`, and `/api/r2/download`; the SPA rewrite does not replace these function routes.

### Test the API locally

Install/authenticate the Vercel CLI if needed, then from the repository root run:

```bash
npm run dev:vercel
```

It serves the frontend and API routes at `http://localhost:3000`. To confirm Vercel routed a request to the function (GET is intentionally unsupported), use a second terminal:

```powershell
curl.exe -i http://localhost:3000/api/r2/multipart/initiate
```

An HTTP `405 Method Not Allowed` response with `Allow: POST` confirms the API route is active; an HTML SPA response does not. For a real upload, configure the local `.env` values above and the Supabase variables, sign in as an ABICode admin at `http://localhost:3000/admin`, and upload a valid APK to a published Android test application. Confirm the app record has the R2 object key/provider and file metadata, then open its public app page and test **Install / Download APK**. A successful download is served by a signed URL that expires after 300 seconds. APK bytes travel directly from the browser to R2 in 16 MiB multipart chunks (up to 500 MiB); existing Supabase-hosted APKs remain supported.

## 5. Publish your first app

1. Sign in at `/admin`.
2. Choose **New application** and enter the app name, URL slug, tagline, description, category and platforms. Select Web Application, Android Application, or Web + Android and fill in the required website/APK distribution details. New slugs are generated from the name until you edit the slug directly.
3. Save the app. Its landing page is available at `/apps/<slug>`.
4. Choose **Release APK** on that app.
5. Enter version/build number and release notes.
6. Select the `.apk` generated by EAS and upload it.
7. The latest published release appears on `/apps` and `/apps/<slug>`.
8. Share the app page URL or its QR code.

App APKs and release APKs upload to R2. Existing Supabase-hosted releases remain downloadable.

Use **Edit** beside an application to load and update its current details. The current publication state and APK are retained unless you change them or upload a replacement. **Delete Permanently** opens a confirmation naming the application. The server verifies administrator access, unpublishes the app, removes only unshared ABICode-managed files, and then deletes the app record; release rows are removed by the existing `ON DELETE CASCADE` relationship. If any file cleanup fails, the app stays unpublished and its record remains so you can resolve the reported error and retry.

## 6. Deploy to Vercel

1. Push this project to a GitHub repository you own.
2. Import the repository in Vercel.
3. Framework preset: **Vite**.
4. Build command: `npm run build`.
5. Output directory: `dist`.
6. Add these environment variables in Vercel Project Settings → Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME`
   - `R2_ENDPOINT`
   - `R2_ALLOWED_ORIGINS` (recommended; exact production/custom/preview origins)
   - `VITE_APP_URL` (recommended canonical site origin)
   - `R2_PUBLIC_BASE_URL` (optional; not used by signed downloads)
7. Deploy.

`vercel.json` includes an SPA rewrite so `/apps/ideamine` and `/admin` work on refresh.

Vercel discovers the `api/` routes automatically; no manual function routing configuration is needed. After changing Vercel environment variables, redeploy for the changes to take effect.

## 7. Build locally

```bash
npm test
npm run typecheck
npm run build
npm run preview
```

### Windows development startup

The project uses the official Rollup WASM implementation on all platforms to avoid loading a native Rollup addon. This addresses Windows Code Integrity policies that block the optional `.node` addon without disabling or bypassing those protections. `npm install` applies the configured Rollup override. If an organization policy blocks Node or WASM execution more broadly, ask the device administrator for an approved allowlisting decision; do not disable the policy.

## 8. Brand assets

- `public/abicode-logo.svg` — horizontal wordmark
- `public/abicode-mark.svg` — square brand mark / touch icon
- `public/favicon.svg` — browser favicon

Colors:
- Forest green `#315D46`
- Warm cream `#F5F0E5`
- Burgundy `#754052`
- Sage `#A7BCA4`
- Charcoal `#26352C`

## Important production notes

- The browser client only receives the Supabase public anon/publishable key. RLS policies protect publisher actions.
- Create admin users yourself through Supabase Auth and explicitly add their UUID to `abicode_admins`.
- The included admin dashboard does not offer public signup or password reset. Manage publisher accounts through Supabase Auth.
- APKs in the public storage bucket are publicly downloadable by design. Do not upload private or confidential builds.
- App icons use public URLs. The included icon upload path is in the same public bucket.
- This is a working first version, not a replacement for Google Play distribution. Android may ask users to allow installation from their browser.
- Before public launch, test admin access, unauthorized access, app creation, APK upload/download, mobile layouts, and a clean Vercel deployment.
