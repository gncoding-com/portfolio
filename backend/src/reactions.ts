// 게시물별 조회수, 좋아요, 댓글.
// 조회수는 한 사람이 글마다 하루에 한 번, 좋아요는 브라우저의 익명 쿠키로 글마다 한 번, 댓글은 가입 없이 ID 와 비밀번호로 쓴다.
// IP 는 DB 에 남기지 않는다. 횟수를 제한할 때만 Redis 에 잠깐 둔다.
import { createHash, randomBytes } from 'node:crypto'
import { pool } from './db.ts'
import { redis } from './session.ts'
import { isNew, today, withinDailyLimit } from './visits.ts'
import type { AdminComment, PostComment, Reactions, ReactionShow } from './types.ts'

export const MAX_AUTHOR = 20
export const MAX_COMMENT = 1000
export const COMMENTS_PER_HOUR = 15
const LIKES_PER_DAY = 30 // 한 IP 에서 한 글이나 한 댓글에 하루에 새로 누를 수 있는 수 (쿠키를 지워 가며 부풀리지 못하게)
const WRONG_LIMIT = 5 // 비밀번호를 틀릴 수 있는 수 (10분)
const ADMIN_LIST = 200

// 공개된 글만: 지우지 않았고 비활성화하지 않은 것
const LIVE = 'NOT p.deleted AND p.active'
// 내 글: 관리 화면에서는 비활성화했거나 댓글을 꺼 둔 글의 댓글도 다룬다
const OWN = (me: string) => `(NOT p.deleted AND p.created_by = ${me}::bigint)`
// 화면에 나오는 댓글: 지우거나 숨기지 않은 것. 숨긴 댓글에 달린 답글은 함께 숨는다
export const VISIBLE = `NOT c.deleted AND c.active AND NOT EXISTS (SELECT 1 FROM comments h WHERE h.id = c.parent_id AND NOT h.active)`

export interface Post { id: string; owner: number; show: ReactionShow }
/** 공개된 글과 그 주인. me 를 주면 그 사람의 글은 비활성화했어도 찾는다. 없으면 null */
export async function findPost(id: string, me: number | null = null): Promise<Post | null> {
  if (!/^\d{1,15}$/.test(id)) return null
  const { rows: [r] } = await pool.query<{ id: string; owner: string; views: boolean; likes: boolean; comments: boolean }>(
    `SELECT p.id, u.id AS owner, u.show_views AS views, u.show_likes AS likes, u.show_comments AS comments
       FROM portfolios p JOIN users u ON u.id = p.created_by AND NOT u.deleted WHERE p.id = $1 AND (${LIVE} OR ${OWN('$2')})`, [id, me])
  return r ? { id: r.id, owner: Number(r.owner), show: { views: r.views, likes: r.likes, comments: r.comments } } : null
}

// ---------- 조회수, 좋아요 ----------

export const newVisitor = () => randomBytes(18).toString('base64url')
export const isVisitor = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{24}$/.test(v)
const hashOf = (visitor: string) => createHash('sha256').update(visitor).digest('base64url')

/** 한 사람의 모든 글의 숫자 (열쇠: 글 id). 꺼 둔 항목은 0 으로 보낸다 */
export async function reactionsOf(userId: string, show: ReactionShow, visitor: string | null): Promise<Reactions> {
  const { rows } = await pool.query<{ id: string; views: number; likes: number; comments: number; liked: boolean }>(
    `SELECT p.id,
            (SELECT COALESCE(SUM(v.views), 0)::int FROM portfolio_views v WHERE v.portfolio_id = p.id) AS views,
            (SELECT count(*)::int FROM portfolio_likes l WHERE l.portfolio_id = p.id) AS likes,
            (SELECT count(*)::int FROM comments c WHERE c.portfolio_id = p.id AND ${VISIBLE}) AS comments,
            EXISTS (SELECT 1 FROM portfolio_likes l WHERE l.portfolio_id = p.id AND l.visitor = $2) AS liked
       FROM portfolios p WHERE p.created_by = $1 AND ${LIVE}`, [userId, visitor ? hashOf(visitor) : ''])
  return Object.fromEntries(rows.map((r) => [r.id, { views: show.views ? r.views : 0, likes: show.likes ? r.likes : 0, comments: show.comments ? r.comments : 0, liked: show.likes && r.liked }]))
}

