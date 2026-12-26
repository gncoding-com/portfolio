import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import { fileURLToPath } from 'node:url'
import { pool, migrate, transaction } from './db.ts'
import { addSample, seed } from './seed.ts'
import { README_TYPES, isEmail, isName, isUrl, renderReadme } from './content.ts'
import { DEFAULT_CATEGORIES, MAX_OPTION_NAME, addOption, canPick, isKind, listOptions, optionNames, parsePicks, pickedOptions, saveOptionNames, savePicks } from './options.ts'
import { type FoundImages, cleanImages, loadImage, pullImages, saveImages } from './images.ts'
import { canStoreKeys, isClaudeKey, isPowerfulKey, keyInfo, loadSecret, readKey, removeKey, saveKey } from './apikeys.ts'
import { LOCKED, checkKey, countMissing, explain, isTranslating, jobOf, listParts, saveOff, startJob, stopJob } from './autotranslate.ts'
import { COMMENTS_PER_HOUR, MAX_AUTHOR, MAX_COMMENT, VISIBLE, addComment, adminComments, canLikeComment, cleanAuthor, cleanContent, editComment, eraseComment, findPost, hideComment, isTakenName, isVisitor, listComments, mayComment, newVisitor, openComment, orderPins, pinComment, reactionsOf, removeComment, saveShow, seenComments, setLike, unlockComment, viewPost } from './reactions.ts'
import { toReferrer, toSource, visit, visitStats } from './visits.ts'
import { SESSION_HOURS, clearFailures, createSession, destroySession, readSession, recordFailure, redis, tooManyFailures } from './session.ts'
import { MAX_GROUP_SUB, MAX_GROUP_TITLE, deleteGroup, groupsByPortfolio, listGroups, saveGroup } from './groups.ts'
import { systemStatus } from './system.ts'
import { fromSaved, fromUpload, loadSource, parseCrop, saveSource, sourceInfo, type NewThumb } from './thumbs.ts'
import { MAX_FILE, MAX_FILES, addFile, filesOf, loadFile, removeFile } from './files.ts'
import { MAX_NOTE_CONTENT, MAX_NOTE_TITLE, NOTE_COLORS, addNote, canAttach, deleteNote, editNote, listNotes, moveNote, parseLayout } from './notes.ts'
import { MAX_BODY, TR_LANGS, loadTranslations, localize, parseTranslations, saveTranslations, toLang } from './translations.ts'
import type { HomeView, Lang, NoteColor, Option, Options, Project, ProjectFile, ProjectGroup, ProjectLog, Profile, ReactionShow, ReadmeType, TrLang } from './types.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PORT = Number(process.env.PORT ?? 4000)
const COOKIE = 'pf_session'
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true'
const MAX_IMAGE = 10 * 1024 * 1024
// 폼 한 번에 다섯 언어의 본문이 함께 온다 (JSON 으로 싸면서 조금 늘어난다)
const MAX_FORM = 32 * 1024 * 1024
// 회원가입은 여기 적힌 이메일만 할 수 있다 (쉼표로 구분). 비어 있으면 아무도 가입할 수 없다
const SIGNUP_EMAILS = new Set((process.env.SIGNUP_ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true, bodyLimit: 1024 * 1024 })
await app.register(cookie)
await app.register(multipart, { limits: { fileSize: MAX_IMAGE, files: 2, fields: 20, fieldSize: MAX_FORM } })

/** 로그인한 사람의 id. 아니면 null */
async function myId(req: FastifyRequest) { const me = await currentUser(req).catch(() => null); return me && me !== 'kicked' ? me.id : null }

// ---------- 공개 데이터 ----------

interface Row {
  id: string; title: string; sub_title: string; readme: string; readme_type: ReadmeType
  site_url: string; repository_url: string; updated_at: Date
}
const COLUMNS = 'id, title, sub_title, readme, readme_type, site_url, repository_url, updated_at'
const names = (v: Option[]) => v.map((o) => o.name)

const DEFAULT_SITE_TITLE = '포트폴리오'
interface Site { user: string; site: { title: string; subTitle: string; homeView: HomeView; show: ReactionShow }; profile: Profile; projects: Project[] }
// 사용자별, 언어별 공개 데이터 (열쇠: 사용자 id:언어)
const cache = new Map<string, Site>()
// 읽는 사이에 내용이 바뀌었으면 읽은 것을 캐시에 넣지 않는다 (옛 내용이 다음 저장 때까지 남는다)
let cacheEpoch = 0
const invalidate = () => { cacheEpoch++; cache.clear() }

interface LogRow { id: string; portfolio_id: string; title: string; sub_title: string; content: string; readme_type: ReadmeType; target_date: string }
// target_date 는 날짜만 필요하므로 글자(YYYY-MM-DD)로 꺼낸다 (Date 로 받으면 시간대 때문에 하루가 밀릴 수 있다)
const LOG_COLUMNS = `id, portfolio_id, title, sub_title, content, readme_type, to_char(target_date, 'YYYY-MM-DD') AS target_date`
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

function toLog(r: LogRow): ProjectLog {
  return { id: Number(r.id), title: r.title, summary: r.sub_title, date: r.target_date, ...renderReadme(r.content, r.readme_type) }
}

function toProject(r: Row, picked: Options, logs: ProjectLog[] = [], group: ProjectGroup | null = null, files: ProjectFile[] = []): Project {
  const id = Number(r.id)
  const thumbnail = `/media/${id}/thumbnail?v=${r.updated_at.getTime()}`
  const links: Project['links'] = {}
  if (isUrl(r.site_url)) links.demo = r.site_url
  if (isUrl(r.repository_url)) links.github = r.repository_url
  return {
    id, slug: String(id), title: r.title, summary: r.sub_title,
    categories: names(picked.category),
    updated: r.updated_at.toISOString().slice(0, 7),
    stack: { dev: names(picked.dev), design: names(picked.design), infra: names(picked.infra) }, links,
    // 사이트 주소가 있으면 그 사이트를 띄우고, 없으면 썸네일을 화면으로 보여준다
    embed: links.demo ? 'iframe' : 'screenshot',
    thumbnail, screenshot: thumbnail, video: null,
    ...renderReadme(r.readme, r.readme_type), logs, group, files,
  }
}

/** 닉네임으로 그 사람의 사이트 내용을 고른 언어로 읽는다. 없는 닉네임이면 null (대소문자는 구분하지 않는다) */
async function loadSite(name: string, lang: Lang): Promise<Site | null> {
  const epoch = cacheEpoch
  const { rows: [u] } = await pool.query<{ id: string; name: string; site_title: string; site_sub_title: string; home_view: HomeView; github: string; instagram: string; instagram_id: string; contact_email: string; show_views: boolean; show_likes: boolean; show_comments: boolean }>(
    'SELECT id, name, site_title, site_sub_title, home_view, github, instagram, instagram_id, contact_email, show_views, show_likes, show_comments FROM users WHERE lower(name) = lower($1) AND NOT deleted', [name])
  if (!u) return null
  const key = `${u.id}:${lang}`
  const hit = cache.get(key)
  if (hit) return hit
  const [{ rows }, { rows: logRows }, groups] = await Promise.all([
    pool.query<Row>(`SELECT ${COLUMNS} FROM portfolios WHERE created_by = $1 AND NOT deleted AND active ORDER BY sort_order, id DESC`, [u.id]),
    // 작업일지는 날짜순 (같은 날이면 등록순)
    pool.query<LogRow>(`SELECT ${LOG_COLUMNS} FROM processes WHERE NOT deleted AND active AND portfolio_id IN (SELECT id FROM portfolios WHERE created_by = $1) ORDER BY processes.target_date, id`, [u.id]),
    groupsByPortfolio(u.id, lang),
  ])
  const [picked, files] = await Promise.all([pickedOptions(rows.map((r) => r.id), lang), filesOf(rows.map((r) => r.id))])
  const [trP, trL, trS] = lang === 'ko' ? [] : await Promise.all([
    loadTranslations('portfolio', rows.map((r) => r.id)), loadTranslations('log', logRows.map((l) => l.id)), loadTranslations('site', [u.id])])
  const head = localize('site', u, trS?.get(Number(u.id)), lang)
  const logsOf = new Map<string, ProjectLog[]>()
  for (const l of logRows) logsOf.set(l.portfolio_id, [...(logsOf.get(l.portfolio_id) ?? []), toLog(localize('log', l, trL?.get(Number(l.id)), lang))])
  const site: Site = {
    user: u.name,
    site: { title: head.site_title || DEFAULT_SITE_TITLE, subTitle: head.site_sub_title, homeView: u.home_view, show: { views: u.show_views, likes: u.show_likes, comments: u.show_comments } },
    profile: { github: isUrl(u.github) ? u.github : '', instagram: isUrl(u.instagram) ? u.instagram : '', instagramId: u.instagram_id, email: u.contact_email },
    projects: rows.map((r) => toProject(localize('portfolio', r, trP?.get(Number(r.id)), lang), picked.get(Number(r.id))!, logsOf.get(r.id), groups.get(Number(r.id)), files.get(Number(r.id)))),
  }
  if (epoch === cacheEpoch) cache.set(key, site)
  return site
}

