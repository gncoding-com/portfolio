// 본문에 base64 로 붙여 넣은 그림을 파일 주소로 바꾼다. 그림은 DB의 images 표에 있고, 이름은 내용의 해시다.
import { createHash } from 'node:crypto'
import type pg from 'pg'
import { pool } from './db.ts'

const TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' } as const
type ImageType = keyof typeof TYPES
/** 본문에서 찾은 그림 (열쇠: 해시) */
export type FoundImages = Map<string, { type: ImageType; data: Buffer }>

/** 적힌 종류를 믿지 않고 내용의 첫 부분으로 본다. svg 는 스크립트를 담을 수 있어 파일로 내주지 않고 본문에 그대로 둔다 */
function typeOf(b: Buffer): ImageType | null {
  const ascii = (from: number, to: number) => b.toString('latin1', from, to)
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) return 'avif'
  return null
}

/** base64 그림을 found 에 모으고, 그 자리에 주소를 넣은 글을 돌려준다. 읽을 수 없는 것은 그대로 둔다 */
export function pullImages(text: string, found: FoundImages): string {
  return text.replace(/data:image\/[\w.+-]+;base64,([A-Za-z0-9+/]+={0,2})/gi, (whole, base64: string) => {
    const data = Buffer.from(base64, 'base64')
    const type = typeOf(data)
    if (!type) return whole
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 32)
    found.set(hash, { type, data })
    return `/media/img/${hash}.${type}`
  })
}

/** 이미 있는 그림은 날짜만 새로 고친다 (방금 쓴 그림이 정리되지 않게) */
export async function saveImages(db: Pick<pg.Pool, 'query'>, found: FoundImages) {
  for (const [hash, { type, data }] of found) {
    await db.query('INSERT INTO images (hash, type, data) VALUES ($1, $2, $3) ON CONFLICT (hash) DO UPDATE SET created_at = now()', [hash, type, data])
  }
}

export async function loadImage(file: string) {
  const [, hash, type] = /^([0-9a-f]{32})\.(\w+)$/.exec(file) ?? []
  if (!hash || !type || !Object.hasOwn(TYPES, type)) return null
  const { rows } = await pool.query<{ data: Buffer }>('SELECT data FROM images WHERE hash = $1 AND type = $2', [hash, type])
  return rows[0] ? { data: rows[0].data, mime: TYPES[type as ImageType] } : null
}

/** 어느 글에도(휴지통 포함) 없는 그림을 지운다. 고치는 중일 수 있으므로 하루가 지난 것만 */
export async function cleanImages() {
  const used = [['portfolios', 'readme'], ['portfolio_translations', 'readme'], ['processes', 'content'], ['process_translations', 'content']]
    .map(([table, col]) => `AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE position(i.hash IN t.${col}) > 0)`).join(' ')
  await pool.query(`DELETE FROM images i WHERE i.created_at < now() - interval '1 day' ${used}`)
}
