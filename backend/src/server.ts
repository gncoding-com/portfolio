import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import sharp from 'sharp'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { pool, migrate } from './db.ts'
import { seed } from './seed.ts'
import { parseReadme, readFrontmatter, writeReadme, isUrl, SLUG_RE, EMBEDS } from './readme.ts'
import type { Project, Profile } from './types.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env.PORT ?? 4000)
const COOKIE = 'pf_session'
const SESSION_HOURS = 12
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true'
const MAX_IMAGE = 10 * 1024 * 1024
const MAX_README = 200 * 1024
const IMAGE_TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' }

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true, bodyLimit: 1024 * 1024 })
await app.register(cookie)
await app.register(multipart, { limits: { fileSize: MAX_IMAGE, files: 12, fields: 20, fieldSize: MAX_README } })

// ---------- 공개 데이터 ----------

let cache: { profile: Profile; projects: Project[] } | null = null
const invalidate = () => { cache = null }

async function loadAll() {
  if (cache) return cache
  const [{ rows: profileRows }, { rows }, { rows: assetRows }] = await Promise.all([
    pool.query<Profile>('SELECT name, intro, github, email FROM profile WHERE id = 1'),
    pool.query<{ slug: string; readme: string; updated_at: Date }>('SELECT slug, readme, updated_at FROM projects WHERE deleted_at IS NULL'),
    pool.query<{ slug: string; name: string }>('SELECT slug, name FROM project_assets'),
  ])
  const projects: Project[] = []
  for (const r of rows) {
    const { errors, project } = parseReadme(r.readme, {
      hasThumbnail: true,
      version: String(r.updated_at.getTime()),
      assets: assetRows.filter((a) => a.slug === r.slug).map((a) => a.name),
    })
    if (!project) { app.log.warn({ slug: r.slug, errors }, '보여줄 수 없는 프로젝트를 건너뛰었어요'); continue }
    if (!project.updated) project.updated = r.updated_at.toISOString().slice(0, 7)
    projects.push(project)
  }
  // order가 있으면 작은 수부터, 없으면 최신순
  projects.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || b.updated.localeCompare(a.updated))
  const p = profileRows[0] ?? { name: '', intro: '', github: '', email: '' }
  cache = { profile: { ...p, github: isUrl(p.github) ? p.github : '' }, projects }
  return cache
}

app.get('/api/health', async () => {
  await pool.query('SELECT 1')
  return { ok: true }
})

app.get('/api/projects', async () => loadAll())

app.get<{ Params: { slug: string; name: string } }>('/media/:slug/:name', async (req, reply) => {
  const { slug, name } = req.params
  if (!SLUG_RE.test(slug)) return reply.code(404).send()
  const q = name === 'thumbnail'
    ? await pool.query('SELECT thumbnail AS data, thumbnail_type AS type FROM projects WHERE slug = $1 AND deleted_at IS NULL', [slug])
    : await pool.query('SELECT a.data, a.content_type AS type FROM project_assets a JOIN projects p USING (slug) WHERE a.slug = $1 AND a.name = $2 AND p.deleted_at IS NULL', [slug, name])
  const row = q.rows[0]
  if (!row) return reply.code(404).send()
  return reply
    .header('content-type', row.type)
    .header('cache-control', req.query && (req.query as Record<string, string>).v ? 'public, max-age=31536000, immutable' : 'public, max-age=300')
    .header('x-content-type-options', 'nosniff')
    .send(row.data)
})

// ---------- 로그인 (계정은 DB users 테이블에 직접 넣는다) ----------

const hashToken = (t: string) => createHash('sha256').update(t).digest()

async function currentUser(req: FastifyRequest) {
  const token = req.cookies[COOKIE]
  if (!token) return null
  const { rows } = await pool.query<{ id: number; username: string }>(
    'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()',
    [hashToken(token)])
  return rows[0] ?? null
}

async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  // 다른 사이트에서 보낸 폼 요청을 막기 위해 쓰기 요청에는 이 헤더를 요구한다
  if (req.method !== 'GET' && req.headers['x-pf-admin'] !== '1') return reply.code(403).send({ message: '잘못된 요청이에요' })
  const user = await currentUser(req)
  if (!user) return reply.code(401).send({ message: '로그인이 필요해요' })
}

const failures = new Map<string, { count: number; until: number }>()

