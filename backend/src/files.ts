// 포트폴리오의 첨부파일. 내용은 DB의 portfolio_files 에 있고, 글을 완전히 삭제하면 함께 지워진다.
import { pool, transaction } from './db.ts'
import type { ProjectFile } from './types.ts'

export const MAX_FILE = 20 * 1024 * 1024
export const MAX_FILES = 5
const MAX_NAME = 120

/** 경로나 주소에서 뜻이 있는 글자를 바꾸고, 길면 확장자를 남기고 줄인다. 쓸 수 있는 글자가 없으면 '파일' */
export function cleanName(raw: string) {
  const name = raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').replace(/[\\/:*?"<>|#%]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '')
  if (!name) return '파일'
  const ext = /\.[^.\s]{1,12}$/.exec(name)?.[0] ?? ''
  return name.length <= MAX_NAME ? name : [...name.slice(0, name.length - ext.length)].slice(0, MAX_NAME - ext.length).join('') + ext
}
const encode = (name: string) => encodeURIComponent(name).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
interface FileRow { id: string; portfolio_id: string; name: string; size: number }
const toFile = (r: Pick<FileRow, 'id' | 'name' | 'size'>): ProjectFile => ({ id: Number(r.id), name: r.name, size: r.size, url: `/media/files/${r.id}/${encode(r.name)}` })

export async function filesOf(ids: (string | number)[]) {
  const out = new Map<number, ProjectFile[]>(ids.map((id) => [Number(id), []]))
  if (!ids.length) return out
  const { rows } = await pool.query<FileRow>('SELECT id, portfolio_id, name, size FROM portfolio_files WHERE portfolio_id = ANY($1::bigint[]) ORDER BY id', [ids])
  for (const r of rows) out.get(Number(r.portfolio_id))!.push(toFile(r))
  return out
}

/** 내 글에 파일을 붙인다. 글이 없으면 null, 개수가 찼으면 'full' */
export const addFile = (postId: string, me: number, name: string, data: Buffer) => transaction(async (db) => {
  // 글을 잠가 동시에 올려도 개수를 넘지 않게 한다
  const { rows: [post] } = await db.query('SELECT id FROM portfolios WHERE id = $1 AND created_by = $2 AND NOT deleted FOR UPDATE', [postId, me])
  if (!post) return null
  const { rows: [c] } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM portfolio_files WHERE portfolio_id = $1', [postId])
  if (c!.n >= MAX_FILES) return 'full' as const
  const { rows: [r] } = await db.query<FileRow>('INSERT INTO portfolio_files (portfolio_id, name, size, data, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, size', [postId, cleanName(name), data.length, data, me])
  return toFile(r!)
})

export const removeFile = async (id: string, me: number) =>
  !!(await pool.query('DELETE FROM portfolio_files f USING portfolios p WHERE f.id = $1 AND p.id = f.portfolio_id AND p.created_by = $2 AND NOT p.deleted', [id, me])).rowCount

/** 내려받을 파일. 공개된 글의 것만 주고, 글의 주인(me)은 비활성화한 글의 것도 받는다 */
export async function loadFile(id: string, me: number | null) {
  const { rows: [r] } = await pool.query<{ name: string; data: Buffer }>(
    `SELECT f.name, f.data FROM portfolio_files f JOIN portfolios p ON p.id = f.portfolio_id JOIN users u ON u.id = p.created_by
      WHERE f.id = $1 AND NOT p.deleted AND NOT u.deleted AND (p.active OR p.created_by = $2::bigint)`, [id, me])
  return r ? { data: r.data, disposition: `attachment; filename*=UTF-8''${encode(r.name)}` } : null
}
