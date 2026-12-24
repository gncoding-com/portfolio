// 사용자가 등록한 API 키 보관. 키는 등록한 사람만 쓰고, 한 번 저장하면 누구에게도(본인에게도) 다시 보여 주지 않는다.
//   - DB 에는 AES-256-GCM 으로 암호화한 값만 있다. 푸는 열쇠는 DB 밖의 파일(SECRETS_DIR/api-keys.key)이라 DB 덤프만으로는 풀 수 없다.
//   - 암호문에 사용자 id 를 묶어 둔다(AAD). DB 에서 다른 사람의 줄로 옮겨도 풀리지 않는다.
//   - 키와 요청 본문은 기록(log)에 남기지 않는다.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool } from './db.ts'

const DIR = process.env.SECRETS_DIR ?? fileURLToPath(new URL('../.secrets', import.meta.url))
let secret: Buffer | null = null

/** 암호화 열쇠를 읽는다. 처음이면 만든다. 읽지도 만들지도 못하면 키 등록만 꺼지고 사이트는 그대로 돈다 */
export async function loadSecret() {
  const file = join(DIR, 'api-keys.key')
  try {
    await mkdir(DIR, { recursive: true, mode: 0o700 })
    // wx: 이미 있으면 절대 덮어쓰지 않는다 (덮어쓰면 저장해 둔 키를 모두 못 쓴다)
    await writeFile(file, randomBytes(32).toString('base64'), { flag: 'wx', mode: 0o600 }).catch((e) => { if (e.code !== 'EEXIST') throw e })
    await chmod(file, 0o600)
    const key = Buffer.from((await readFile(file, 'utf8')).trim(), 'base64')
    if (key.length !== 32) throw new Error('열쇠 파일이 망가졌어요')
    secret = key
  } catch (e) { console.error(`[api-keys] 암호화 열쇠를 준비하지 못해 API 키 등록을 끕니다: ${(e as Error).message}`) }
}
export const canStoreKeys = () => !!secret

const IV = 12, TAG = 16
const aad = (userId: number) => Buffer.from(`claude:${userId}`)
function seal(userId: number, key: string) {
  const iv = randomBytes(IV), c = createCipheriv('aes-256-gcm', secret!, iv, { authTagLength: TAG }).setAAD(aad(userId))
  const body = Buffer.concat([c.update(key, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
function unseal(userId: number, v: Buffer) {
  const d = createDecipheriv('aes-256-gcm', secret!, v.subarray(0, IV), { authTagLength: TAG }).setAAD(aad(userId)).setAuthTag(v.subarray(IV, IV + TAG))
  return Buffer.concat([d.update(v.subarray(IV + TAG)), d.final()]).toString('utf8')
}

/** 조직을 관리하는 키(sk-ant-admin)와 로그인 토큰(oat, ort)은 권한이 너무 커서 받지 않는다 */
export const isPowerfulKey = (v: string) => /^sk-ant-(admin|oat|ort)/.test(v)
/** API 키 모양인지. 종류(개인 키 usr, 예전 워크스페이스 키 api 등)는 늘 수 있어서 앞부분만 보고, 진짜인지는 Claude 에 물어본다 */
export const isClaudeKey = (v: string) => /^sk-ant-[a-z]+\d*-[\w-]{20,280}$/.test(v) && !isPowerfulKey(v)

/** 화면에 보여 줄 것: 끝 4자리와 등록한 때뿐 */
export async function keyInfo(userId: number): Promise<{ hint: string; created_at: Date } | null> {
  return (await pool.query<{ hint: string; created_at: Date }>(`SELECT hint, created_at FROM api_keys WHERE user_id = $1 AND provider = 'claude'`, [userId])).rows[0] ?? null
}
export async function saveKey(userId: number, key: string) {
  await pool.query(
    `INSERT INTO api_keys (user_id, provider, sealed, hint) VALUES ($1, 'claude', $2, $3)
     ON CONFLICT (user_id, provider) DO UPDATE SET sealed = excluded.sealed, hint = excluded.hint, created_at = now()`, [userId, seal(userId, key), key.slice(-4)])
}
export const removeKey = (userId: number) => pool.query(`DELETE FROM api_keys WHERE user_id = $1 AND provider = 'claude'`, [userId])

/** 번역할 때만 부른다. 돌려받은 값은 응답이나 기록에 넣지 않는다. 풀 수 없으면(열쇠가 바뀜) null */
export async function readKey(userId: number): Promise<string | null> {
  const row = (await pool.query<{ sealed: Buffer }>(`SELECT sealed FROM api_keys WHERE user_id = $1 AND provider = 'claude'`, [userId])).rows[0]
  if (!row || !secret) return null
  try { return unseal(userId, row.sealed) } catch { return null }
}
