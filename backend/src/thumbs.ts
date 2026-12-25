// 썸네일: 올린 그림에서 고른 영역을 1600×1000 webp 로 잘라 저장하고, 영역을 다시 고를 수 있게 원본도 둔다.
import sharp from 'sharp'
import type pg from 'pg'
import { pool } from './db.ts'

/** 보일 영역 [x, y, 너비, 높이]. 원본 그림에 대한 비율(0~1)이다 */
export type Crop = [number, number, number, number]
const WIDTH = 1600, HEIGHT = 1000
/** 원본은 긴 쪽을 이만큼까지 줄여서 둔다 */
const SOURCE_SIDE = 2400

/** 폼에서 온 영역을 읽는다. 없으면 undefined, 읽을 수 없으면 null */
export function parseCrop(raw: string | undefined): Crop | null | undefined {
  if (raw === undefined || raw === '') return undefined
  let v: unknown
  try { v = JSON.parse(raw) } catch { return null }
  if (!Array.isArray(v) || v.length !== 4 || v.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null
  const [x, y, w, h] = v as Crop
  // 화면에서 계산한 값이라 끝이 조금 넘칠 수 있다. 조금은 맞춰 주고, 많이 벗어나면 받지 않는다
  if (w < 0.01 || h < 0.01 || x < -0.001 || y < -0.001 || x + w > 1.001 || y + h > 1.001) return null
  const fit = (n: number) => Math.min(1, Math.max(0, n))
  return [fit(x), fit(y), Math.min(w, 1 - fit(x)), Math.min(h, 1 - fit(y))]
}

/** 그림에서 영역을 잘라 썸네일을 만든다. 영역이 없으면 가운데를 16:10 으로 자른다. 그림이 아니면 오류를 던진다 */
async function cut(input: Buffer, crop: Crop | null) {
  const img = sharp(input).rotate()
  if (crop) {
    // 사진기가 적어 둔 방향대로 돌린 뒤의 크기로 계산한다
    const m = await sharp(input).metadata(), W = m.autoOrient?.width ?? m.width, H = m.autoOrient?.height ?? m.height
    const left = Math.min(W - 1, Math.round(crop[0] * W)), top = Math.min(H - 1, Math.round(crop[1] * H))
    img.extract({ left, top, width: Math.max(1, Math.min(W - left, Math.round(crop[2] * W))), height: Math.max(1, Math.min(H - top, Math.round(crop[3] * H))) })
  }
  return img.resize(WIDTH, HEIGHT, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()
}

export interface NewThumb { thumbnail: string; source: Buffer; crop: Crop | null }
/** 새로 올린 그림으로 썸네일과 원본을 만든다 */
export async function fromUpload(file: Buffer, crop: Crop | null): Promise<NewThumb> {
  const source = await sharp(file).rotate().resize(SOURCE_SIDE, SOURCE_SIDE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toBuffer()
  return { thumbnail: (await cut(file, crop)).toString('base64'), source, crop }
}
/** 저장해 둔 원본에서 영역만 바꿔 다시 자른다. 원본이 없는 옛 글은 지금 썸네일이 원본이 된다. 글이 없으면 null */
export async function fromSaved(id: string, owner: number, crop: Crop): Promise<NewThumb | null> {
  const { rows: [r] } = await pool.query<{ thumbnail: string; source: Buffer | null }>(
    `SELECT p.thumbnail, s.source FROM portfolios p LEFT JOIN portfolio_thumb_sources s ON s.portfolio_id = p.id
      WHERE p.id = $1 AND p.created_by = $2 AND NOT p.deleted`, [id, owner])
  if (!r) return null
  const source = r.source ?? Buffer.from(r.thumbnail, 'base64')
  return { thumbnail: (await cut(source, crop)).toString('base64'), source, crop }
}
export const saveSource = (db: Pick<pg.Pool, 'query'>, id: string, t: NewThumb) => db.query(
  `INSERT INTO portfolio_thumb_sources (portfolio_id, source, crop) VALUES ($1, $2, $3)
   ON CONFLICT (portfolio_id) DO UPDATE SET source = EXCLUDED.source, crop = EXCLUDED.crop`, [id, t.source, t.crop])

/** 수정 폼에 줄 것: 원본이 있는지와 고른 영역 */
export async function sourceInfo(id: string): Promise<{ has: boolean; crop: Crop | null }> {
  const { rows: [r] } = await pool.query<{ crop: Crop | null }>('SELECT crop FROM portfolio_thumb_sources WHERE portfolio_id = $1', [id])
  return { has: !!r, crop: r?.crop ?? null }
}
export async function loadSource(id: string, owner: number): Promise<Buffer | null> {
  const { rows: [r] } = await pool.query<{ source: Buffer }>(
    `SELECT s.source FROM portfolio_thumb_sources s JOIN portfolios p ON p.id = s.portfolio_id WHERE p.id = $1 AND p.created_by = $2 AND NOT p.deleted`, [id, owner])
  return r?.source ?? null
}
