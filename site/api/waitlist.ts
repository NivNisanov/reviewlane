// Waitlist sign-ups for the hosted plan. Stored as private files in the
// project's Vercel Blob store under waitlist/, one file per email address.
import { del, get, list, put } from '@vercel/blob'
import { createHash, timingSafeEqual } from 'node:crypto'

const SIZES = ['1-5', '6-20', '21-50', '51-200', '200+', '']
const EMAIL_RE = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[^\s@<>"]{2,}$/

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

const idFor = (email: string) => createHash('sha256').update(email).digest('hex').slice(0, 32)

function isAdmin(req: Request) {
  const want = process.env.WAITLIST_ADMIN_KEY || ''
  const got = new URL(req.url).searchParams.get('key') || ''
  if (want.length < 16 || got.length !== want.length) return false
  return timingSafeEqual(Buffer.from(got), Buffer.from(want))
}

const ready = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)

export async function POST(req: Request) {
  if (!ready()) return json(503, { error: 'not_ready' })
  let b: Record<string, unknown>
  try {
    b = await req.json()
  } catch {
    return json(400, { error: 'bad_request' })
  }
  // Spam traps: a hidden field people never fill, and a form sent too fast.
  if (b.website) return json(200, { ok: true })
  if (typeof b.t !== 'number' || Date.now() - b.t < 2000) return json(200, { ok: true })

  const email = String(b.email ?? '').trim().toLowerCase()
  if (email.length > 254 || !EMAIL_RE.test(email)) return json(400, { error: 'email' })
  const company = String(b.company ?? '').trim().replace(/[\u0000-\u001f]/g, '').slice(0, 120)
  const teamSize = SIZES.includes(String(b.teamSize ?? '')) ? String(b.teamSize ?? '') : ''

  await put(
    `waitlist/${idFor(email)}.json`,
    JSON.stringify({ email, company, teamSize, joinedAt: new Date().toISOString() }),
    { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' },
  )
  return json(200, { ok: true })
}

type Entry = { email: string; company: string; teamSize: string; joinedAt: string }

async function entries(): Promise<Entry[]> {
  const out: Entry[] = []
  let cursor: string | undefined
  do {
    const page = await list({ prefix: 'waitlist/', cursor, limit: 1000 })
    for (const blob of page.blobs) {
      const r = await get(blob.pathname, { access: 'private' })
      if (r && r.statusCode === 200) out.push(JSON.parse(await new Response(r.stream).text()))
    }
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
  return out.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// Owner view: /api/waitlist?key=... shows the count and the list.
// Add &remove=<email> to take someone off the list.
export async function GET(req: Request) {
  if (!isAdmin(req)) return json(404, { error: 'not_found' })
  if (!ready()) return json(503, { error: 'not_ready' })
  const url = new URL(req.url)
  const remove = (url.searchParams.get('remove') || '').trim().toLowerCase()
  if (remove) {
    await del(`waitlist/${idFor(remove)}.json`)
    url.searchParams.delete('remove')
    return new Response(null, { status: 303, headers: { location: url.pathname + url.search, 'cache-control': 'no-store' } })
  }
  const all = await entries()
  if (new URL(req.url).searchParams.get('format') === 'json') return json(200, { count: all.length, entries: all })
  const rows = all
    .map((e) => `<tr><td>${esc(e.joinedAt.slice(0, 10))}</td><td>${esc(e.email)}</td><td>${esc(e.company)}</td><td>${esc(e.teamSize)}</td></tr>`)
    .join('')
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReviewLane waitlist</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:32px;color:#111}h1{font-size:28px;margin:0 0 4px}table{border-collapse:collapse;margin-top:20px}td,th{padding:6px 14px 6px 0;border-bottom:1px solid #eee;text-align:left}</style>
<h1>${all.length} on the waitlist</h1><p>Each email counts once, however often it signs up.</p>
<table><tr><th>Joined</th><th>Email</th><th>Company</th><th>Team size</th></tr>${rows}</table>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

// Owner removal: DELETE /api/waitlist?key=...&email=...
export async function DELETE(req: Request) {
  if (!isAdmin(req)) return json(404, { error: 'not_found' })
  if (!ready()) return json(503, { error: 'not_ready' })
  const email = (new URL(req.url).searchParams.get('email') || '').trim().toLowerCase()
  if (!email) return json(400, { error: 'email' })
  await del(`waitlist/${idFor(email)}.json`)
  return json(200, { ok: true })
}