app.get('/api/health', async () => {
  await pool.query('SELECT 1')
  return { ok: true, redis: redis.isReady }
})

// 첫 주소(/)의 가입자 목록: 이메일과 닉네임(주소)만, 가입한 순서로
app.get('/api/users', async () =>
  (await pool.query<{ user: string; email: string }>('SELECT name AS "user", email FROM users WHERE NOT deleted ORDER BY id')).rows)

// 사이트는 사람마다 따로 연다 (/<닉네임>). lang 을 주지 않으면 한국어(원문)
app.get<{ Params: { name: string }; Querystring: { lang?: string } }>('/api/users/:name/projects', async (req, reply) =>
  (await loadSite(req.params.name, toLang(req.query.lang))) ?? reply.code(404).send({ message: '없는 주소예요' }))

// 방문을 세고 방문자 수를 돌려준다. 화면이 열린 뒤 브라우저가 부른다. 로그인한 주인의 방문은 세지 않는다
app.post<{ Params: { name: string }; Querystring: { from?: string; ref?: string } }>('/api/users/:name/visits', async (req, reply) => {
  const { rows: [u] } = await pool.query<{ id: string }>('SELECT id FROM users WHERE lower(name) = lower($1) AND NOT deleted', [req.params.name])
  if (!u) return reply.code(404).send({ message: '없는 주소예요' })
  const me = await currentUser(req).catch(() => null)
  const mine = !!me && me !== 'kicked' && me.id === Number(u.id)
  const source = toSource(req.query.from)
  return reply.header('cache-control', 'no-store').send(await visit(u.id, !mine, req.ip, String(req.headers['user-agent'] ?? ''), source, toReferrer(req.query.ref, source)))
})

// ---------- 조회수, 좋아요, 댓글 (reactions.ts) ----------
// 쓰기는 모두 JSON 으로만 받는다: 다른 사이트의 폼은 JSON 을 보낼 수 없어 대신 누르게 하지 못한다.
app.register(async (open) => {
  open.addHook('onSend', async (_req, reply) => { reply.header('cache-control', 'no-store') })
  open.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'GET' && !/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reply.code(415).send({ message: '잘못된 요청이에요' })
  })
  const VISITOR = 'pf_visitor' // 좋아요를 눌렀는지 기억하는 익명 쿠키. 좋아요를 누를 때 처음 만든다
  const visitorOf = (req: FastifyRequest) => { const v = req.cookies[VISITOR]; return isVisitor(v) ? v : null }
  const NO_POST = { message: '없는 글이에요' }, NO_COMMENT = { message: '없는 댓글이에요' }

  open.get<{ Params: { name: string } }>('/api/users/:name/reactions', async (req, reply) => {
    const { rows: [u] } = await pool.query<ReactionShow & { id: string }>('SELECT id, show_views AS views, show_likes AS likes, show_comments AS comments FROM users WHERE lower(name) = lower($1) AND NOT deleted', [req.params.name])
    return u ? reactionsOf(u.id, u, visitorOf(req)) : reply.code(404).send({ message: '없는 주소예요' })
  })

  // 글을 열었을 때 브라우저가 부른다. 로그인한 주인은 세지 않는다
  open.post<{ Params: { id: string } }>('/api/posts/:id/views', async (req, reply) => {
    const post = await findPost(req.params.id)
    if (!post) return reply.code(404).send(NO_POST)
    const views = await viewPost(post, await myId(req) !== post.owner, req.ip, String(req.headers['user-agent'] ?? ''))
    return { views: post.show.views ? views : 0 }
  })

  type LikeRequest = { Params: { id: string }; Body: { liked?: unknown } }
  async function like(kind: 'post' | 'comment', req: FastifyRequest<LikeRequest>, reply: FastifyReply) {
    if (typeof req.body?.liked !== 'boolean') return reply.code(400).send({ message: 'liked 값이 필요해요' })
    if (!redis.isReady) return reply.code(503).send(NO_REDIS)
    const { id } = req.params
    if (kind === 'post' ? !(await findPost(id))?.show.likes : !await canLikeComment(id, await myId(req))) return reply.code(404).send(kind === 'post' ? NO_POST : NO_COMMENT)
    const known = visitorOf(req), visitor = known ?? newVisitor()
    const r = await setLike(kind, id, visitor, req.body.liked, req.ip)
    if (!r) return reply.code(429).send({ message: '오늘은 더 누를 수 없어요', reason: 'limit' })
    if (!known) reply.setCookie(VISITOR, visitor, { path: '/', httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, maxAge: 365 * 24 * 3600 })
    return r
  }
  open.put<LikeRequest>('/api/posts/:id/like', (req, reply) => like('post', req, reply))
  open.put<LikeRequest>('/api/comments/:id/like', (req, reply) => like('comment', req, reply))

  // owner: 지금 보는 사람이 글 주인인지 (주인은 ID 와 비밀번호 없이 쓴다)
  open.get<{ Params: { id: string } }>('/api/posts/:id/comments', async (req, reply) => {
    const me = await myId(req), post = await findPost(req.params.id, me), owner = !!post && me === post.owner
    if (!post || !(post.show.comments || owner)) return reply.code(404).send(NO_POST)
    return { comments: await listComments(post.id, owner, post.show.likes || owner, visitorOf(req)), owner }
  })

  // reason 은 화면이 고른 언어로 안내하는 데 쓴다. website 는 사람에게 보이지 않는 칸이라 채워져 있으면 봇이다
  open.post<{ Params: { id: string }; Body: { author?: unknown; password?: unknown; content?: unknown; parent_id?: unknown; secret?: unknown; website?: unknown } }>('/api/posts/:id/comments', async (req, reply) => {
    if (!redis.isReady) return reply.code(503).send(NO_REDIS)
    const me = await myId(req), post = await findPost(req.params.id, me), mine = !!post && me === post.owner
    if (!post || !(post.show.comments || mine)) return reply.code(404).send(NO_POST)
    const b = req.body ?? {}
    const author = cleanAuthor(b.author), password = String(b.password ?? ''), content = cleanContent(b.content)
    const parent = b.parent_id == null ? null : Number(b.parent_id)
    const bad = (reason: string, message: string, code = 422) => reply.code(code).send({ reason, message })
    if (b.website) return bad('bot', '댓글을 남기지 못했어요')
    if (!mine && (!author || author.length > MAX_AUTHOR)) return bad('author', `ID는 ${MAX_AUTHOR}자까지 넣어 주세요`)
    if (!mine && (password.length < 4 || Buffer.byteLength(password) > 72)) return bad('password', '비밀번호는 4자 이상 넣어 주세요')
    if (!content || content.length > MAX_COMMENT) return bad('content', `내용은 ${MAX_COMMENT}자까지 넣어 주세요`)
    if (parent !== null && !(Number.isSafeInteger(parent) && parent > 0)) return reply.code(404).send(NO_COMMENT)
    if (!mine && await isTakenName(author)) return bad('taken', '쓸 수 없는 ID예요. 다른 ID를 넣어 주세요')
    if (!mine && !(await mayComment(req.ip))) return bad('limit', `댓글은 1시간에 ${COMMENTS_PER_HOUR}개까지 쓸 수 있어요`, 429)
    return (await addComment(post.id, parent, content, b.secret === true, mine ? { userId: post.owner } : { author, password })) ?? reply.code(404).send(NO_COMMENT)
  })

  const refuse = (reply: FastifyReply, why: 'missing' | 'wrong' | 'blocked') => (why === 'missing' ? reply.code(404).send(NO_COMMENT)
    : why === 'blocked' ? reply.code(429).send({ reason: 'blocked', message: '비밀번호를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요' })
      : reply.code(403).send({ reason: 'wrong', message: '비밀번호가 맞지 않아요' }))
  const unlock = async (req: FastifyRequest<{ Params: { id: string }; Body: { password?: unknown } }>, reply: FastifyReply, to: 'edit' | 'delete') => {
    if (!redis.isReady) { reply.code(503).send(NO_REDIS); return null }
    const me = await myId(req)
    const r = await unlockComment(req.params.id, me, String(req.body?.password ?? ''), req.ip, to)
    if (r === 'ok') return { me }
    refuse(reply, r)
    return null
  }
  // 비밀 댓글을 쓴 사람이 비밀번호로 연다. 내용은 이 답에만 담고 어디에도 기억하지 않는다
  open.post<{ Params: { id: string }; Body: { password?: unknown } }>('/api/comments/:id/open', async (req, reply) => {
    if (!redis.isReady) return reply.code(503).send(NO_REDIS)
    const r = await openComment(req.params.id, String(req.body?.password ?? ''), req.ip)
    return typeof r === 'string' ? refuse(reply, r) : { comments: r }
  })
  open.put<{ Params: { id: string }; Body: { password?: unknown; content?: unknown; secret?: unknown } }>('/api/comments/:id', async (req, reply) => {
    const content = cleanContent(req.body?.content)
    if (!content || content.length > MAX_COMMENT) return reply.code(422).send({ reason: 'content', message: `내용은 ${MAX_COMMENT}자까지 넣어 주세요` })
    const who = await unlock(req, reply, 'edit')
    if (!who) return reply
    return { ok: true, content, secret: await editComment(req.params.id, content, req.body?.secret === true, who.me) }
  })
  open.delete<{ Params: { id: string }; Body: { password?: unknown } }>('/api/comments/:id', async (req, reply) => {
    const who = await unlock(req, reply, 'delete')
    if (!who) return reply
    await eraseComment(req.params.id, who.me)
    return { ok: true }
  })
})

