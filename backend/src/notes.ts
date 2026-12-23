// 관리 화면의 포스트잇 메모 (notes 표). 읽기와 쓰기 모두 created_by 로 거른다.
import { pool } from './db.ts'
import type { Note, NoteColor, NoteLayout } from './types.ts'

export const NOTE_COLORS: NoteColor[] = ['yellow', 'orange', 'pink', 'purple', 'blue', 'green']
export const MAX_NOTE_TITLE = 100
export const MAX_NOTE_CONTENT = 10_000
/** 자리와 크기의 범위 (화면 밖의 엉뚱한 값을 막는다. 창 안에 들어오게 맞추는 것은 화면이 한다) */
const RANGE: Record<keyof NoteLayout, [number, number]> = { x: [-5000, 5000], y: [0, 5000], w: [120, 600], h: [96, 600] }

interface NoteRow { id: string; title: string; content: string; project_id: string | null; color: NoteColor; pos_x: number; pos_y: number; width: number; height: number }
// 휴지통에 있는 프로젝트는 고르지 않은 것으로 보여 준다
const COLUMNS = `n.id, n.title, n.content, n.color, n.pos_x, n.pos_y, n.width, n.height,
  (SELECT p.id FROM portfolios p WHERE p.id = n.project_id AND NOT p.deleted) AS project_id`
const toNote = (r: NoteRow): Note => ({
  id: Number(r.id), title: r.title, content: r.content, project_id: r.project_id === null ? null : Number(r.project_id), color: r.color,
  x: r.pos_x, y: r.pos_y, w: r.width, h: r.height,
})

/** {x, y, w, h} 를 읽는다. 정수가 아니거나 범위를 벗어나면 null */
export function parseLayout(v: unknown): NoteLayout | null {
  const o = (v ?? {}) as Record<string, unknown>
  const ok = (Object.keys(RANGE) as (keyof NoteLayout)[]).every((k) => Number.isSafeInteger(o[k]) && (o[k] as number) >= RANGE[k][0] && (o[k] as number) <= RANGE[k][1])
  return ok ? { x: o.x as number, y: o.y as number, w: o.w as number, h: o.h as number } : null
}

/** 내 메모. 나중에 만지거나 고친 것이 뒤에 와서 위에 겹쳐 보인다 */
export async function listNotes(owner: number): Promise<Note[]> {
  const { rows } = await pool.query<NoteRow>(`SELECT ${COLUMNS} FROM notes n WHERE n.created_by = $1 AND NOT n.deleted ORDER BY n.updated_at, n.id`, [owner])
  return rows.map(toNote)
}

/** 메모에 달 수 있는 프로젝트인지: 내 것이고 지우지 않은 것 */
export async function canAttach(owner: number, projectId: number) {
  return !!(await pool.query('SELECT 1 FROM portfolios WHERE id = $1 AND created_by = $2 AND NOT deleted', [projectId, owner])).rowCount
}

type NoteText = Pick<Note, 'title' | 'content' | 'project_id' | 'color'>
export async function addNote(owner: number, t: NoteText, l: NoteLayout): Promise<Note> {
  const { rows } = await pool.query<NoteRow>(
    `INSERT INTO notes AS n (created_by, updated_by, title, content, project_id, color, pos_x, pos_y, width, height)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`, [owner, t.title, t.content, t.project_id, t.color, l.x, l.y, l.w, l.h])
  return toNote(rows[0]!)
}
/** 내용을 고친다. 내 메모가 아니면 null */
export async function editNote(owner: number, id: string, t: NoteText): Promise<Note | null> {
  const { rows } = await pool.query<NoteRow>(
    `UPDATE notes n SET title = $3, content = $4, project_id = $5, color = $6, updated_by = $1, updated_at = now()
      WHERE n.id = $2 AND n.created_by = $1 AND NOT n.deleted RETURNING ${COLUMNS}`, [owner, id, t.title, t.content, t.project_id, t.color])
  return rows[0] ? toNote(rows[0]) : null
}
export async function moveNote(owner: number, id: string, l: NoteLayout): Promise<boolean> {
  const { rowCount } = await pool.query(
    'UPDATE notes SET pos_x = $3, pos_y = $4, width = $5, height = $6, updated_by = $1, updated_at = now() WHERE id = $2 AND created_by = $1 AND NOT deleted', [owner, id, l.x, l.y, l.w, l.h])
  return !!rowCount
}
export async function deleteNote(owner: number, id: string): Promise<boolean> {
  const { rowCount } = await pool.query('UPDATE notes SET deleted = true, deleted_at = now(), deleted_by = $1 WHERE id = $2 AND created_by = $1 AND NOT deleted', [owner, id])
  return !!rowCount
}