app.post<{ Body: { username?: string; password?: string } }>('/api/auth/login', async (req, reply) => {
  if (req.headers['x-pf-admin'] !== '1') return reply.code(403).send({ message: '잘못된 요청이에요' })
  const ip = req.ip
  const f = failures.get(ip)
  if (f && f.count >= 5 && f.until > Date.now()) return reply.code(429).send({ message: '로그인 시도가 많아요. 10분 뒤에 다시 해 주세요' })
  const username = String(req.body?.username ?? '').trim()
  const password = String(req.body?.password ?? '')
  const { rows } = username && password
    ? await pool.query<{ id: number }>('SELECT id FROM users WHERE username = $1 AND password_hash = crypt($2, password_hash)', [username, password])
    : { rows: [] }
  const user = rows[0]
  if (!user) {
    if (!f || f.until < Date.now()) failures.set(ip, { count: 1, until: Date.now() + 10 * 60_000 })
    else f.count++
    return reply.code(401).send({ message: '아이디나 비밀번호가 맞지 않아요' })
  }
  failures.delete(ip)
  const token = randomBytes(32).toString('base64url')
  await pool.query('DELETE FROM sessions WHERE expires_at < now()')
  await pool.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_HOURS} hours')`, [hashToken(token), user.id])
  reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: COOKIE_SECURE, maxAge: SESSION_HOURS * 3600 })
  return { ok: true, username }
})

app.post('/api/auth/logout', async (req, reply) => {
  const token = req.cookies[COOKIE]
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
  reply.clearCookie(COOKIE, { path: '/' })
  return { ok: true }
})

app.get('/api/auth/me', async (req) => {
  const user = await currentUser(req)
  return { user: user ? { username: user.username } : null }
})

// ---------- 관리: 프로젝트 추가·수정·삭제 ----------

