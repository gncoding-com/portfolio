// 방문자 수. 한 사람은 사이트마다 하루에 한 번만 센다.
// IP 는 저장하지 않는다: 날마다 바뀌는 비밀값과 섞은 해시만 Redis 에 이틀 두고, DB 에는 날짜별 숫자만 남긴다.
import { createHash, randomBytes } from 'node:crypto'
import { pool } from './db.ts'
import { redis } from './session.ts'
import type { VisitCount, VisitStats } from './types.ts'

const KEEP = 2 * 24 * 3600 // Redis 에 두는 시간(초)
const MAX_PER_IP = 20 // 한 IP 에서 하루에 세는 최대 수 (브라우저 이름을 바꿔 가며 숫자를 부풀리지 못하게)
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|node/i
export const today = (ago = 0) => new Date(Date.now() + 9 * 3600_000 - ago * 86400_000).toISOString().slice(0, 10) // 한국 날짜

/** 따로 세는 출처. 주소의 뒷부분과 같다 (/<닉네임>/insta) */
export type Source = 'insta'
export const toSource = (v: unknown): Source | null => (v === 'insta' ? v : null)

/**
 * 앞 화면의 도메인을 유입처 이름으로 정리한다. 같은 곳의 중계 주소는 하나로 모은다 (www.google.co.kr → google.com, l.instagram.com → instagram.com).
 * 모르거나 도메인이 아니면 빈 글자
 */
export function toReferrer(v: unknown, source: Source | null = null): string {
  const raw = typeof v === 'string' ? v.trim().toLowerCase().replace(/\.$/, '') : ''
  const host = raw.length <= 100 && /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(raw) ? raw.replace(/^((www|m|l|lm|out)\.)+(?=[^.]+\.)/, '') : ''
  if (!host) return source === 'insta' ? 'instagram.com' : '' // 인스타그램 앱은 앞 화면을 알려 주지 않을 때가 많다. 전용 주소로 왔으면 안다
  if (/^google\.(com?\.)?[a-z]{2,3}$/.test(host) || host === 'com.google.android.googlequicksearchbox') return 'google.com' // 뒤는 안드로이드의 구글 앱
  return host === 't.co' ? 'x.com' : host
}

/** 날마다 바뀌는 비밀값과 섞은 해시. 원래 값은 되찾을 수 없다 */
async function dailyHash(day: string, v: string) {
  await redis.set(`visit:salt:${day}`, randomBytes(16).toString('hex'), { NX: true, EX: KEEP })
  const salt = await redis.get(`visit:salt:${day}`)
  return createHash('sha256').update(`${salt}\n${v}`).digest('base64url').slice(0, 22)
}

/** 한 IP 가 오늘 scope 에서 max 번까지만 true */
export async function withinDailyLimit(scope: string, day: string, ip: string, max: number) {
  const key = `visit:ip:${scope}:${day}:${await dailyHash(day, ip)}`
  const n = await redis.incr(key)
  if (n === 1) await redis.expire(key, KEEP)
  return n <= max
}

/** 오늘 처음 온 사람이면 true. scope 는 사이트, 사이트의 한 출처, 또는 글 하나 */
export async function isNew(scope: string, day: string, ip: string, agent: string) {
  if (!redis.isReady || !agent || BOT.test(agent)) return false
  const seen = `visit:${scope}:${day}`
  if (!(await redis.sAdd(seen, await dailyHash(day, `${ip}\n${agent}`)))) return false
  await redis.expire(seen, KEEP)
  return withinDailyLimit(scope, day, ip, MAX_PER_IP)
}

/** 방문을 세고(count 일 때) 오늘과 전체 방문자 수를 돌려준다. 유입처(referrer)는 그날 처음 온 곳 하나만 남긴다. 출처가 있으면 그 출처로도 하루에 한 번 센다 (이미 다른 길로 온 사람이라도). Redis 가 없으면 세지 않는다 */
export async function visit(userId: string, count: boolean, ip: string, agent: string, source: Source | null = null, referrer = ''): Promise<{ today: number; total: number }> {
  const day = today()
  if (count && await isNew(userId, day, ip, agent).catch(() => false)) {
    await pool.query('INSERT INTO site_visits (user_id, day, visitors) VALUES ($1, $2, 1) ON CONFLICT (user_id, day) DO UPDATE SET visitors = site_visits.visitors + 1', [userId, day])
    await pool.query('INSERT INTO site_visit_referrers (user_id, day, host, visitors) VALUES ($1, $2, $3, 1) ON CONFLICT (user_id, host, day) DO UPDATE SET visitors = site_visit_referrers.visitors + 1', [userId, day, referrer])
  }
  if (count && source && await isNew(`${userId}:${source}`, day, ip, agent).catch(() => false)) {
    await pool.query('INSERT INTO site_visit_sources (user_id, day, source, visitors) VALUES ($1, $2, $3, 1) ON CONFLICT (user_id, source, day) DO UPDATE SET visitors = site_visit_sources.visitors + 1', [userId, day, source])
  }
  const { rows } = await pool.query<{ today: number; total: number }>(
    'SELECT COALESCE(SUM(visitors) FILTER (WHERE day = $2), 0)::int AS today, COALESCE(SUM(visitors), 0)::int AS total FROM site_visits WHERE user_id = $1', [userId, day])
  return rows[0]!
}

const MAX_REFERRERS = 20 // 관리 화면에 이름을 보여 주는 유입처 수. 나머지는 하나로 더한다

/** 관리 화면: 누적과 최근 7일, 유입처별 수(많은 순서) */
export async function visitStats(userId: number): Promise<VisitStats> {
  const days = Array.from({ length: 7 }, (_, i) => today(i))
  const count = (rows: { day: string; visitors: number }[]): VisitCount => ({
    total: rows.reduce((n, r) => n + r.visitors, 0), daily: days.map((d) => rows.find((r) => r.day === d)?.visitors ?? 0),
  })
  const [all, insta, refs] = await Promise.all([
    pool.query<{ day: string; visitors: number }>('SELECT day::text, visitors FROM site_visits WHERE user_id = $1', [userId]),
    pool.query<{ day: string; visitors: number }>("SELECT day::text, visitors FROM site_visit_sources WHERE user_id = $1 AND source = 'insta'", [userId]),
    pool.query<{ host: string; day: string; visitors: number }>('SELECT host, day::text, visitors FROM site_visit_referrers WHERE user_id = $1', [userId]),
  ])
  const hosts = new Map<string, typeof refs.rows>()
  for (const r of refs.rows) hosts.set(r.host, [...(hosts.get(r.host) ?? []), r])
  const byHost = [...hosts].map(([host, rows]) => ({ host, ...count(rows) })).sort((a, b) => b.total - a.total || a.host.localeCompare(b.host))
  const rest = byHost.slice(MAX_REFERRERS)
  return {
    days, all: count(all.rows), insta: count(insta.rows), referrers: byHost.slice(0, MAX_REFERRERS),
    others: rest.length ? { hosts: rest.length, total: rest.reduce((n, r) => n + r.total, 0), daily: days.map((_, i) => rest.reduce((n, r) => n + r.daily[i]!, 0)) } : null,
  }
}