// 본문에 붙여 넣은 그림. 이름이 내용의 해시라 바뀌지 않는다
app.get<{ Params: { file: string } }>('/media/img/:file', async (req, reply) => {
  const img = await loadImage(req.params.file)
  if (!img) return reply.code(404).send()
  return reply.header('content-type', img.mime).header('cache-control', 'public, max-age=31536000, immutable').header('x-content-type-options', 'nosniff').send(img.data)
})

// 첨부파일. 브라우저가 열지 않고 언제나 내려받게 한다 (html 이나 svg 가 이 사이트의 주소로 열리면 안 된다)
app.get<{ Params: { id: string; name: string } }>('/media/files/:id/:name', async (req, reply) => {
  const f = /^\d{1,15}$/.test(req.params.id) ? await loadFile(req.params.id, await myId(req)) : null
  if (!f) return reply.code(404).send({ message: '파일이 없어요' })
  return reply.header('content-type', 'application/octet-stream').header('content-disposition', f.disposition).header('x-content-type-options', 'nosniff')
    .header('content-security-policy', 'sandbox').header('cache-control', 'private, no-cache').send(f.data)
})

// 썸네일은 DB에 base64 로 들어 있고, 화면에는 이미지 주소로 내려준다
app.get<{ Params: { id: string; name: string } }>('/media/:id/:name', async (req, reply) => {
  const { id, name } = req.params
  if (!/^\d{1,15}$/.test(id) || name !== 'thumbnail') return reply.code(404).send()
  const { rows } = await pool.query<{ thumbnail: string }>('SELECT thumbnail FROM portfolios WHERE id = $1 AND NOT deleted', [id])
  if (!rows[0]?.thumbnail) return reply.code(404).send()
  return reply
    .header('content-type', 'image/webp')
    .header('cache-control', (req.query as Record<string, string>)?.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300')
    .header('x-content-type-options', 'nosniff')
    .send(Buffer.from(rows[0].thumbnail, 'base64'))
})

// ---------- 회원가입, 로그인 (세션은 Redis, 동시 로그인 불가) ----------

interface User { id: number; email: string; name: string; site_title: string; site_sub_title: string; home_view: HomeView; github: string; instagram: string; instagram_id: string; contact_email: string }
const USER_COLUMNS = 'id, email, name, site_title, site_sub_title, home_view, github, instagram, instagram_id, contact_email'
const publicUser = ({ id: _id, ...u }: Omit<User, 'id'> & { id: unknown }) => u
const NO_REDIS = { message: '로그인 저장소(Redis)에 연결하지 못했어요. 잠시 후 다시 해 주세요' }

async function currentUser(req: FastifyRequest): Promise<User | 'kicked' | null> {
  const s = await readSession(req.cookies[COOKIE])
  if (s === null || s === 'kicked') return s
  const { rows } = await pool.query<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1 AND NOT deleted`, [s])
  return rows[0] ? { ...rows[0], id: Number(rows[0].id) } : null
}

async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  // 다른 사이트에서 보낸 폼 요청을 막기 위해 쓰기 요청에는 이 헤더를 요구한다
  if (req.method !== 'GET' && req.headers['x-pf-admin'] !== '1') return reply.code(403).send({ message: '잘못된 요청이에요' })
  if (!redis.isReady) return reply.code(503).send(NO_REDIS)
  const user = await currentUser(req)
  if (user === 'kicked') return reply.code(401).send({ message: '다른 곳에서 로그인해서 로그아웃됐어요. 다시 로그인해 주세요', reason: 'kicked' })
  if (!user) return reply.code(401).send({ message: '로그인이 필요해요' })
  ;(req as FastifyRequest & { user: User }).user = user
}
const userOf = (req: FastifyRequest) => (req as FastifyRequest & { user: User }).user

async function startSession(reply: FastifyReply, userId: number) {
  const token = await createSession(userId)
  reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: COOKIE_SECURE, maxAge: SESSION_HOURS * 3600 })
}

app.post<{ Body: { email?: string; password?: string; password_confirm?: string; name?: string } }>('/api/auth/signup', async (req, reply) => {
  if (req.headers['x-pf-admin'] !== '1') return reply.code(403).send({ message: '잘못된 요청이에요' })
  if (!redis.isReady) return reply.code(503).send(NO_REDIS)
  if (await tooManyFailures(req.ip)) return reply.code(429).send({ message: '시도가 많아요. 10분 뒤에 다시 해 주세요' })
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  const name = String(req.body?.name ?? '').trim()
  const errors: string[] = []
  if (!isEmail(email)) errors.push('이메일 형식이 올바르지 않아요')
  if (password.length < 8 || password.length > 72) errors.push('비밀번호는 8자 이상 72자 이하로 넣어 주세요')
  if (password !== String(req.body?.password_confirm ?? '')) errors.push('비밀번호와 비밀번호 확인이 서로 달라요')
  if (!isName(name)) errors.push('이름(닉네임)은 사이트 주소로 써요. 빈칸과 / ? # % 없이 40자까지 넣어 주세요 (admin, api, media, projects 는 쓸 수 없어요)')
  if (errors.length) return reply.code(422).send({ errors })
  if (!SIGNUP_EMAILS.has(email)) {
    await recordFailure(req.ip)
    return reply.code(403).send({ message: '가입이 허용된 이메일이 아니에요' })
  }
  // 이메일과 닉네임은 겹칠 수 없다 (지우지 않은 계정 기준). 동시에 가입해도 unique 인덱스가 마지막으로 막는다
  const dup = await pool.query<{ email: boolean; name: boolean }>(
    `SELECT bool_or(lower(email) = $1) AS email, bool_or(lower(name) = lower($2)) AS name FROM users WHERE NOT deleted AND (lower(email) = $1 OR lower(name) = lower($2))`, [email, name])
  if (dup.rows[0]?.email) return reply.code(409).send({ message: '이미 가입한 이메일이에요. 로그인해 주세요' })
  if (dup.rows[0]?.name) return reply.code(409).send({ message: '이미 쓰고 있는 닉네임이에요. 다른 닉네임을 넣어 주세요' })
  // 비밀번호는 bcrypt 해시로만 저장한다
  // 첫 가입자는 주인 없는 예전 프로젝트와 그 선택지를 물려받고, 물려받은 것이 없으면 목업 1개를 만들어 준다
  const db = await pool.connect()
  let id: number
  let user: User
  try {
    await db.query('BEGIN')
    const { rows } = await db.query<User>(
      `INSERT INTO users (email, password, name, site_sub_title) VALUES ($1, crypt($2, gen_salt('bf', 12)), $3, $4) RETURNING ${USER_COLUMNS}`,
      [email, password, name, `${name}의 작업물`])
    user = rows[0]!
    id = Number(user.id)
    await db.query('UPDATE users SET created_by = $1, updated_by = $1 WHERE id = $1', [id])
    const inherited = await db.query('UPDATE portfolios SET created_by = $1 WHERE created_by IS NULL', [id])
    await db.query('UPDATE options SET created_by = $1 WHERE created_by IS NULL', [id])
    for (const c of DEFAULT_CATEGORIES) await addOption(db, id, 'category', c)
    if (!inherited.rowCount) await addSample(db, id, `${ROOT}/seed`)
    await db.query('COMMIT')
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    if ((e as { code?: string }).code === '23505') return reply.code(409).send({ message: '이미 가입한 이메일이거나 쓰고 있는 닉네임이에요' })
    throw e
  } finally { db.release() }
  await startSession(reply, id)
  invalidate()
  return { ok: true, user: publicUser(user) }
})

app.post<{ Body: { email?: string; password?: string } }>('/api/auth/login', async (req, reply) => {
  if (req.headers['x-pf-admin'] !== '1') return reply.code(403).send({ message: '잘못된 요청이에요' })
  if (!redis.isReady) return reply.code(503).send(NO_REDIS)
  if (await tooManyFailures(req.ip)) return reply.code(429).send({ message: '로그인 시도가 많아요. 10분 뒤에 다시 해 주세요' })
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  const { rows } = email && password
    ? await pool.query<User>(
      `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = $1 AND NOT deleted AND password = crypt($2, password)`, [email, password])
    : { rows: [] }
  const user = rows[0]
  if (!user) {
    await recordFailure(req.ip)
    return reply.code(401).send({ message: '이메일이나 비밀번호가 맞지 않아요' })
  }
  await clearFailures(req.ip)
  await startSession(reply, Number(user.id)) // 같은 계정으로 로그인해 있던 다른 곳은 여기서 끊긴다
  return { ok: true, user: publicUser(user) }
})

app.post('/api/auth/logout', async (req, reply) => {
  if (redis.isReady) await destroySession(req.cookies[COOKIE])
  reply.clearCookie(COOKIE, { path: '/' })
  return { ok: true }
})

app.get('/api/auth/me', async (req, reply) => {
  if (!redis.isReady) return reply.code(503).send(NO_REDIS)
  const user = await currentUser(req)
  if (user === 'kicked') return { user: null, reason: 'kicked' }
  return { user: user ? publicUser(user) : null }
})

// ---------- 관리: 포트폴리오 추가·수정·삭제 ----------
// 모든 관리 API는 내가 만든 것(created_by)만 읽고 바꾼다. 남의 것은 없는 것처럼 404 로 답한다.

app.register(async (admin) => {
  admin.addHook('preHandler', requireAdmin)
  // 작업일지는 속한 포트폴리오의 주인 것이다
  const TEXT_LIMITS = { title: { label: '제목', max: 120 }, sub_title: { label: '부제', max: 200 }, readme: { label: 'README', max: MAX_BODY }, content: { label: '내용', max: MAX_BODY } }
  const MY_LOG = (me: string) => `portfolio_id IN (SELECT id FROM portfolios WHERE created_by = ${me})`

  // ---------- Claude API 키와 자동 번역 ----------
  // 누구의 키인지는 요청이 아니라 로그인한 세션에서만 정한다. 키를 돌려주는 주소는 없다.
  admin.register(async (keys) => {
    keys.addHook('onSend', async (_req, reply) => { reply.header('cache-control', 'no-store') })

    keys.get('/api/admin/api-key', async (req) => ({ available: canStoreKeys(), key: await keyInfo(userOf(req).id) }))

    // 등록과 교체는 비밀번호를 다시 확인한다 (열어 둔 화면에서 남이 바꾸지 못하게)
    keys.put<{ Body: { key?: unknown; password?: unknown } }>('/api/admin/api-key', async (req, reply) => {
      if (!canStoreKeys()) return reply.code(503).send({ message: '서버에 암호화 열쇠가 없어 API 키를 등록할 수 없어요' })
      if (await tooManyFailures(req.ip)) return reply.code(429).send({ message: '시도가 많아요. 10분 뒤에 다시 해 주세요' })
      const key = String(req.body?.key ?? '').trim(), me = userOf(req).id
      const { rowCount } = await pool.query('SELECT 1 FROM users WHERE id = $1 AND password = crypt($2, password)', [me, String(req.body?.password ?? '')])
      if (!rowCount) { await recordFailure(req.ip); return reply.code(403).send({ message: '비밀번호가 맞지 않아요' }) }
      if (isPowerfulKey(key)) return reply.code(422).send({ message: '관리자 키나 로그인 토큰은 권한이 커서 받지 않아요. 개인 API 키(sk-ant-usr-...)를 넣어 주세요' })
      if (!isClaudeKey(key)) return reply.code(422).send({ message: 'Claude API 키 모양이 아니에요. sk-ant- 로 시작하는 키 전체를 붙여 넣어 주세요' })
      try { await checkKey(key) } catch (e) { await recordFailure(req.ip); return reply.code(422).send({ message: explain(e) }) }
      stopJob(me)
      await saveKey(me, key)
      return { key: await keyInfo(me) }
    })

    keys.delete('/api/admin/api-key', async (req) => {
      stopJob(userOf(req).id)
      await removeKey(userOf(req).id)
      return { key: null }
    })

    keys.get('/api/admin/auto-translate', async (req) => ({ missing: await countMissing(userOf(req).id), job: jobOf(userOf(req).id) }))
    keys.get('/api/admin/auto-translate/job', async (req) => ({ job: jobOf(userOf(req).id) }))
    // 자동으로 번역할 항목과 언어. 번역하는 중에 바꾸면 다음 번역부터 쓴다
    keys.get('/api/admin/auto-translate/parts', async (req) => listParts(userOf(req).id))
    keys.put<{ Body: { off?: unknown } }>('/api/admin/auto-translate/parts', async (req, reply) =>
      (await saveOff(userOf(req).id, req.body?.off) ? { ok: true } : reply.code(422).send({ message: '모르는 항목이에요. 새로 고친 뒤 다시 해 주세요' })))
    keys.post('/api/admin/auto-translate', async (req, reply) => {
      const me = userOf(req).id
      if (!await keyInfo(me)) return reply.code(409).send({ message: '먼저 Claude API 키를 등록해 주세요' })
      const key = await readKey(me)
      if (!key) return reply.code(409).send({ message: '저장해 둔 API 키를 읽을 수 없어요. 키를 다시 등록해 주세요' })
      const job = startJob(me, key, invalidate)
      return job ? { job } : reply.code(409).send({ message: '이미 번역하고 있어요' })
    })
    keys.delete('/api/admin/auto-translate', async (req) => { stopJob(userOf(req).id); return { ok: true } })
  })

  admin.get('/api/admin/projects', async (req) => {
    // 관리 화면 목록: 비활성화한 것도 자리 그대로 보여 준다
    const { rows } = await pool.query<{ id: string; title: string; sub_title: string; updated_at: Date; active: boolean; likes: number; comments: number }>(
      `SELECT p.id, p.title, p.sub_title, p.updated_at, p.active,
              (SELECT count(*)::int FROM portfolio_likes l WHERE l.portfolio_id = p.id) AS likes,
              (SELECT count(*)::int FROM comments c WHERE c.portfolio_id = p.id AND ${VISIBLE}) AS comments
         FROM portfolios p WHERE p.created_by = $1 AND NOT p.deleted ORDER BY p.sort_order, p.id DESC`, [userOf(req).id])
    const picked = await pickedOptions(rows.map((r) => r.id))
    return {
      projects: rows.map((r) => ({
        id: Number(r.id), slug: String(r.id), title: r.title, summary: r.sub_title, categories: names(picked.get(Number(r.id))!.category),
        thumbnail: `/media/${r.id}/thumbnail?v=${r.updated_at.getTime()}`, active: r.active, likes: r.likes, comments: r.comments,
      })),
    }
  })

  admin.get<{ Params: { id: string } }>('/api/admin/projects/:id', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    const { rows } = await pool.query<Row>(`SELECT ${COLUMNS} FROM portfolios WHERE id = $1 AND created_by = $2 AND NOT deleted`, [req.params.id, userOf(req).id])
    const r = rows[0]
    if (!r) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    const source = await sourceInfo(r.id)
    return {
      // thumb_source: 보일 영역을 다시 고를 때 쓰는 원본. 원본이 없는 옛 글은 null 이고, 그때는 썸네일에서 고른다
      thumb_source: source.has ? `/api/admin/projects/${r.id}/thumb-source?v=${r.updated_at.getTime()}` : null, thumb_crop: source.crop,
      id: Number(r.id), title: r.title, sub_title: r.sub_title, readme: r.readme, readme_type: r.readme_type,
      site_url: r.site_url, repository_url: r.repository_url, options: (await pickedOptions([r.id])).get(Number(r.id))!,
      translations: (await loadTranslations('portfolio', [r.id])).get(Number(r.id))!,
      thumbnail: `/media/${r.id}/thumbnail?v=${r.updated_at.getTime()}`, files: (await filesOf([r.id])).get(Number(r.id))!,
    }
  })

  admin.get<{ Params: { id: string } }>('/api/admin/projects/:id/thumb-source', async (req, reply) => {
    const source = /^\d{1,15}$/.test(req.params.id) ? await loadSource(req.params.id, userOf(req).id) : null
    if (!source) return reply.code(404).send()
    return reply.header('content-type', 'image/webp').header('cache-control', 'private, max-age=300').header('x-content-type-options', 'nosniff').send(source)
  })

  // 폼: 제목, 부제, README(md/html), 사이트 주소, 저장소 주소, 썸네일, thumbnail_crop(썸네일에서 보일 영역 [x, y, 너비, 높이], 비율. 그림 없이 이것만 보내면 저장해 둔 원본에서 다시 자른다),
  // options(분류와 기술에서 고른 선택지 id: {category, dev, design, infra}), translations({en: {title, sub_title, readme, readme_type}, ...}). id 가 있으면 수정
  admin.post('/api/admin/projects', async (req, reply) => {
    const fields: Record<string, string> = {}
    let thumb: Buffer | null = null
    for await (const part of req.parts()) {
      if (part.type === 'field' && part.valueTruncated) return reply.code(400).send({ message: '보낸 내용이 너무 커요. 그림을 줄여 주세요' })
      if (part.type === 'field') { fields[part.fieldname] = String(part.value ?? ''); continue }
      const data = await part.toBuffer()
      if (!data.length) continue
      if (part.file.truncated) return reply.code(400).send({ message: `${part.filename} 파일이 너무 커요 (10MB까지)` })
      if (part.fieldname === 'thumbnail') thumb = data
      else if (part.fieldname === 'readmeFile') fields.readme = data.toString('utf8')
    }

    const id = (fields.id ?? '').trim()
    if (isTranslating(userOf(req).id, 'portfolio', id)) return reply.code(409).send({ message: LOCKED })
    const title = (fields.title ?? '').trim()
    const subTitle = (fields.sub_title ?? '').trim()
    // base64 그림은 파일로 빼고 주소만 남긴다. 본문의 한도는 그림을 뺀 뒤에 본다
    const images: FoundImages = new Map()
    const readme = pullImages(fields.readme ?? '', images)
    const readmeType = (fields.readme_type ?? 'md').trim() as ReadmeType
    const site = (fields.site_url ?? '').trim()
    const repository = (fields.repository_url ?? '').trim()
    const picks = parsePicks(fields.options)
    if (!picks) return reply.code(422).send({ errors: ['분류와 기술을 읽을 수 없어요 (한 칸에 40개까지)'] })
    const me = userOf(req).id

    const errors: string[] = []
    if (id && !/^\d{1,15}$/.test(id)) errors.push('수정할 포트폴리오를 찾을 수 없어요')
    if (!title) errors.push('제목을 넣어 주세요')
    if (title.length > 120) errors.push('제목은 120자까지 넣을 수 있어요')
    if (subTitle.length > 200) errors.push('부제는 200자까지 넣을 수 있어요')
    if (!readme.trim()) errors.push('README를 넣어 주세요')
    if (Buffer.byteLength(readme) > MAX_BODY) errors.push('README가 너무 커요 (5MB까지)')
    if (!README_TYPES.includes(readmeType)) errors.push('README 형식은 md 또는 html 이어야 해요')
    if (site && !isUrl(site)) errors.push('사이트 주소는 http(s) 주소여야 해요')
    if (repository && !isUrl(repository)) errors.push('저장소 주소는 http(s) 주소여야 해요')
    let rawTr: unknown
    try { rawTr = fields.translations === undefined ? undefined : JSON.parse(pullImages(fields.translations, images)) } catch { rawTr = null }
    const translations = parseTranslations('portfolio', rawTr, TEXT_LIMITS, errors)
    if (!picks.some((p) => p.kind === 'category')) errors.push('분류를 하나 이상 골라 주세요')
    if (!id && !thumb) errors.push('썸네일을 넣어 주세요')
    const crop = parseCrop(fields.thumbnail_crop)
    if (crop === null) errors.push('썸네일에서 보일 영역을 읽을 수 없어요')
    if (!errors.length && !(await canPick(me, picks, id))) errors.push('고를 수 없는 분류나 기술이 있어요. 새로 고친 뒤 다시 해 주세요')
    if (errors.length) return reply.code(422).send({ errors })

    let newThumb: NewThumb | null = null
    if (thumb) {
      try { newThumb = await fromUpload(thumb, crop ?? null) }
      catch { return reply.code(422).send({ errors: ['썸네일 이미지를 읽을 수 없어요 (webp, png, jpg)'] }) }
    } else if (crop && id) {
      newThumb = await fromSaved(id, me, crop)
      if (!newThumb) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    }

    const values = [title, subTitle, readme, readmeType, site, repository, me, newThumb?.thumbnail ?? null]
    const saved = await transaction(async (db) => {
      await saveImages(db, images)
      const r = id
        ? await db.query<{ id: string }>(
          `UPDATE portfolios SET title = $1, sub_title = $2, readme = $3, readme_type = $4, site_url = $5, repository_url = $6,
                  updated_by = $7, updated_at = now(), thumbnail = COALESCE($8, thumbnail)
           WHERE id = $9 AND created_by = $7 AND NOT deleted RETURNING id`, [...values, id])
        : await db.query<{ id: string }>(
          // 새 포트폴리오는 맨 앞에 놓는다
          `INSERT INTO portfolios (title, sub_title, readme, readme_type, site_url, repository_url, created_by, updated_by, thumbnail, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, (SELECT COALESCE(MIN(sort_order), 1) - 1 FROM portfolios WHERE created_by = $7 AND NOT deleted)) RETURNING id`, values)
      const row = r.rows[0]
      if (row) {
        if (newThumb) await saveSource(db, row.id, newThumb)
        await savePicks(db, row.id, picks.map((p) => p.id))
        await saveTranslations(db, 'portfolio', row.id, translations)
      }
      return row?.id
    })
    if (!saved) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    invalidate()
    return { ok: true, id: Number(saved) }
  })

  // 첨부파일 하나 올리기. 이름은 name 칸으로 먼저 보낸다 (파일 칸에 딸린 이름은 한글이 깨질 수 있다)
  admin.post<{ Params: { id: string } }>('/api/admin/projects/:id/files', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    const part = await req.file({ limits: { fileSize: MAX_FILE, files: 1 }, throwFileSizeLimit: false })
    if (!part) return reply.code(422).send({ message: '파일을 골라 주세요' })
    const data = await part.toBuffer(), field = part.fields.name
    if (part.file.truncated) return reply.code(422).send({ message: '파일은 하나에 20MB까지 올릴 수 있어요' })
    const name = field && !Array.isArray(field) && field.type === 'field' ? String(field.value) : part.filename
    const r = await addFile(req.params.id, userOf(req).id, name, data)
    if (!r) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    if (r === 'full') return reply.code(422).send({ message: `파일은 ${MAX_FILES}개까지 붙일 수 있어요` })
    invalidate()
    return r
  })
  admin.delete<{ Params: { id: string } }>('/api/admin/files/:id', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id) || !await removeFile(req.params.id, userOf(req).id)) return reply.code(404).send({ message: '파일이 없어요' })
    invalidate()
    return { ok: true }
  })

  // 표시 순서 저장. 보이는 포트폴리오의 id 를 원하는 순서대로 모두 보낸다.
  admin.put<{ Body: { ids?: unknown } }>('/api/admin/projects/order', async (req, reply) => {
    const raw = Array.isArray(req.body?.ids) ? req.body.ids : []
    const ids = raw.map((v) => Number(v))
    if (!ids.length || ids.some((n) => !Number.isSafeInteger(n) || n <= 0) || new Set(ids).size !== ids.length) {
      return reply.code(400).send({ message: '순서 정보가 올바르지 않아요' })
    }
    const live = await pool.query<{ id: string }>('SELECT id FROM portfolios WHERE created_by = $1 AND NOT deleted', [userOf(req).id])
    const have = new Set(live.rows.map((r) => Number(r.id)))
    if (have.size !== ids.length || ids.some((n) => !have.has(n))) {
      return reply.code(409).send({ message: '목록이 바뀌었어요. 새로 고친 뒤 다시 해 주세요' })
    }
    await pool.query(
      `UPDATE portfolios p SET sort_order = o.n, updated_by = $2, updated_at = now()
         FROM unnest($1::bigint[]) WITH ORDINALITY AS o(id, n)
        WHERE p.id = o.id AND p.created_by = $2 AND NOT p.deleted AND p.sort_order IS DISTINCT FROM o.n::int`, [ids, userOf(req).id])
    invalidate()
    return { ok: true }
  })

  // 삭제는 표시만 한다 (deleted, deleted_at, deleted_by). DB에서 지우지 않아 되돌릴 수 있다.
  admin.delete<{ Params: { id: string } }>('/api/admin/projects/:id', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    if (isTranslating(userOf(req).id, 'portfolio', req.params.id)) return reply.code(409).send({ message: LOCKED })
    const r = await pool.query('UPDATE portfolios SET deleted = true, deleted_at = now(), deleted_by = $2 WHERE id = $1 AND created_by = $2 AND NOT deleted', [req.params.id, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    invalidate()
    return { ok: true }
  })

  // 비활성화 / 활성화: 지우지 않고 공개 화면에서만 숨긴다 (순서와 자리는 그대로)
  admin.put<{ Params: { kind: string; id: string }; Body: { active?: unknown } }>('/api/admin/:kind/:id/active', async (req, reply) => {
    const table = req.params.kind === 'projects' ? 'portfolios' : req.params.kind === 'logs' ? 'processes' : null
    if (!table || !/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '항목이 없어요' })
    if (typeof req.body?.active !== 'boolean') return reply.code(400).send({ message: 'active 값이 필요해요' })
    const mine = table === 'portfolios' ? 'created_by = $3' : MY_LOG('$3')
    const r = await pool.query(`UPDATE ${table} SET active = $2, updated_by = $3 WHERE id = $1 AND ${mine} AND NOT deleted`, [req.params.id, req.body.active, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '항목이 없어요' })
    invalidate()
    return { ok: true }
  })

  // ---------- 휴지통 ----------
  // 삭제 표시된 것만 다룬다. 여기서 지우면 DB에서 실제로 사라져 되돌릴 수 없다.
  // 작업일지는 속한 포트폴리오가 살아 있는 것만 따로 보여 준다 (포트폴리오째 지운 일지는 포트폴리오와 함께 움직인다).
  admin.get('/api/admin/trash', async (req) => {
    const me = userOf(req).id
    const [p, l] = await Promise.all([
      pool.query<{ id: string; title: string; deleted_at: Date; logs: string }>(
        `SELECT p.id, p.title, p.deleted_at, (SELECT count(*) FROM processes x WHERE x.portfolio_id = p.id) AS logs
         FROM portfolios p WHERE p.created_by = $1 AND p.deleted ORDER BY p.deleted_at DESC, p.id DESC`, [me]),
      pool.query<{ id: string; title: string; target_date: string; deleted_at: Date; portfolio_title: string }>(
        `SELECT x.id, x.title, to_char(x.target_date, 'YYYY-MM-DD') AS target_date, x.deleted_at, p.title AS portfolio_title
         FROM processes x JOIN portfolios p ON p.id = x.portfolio_id WHERE p.created_by = $1 AND x.deleted AND NOT p.deleted ORDER BY x.deleted_at DESC, x.id DESC`, [me]),
    ])
    const picked = await pickedOptions(p.rows.map((r) => r.id))
    return {
      projects: p.rows.map((r) => ({ id: Number(r.id), title: r.title, categories: names(picked.get(Number(r.id))!.category), deleted_at: r.deleted_at, logs: Number(r.logs) })),
      logs: l.rows.map((r) => ({ id: Number(r.id), title: r.title, target_date: r.target_date, deleted_at: r.deleted_at, portfolio_title: r.portfolio_title })),
    }
  })

  // 휴지통에 있는 포트폴리오의 썸네일. 공개 /media 는 삭제된 것을 내주지 않으므로 로그인한 관리자에게만 따로 준다.
  admin.get<{ Params: { id: string } }>('/api/admin/trash/projects/:id/thumbnail', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send()
    const { rows } = await pool.query<{ thumbnail: string }>('SELECT thumbnail FROM portfolios WHERE id = $1 AND created_by = $2 AND deleted', [req.params.id, userOf(req).id])
    if (!rows[0]?.thumbnail) return reply.code(404).send()
    return reply.header('content-type', 'image/webp').header('cache-control', 'private, max-age=300').header('x-content-type-options', 'nosniff').send(Buffer.from(rows[0].thumbnail, 'base64'))
  })

  const trashKind = (k: string) => (k === 'projects' || k === 'logs' ? k : null)

  // 복구: 삭제 표시를 지운다
  admin.post<{ Params: { kind: string; id: string } }>('/api/admin/trash/:kind/:id/restore', async (req, reply) => {
    const kind = trashKind(req.params.kind)
    if (!kind || !/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '휴지통에 없어요' })
    const r = kind === 'projects'
      ? await pool.query('UPDATE portfolios SET deleted = false, deleted_at = NULL, deleted_by = NULL, updated_by = $2 WHERE id = $1 AND created_by = $2 AND deleted', [req.params.id, userOf(req).id])
      : await pool.query(
        `UPDATE processes x SET deleted = false, deleted_at = NULL, deleted_by = NULL, updated_by = $2
         FROM portfolios p WHERE x.id = $1 AND x.deleted AND p.id = x.portfolio_id AND p.created_by = $2 AND NOT p.deleted`, [req.params.id, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '휴지통에 없어요' })
    invalidate()
    return { ok: true }
  })

  // 완전 삭제: DB에서 실제로 지운다. 삭제 표시된 것만 지울 수 있다. 포트폴리오는 딸린 작업일지도 함께 지운다.
  admin.delete<{ Params: { kind: string; id: string } }>('/api/admin/trash/:kind/:id', async (req, reply) => {
    const kind = trashKind(req.params.kind)
    if (!kind || !/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '휴지통에 없어요' })
    const r = kind === 'projects'
      ? await pool.query(
        `WITH gone AS (DELETE FROM processes x USING portfolios p WHERE x.portfolio_id = $1 AND p.id = x.portfolio_id AND p.created_by = $2 AND p.deleted)
         DELETE FROM portfolios WHERE id = $1 AND created_by = $2 AND deleted`, [req.params.id, userOf(req).id])
      : await pool.query(`DELETE FROM processes WHERE id = $1 AND ${MY_LOG('$2')} AND deleted`, [req.params.id, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '휴지통에 없어요' })
    return { ok: true }
  })

  // 입력 중인 내용을 저장 전에 미리 보기 (공개 화면과 같은 변환·걸러내기를 거친다)
  admin.post<{ Body: { content?: string; readme_type?: string } }>('/api/admin/preview', { bodyLimit: MAX_FORM }, async (req, reply) => {
    const content = String(req.body?.content ?? ''), type = String(req.body?.readme_type ?? 'md')
    if (!(README_TYPES as readonly string[]).includes(type)) return reply.code(422).send({ errors: ['형식은 md 또는 html 이어야 해요'] })
    if (Buffer.byteLength(content) > MAX_BODY) return reply.code(422).send({ errors: ['내용이 너무 길어요 (5MB까지)'] })
    return renderReadme(content, type as ReadmeType)
  })

  // ---------- 작업일지 (processes) ----------
  admin.get<{ Params: { id: string } }>('/api/admin/projects/:id/logs', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '포트폴리오가 없어요' })
    // 관리 화면에서는 최근 날짜가 위로 온다
    const { rows } = await pool.query<LogRow & { active: boolean }>(`SELECT ${LOG_COLUMNS}, active FROM processes WHERE portfolio_id = $1 AND ${MY_LOG('$2')} AND NOT deleted ORDER BY processes.target_date DESC, id DESC`, [req.params.id, userOf(req).id])
    const tr = await loadTranslations('log', rows.map((r) => r.id))
    return { logs: rows.map((r) => ({ translations: tr.get(Number(r.id))!, id: Number(r.id), title: r.title, sub_title: r.sub_title, content: r.content, readme_type: r.readme_type, target_date: r.target_date, active: r.active })) }
  })

  // 추가(id 없음) 또는 수정(id 있음)
  admin.post<{ Body: { id?: number; portfolio_id?: number; title?: string; sub_title?: string; content?: string; readme_type?: string; target_date?: string; translations?: unknown } }>('/api/admin/logs', { bodyLimit: MAX_FORM }, async (req, reply) => {
    const b = req.body ?? {}
    const id = Number(b.id ?? 0), portfolioId = Number(b.portfolio_id ?? 0)
    if (isTranslating(userOf(req).id, 'log', id)) return reply.code(409).send({ message: LOCKED })
    const title = String(b.title ?? '').trim(), sub = String(b.sub_title ?? '').trim()
    const images: FoundImages = new Map()
    const content = pullImages(String(b.content ?? ''), images), type = String(b.readme_type ?? 'md'), date = String(b.target_date ?? '').trim()
    const errors: string[] = []
    if (!title) errors.push('제목을 넣어 주세요')
    if (title.length > 120) errors.push('제목은 120자까지 넣을 수 있어요')
    if (sub.length > 200) errors.push('부제는 200자까지 넣을 수 있어요')
    if (!isDate(date)) errors.push('날짜를 넣어 주세요')
    if (!(README_TYPES as readonly string[]).includes(type)) errors.push('내용 형식은 md 또는 html 이어야 해요')
    if (Buffer.byteLength(content) > MAX_BODY) errors.push('내용이 너무 길어요 (5MB까지)')
    if (!Number.isSafeInteger(id) || id < 0 || !Number.isSafeInteger(portfolioId) || portfolioId < 0) errors.push('요청이 올바르지 않아요')
    const translations = parseTranslations('log', b.translations === undefined ? undefined : JSON.parse(pullImages(JSON.stringify(b.translations), images)), TEXT_LIMITS, errors)
    if (errors.length) return reply.code(422).send({ errors })
    const me = userOf(req).id
    const saved = await transaction(async (db) => {
      await saveImages(db, images)
      const r = id
        ? await db.query<{ id: string }>(
          `UPDATE processes SET title = $1, sub_title = $2, content = $3, readme_type = $4, target_date = $5, updated_by = $6, updated_at = now()
            WHERE id = $7 AND ${MY_LOG('$6')} AND NOT deleted RETURNING id`, [title, sub, content, type, date, me, id])
        : await db.query<{ id: string }>(
          `INSERT INTO processes (portfolio_id, title, sub_title, content, readme_type, target_date, created_by, updated_by)
           SELECT p.id, $2, $3, $4, $5, $6, $7, $7 FROM portfolios p WHERE p.id = $1 AND p.created_by = $7 AND NOT p.deleted RETURNING id`,
          [portfolioId, title, sub, content, type, date, me])
      if (r.rows[0]) await saveTranslations(db, 'log', r.rows[0].id, translations)
      return r.rows[0]?.id
    })
    if (!saved) return reply.code(404).send({ message: id ? '작업일지가 없어요' : '포트폴리오가 없어요' })
    invalidate()
    return { ok: true, id: Number(saved) }
  })

  admin.delete<{ Params: { id: string } }>('/api/admin/logs/:id', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '작업일지가 없어요' })
    if (isTranslating(userOf(req).id, 'log', req.params.id)) return reply.code(409).send({ message: LOCKED })
    const r = await pool.query(`UPDATE processes SET deleted = true, deleted_at = now(), deleted_by = $2 WHERE id = $1 AND ${MY_LOG('$2')} AND NOT deleted`, [req.params.id, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '작업일지가 없어요' })
    invalidate()
    return { ok: true }
  })

  // 메인 왼쪽 위 제목·부제와 처음 열 때의 보기 방식 (내 계정의 site_title, site_sub_title, home_view)
  const SITE_LIMITS = { site_title: { label: '제목', max: 40 }, site_sub_title: { label: '부제', max: 120 } }
  admin.get('/api/admin/site', async (req) => ({ translations: (await loadTranslations('site', [userOf(req).id])).get(userOf(req).id)! }))
  admin.put<{ Body: { site_title?: string; site_sub_title?: string; home_view?: string; translations?: unknown } }>('/api/admin/site', async (req, reply) => {
    if (isTranslating(userOf(req).id, 'site')) return reply.code(409).send({ message: LOCKED })
    const title = String(req.body?.site_title ?? '').trim()
    const sub = String(req.body?.site_sub_title ?? '').trim()
    const view = String(req.body?.home_view ?? '')
    const errors: string[] = []
    if (!title) errors.push('제목을 넣어 주세요')
    if (title.length > 40) errors.push('제목은 40자까지 넣을 수 있어요')
    if (sub.length > 120) errors.push('부제는 120자까지 넣을 수 있어요')
    if (view !== 'list' && view !== 'grid') errors.push('기본 보기는 리스트 또는 그리드여야 해요')
    const translations = parseTranslations('site', req.body?.translations, SITE_LIMITS, errors)
    if (errors.length) return reply.code(422).send({ errors })
    const me = userOf(req).id
    await transaction(async (db) => {
      await db.query('UPDATE users SET site_title = $1, site_sub_title = $2, home_view = $3, updated_by = $4, updated_at = now() WHERE id = $4', [title, sub, view, me])
      await saveTranslations(db, 'site', me, translations)
    })
    invalidate()
    return { ok: true, site_title: title, site_sub_title: sub, home_view: view }
  })

  // 메인 오른쪽 위 연락처 (내 계정의 github, instagram, instagram_id, contact_email). 인스타그램 칸을 보내지 않으면 그대로 두고, 아이디만 있으면 주소를 만든다
  admin.put<{ Body: { github?: string; instagram?: string; instagram_id?: string; contact_email?: string } }>('/api/admin/profile', async (req, reply) => {
    const github = String(req.body?.github ?? '').trim(), email = String(req.body?.contact_email ?? '').trim()
    const instagramId = String(req.body?.instagram_id ?? userOf(req).instagram_id).trim().replace(/^@/, '')
    if (instagramId && !/^[A-Za-z0-9._]{1,30}$/.test(instagramId)) return reply.code(422).send({ errors: ['인스타그램 아이디는 영문, 숫자, 마침표, 밑줄로 30자까지예요'] })
    const instagram = String(req.body?.instagram ?? userOf(req).instagram).trim() || (instagramId && `https://www.instagram.com/${instagramId}/`)
    if (github && !isUrl(github)) return reply.code(422).send({ errors: ['GitHub 주소는 http(s) 주소여야 해요'] })
    if (instagram && !isUrl(instagram)) return reply.code(422).send({ errors: ['인스타그램 주소는 http(s) 주소여야 해요'] })
    if (email && !isEmail(email)) return reply.code(422).send({ errors: ['연락처 이메일 형식이 올바르지 않아요'] })
    await pool.query('UPDATE users SET github = $1, contact_email = $2, instagram = $4, instagram_id = $5, updated_by = $3, updated_at = now() WHERE id = $3', [github, email, userOf(req).id, instagram, instagramId])
    invalidate()
    return { ok: true, github, instagram, instagram_id: instagramId, contact_email: email }
  })

  // ---------- 분류·기술 선택지 (options, 내 것만) ----------
  admin.get('/api/admin/options', async (req) => listOptions(userOf(req).id))

  // 분류·기술 이름의 번역. 저장은 한 언어씩: {lang, names: {선택지 id: 이름}} (빈 이름이면 그 번역을 지운다)
  admin.get('/api/admin/options/names', async (req) => optionNames(userOf(req).id))
  admin.put<{ Body: { lang?: unknown; names?: unknown } }>('/api/admin/options/names', async (req, reply) => {
    if (isTranslating(userOf(req).id, 'option')) return reply.code(409).send({ message: LOCKED })
    const lang = req.body?.lang as TrLang, raw = req.body?.names
    if (!TR_LANGS.includes(lang) || !raw || typeof raw !== 'object') return reply.code(400).send({ message: '번역을 읽을 수 없어요' })
    const list = Object.entries(raw).map(([id, name]) => ({ id: Number(id), name: String(name ?? '').trim() }))
    if (list.some((n) => !Number.isSafeInteger(n.id) || n.id <= 0)) return reply.code(400).send({ message: '번역을 읽을 수 없어요' })
    if (list.some((n) => n.name.length > MAX_OPTION_NAME)) return reply.code(422).send({ errors: [`이름은 ${MAX_OPTION_NAME}자까지 넣을 수 있어요`] })
    await saveOptionNames(userOf(req).id, lang, list)
    invalidate()
    return { ok: true }
  })

  // 추가. 같은 이름이 있으면 새로 만들지 않고 그것을 돌려준다
  admin.post<{ Body: { kind?: unknown; name?: unknown } }>('/api/admin/options', async (req, reply) => {
    const kind = req.body?.kind, name = String(req.body?.name ?? '').trim()
    if (!isKind(kind)) return reply.code(400).send({ message: '선택지 종류가 올바르지 않아요' })
    if (!name || name.length > MAX_OPTION_NAME) return reply.code(422).send({ errors: [`이름은 1자 이상 ${MAX_OPTION_NAME}자 이하로 넣어 주세요`] })
    const option = await addOption(pool, userOf(req).id, kind, name)
    invalidate()
    return option
  })

  // 목록에서만 지운다. 이미 고른 포트폴리오에는 그대로 남고, 같은 이름을 다시 추가하면 되살아난다
  admin.delete<{ Params: { id: string } }>('/api/admin/options/:id', async (req, reply) => {
    if (!/^\d{1,15}$/.test(req.params.id)) return reply.code(404).send({ message: '선택지가 없어요' })
    if (isTranslating(userOf(req).id, 'option', req.params.id)) return reply.code(409).send({ message: LOCKED })
    const r = await pool.query('UPDATE options SET deleted = true, deleted_at = now(), deleted_by = $2 WHERE id = $1 AND created_by = $2 AND NOT deleted', [req.params.id, userOf(req).id])
    if (!r.rowCount) return reply.code(404).send({ message: '선택지가 없어요' })
    return { ok: true }
  })

  // ---------- 프로젝트 그룹 (portfolio_groups, 내 것만) ----------
  admin.get('/api/admin/groups', async (req) => ({ groups: await listGroups(userOf(req).id) }))

  // 추가(id 없음) 또는 수정(id 있음). project_ids 는 묶을 포트폴리오 전부를 보낸다
  const GROUP_LIMITS = { title: { label: '그룹 제목', max: MAX_GROUP_TITLE }, sub_title: { label: '그룹 부제', max: MAX_GROUP_SUB } }
  admin.post<{ Body: { id?: unknown; title?: unknown; sub_title?: unknown; project_ids?: unknown; translations?: unknown } }>('/api/admin/groups', async (req, reply) => {
    const b = req.body ?? {}
    const id = Number(b.id ?? 0)
    if (isTranslating(userOf(req).id, 'group', id)) return reply.code(409).send({ message: LOCKED })
    const title = String(b.title ?? '').trim(), sub = String(b.sub_title ?? '').trim()
    const ids: unknown[] = Array.isArray(b.project_ids) ? b.project_ids : []
    const isId = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0
    const errors: string[] = []
    if (id && !isId(id)) errors.push('수정할 그룹을 찾을 수 없어요')
    if (!title) errors.push('그룹 제목을 넣어 주세요')
    if (title.length > MAX_GROUP_TITLE) errors.push(`그룹 제목은 ${MAX_GROUP_TITLE}자까지 넣을 수 있어요`)
    if (sub.length > MAX_GROUP_SUB) errors.push(`그룹 부제는 ${MAX_GROUP_SUB}자까지 넣을 수 있어요`)
    if (!ids.every(isId) || new Set(ids).size !== ids.length) errors.push('묶을 포트폴리오를 다시 골라 주세요')
    const translations = parseTranslations('group', b.translations, GROUP_LIMITS, errors)
    if (errors.length) return reply.code(422).send({ errors })
    const saved = await saveGroup(userOf(req).id, { id, title, sub_title: sub, project_ids: ids as number[], translations })
    if (saved === null) return reply.code(404).send({ message: '그룹이 없어요' })
    if (saved === 'conflict') return reply.code(409).send({ message: '이미 다른 그룹에 있거나 삭제된 포트폴리오가 있어요. 새로 고친 뒤 다시 해 주세요' })
    invalidate()
    return { ok: true, id: saved }
  })

  // 그룹만 지운다. 묶여 있던 포트폴리오는 그대로 남는다
  admin.delete<{ Params: { id: string } }>('/api/admin/groups/:id', async (req, reply) => {
    if (isTranslating(userOf(req).id, 'group', req.params.id)) return reply.code(409).send({ message: LOCKED })
    if (!/^\d{1,15}$/.test(req.params.id) || !(await deleteGroup(userOf(req).id, req.params.id))) return reply.code(404).send({ message: '그룹이 없어요' })
    invalidate()
    return { ok: true }
  })

  // ---------- 포스트잇 메모 (notes, 내 것만) ----------
  const isRowId = (v: string) => /^\d{1,15}$/.test(v)
  const NO_NOTE = { message: '메모가 없어요' }
  admin.get('/api/admin/notes', async (req) => ({ notes: await listNotes(userOf(req).id) }))

  // 추가(id 없음, 자리와 크기도 함께) 또는 내용 수정(id 있음)
  admin.post<{ Body: { id?: unknown; title?: unknown; content?: unknown; project_id?: unknown; color?: unknown } }>('/api/admin/notes', async (req, reply) => {
    const b = req.body ?? {}, me = userOf(req).id
    const title = String(b.title ?? '').trim(), content = String(b.content ?? '').trimEnd()
    const projectId = b.project_id == null ? null : Number(b.project_id)
    const color = b.color as NoteColor
    const layout = b.id ? null : parseLayout(b)
    const errors: string[] = []
    if (!title && !content.trim()) errors.push('제목이나 내용을 넣어 주세요')
    if (title.length > MAX_NOTE_TITLE) errors.push(`제목은 ${MAX_NOTE_TITLE}자까지 넣을 수 있어요`)
    if (content.length > MAX_NOTE_CONTENT) errors.push('내용은 10,000자까지 넣을 수 있어요')
    if (!NOTE_COLORS.includes(color)) errors.push('메모 색을 다시 골라 주세요')
    if (projectId !== null && !(Number.isSafeInteger(projectId) && projectId > 0 && await canAttach(me, projectId))) errors.push('프로젝트를 다시 골라 주세요')
    if (!b.id && !layout) errors.push('메모를 붙일 자리가 올바르지 않아요')
    if (errors.length) return reply.code(422).send({ errors })
    const text = { title, content, project_id: projectId, color }
    if (layout) return addNote(me, text, layout)
    return (isRowId(String(b.id)) && await editNote(me, String(b.id), text)) || reply.code(404).send(NO_NOTE)
  })

  // 옮기거나 크기를 바꾼 뒤의 자리
  admin.put<{ Params: { id: string } }>('/api/admin/notes/:id/layout', async (req, reply) => {
    const layout = parseLayout(req.body)
    if (!layout) return reply.code(400).send({ message: '메모를 붙일 자리가 올바르지 않아요' })
    if (!isRowId(req.params.id) || !(await moveNote(userOf(req).id, req.params.id, layout))) return reply.code(404).send(NO_NOTE)
    return { ok: true }
  })

  admin.delete<{ Params: { id: string } }>('/api/admin/notes/:id', async (req, reply) => {
    if (!isRowId(req.params.id) || !(await deleteNote(userOf(req).id, req.params.id))) return reply.code(404).send(NO_NOTE)
    return { ok: true }
  })

  // ---------- 댓글 (내 글에 달린 것만) ----------
  admin.get('/api/admin/comments', async (req) => adminComments(userOf(req).id))
  admin.put<{ Body: { id?: unknown } }>('/api/admin/comments/seen', async (req, reply) => {
    const id = Number(req.body?.id)
    if (!Number.isSafeInteger(id) || id < 0) return reply.code(400).send({ message: '요청이 올바르지 않아요' })
    await seenComments(userOf(req).id, id)
    return { ok: true }
  })
  // 숨기면 공개 화면에서만 사라지고(답글도 함께) 다시 보이게 할 수 있다. 삭제하면 내용까지 지워져 되돌릴 수 없다
  admin.put<{ Params: { id: string }; Body: { active?: unknown } }>('/api/admin/comments/:id/visible', async (req, reply) => {
    if (typeof req.body?.active !== 'boolean') return reply.code(400).send({ message: 'active 값이 필요해요' })
    return isRowId(req.params.id) && await hideComment(userOf(req).id, req.params.id, req.body.active) ? { ok: true } : reply.code(404).send({ message: '댓글이 없어요' })
  })
  admin.delete<{ Params: { id: string } }>('/api/admin/comments/:id', async (req, reply) =>
    isRowId(req.params.id) && await removeComment(userOf(req).id, req.params.id) ? { ok: true } : reply.code(404).send({ message: '댓글이 없어요' }))

  // 고정한 댓글은 그 글의 댓글 맨 위에 정한 순서로 나온다
  admin.put<{ Params: { id: string }; Body: { pinned?: unknown } }>('/api/admin/comments/:id/pin', async (req, reply) => {
    if (typeof req.body?.pinned !== 'boolean') return reply.code(400).send({ message: 'pinned 값이 필요해요' })
    return isRowId(req.params.id) && await pinComment(userOf(req).id, req.params.id, req.body.pinned) ? { ok: true } : reply.code(404).send({ message: '고정할 수 있는 댓글이 없어요' })
  })
  admin.put<{ Params: { id: string }; Body: { ids?: unknown } }>('/api/admin/projects/:id/pins', async (req, reply) => {
    const ids = req.body?.ids
    if (!isRowId(req.params.id) || !Array.isArray(ids) || ids.length > 1000 || new Set(ids).size !== ids.length || !ids.every((n) => Number.isSafeInteger(n) && n > 0)) return reply.code(400).send({ message: '순서가 올바르지 않아요' })
    await orderPins(userOf(req).id, req.params.id, ids)
    return { ok: true }
  })

  // 공개 화면에 조회수, 좋아요, 댓글을 보일지
  admin.put<{ Body: { views?: unknown; likes?: unknown; comments?: unknown } }>('/api/admin/reactions', async (req, reply) => {
    const { views, likes, comments } = req.body ?? {}
    if (typeof views !== 'boolean' || typeof likes !== 'boolean' || typeof comments !== 'boolean') return reply.code(400).send({ message: '설정을 읽을 수 없어요' })
    await saveShow(userOf(req).id, { views, likes, comments })
    invalidate()
    return { ok: true }
  })

  // 내 사이트의 방문자: 전체와 인스타그램에서 온 사람
  admin.get('/api/admin/visits', (req) => visitStats(userOf(req).id))

  // 서버 상태 (CPU, RAM, 디스크)
  admin.get('/api/admin/system', () => systemStatus())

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
await loadSecret()
await seed(`${ROOT}/seed`)
await app.listen({ host: '0.0.0.0', port: PORT })

// 어느 글에도 없는 그림을 시작할 때와 하루에 한 번 정리한다
const clean = () => cleanImages().catch((e) => app.log.error(e, '그림 정리 실패'))
void clean()
setInterval(clean, 24 * 3600_000).unref()

// 다른 프로그램(translate.ts)이 DB를 바꾼 뒤 이 신호를 보내면, 외워 둔 공개 데이터를 버리고 새로 읽는다
process.on('SIGHUP', invalidate)
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, async () => { await app.close(); await pool.end(); await redis.quit().catch(() => {}); process.exit(0) })