app.register(async (admin) => {
  admin.addHook('preHandler', requireAdmin)

  admin.get('/api/admin/projects', async () => {
    const { rows } = await pool.query('SELECT slug, updated_at FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC')
    return { projects: rows }
  })

  admin.get<{ Params: { slug: string } }>('/api/admin/projects/:slug', async (req, reply) => {
    const { rows } = await pool.query('SELECT slug, readme FROM projects WHERE slug = $1 AND deleted_at IS NULL', [req.params.slug])
    if (!rows[0]) return reply.code(404).send({ message: '프로젝트가 없어요' })
    const assets = await pool.query('SELECT name FROM project_assets WHERE slug = $1 ORDER BY name', [req.params.slug])
    const fm = readFrontmatter(rows[0].readme).data
    const links = (fm.links ?? {}) as Record<string, string>
    return { slug: rows[0].slug, readme: rows[0].readme, repository: links.github ?? '', site: links.demo ?? '', embed: fm.embed ?? '', assets: assets.rows.map((a) => a.name) }
  })

  // 폼: 썸네일, README, 저장소 주소, 사이트 주소 (+ 표시 방식, README용 이미지)
  admin.post('/api/admin/projects', async (req, reply) => {
    const fields: Record<string, string> = {}
    let thumb: Buffer | null = null
    const assets: { name: string; type: string; data: Buffer }[] = []
    for await (const part of req.parts()) {
      if (part.type === 'field') { fields[part.fieldname] = String(part.value ?? ''); continue }
      const data = await part.toBuffer()
      if (!data.length) continue
      if (part.file.truncated) return reply.code(400).send({ message: `${part.filename} 파일이 너무 커요 (10MB까지)` })
      if (part.fieldname === 'thumbnail') thumb = data
      else if (part.fieldname === 'readmeFile') fields.readme = data.toString('utf8')
      else if (part.fieldname === 'assets') {
        const name = part.filename.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '')
        if (!IMAGE_TYPES[part.mimetype] || !name) return reply.code(400).send({ message: `${part.filename}: webp, png, jpg, gif 이미지만 올릴 수 있어요` })
        assets.push({ name, type: part.mimetype, data })
      }
    }

    const readme = fields.readme ?? ''
    if (!readme.trim()) return reply.code(400).send({ message: 'README를 넣어 주세요' })
    if (Buffer.byteLength(readme) > MAX_README) return reply.code(400).send({ message: 'README가 너무 커요 (200KB까지)' })
    const errors: string[] = []
    const repository = (fields.repository ?? '').trim()
    const site = (fields.site ?? '').trim()
    if (repository && !isUrl(repository)) errors.push('저장소 주소는 http(s) 주소여야 해요')
    if (site && !isUrl(site)) errors.push('사이트 주소는 http(s) 주소여야 해요')
    const embed = (fields.embed ?? '').trim()
    if (embed && !EMBEDS.includes(embed as never)) errors.push('표시 방식이 올바르지 않아요')
    const editing = (fields.editing ?? '').trim()

    // 폼 값으로 frontmatter를 채운다 (폼 값이 README보다 우선)
    let doc: ReturnType<typeof readFrontmatter>
    try { doc = readFrontmatter(readme) } catch (e) { return reply.code(422).send({ errors: [`frontmatter를 읽을 수 없어요: ${(e as Error).message}`] }) }
    const fm = doc.data
    const links = { ...((fm.links as Record<string, string>) ?? {}) }
    if (repository) links.github = repository; else if (fields.repository !== undefined) delete links.github
    if (site) links.demo = site; else if (fields.site !== undefined) delete links.demo
    fm.links = links
    if (embed) fm.embed = embed; else delete fm.embed
    if (!fm.slug && repository) fm.slug = repository.replace(/\/+$/, '').split('/').pop()!.replace(/\.git$/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
    const slug = String(fm.slug ?? '')
    const finalReadme = writeReadme(doc.content, fm)

    const existing = SLUG_RE.test(slug)
      ? (await pool.query<{ deleted: boolean }>('SELECT deleted_at IS NOT NULL AS deleted FROM projects WHERE slug = $1', [slug])).rows[0]
      : undefined
    const live = existing && !existing.deleted
    if (live && editing !== slug) errors.push(`"${slug}" 프로젝트가 이미 있어요. 목록에서 그 프로젝트를 골라 수정해 주세요`)
    if (editing && editing !== slug && SLUG_RE.test(editing)) errors.push('수정할 때는 slug를 바꿀 수 없어요')

    const parsed = parseReadme(finalReadme, { hasThumbnail: !!thumb || !!live })
    errors.push(...parsed.errors)
    if (errors.length) return reply.code(422).send({ errors })

    let thumbWebp: Buffer | null = null
    if (thumb) {
      try { thumbWebp = await sharp(thumb).rotate().resize(1600, 1000, { fit: 'cover' }).webp({ quality: 82 }).toBuffer() }
      catch { return reply.code(422).send({ errors: ['썸네일 이미지를 읽을 수 없어요 (webp, png, jpg)'] }) }
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      if (existing) {
        await client.query(
          `UPDATE projects SET readme = $2, thumbnail = COALESCE($3, thumbnail), updated_at = now(), deleted_at = NULL WHERE slug = $1`,
          [slug, finalReadme, thumbWebp])
        if (existing.deleted) await client.query('DELETE FROM project_assets WHERE slug = $1', [slug])
      } else {
        await client.query('INSERT INTO projects (slug, readme, thumbnail) VALUES ($1, $2, $3)', [slug, finalReadme, thumbWebp])
      }
      for (const a of assets) {
        await client.query(
          `INSERT INTO project_assets (slug, name, content_type, data) VALUES ($1, $2, $3, $4)
           ON CONFLICT (slug, name) DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data`,
          [slug, a.name, a.type, a.data])
      }
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK')
      throw e
    } finally {
      client.release()
    }
    invalidate()
    return { ok: true, slug }
  })

  // 삭제는 숨기기만 한다 (deleted_at). DB에서 지우지 않아 되돌릴 수 있다.
  admin.delete<{ Params: { slug: string } }>('/api/admin/projects/:slug', async (req, reply) => {
    const r = await pool.query('UPDATE projects SET deleted_at = now() WHERE slug = $1 AND deleted_at IS NULL', [req.params.slug])
    if (!r.rowCount) return reply.code(404).send({ message: '프로젝트가 없어요' })
    invalidate()
    return { ok: true }
  })

  admin.put<{ Body: Partial<Profile> }>('/api/admin/profile', async (req, reply) => {
    const b = req.body ?? {}
    const p = { name: String(b.name ?? '').slice(0, 80), intro: String(b.intro ?? '').slice(0, 300), github: String(b.github ?? '').trim(), email: String(b.email ?? '').trim() }
    if (p.github && !isUrl(p.github)) return reply.code(422).send({ errors: ['GitHub 주소는 http(s) 주소여야 해요'] })
    await pool.query(`INSERT INTO profile (id, name, intro, github, email) VALUES (1, $1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET name = $1, intro = $2, github = $3, email = $4`, [p.name, p.intro, p.github, p.email])
    invalidate()
    return { ok: true }
  })

  // 저장소 주소로 README.md 가져오기
  admin.get<{ Querystring: { repo?: string } }>('/api/admin/readme', async (req, reply) => {
    const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(req.query.repo ?? '').trim())
    if (!m) return reply.code(400).send({ message: 'https://github.com/소유자/저장소 형식으로 넣어 주세요' })
    const token = process.env.GITHUB_TOKEN
    const res = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}/readme`, {
      headers: { accept: 'application/vnd.github.raw+json', 'user-agent': 'portfolio-site', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (!res) return reply.code(502).send({ message: 'GitHub에 연결하지 못했어요' })
    if (res.status === 404) return reply.code(404).send({ message: 'README를 찾지 못했어요. 비공개 저장소면 GITHUB_TOKEN을 설정해 주세요' })
    if (!res.ok) return reply.code(502).send({ message: `GitHub 응답 오류 (${res.status})` })
    return { readme: await res.text() }
  })
})

app.setErrorHandler((err, _req, reply) => {
  app.log.error(err)
  const code = (err as { statusCode?: number }).statusCode ?? 500
  reply.code(code).send({ message: code >= 500 ? '서버 오류가 났어요' : (err as Error).message })
})

await migrate(`${ROOT}/migrations`)
await seed(`${ROOT}/seed`)
await app.listen({ host: '0.0.0.0', port: PORT })

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, async () => { await app.close(); await pool.end(); process.exit(0) })
