import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Boxes, Check, ChevronDown, Code2, ExternalLink, Github, Globe2, LayoutDashboard, LogOut, Menu, Package, Plus, QrCode, ShieldCheck, Smartphone, Sparkles, Trash2, UploadCloud, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { isSupabaseConfigured, supabase, APK_BUCKET } from './supabase'
import { isValidApk, isValidHttpUrl, MAX_APK_SIZE, SLUG_PATTERN, slugFromName } from './appValidation'
import { getApkDownloadUrl } from './apkDownloads'
import { deleteR2Object, getR2UploadErrorMessage, getR2UploadFailureContext, uploadApkToR2, type R2UploadProgress, type R2UploadScope, type R2UploadResult } from './r2Upload'
import type { AppRecord, DeliveryType, ReleaseRecord } from './types'

function Brand({ light = false }: { light?: boolean }) {
  return <Link to="/" className={`brand ${light ? 'brand-light' : ''}`}><img src="/abicode-mark.svg" alt="" /><span>ABI<span>Code</span></span></Link>
}
function Header() {
  const [open, setOpen] = useState(false)
  return <header className="site-header"><div className="container nav-wrap"><Brand /><nav id="primary-navigation" className={open ? 'nav-links nav-open' : 'nav-links'}>
    <NavLink to="/apps" onClick={() => setOpen(false)}>Applications</NavLink><Link to="/#about" onClick={() => setOpen(false)}>About</Link><Link to="/#contact" onClick={() => setOpen(false)}>Contact</Link>
  </nav><div className="nav-actions"><button type="button" className="menu-toggle" aria-controls="primary-navigation" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'}>{open ? <X/> : <Menu/>}</button></div></div></header>
}
function Footer() {
  return <footer className="footer"><div className="container footer-inner"><div><Brand/><p>Independent software. Thoughtfully built.</p></div><div className="footer-right"><Link to="/admin" aria-label="ABICode publisher sign in, copyright 2026" style={{ color: 'inherit', fontWeight: 400 }}>© 2026 ABICode</Link></div></div></footer>
}
function AppIcon({ app, size = 'large' }: { app: AppRecord; size?: 'small' | 'large' }) {
  return <div className={`app-icon ${size}`}>{app.icon_url ? <img src={app.icon_url} alt={`${app.name} icon`}/> : <span>{app.name.slice(0,1).toUpperCase()}</span>}</div>
}
function useApps() {
  const [apps, setApps] = useState<AppRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const refresh = async () => {
    if (!supabase) return
    setLoading(true)
    const { data, error } = await supabase.from('apps').select('*, releases:app_releases(*)').eq('is_published', true).order('created_at', { ascending: false })
    if (error) setError(error.message)
    else setApps((data || []).map((a: any) => ({ ...a, releases: (a.releases || []).filter((r: ReleaseRecord) => r.is_published).sort((x: ReleaseRecord, y: ReleaseRecord) => Number(y.is_latest)-Number(x.is_latest)) })))
    setLoading(false)
  }
  useEffect(() => { void refresh() }, [])
  return { apps, loading, error, refresh }
}
function Home() {
  const { apps, loading, error } = useApps()
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#about' || hash === '#contact') document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  return <><Header/><main>
    <section className="hero"><div className="container hero-grid">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot"/> INDEPENDENT SOFTWARE STUDIO</div>
        <h1>Ideas become<br/><em>something real.</em></h1>
        <p className="hero-lede">ABICode is where useful software is imagined, built, and shared. Explore the projects and applications made to solve real problems.</p>
        <div className="hero-actions"><a className="text-link" href="#about">Discover ABICode <ArrowUpRight size={16}/></a></div>
        <div className="hero-note"><span className="note-line"/>Built with curiosity. Shared with purpose.</div>
      </div>
      <div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-core"><img src="/abicode-mark.svg" alt=""/></div><div className="floating-card card-code"><Code2 size={17}/><span>Build with intent</span></div><div className="floating-card card-app"><Smartphone size={17}/><span>Made for people</span></div><div className="art-caption">A home for what we build.</div></div>
    </div></section>
    <section className="section apps-section" id="applications"><div className="container">
      <div className="section-heading"><div><div className="eyebrow">APPLICATIONS, ALL IN ONE PLACE</div><h2>Find what <em>fits.</em></h2><p className="marketplace-intro">Explore published web applications and Android apps. Open tools in your browser or download them to your device.</p></div></div>
      {loading ? <p className="marketplace-state">Loading published applications...</p> : error ? <div className="notice notice-error">{error}</div> : apps.length ? <div className="app-grid">{apps.slice(0, 3).map(app => <AppCard key={app.id} app={app}/>)}</div> : <div className="marketplace-empty"><Package size={22}/><p>New applications will be listed here as they are published.</p><Link className="text-link" to="/apps">Browse all applications <ArrowRight size={15}/></Link></div>}
    </div></section>
    <section className="section about-page" id="about">
      <div className="container">
        <header className="about-heading">
          <div className="eyebrow">ABOUT ABICODE</div>
          <h2>About ABICode</h2>
          <p className="about-tagline"><strong>Independent software. Thoughtfully built.</strong></p>
        </header>
        <div className="about-intro">
          <p>ABICode started with a simple idea: software should have a place where people can discover it, access it, and make it part of their everyday lives.</p>
          <p>I'm Abenezer Tegenu, an independent software developer from Ethiopia. I created ABICode as a home for the applications I build and the ideas I bring to life through technology.</p>
          <p>As a developer, I believe building software is only part of the journey. Making it accessible to the people who might find it useful matters just as much. That's why I created ABICode: a dedicated platform where my applications can be introduced, shared, updated, and downloaded in one place.</p>
        </div>
        <div className="about-chapters">
          <article className="about-chapter">
            <h2>Why I built it</h2>
            <p>I wanted something of my own. Not just another collection of download links, but a proper place to present the work behind each application and make it easier for people to find the software they need.</p>
            <p>ABICode is also part of my journey as a developer. Every application represents an idea, a problem to solve, and an opportunity to build something useful.</p>
          </article>
          <article className="about-chapter">
            <h2>Who's behind it?</h2>
            <p>My name is Abenezer Tegenu. I'm a developer based in Ethiopia, working toward building practical software through creativity, curiosity, and continuous learning.</p>
            <p>ABICode is independently developed and maintained by me. It represents my commitment to turning ideas into working products and making those products available to others.</p>
          </article>
          <article className="about-chapter">
            <h2>Looking ahead</h2>
            <p>ABICode will continue to grow alongside the applications built under it. New projects, improvements, and releases will find their place here.</p>
            <p>Thank you for taking the time to explore what I'm building.</p>
          </article>
        </div>
        <div className="about-signature">
          <strong>Abenezer Tegenu</strong>
          <span>Founder &amp; Independent Developer, ABICode</span>
          <span>Ethiopia</span>
        </div>
      </div>
    </section>
    <section className="section contact-section" id="contact"><div className="container about-grid"><div><div className="eyebrow">CONTACT</div><h2>Get in <em>touch.</em></h2></div><div className="about-text"><p>For questions about ABICode or its applications, contact us directly.</p><p><strong>Email</strong><br/><a className="text-link" href="mailto:matidaniel378@gmail.com">matidaniel378@gmail.com</a></p><p><strong>Phone</strong><br/><a className="text-link" href="tel:+251983080263">+251983080263</a></p></div></div></section>
  </main><Footer/></>
}
function AppCard({ app }: { app: AppRecord }) {
  const release = app.releases?.find(r => r.is_latest) || app.releases?.[0]
  return <Link to={`/apps/${app.slug}`} className="app-card"><div className="app-card-top"><AppIcon app={app}/><span className="category">{app.category}</span></div><h3>{app.name}</h3><p>{app.tagline}</p><div className="app-card-bottom"><span>{release ? `v${release.version}` : 'Coming soon'}</span><span className="round-arrow"><ArrowUpRight size={16}/></span></div></Link>
}
function AppsPage() {
  const { apps, loading, error } = useApps()
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => apps.filter(a => `${a.name} ${a.tagline} ${a.category}`.toLowerCase().includes(search.toLowerCase())), [apps, search])
  return <><Header/><main className="page-main"><div className="container"><div className="page-intro"><div className="eyebrow">APPLICATION DIRECTORY</div><h1>Tools for the <em>real world.</em></h1><p>Explore applications built and published by ABICode.</p></div><div className="search-row"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search applications..." aria-label="Search applications"/><span>{filtered.length} {filtered.length === 1 ? 'application' : 'applications'}</span></div>{!isSupabaseConfigured && <div className="notice"><Sparkles size={17}/> Connect Supabase to see applications published to ABICode.</div>}{error && <div className="notice notice-error">{error}</div>}{loading ? <p>Loading applications...</p> : filtered.length ? <div className="app-grid directory-grid">{filtered.map(a => <AppCard key={a.id} app={a}/>)}</div> : <div className="empty-state"><Package size={32}/><h3>No applications found</h3><p>Try another search term.</p></div>}</div></main><Footer/></>
}
async function getDownloadUrl(path: string) {
  if (!supabase) return null
  const { data } = await supabase.storage.from(APK_BUCKET).createSignedUrl(path, 60 * 10, { download: true })
  return data?.signedUrl || null
}
function getDeliveryType(app: AppRecord): DeliveryType {
  if (app.delivery_type) return app.delivery_type
  if (!app.website_url) return 'android'
  return app.platform.some(platform => platform.toLowerCase() === 'android') ? 'web_android' : 'web'
}
function AppDetails() {
  const { slug } = useParams()
  const { apps } = useApps()
  const app = apps.find(a => a.slug === slug)
  const release = app?.releases?.find(r => r.is_latest) || app?.releases?.[0]
  const [busy, setBusy] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const url = typeof window !== 'undefined' ? window.location.href : ''
  const download = async (
    path: string | null | undefined,
    provider: 'supabase' | 'r2' | null | undefined,
    scope: 'app' | 'release',
    recordId: string
  ) => {
    if (!path) { setDownloadError('The publisher has not uploaded an APK for this application yet.'); return }
    setBusy(true); setDownloadError('')
    try {
      const signed = await getApkDownloadUrl({ path, provider, scope, recordId }, getDownloadUrl)
      if (signed) window.location.href = signed
      else setDownloadError('Could not create a download link. Check the storage configuration.')
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Could not create a download link.')
    }
    setBusy(false)
  }
  if (!app) return <><Header/><main className="page-main"><div className="container empty-state"><h2>Application not found</h2><Link className="text-link" to="/apps">Back to applications</Link></div></main><Footer/></>
  const deliveryType = getDeliveryType(app)
  const supportsWeb = deliveryType !== 'android'
  const supportsAndroid = deliveryType !== 'web'
  return <><Header/><main className="page-main"><div className="container"><Link className="back-link" to="/apps">← All applications</Link><div className="detail-layout"><div className="detail-main"><div className="detail-title"><AppIcon app={app}/><div><div className="eyebrow">{app.category}</div><h1>{app.name}</h1><p>{app.tagline}</p></div></div><div className="detail-panel"><h2>About this application</h2><p>{app.description}</p><div className="feature-points"><span><Check size={16}/> Thoughtfully designed</span><span><Check size={16}/> Built for everyday use</span><span><Check size={16}/> Published by ABICode</span></div></div><div className="detail-panel"><h2>{release ? 'Latest release' : 'Get the application'}</h2>{release && <><div className="release-head"><strong>Version {release.version}</strong><span>{new Date(release.created_at).toLocaleDateString()}</span></div><p className="release-notes">{release.release_notes || 'Release notes have not been added.'}</p></>}{supportsWeb && app.website_url && <a className="button button-primary" href={app.website_url} target="_blank" rel="noreferrer"><ExternalLink size={17}/> Open Application</a>}{supportsAndroid && (app.apk_download_url ? <a className="button button-primary" href={app.apk_download_url} target="_blank" rel="noreferrer"><ArrowDownToLine size={17}/> Install / Download APK</a> : app.apk_file_path ? <button className="button button-primary" onClick={() => void download(app.apk_file_path, app.apk_storage_provider, 'app', app.id)} disabled={busy}>{busy ? 'Preparing download...' : <><ArrowDownToLine size={17}/> Install / Download APK</>}</button> : release?.file_path ? <button className="button button-primary" onClick={() => void download(release.file_path, release.file_storage_provider, 'release', release.id)} disabled={busy}>{busy ? 'Preparing download...' : <><ArrowDownToLine size={17}/> Download Android APK</>}</button> : <p className="helper-text">APK download will be available when the publisher adds an Android distribution source.</p>)}{downloadError && <p className="form-error">{downloadError}</p>}{supportsWeb && !app.website_url && <p className="helper-text">A website URL has not been added yet.</p>}{!release && !supportsAndroid && <p>No published releases yet.</p>}</div></div><aside className="detail-aside"><div className="qr-panel"><div className="eyebrow">GET THE APP</div><div className="qr-frame"><QRCodeSVG value={url} size={180} level="M" includeMargin/></div><strong>Scan to open this page</strong><p>Open your phone camera and scan the code to visit this application page.</p></div><div className="meta-panel"><div><span>Platform</span><strong>{app.platform.join(', ')}</strong></div><div><span>Category</span><strong>{app.category}</strong></div><div><span>Publisher</span><strong>ABICode</strong></div></div></aside></div></div></main><Footer/></>
}
type ApplicationForm = {
  name: string
  slug: string
  tagline: string
  description: string
  category: string
  platform: string
  delivery_type: DeliveryType
  website_url: string
  apk_source: 'upload' | 'url'
  apk_file_path: string | null
  apk_storage_provider: 'supabase' | 'r2'
  apk_file_name: string | null
  apk_file_size: number | null
  apk_download_url: string
  is_published: boolean
}
function newApplicationForm(): ApplicationForm {
  return {
    name: '', slug: '', tagline: '', description: '', category: 'Productivity',
    platform: 'Android', delivery_type: 'android', website_url: '', apk_source: 'upload',
    apk_file_path: null, apk_storage_provider: 'supabase', apk_file_name: null,
    apk_file_size: null, apk_download_url: '', is_published: true
  }
}
function AdminLogin({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return setError('Add your Supabase URL and anon/publishable key to .env first.')
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message); else onLogin()
    setBusy(false)
  }
  return <div className="login-wrap"><div className="login-card"><Brand/><div className="eyebrow">PUBLISHER ACCESS</div><h1>Welcome <em>back.</em></h1><p>Sign in to manage applications and releases.</p>{!isSupabaseConfigured && <div className="notice notice-error">Supabase is not configured. Add your environment variables to enable publisher access.</div>}<form onSubmit={submit}><label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Your password"/></label>{error && <p className="form-error">{error}</p>}<button className="button button-primary full" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'} <ArrowRight size={16}/></button></form><Link className="back-link" to="/">← Back to website</Link></div></div>
}
function AdminSidebar({ email, onSignOut }: { email?: string; onSignOut: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false)
  return <aside className={`admin-sidebar${menuOpen ? ' admin-sidebar-open' : ''}`}>
    <div className="admin-sidebar-header">
      <Brand/>
      <button className="admin-menu-toggle" type="button" aria-controls="admin-navigation" aria-expanded={menuOpen} aria-label={menuOpen ? 'Close publisher menu' : 'Open publisher menu'} onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X size={19}/> : <Menu size={19}/>}
      </button>
    </div>
    <nav className="admin-navigation" id="admin-navigation">
      <div className="admin-label">PUBLISHER</div>
      <div className="admin-side-active"><LayoutDashboard size={17}/> Overview</div>
      <Link to="/" className="admin-side-link" onClick={() => setMenuOpen(false)}><Globe2 size={17}/> View website</Link>
    </nav>
    <div className="admin-side-bottom"><span>{email}</span><button type="button" onClick={onSignOut}><LogOut size={16}/> Sign out</button></div>
  </aside>
}
function ApkTransferProgress({ progress, onCancel }: { progress: R2UploadProgress; onCancel: () => void }) {
  const percent = Math.floor(progress.uploadedBytes / progress.totalBytes * 100)
  return <div className="apk-transfer-progress" role="status">
    <div><span>Uploading APK</span><strong>{percent}%</strong></div>
    <progress value={progress.uploadedBytes} max={progress.totalBytes} aria-label={`APK upload ${percent}% complete`}/>
    <button type="button" className="button button-outline button-small" onClick={onCancel}>Cancel upload</button>
  </div>
}
function Admin() {
  const [session, setSession] = useState<any>(null)
  const [authorized, setAuthorized] = useState(false)
  const [apps, setApps] = useState<AppRecord[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<AppRecord | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<AppRecord | null>(null)
  const [form, setForm] = useState<ApplicationForm>(newApplicationForm)
  const [slugCustomized, setSlugCustomized] = useState(false)
  const [releaseApp, setReleaseApp] = useState<AppRecord | null>(null)
  const [release, setRelease] = useState({ version:'1.0.0', build_number:'1', release_notes:'' })
  const [apk, setApk] = useState<File | null>(null)
  const [appApk, setAppApk] = useState<File | null>(null)
  const [icon, setIcon] = useState<File | null>(null)
  const [uploadProgress, setUploadProgress] = useState<R2UploadProgress | null>(null)
  const uploadAbortController = useRef<AbortController | null>(null)
  const nav = useNavigate()
  const uploadApk = async (file: File, appId: string, scope: R2UploadScope): Promise<R2UploadResult> => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.auth.getSession()
    if (error) throw new Error(error.message)
    if (!data.session?.access_token) throw new Error('Your session expired. Sign in again.')
    const controller = new AbortController()
    uploadAbortController.current = controller
    try {
      return await uploadApkToR2(file, appId, scope, data.session.access_token, setUploadProgress, controller.signal)
    } finally {
      if (uploadAbortController.current === controller) uploadAbortController.current = null
      setUploadProgress(null)
    }
  }
  const cleanupR2Object = async (key: string) => {
    if (!supabase) return
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session?.access_token) {
      console.error('Could not authenticate R2 cleanup.', { category: 'authentication', stage: 'cleanup' })
      return
    }
    await deleteR2Object(key, data.session.access_token).catch(cleanupError => {
      console.error('Could not remove an unreferenced R2 APK.', getR2UploadFailureContext(cleanupError))
    })
  }
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({data}) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const load = async () => {
    if (!supabase || !session) return
    setBusy(true); setError('')
    const { data, error } = await supabase.from('apps').select('*, releases:app_releases(*)').order('created_at', {ascending:false})
    if (error) setError(error.message)
    else setApps((data || []) as AppRecord[])
    setBusy(false)
  }
  useEffect(() => { if (session) void load() }, [session])
  useEffect(() => {
    if (!session || !supabase) { setAuthorized(false); return }
    supabase.from('abicode_admins').select('user_id').eq('user_id', session.user.id).maybeSingle()
      .then(({data, error}) => { setAuthorized(Boolean(data)); if (error) setError(error.message); if (!data && !error) setError('This account is signed in but is not an ABICode admin. Only an authorized administrator can grant publisher access.') })
  }, [session])
  const signOut = async () => { await supabase?.auth.signOut(); setSession(null); nav('/') }
  const openNew = () => { setEditing(null); setForm(newApplicationForm()); setSlugCustomized(false); setIcon(null); setAppApk(null); setShowForm(true) }
  const saveApp = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase) return
    setError(''); setMessage('')
    const name = form.name.trim()
    const tagline = form.tagline.trim()
    const description = form.description.trim()
    const category = form.category.trim()
    const rawPlatforms = form.platform.split(',')
    const platforms = rawPlatforms.map(platform => platform.trim()).filter(Boolean)
    if (!name || !tagline || !description || !category) {
      setError('Application name, tagline, description, and category are required.')
      return
    }
    if (!platforms.length || platforms.length !== rawPlatforms.length) {
      setError('Enter one or more supported platforms separated by commas.')
      return
    }
    if (new Set(platforms.map(platform => platform.toLowerCase())).size !== platforms.length) {
      setError('Each supported platform can only be listed once.')
      return
    }
    if (!['web', 'android', 'web_android'].includes(form.delivery_type)) {
      setError('Choose a valid application delivery type.')
      return
    }
    if (!SLUG_PATTERN.test(form.slug)) { setError('Use lowercase letters and numbers separated by single hyphens for the URL slug.'); return }
    const needsWebsite = form.delivery_type !== 'android'
    const needsAndroid = form.delivery_type !== 'web'
    const websiteUrl = form.website_url.trim()
    const apkUrl = form.apk_download_url.trim()
    if (needsWebsite && !isValidHttpUrl(websiteUrl)) { setError('Enter a valid website URL beginning with http:// or https://.'); return }
    if (needsAndroid && form.apk_source === 'url' && !isValidHttpUrl(apkUrl)) { setError('Enter a valid APK download URL beginning with http:// or https://.'); return }
    if (needsAndroid && form.apk_source === 'upload' && appApk && !isValidApk(appApk)) { setError('Choose a valid .apk file no larger than 500 MB.'); return }
    if (needsAndroid && form.apk_source === 'upload' && !appApk && !form.apk_file_path) { setError('Choose an APK file or provide an APK download URL.'); return }
    if (needsAndroid && !['upload', 'url'].includes(form.apk_source)) { setError('Choose a valid Android distribution source.'); return }
    if (icon && (!icon.type.startsWith('image/') || icon.size > 5 * 1024 * 1024)) {
      setError('Choose an image file no larger than 5 MB for the application icon.')
      return
    }
    setBusy(true)
    const { data: duplicate, error: duplicateError } = await supabase.from('apps').select('id').eq('slug', form.slug)
    if (duplicateError) { setError(duplicateError.message); setBusy(false); return }
    if (duplicate?.some(row => row.id !== editing?.id)) { setError('That URL slug is already in use. Choose another slug.'); setBusy(false); return }

    const appId = editing?.id || crypto.randomUUID()
    let uploadedApk: R2UploadResult | null = null
    if (needsAndroid && form.apk_source === 'upload' && appApk) {
      try {
        uploadedApk = await uploadApk(appApk, appId, 'app')
      } catch (uploadError) {
        setError(getR2UploadErrorMessage(uploadError))
        setBusy(false)
        return
      }
    }

    let apk_file_path: string | null = null
    let apk_download_url: string | null = null
    if (needsAndroid) {
      if (form.apk_source === 'url') {
        apk_file_path = form.apk_file_path
        apk_download_url = apkUrl
      }
      else apk_file_path = uploadedApk?.key || form.apk_file_path
    } else if (editing) {
      apk_file_path = form.apk_file_path
      apk_download_url = form.apk_download_url || null
    }

    let icon_url: string | null = editing?.icon_url || null
    let uploadedIconPath: string | null = null
    if (icon) {
      const path = `icons/${crypto.randomUUID()}-${icon.name.replace(/[^a-zA-Z0-9._-]/g,'-')}`
      const up = await supabase.storage.from(APK_BUCKET).upload(path, icon, {upsert:false})
      if (up.error) {
        if (uploadedApk) await cleanupR2Object(uploadedApk.key)
        setError(up.error.message); setBusy(false); return
      }
      uploadedIconPath = path
      const pub = supabase.storage.from(APK_BUCKET).getPublicUrl(path); icon_url = pub.data.publicUrl
    }
    const payload = {
      id: appId,
      name,
      slug: form.slug,
      tagline,
      description,
      category,
      platform: platforms,
      delivery_type: form.delivery_type,
      website_url: needsWebsite ? websiteUrl : null,
      apk_file_path,
      apk_storage_provider: uploadedApk ? 'r2' : apk_file_path ? form.apk_storage_provider : 'supabase',
      apk_file_name: uploadedApk?.fileName || (apk_file_path ? form.apk_file_name : null),
      apk_file_size: uploadedApk?.fileSize || (apk_file_path ? form.apk_file_size : null),
      apk_download_url,
      is_published: form.is_published,
      icon_url
    }
    const result = editing
      ? await supabase.from('apps').update(payload).eq('id', editing.id)
      : await supabase.from('apps').insert(payload)
    if (result.error) {
      if (uploadedApk) await cleanupR2Object(uploadedApk.key)
      const iconCleanup = uploadedIconPath
        ? await supabase.storage.from(APK_BUCKET).remove([uploadedIconPath])
        : { error: null }
      setError(iconCleanup.error
        ? `${result.error.message} The replacement icon could not be removed: ${iconCleanup.error.message}`
        : result.error.message)
    }
    else { setMessage('Application saved.'); setShowForm(false); setAppApk(null); await load() }
    setBusy(false)
  }
  const editApp = (a: AppRecord) => {
    const deliveryType = getDeliveryType(a)
    setEditing(a)
    setForm({
      name: a.name, slug: a.slug, tagline: a.tagline, description: a.description,
      category: a.category, platform: a.platform.join(', '), delivery_type: deliveryType,
      website_url: a.website_url || '',
      apk_source: a.apk_download_url ? 'url' : 'upload',
      apk_file_path: a.apk_file_path || null,
      apk_storage_provider: a.apk_storage_provider === 'r2' ? 'r2' : 'supabase',
      apk_file_name: a.apk_file_name || null,
      apk_file_size: a.apk_file_size || null,
      apk_download_url: a.apk_download_url || '',
      is_published: a.is_published
    })
    setSlugCustomized(true)
    setIcon(null)
    setAppApk(null)
    setShowForm(true)
  }
  const deleteApp = async (target: AppRecord) => {
    if (!supabase) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw new Error(sessionError.message)
      if (!data.session?.access_token) throw new Error('Your session expired. Sign in again.')
      const response = await fetch('/api/apps/delete', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ appId: target.id })
      })
      const result = await response.json() as {
        deleted?: boolean
        message?: string
        error?: string
        failedFiles?: Array<{ file: string; error: string }>
        retainedSharedFiles?: number
      }
      if (!response.ok) throw new Error(result.error || `Application deletion failed (${response.status}).`)
      if (!result.deleted) {
        const failures = (result.failedFiles || [])
          .map(item => `${item.file}: ${item.error}`)
          .join('; ')
        await load()
        setError(`${result.message || 'The application was not deleted.'}${failures ? ` ${failures}` : ''}`)
        return
      }
      setDeleteCandidate(null)
      await load()
      setMessage(result.retainedSharedFiles
        ? `${target.name} was deleted. ${result.retainedSharedFiles} shared file(s) were retained.`
        : `${target.name} was permanently deleted.`)
    } catch (deleteError) {
      await load()
      setError(deleteError instanceof Error ? deleteError.message : 'Application deletion failed.')
    } finally {
      setBusy(false)
    }
  }
  const createRelease = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase || !releaseApp || !apk) return setError('Choose an APK file before publishing.')
    if (!isValidApk(apk)) return setError('Choose a valid .apk file no larger than 500 MB.')
    setBusy(true); setError(''); setMessage('')
    let uploadedApk: R2UploadResult
    try {
      uploadedApk = await uploadApk(apk, releaseApp.id, 'release')
    } catch (uploadError) {
      setError(getR2UploadErrorMessage(uploadError))
      setBusy(false)
      return
    }
    const previousLatest = releaseApp.releases?.find(item => item.is_latest)
    const { error: clearError } = await supabase.from('app_releases').update({is_latest:false}).eq('app_id',releaseApp.id)
    if (clearError) {
      await cleanupR2Object(uploadedApk.key)
      setError(clearError.message); setBusy(false); return
    }
    const { error: insertError } = await supabase.from('app_releases').insert({
      app_id: releaseApp.id,
      version: release.version,
      build_number: Number(release.build_number),
      release_notes: release.release_notes,
      file_path: uploadedApk.key,
      file_storage_provider: 'r2',
      file_name: uploadedApk.fileName,
      file_size: uploadedApk.fileSize,
      is_latest: true,
      is_published: true
    })
    if (insertError) {
      await cleanupR2Object(uploadedApk.key)
      const restoreResult = previousLatest
        ? await supabase.from('app_releases').update({is_latest:true}).eq('id',previousLatest.id)
        : { error: null }
      setError(restoreResult.error
        ? `${insertError.message} The previous latest release could not be restored: ${restoreResult.error.message}`
        : insertError.message)
    }
    else { setMessage(`Version ${release.version} uploaded and published.`); setReleaseApp(null); setApk(null); await load() }
    setBusy(false)
  }
  if (!session) return <AdminLogin onLogin={() => {}}/>
  if (!authorized) return <div className="login-wrap"><div className="login-card"><Brand/><h1>Checking <em>access.</em></h1><p>{error || 'Verifying publisher permissions...'}</p><button className="button button-dark full" onClick={signOut}>Sign out</button></div></div>
  return <div className="admin-shell">
    <AdminSidebar email={session.user.email} onSignOut={signOut}/>
    <main className="admin-main">
      <div className="admin-top">
        <div><div className="eyebrow">ABICODE PUBLISHER</div><h1>Release <em>workspace.</em></h1><p>Manage your public applications and their releases.</p></div>
        <button className="button button-primary" onClick={openNew}><Plus size={17}/> New application</button>
      </div>
      {message && <div className="notice"><Check size={16}/>{message}</div>}
      {error && <div className="notice notice-error">{error}</div>}
      <div className="admin-stats">
        <div><span>Applications</span><strong>{apps.length}</strong></div>
        <div><span>Published</span><strong>{apps.filter(a=>a.is_published).length}</strong></div>
        <div><span>Releases</span><strong>{apps.reduce((n,a)=>n+(a.releases?.length||0),0)}</strong></div>
      </div>
      <div className="admin-list-head"><h2>Your applications</h2><span>{busy ? 'Working...' : 'Manage listings and APK releases'}</span></div>
      <div className="admin-app-list">
        {apps.map(a=><div className="admin-app-row" key={a.id}>
          <AppIcon app={a} size="small"/>
          <div className="admin-app-info"><strong>{a.name}</strong><span>{a.slug} · {(a.releases||[]).length} releases</span></div>
          <span className={a.is_published?'status-live':'status-draft'}>{a.is_published?'Published':'Draft'}</span>
          <div className="admin-app-actions">
            <button className="button button-outline button-small" onClick={()=>editApp(a)}>Edit</button>
            <button className="button button-dark button-small" onClick={()=>{setReleaseApp(a);setRelease({version:'1.0.0',build_number:String((a.releases?.length||0)+1),release_notes:''});setApk(null)}}><UploadCloud size={15}/> Release APK</button>
            <button type="button" className="button button-delete button-small" disabled={busy} onClick={()=>{setError('');setDeleteCandidate(a)}}><Trash2 size={14}/> Delete Permanently</button>
          </div>
        </div>)}
        {!apps.length && <div className="empty-state"><Package/><p>No apps yet. Add your first application.</p></div>}
      </div>
    </main>
    {showForm && <div className="modal-backdrop"><form className="modal" role="dialog" aria-modal="true" aria-labelledby="application-modal-title" onSubmit={saveApp}>
      <div className="modal-head"><h2 id="application-modal-title">{editing ? 'Edit application' : 'New application'}</h2><button type="button" className="icon-button" aria-label="Close application form" onClick={() => setShowForm(false)}><X/></button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <label>Application name<input required value={form.name} onChange={e => setForm(current => ({...current, name: e.target.value, slug: slugCustomized ? current.slug : slugFromName(e.target.value)}))}/></label>
      <label>URL slug<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Use lowercase letters and numbers separated by single hyphens." value={form.slug} onChange={e => { setSlugCustomized(true); setForm(current => ({...current, slug: e.target.value})) }} placeholder="my-app"/></label>
      <p className="helper-text">Application page: {typeof window !== 'undefined' ? window.location.origin : ''}/apps/{form.slug || 'your-slug'}</p>
      <label>Application delivery type<select value={form.delivery_type} onChange={e => setForm(current => ({...current, delivery_type: e.target.value as DeliveryType}))}>
        <option value="web">Web Application</option><option value="android">Android Application</option><option value="web_android">Web + Android</option>
      </select></label>
      {form.delivery_type !== 'android' && <label>Website URL<input type="url" required value={form.website_url} onChange={e => setForm(current => ({...current, website_url: e.target.value}))} placeholder="https://example.com"/></label>}
      {form.delivery_type !== 'web' && <>
        <label>Android distribution source<select value={form.apk_source} onChange={e => setForm(current => ({...current, apk_source: e.target.value as 'upload' | 'url'}))}>
          <option value="upload">Upload an APK</option><option value="url">Existing APK download URL</option>
        </select></label>
        {form.apk_source === 'upload' ? <>
          <label>Android APK file<input type="file" accept=".apk,application/vnd.android.package-archive" onChange={e => setAppApk(e.target.files?.[0] || null)}/></label>
          {appApk ? <p className="helper-text">{appApk.name} · {(appApk.size / 1024 / 1024).toFixed(1)} MB (maximum 500 MB)</p> : form.apk_file_path && <p className="helper-text">An uploaded APK is already attached. Select a new file to replace it.</p>}
          {uploadProgress && <ApkTransferProgress progress={uploadProgress} onCancel={() => uploadAbortController.current?.abort()}/>}
        </> : <label>APK download URL<input type="url" required value={form.apk_download_url} onChange={e => setForm(current => ({...current, apk_download_url: e.target.value}))} placeholder="https://example.com/app.apk"/></label>}
      </>}
      <label>Short tagline<input required value={form.tagline} onChange={e => setForm({...form, tagline: e.target.value})}/></label>
      <label>Description<textarea required rows={4} value={form.description} onChange={e => setForm({...form, description: e.target.value})}/></label>
      <div className="form-two"><label>Category<input value={form.category} onChange={e => setForm({...form, category: e.target.value})}/></label><label>Platforms<input value={form.platform} onChange={e => setForm({...form, platform: e.target.value})} placeholder="Android, Web"/></label></div>
      <label>Application icon<input type="file" accept="image/*" onChange={e => setIcon(e.target.files?.[0] || null)}/></label>
      <label className="check-label"><input type="checkbox" checked={form.is_published} onChange={e => setForm({...form, is_published: e.target.checked})}/> Publish this application</label>
      <button className="button button-primary full" disabled={busy}>{busy ? 'Saving...' : 'Save application'}</button>
    </form></div>}
    {deleteCandidate && <div className="modal-backdrop">
      <section className="modal delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-application-title" aria-describedby="delete-application-warning">
        <div className="modal-head"><h2 id="delete-application-title">Delete {deleteCandidate.name} permanently?</h2><button type="button" className="icon-button" aria-label="Close delete confirmation" disabled={busy} onClick={()=>setDeleteCandidate(null)}><X/></button></div>
        <p id="delete-application-warning">This permanently removes the application, its releases, and ABICode-managed APK and icon files. This action cannot be undone.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="delete-confirm-actions">
          <button type="button" className="button button-outline" disabled={busy} onClick={()=>setDeleteCandidate(null)}>Cancel</button>
          <button type="button" className="button button-delete" disabled={busy} onClick={()=>void deleteApp(deleteCandidate)}>{busy ? 'Deleting…' : 'Delete Permanently'}</button>
        </div>
      </section>
    </div>}
    {releaseApp && <div className="modal-backdrop"><form className="modal" role="dialog" aria-modal="true" aria-labelledby="release-modal-title" onSubmit={createRelease}><div className="modal-head"><h2 id="release-modal-title">Publish APK · {releaseApp.name}</h2><button type="button" className="icon-button" aria-label="Close APK release form" onClick={()=>setReleaseApp(null)}><X/></button></div>{error && <p className="form-error" role="alert">{error}</p>}<div className="form-two"><label>Version<input required value={release.version} onChange={e=>setRelease({...release,version:e.target.value})}/></label><label>Build number<input type="number" min="1" required value={release.build_number} onChange={e=>setRelease({...release,build_number:e.target.value})}/></label></div><label>Release notes<textarea rows={4} value={release.release_notes} onChange={e=>setRelease({...release,release_notes:e.target.value})} placeholder="What's new in this release?"/></label><label>Android APK file<input type="file" accept=".apk,application/vnd.android.package-archive" required onChange={e=>setApk(e.target.files?.[0]||null)}/></label>{apk && <p className="helper-text">{apk.name} · {(apk.size/1024/1024).toFixed(1)} MB (maximum 500 MB)</p>}{uploadProgress && <ApkTransferProgress progress={uploadProgress} onCancel={() => uploadAbortController.current?.abort()}/>}<div className="notice">Uploading a new release makes it the latest published version.</div><button className="button button-primary full" disabled={busy || !apk}>{busy?'Uploading release...':'Upload and publish APK'}</button></form></div>}
  </div>
}
export default function App() {
  return <Routes><Route path="/" element={<Home/>}/><Route path="/apps" element={<AppsPage/>}/><Route path="/apps/:slug" element={<AppDetails/>}/><Route path="/admin" element={<Admin/>}/><Route path="*" element={<Home/>}/></Routes>
}
