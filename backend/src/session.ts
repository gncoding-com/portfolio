// 로그인 세션은 Redis 에 둔다. 한 계정은 한 곳에서만 로그인할 수 있다:
// 새로 로그인하면 그 계정의 이전 세션을 지운다 (이전 기기는 다음 요청에서 로그아웃된다).
//   pf:sess:<토큰 해시>  → 사용자 id        (12시간)
//   pf:user:<사용자 id>  → 지금 유효한 토큰 해시
//   pf:kicked:<토큰 해시> → 1  다른 곳에서 로그인해 끊긴 세션 표시 (안내 문구용)
//   pf:fail:<ip>         → 로그인 실패 횟수 (10분)
import { createClient } from 'redis'
import { createHash, randomBytes } from 'node:crypto'

export const SESSION_HOURS = 12
const TTL = SESSION_HOURS * 3600

export const redis = createClient({
  url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  disableOfflineQueue: true, // 연결이 끊겼을 때 요청이 매달리지 않고 바로 실패하게
  socket: { reconnectStrategy: (retries) => Math.min(200 + retries * 200, 3000) },
})
let lastLog = 0
redis.on('error', (e) => {
  if (Date.now() - lastLog < 30_000) return
  lastLog = Date.now()
  console.error(`[redis] 연결 오류: ${(e as Error).message}`)
})
redis.connect().catch(() => { /* 위 error 핸들러가 알리고, 계속 다시 붙는다 */ })

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** 새 세션을 만들고 토큰을 돌려준다. 같은 계정의 이전 세션은 끊는다 */
export async function createSession(userId: number) {
  const token = randomBytes(32).toString('base64url')
  const h = hash(token)
  const prev = await redis.get(`pf:user:${userId}`)
  const m = redis.multi()
  if (prev && prev !== h) m.del(`pf:sess:${prev}`).set(`pf:kicked:${prev}`, '1', { EX: TTL })
  m.set(`pf:sess:${h}`, String(userId), { EX: TTL }).set(`pf:user:${userId}`, h, { EX: TTL })
  await m.exec()
  return token
}

/** 유효하면 사용자 id, 다른 곳에서 로그인해 끊겼으면 'kicked', 아니면 null */
export async function readSession(token: string | undefined): Promise<number | 'kicked' | null> {
  if (!token) return null
  const h = hash(token)
  const userId = await redis.get(`pf:sess:${h}`)
  if (userId && (await redis.get(`pf:user:${userId}`)) === h) return Number(userId)
  return (await redis.get(`pf:kicked:${h}`)) ? 'kicked' : null
}

export async function destroySession(token: string | undefined) {
  if (!token) return
  const h = hash(token)
  const userId = await redis.get(`pf:sess:${h}`)
  const m = redis.multi().del(`pf:sess:${h}`).del(`pf:kicked:${h}`)
  if (userId && (await redis.get(`pf:user:${userId}`)) === h) m.del(`pf:user:${userId}`)
  await m.exec()
}

/** 로그인 실패 횟수 제한 (ip 당 10분에 5번) */
export const tooManyFailures = async (ip: string) => Number(await redis.get(`pf:fail:${ip}`)) >= 5
export async function recordFailure(ip: string) {
  const n = await redis.incr(`pf:fail:${ip}`)
  if (n === 1) await redis.expire(`pf:fail:${ip}`, 600)
}
export const clearFailures = (ip: string) => redis.del(`pf:fail:${ip}`)
