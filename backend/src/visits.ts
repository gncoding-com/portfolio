// 방문자 수. 한 사람은 사이트마다 하루에 한 번만 센다.
// IP 는 저장하지 않는다: 날마다 바뀌는 비밀값과 섞은 해시만 Redis 에 이틀 두고, DB 에는 날짜별 숫자만 남긴다.
import { createHash, randomBytes } from 'node:crypto'
import { pool } from './db.ts'
import { redis } from './session.ts'

const KEEP = 2 * 24 * 3600 // Redis 에 두는 시간(초)
const MAX_PER_IP = 20 // 한 IP 에서 하루에 세는 최대 수 (브라우저 이름을 바꿔 가며 숫자를 부풀리지 못하게)
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|node/i
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10) // 한국 날짜

/** 오늘 처음 온 사람이면 true */
async function isNew(userId: string, day: string, ip: string, agent: string) {
  if (!redis.isReady || !agent || BOT.test(agent)) return false
  await redis.set(`visit:salt:${day}`, randomBytes(16).toString('hex'), { NX: true, EX: KEEP })
  const salt = await redis.get(`visit:salt:${day}`)
  const hash = (v: string) => createHash('sha256').update(`${salt}\n${v}`).digest('base64url').slice(0, 22)
  const seen = `visit:${userId}:${day}`
  if (!(await redis.sAdd(seen, hash(`${ip}\n${agent}`)))) return false
  await redis.expire(seen, KEEP)
  const perIp = `visit:ip:${userId}:${day}:${hash(ip)}`
  const n = await redis.incr(perIp)
  if (n === 1) await redis.expire(perIp, KEEP)
  return n <= MAX_PER_IP
}

/** 방문을 세고(count 일 때) 오늘과 전체 방문자 수를 돌려준다. Redis 가 없으면 세지 않는다 */
export async function visit(userId: string, count: boolean, ip: string, agent: string): Promise<{ today: number; total: number }> {
  const day = today()
  if (count && await isNew(userId, day, ip, agent).catch(() => false)) {
    await pool.query('INSERT INTO site_visits (user_id, day, visitors) VALUES ($1, $2, 1) ON CONFLICT (user_id, day) DO UPDATE SET visitors = site_visits.visitors + 1', [userId, day])
  }
  const { rows } = await pool.query<{ today: number; total: number }>(
    'SELECT COALESCE(SUM(visitors) FILTER (WHERE day = $2), 0)::int AS today, COALESCE(SUM(visitors), 0)::int AS total FROM site_visits WHERE user_id = $1', [userId, day])
  return rows[0]!
}