/** 글을 본 것을 세고 지금 조회수를 돌려준다 */
export async function viewPost(post: Post, count: boolean, ip: string, agent: string): Promise<number> {
  const day = today()
  if (count && await isNew(`post:${post.id}`, day, ip, agent).catch(() => false)) {
    await pool.query('INSERT INTO portfolio_views (portfolio_id, day, views) VALUES ($1, $2, 1) ON CONFLICT (portfolio_id, day) DO UPDATE SET views = portfolio_views.views + 1', [post.id, day])
  }
  return (await pool.query<{ n: number }>('SELECT COALESCE(SUM(views), 0)::int AS n FROM portfolio_views WHERE portfolio_id = $1', [post.id])).rows[0]!.n
}

// 좋아요 표와 그 열쇠, 하루 한도를 세는 이름
const LIKE_TABLES = { post: ['portfolio_likes', 'portfolio_id', 'like:'], comment: ['comment_likes', 'comment_id', 'like:c'] } as const
/** 글이나 댓글의 좋아요를 켜거나 끈다. 하루 한도를 넘으면 null */
export async function setLike(kind: keyof typeof LIKE_TABLES, id: string, visitor: string, liked: boolean, ip: string): Promise<{ likes: number; liked: boolean } | null> {
  const [table, column, limit] = LIKE_TABLES[kind], key = [id, hashOf(visitor)]
  if (!liked) await pool.query(`DELETE FROM ${table} WHERE ${column} = $1 AND visitor = $2`, key)
  else if (!(await pool.query(`SELECT 1 FROM ${table} WHERE ${column} = $1 AND visitor = $2`, key)).rowCount) {
    if (!(await withinDailyLimit(`${limit}${id}`, today(), ip, LIKES_PER_DAY))) return null
    await pool.query(`INSERT INTO ${table} (${column}, visitor) VALUES ($1, $2) ON CONFLICT DO NOTHING`, key)
  }
  const { rows } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`, [id])
  return { likes: rows[0]!.n, liked }
}

// ---------- 댓글 ----------

/** 눈에 보이지 않는 글자(제어 문자, 폭 없는 글자)를 뺀 ID. 다른 ID 처럼 보이게 꾸미지 못하게 한다 */
export const cleanAuthor = (v: unknown) => String(v ?? '').normalize('NFKC').replace(/[\p{C}\u115F\u1160\u3164\uFFA0]/gu, '').replace(/\s+/g, ' ').trim()
/** 줄바꿈은 남기고, 빈 줄이 길게 이어지면 한 줄로 줄인다 */
export const cleanContent = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').replace(/\n{3,}/g, '\n\n').trim()

/** 가입한 사람의 닉네임은 ID 로 쓸 수 없다 (주인인 척하지 못하게) */
export const isTakenName = async (author: string) =>
  !!(await pool.query('SELECT 1 FROM users WHERE lower(name) = lower($1) AND NOT deleted', [author])).rowCount

/** 한 IP 에서 1시간에 쓸 수 있는 댓글 수. 넘으면 false. 숫자는 1시간 뒤에 지워진다 */
export async function mayComment(ip: string) {
  const key = `pf:comment:${ip}`
  const n = await redis.incr(key)
  if (n === 1) await redis.expire(key, 3600)
  return n <= COMMENTS_PER_HOUR
}
const wrongKey = (ip: string) => `pf:comment-fail:${ip}`

interface CommentRow { id: string; parent_id: string | null; author: string; owner: boolean; content: string; created_at: Date; edited: boolean; deleted: boolean; secret: boolean; pinned: boolean; likes: number }
const COLUMNS = `c.id, c.parent_id, CASE WHEN c.created_by IS NULL THEN c.author ELSE (SELECT u.name FROM users u WHERE u.id = c.created_by) END AS author,
  c.created_by IS NOT NULL AS owner, c.content, c.created_at, c.edited, c.secret, c.pinned IS NOT NULL AS pinned,
  (SELECT count(*)::int FROM comment_likes l WHERE l.comment_id = c.id) AS likes`
/** see: 비밀 댓글의 내용을 봐도 되는 사람인지. 아니면 내용을 비워 보낸다 */
const toComment = (r: CommentRow, see: boolean): PostComment => ({
  id: Number(r.id), parent_id: r.parent_id === null ? null : Number(r.parent_id), author: r.deleted ? '' : r.author, owner: r.owner && !r.deleted,
  content: r.deleted || (r.secret && !see) ? '' : r.content, created_at: r.created_at.toISOString(), edited: r.edited, deleted: r.deleted,
  secret: r.secret && !r.deleted, locked: r.secret && !r.deleted && !see, pinned: r.pinned, likes: r.likes, liked: false,
})

/** 글의 댓글. 고정한 것이 정한 순서대로 먼저 오고, 나머지는 오래된 것부터. 지운 댓글은 답글이 남아 있을 때만 자리를 남긴다. 비밀 댓글의 내용은 주인에게만 보낸다 */
export async function listComments(postId: string, owner: boolean, likes: boolean, visitor: string | null): Promise<PostComment[]> {
  const { rows } = await pool.query<CommentRow>(
    `SELECT ${COLUMNS}, c.deleted FROM comments c
      WHERE c.portfolio_id = $1 AND ((${VISIBLE}) OR (c.deleted AND c.active AND EXISTS (SELECT 1 FROM comments r WHERE r.parent_id = c.id AND NOT r.deleted AND r.active)))
      ORDER BY c.pinned, c.id`, [postId])
  const mine = visitor && likes ? await pool.query<{ id: string }>(
    'SELECT l.comment_id AS id FROM comment_likes l JOIN comments c ON c.id = l.comment_id WHERE c.portfolio_id = $1 AND l.visitor = $2', [postId, hashOf(visitor)]) : null
  const liked = new Set(mine?.rows.map((r) => r.id))
  return rows.map((r) => ({ ...toComment(r, owner), ...(likes ? { liked: liked.has(r.id) } : { likes: 0 }) }))
}
/** 좋아요를 누를 수 있는 댓글인지: 공개된 글에 보이는 댓글이고, 주인이 댓글과 좋아요를 켜 둔 것. 주인은 언제나 된다 */
export const canLikeComment = async (id: string, me: number | null) => /^\d{1,15}$/.test(id) && !!(await pool.query(
  `SELECT 1 FROM comments c JOIN portfolios p ON p.id = c.portfolio_id JOIN users u ON u.id = p.created_by AND NOT u.deleted
    WHERE c.id = $1 AND ${VISIBLE} AND ((${LIVE} AND u.show_comments AND u.show_likes) OR ${OWN('$2')})`, [id, me])).rowCount

export type Writer = { userId: number } | { author: string; password: string }
/** 댓글을 쓴다. 답글은 한 단계까지라, 답글에 단 답글은 같은 댓글 아래에 놓인다. 비밀 댓글에 단 답글은 늘 비밀이다. 답글을 달 댓글이 없으면 null */
export async function addComment(postId: string, parentId: number | null, content: string, secret: boolean, who: Writer): Promise<PostComment | null> {
  const mine = 'userId' in who
  const { rows } = await pool.query<CommentRow>(
    `INSERT INTO comments AS c (portfolio_id, parent_id, reply_to, secret, content, created_by, updated_by, author, password)
     SELECT $1, t.id, t.reply_to, t.secret OR $7, $3, $4, $4, $5, CASE WHEN $6 = '' THEN '' ELSE crypt($6, gen_salt('bf', 10)) END
       FROM (SELECT NULL::bigint AS id, NULL::bigint AS reply_to, false AS secret WHERE $2::bigint IS NULL
             -- 주인의 답글에 이어 단 답글은 그 답글을 받은 사람에게 한 것이다
             UNION ALL SELECT COALESCE(c.parent_id, c.id), CASE WHEN c.created_by IS NULL THEN c.id ELSE COALESCE(c.reply_to, c.id) END, c.secret FROM comments c WHERE c.id = $2 AND c.portfolio_id = $1 AND ${VISIBLE}) t
     RETURNING ${COLUMNS}, c.deleted`, [postId, parentId, content, mine ? who.userId : null, mine ? '' : who.author, mine ? '' : who.password, secret])
  return rows[0] ? toComment(rows[0], true) : null
}

/** 이 댓글을 고치거나 지울 수 있는지. 글 주인은 비밀번호 없이 지울 수 있고, 고치는 것은 자기가 쓴 것만 된다 */
export async function unlockComment(id: string, me: number | null, password: string, ip: string, to: 'edit' | 'delete'): Promise<'ok' | 'missing' | 'wrong' | 'blocked'> {
  if (!/^\d{1,15}$/.test(id)) return 'missing'
  const { rows: [r] } = await pool.query<{ created_by: string | null; owner: string }>(
    `SELECT c.created_by, p.created_by AS owner FROM comments c JOIN portfolios p ON p.id = c.portfolio_id JOIN users u ON u.id = p.created_by
      WHERE c.id = $1 AND ${VISIBLE} AND ((${LIVE} AND u.show_comments) OR ${OWN('$2')})`, [id, me])
  if (!r) return 'missing'
  if (me !== null && me === Number(to === 'delete' ? r.owner : r.created_by)) return 'ok'
  if (Number(await redis.get(wrongKey(ip))) >= WRONG_LIMIT) return 'blocked'
  const good = password && (await pool.query("SELECT 1 FROM comments WHERE id = $1 AND created_by IS NULL AND password <> '' AND password = crypt($2, password)", [id, password])).rowCount
  if (good) return 'ok'
  if (await redis.incr(wrongKey(ip)) === 1) await redis.expire(wrongKey(ip), 600)
  return 'wrong'
}
/** 고친다. 비밀로 바꾸면 주인이 이 댓글에 단 답글도 비밀이 된다. 비밀 댓글에 단 답글은 공개로 바꿀 수 없다 */
export async function editComment(id: string, content: string, secret: boolean, me: number | null) {
  const { rows } = await pool.query<{ secret: boolean }>(
    `UPDATE comments c SET content = $2, secret = $4 OR COALESCE((SELECT t.secret AND NOT t.deleted FROM comments t WHERE t.id = c.reply_to), false),
            edited = true, updated_at = now(), updated_by = $3 WHERE c.id = $1 AND NOT c.deleted RETURNING c.secret`, [id, content, me, secret])
  if (rows[0]?.secret) await pool.query('UPDATE comments SET secret = true WHERE reply_to = $1 AND created_by IS NOT NULL', [id])
  return rows[0]?.secret ?? secret
}

/** 비밀 댓글을 비밀번호로 연다. 그 댓글과, 주인이 거기에 단 답글을 함께 돌려준다. 주인의 답글을 골라도 된다 */
export async function openComment(id: string, password: string, ip: string): Promise<PostComment[] | 'missing' | 'wrong' | 'blocked'> {
  if (!/^\d{1,15}$/.test(id)) return 'missing'
  const { rows: [r] } = await pool.query<{ id: string }>('SELECT CASE WHEN created_by IS NULL THEN id ELSE COALESCE(reply_to, id) END AS id FROM comments WHERE id = $1 AND NOT deleted', [id])
  if (!r) return 'missing'
  const state = await unlockComment(r.id, null, password, ip, 'edit')
  if (state !== 'ok') return state
  const { rows } = await pool.query<CommentRow>(
    `SELECT ${COLUMNS}, c.deleted FROM comments c WHERE (c.id = $1 OR (c.reply_to = $1 AND c.created_by IS NOT NULL)) AND ${VISIBLE} ORDER BY c.id`, [r.id])
  return rows.map((c) => toComment(c, true))
}

const ERASE = "deleted = true, deleted_at = now(), author = '', password = '', content = '', pinned = NULL"
const dropLikes = (id: string) => pool.query('DELETE FROM comment_likes WHERE comment_id = $1', [id])
export async function eraseComment(id: string, me: number | null) {
  await pool.query(`UPDATE comments SET ${ERASE}, deleted_by = $2 WHERE id = $1 AND NOT deleted`, [id, me])
  await dropLikes(id)
}

// ---------- 관리 화면 (내 글에 달린 것만) ----------

const MINE = (me: string) => `portfolio_id IN (SELECT id FROM portfolios WHERE created_by = ${me} AND NOT deleted)`

export async function adminComments(me: number): Promise<{ comments: AdminComment[]; total: number; unread: number; show: ReactionShow }> {
  const [list, count, user] = await Promise.all([
    pool.query<CommentRow & { active: boolean; portfolio_id: string; portfolio_title: string; fresh: boolean }>(
      `SELECT ${COLUMNS}, c.deleted, c.active, p.id AS portfolio_id, p.title AS portfolio_title,
              c.created_by IS NULL AND c.id > (SELECT comments_seen_id FROM users WHERE id = $1) AS fresh
         FROM comments c JOIN portfolios p ON p.id = c.portfolio_id WHERE p.created_by = $1 AND NOT p.deleted AND NOT c.deleted ORDER BY c.id DESC LIMIT ${ADMIN_LIST}`, [me]),
    pool.query<{ total: number; unread: number }>(
      `SELECT count(*)::int AS total, (count(*) FILTER (WHERE created_by IS NULL AND id > (SELECT comments_seen_id FROM users WHERE id = $1)))::int AS unread
         FROM comments WHERE NOT deleted AND ${MINE('$1')}`, [me]),
    pool.query<ReactionShow>('SELECT show_views AS views, show_likes AS likes, show_comments AS comments FROM users WHERE id = $1', [me]),
  ])
  return {
    comments: list.rows.map((r) => ({ ...toComment(r, true), active: r.active, fresh: r.fresh, portfolio: { id: Number(r.portfolio_id), title: r.portfolio_title } })),
    ...count.rows[0]!, show: user.rows[0]!,
  }
}
/** 이 댓글까지 읽은 것으로 적는다 */
export const seenComments = (me: number, id: number) => pool.query('UPDATE users SET comments_seen_id = GREATEST(comments_seen_id, $2) WHERE id = $1', [me, id])
export const hideComment = async (me: number, id: string, active: boolean) =>
  !!(await pool.query(`UPDATE comments SET active = $3, updated_by = $1 WHERE id = $2 AND NOT deleted AND ${MINE('$1')}`, [me, id, active])).rowCount
export async function removeComment(me: number, id: string) {
  const { rowCount } = await pool.query(`UPDATE comments SET ${ERASE}, deleted_by = $1 WHERE id = $2 AND NOT deleted AND ${MINE('$1')}`, [me, id])
  if (rowCount) await dropLikes(id)
  return !!rowCount
}
/** 위에 고정하거나 푼다. 새로 고정한 것은 고정한 것들의 맨 뒤에 놓인다. 답글은 고정할 수 없다 */
export const pinComment = async (me: number, id: string, pinned: boolean) =>
  !!(await pool.query(
    `UPDATE comments c SET updated_by = $1, pinned = CASE WHEN $3 THEN COALESCE(c.pinned, (SELECT COALESCE(MAX(o.pinned), 0) + 1 FROM comments o WHERE o.portfolio_id = c.portfolio_id)) END
      WHERE c.id = $2 AND c.parent_id IS NULL AND NOT c.deleted AND c.${MINE('$1')}`, [me, id, pinned])).rowCount
/** 한 글의 고정한 댓글을 ids 의 순서로 놓는다. 그 글의 고정한 댓글이 아닌 것은 건드리지 않는다 */
export const orderPins = (me: number, postId: string, ids: number[]) =>
  pool.query(
    `UPDATE comments c SET pinned = o.n, updated_by = $1 FROM unnest($3::bigint[]) WITH ORDINALITY AS o(id, n)
      WHERE c.id = o.id AND c.portfolio_id = $2 AND c.pinned IS NOT NULL AND c.${MINE('$1')}`, [me, postId, ids])
export const saveShow = (me: number, s: ReactionShow) =>
  pool.query('UPDATE users SET show_views = $2, show_likes = $3, show_comments = $4, updated_by = $1, updated_at = now() WHERE id = $1', [me, s.views, s.likes, s.comments])
