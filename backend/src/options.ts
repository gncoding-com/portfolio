// 분류와 기술의 선택지(options)와, 포트폴리오가 고른 결과(portfolio_options).
// 선택지는 사용자마다 따로 가진다: 읽기, 추가, 삭제, 고르기 모두 created_by 로 거른다.
import type pg from 'pg'
import { pool } from './db.ts'
import type { Lang, Option, OptionKind, Options, TrLang } from './types.ts'

export const OPTION_KINDS: OptionKind[] = ['category', 'dev', 'design', 'infra']
export const DEFAULT_CATEGORIES = ['소프트웨어', '디자인', '하드웨어']
export const MAX_OPTION_NAME = 40
export const MAX_PICKS = 40
type Db = Pick<pg.Pool, 'query'>
interface OptionRow { id: string; kind: OptionKind; name: string }

const empty = (): Options => ({ category: [], dev: [], design: [], infra: [] })
export const isKind = (v: unknown): v is OptionKind => OPTION_KINDS.includes(v as OptionKind)

/** 내 선택지 (등록순) */
export async function listOptions(owner: number): Promise<Options> {
  const { rows } = await pool.query<OptionRow>('SELECT id, kind, name FROM options WHERE created_by = $1 AND NOT deleted ORDER BY id', [owner])
  const out = empty()
  for (const r of rows) out[r.kind].push({ id: Number(r.id), name: r.name })
  return out
}

/** 포트폴리오별로 고른 선택지 (고른 순서). 목록에서 지운 선택지도 이미 고른 포트폴리오에는 그대로 나온다 */
export async function pickedOptions(portfolioIds: (string | number)[], lang: Lang = 'ko'): Promise<Map<number, Options>> {
  const out = new Map(portfolioIds.map((id) => [Number(id), empty()]))
  if (!portfolioIds.length) return out
  const { rows } = await pool.query<OptionRow & { portfolio_id: string }>(
    // 이름은 고른 언어, 영어, 한국어(원문) 순서로 처음 있는 것
    `SELECT x.portfolio_id, o.id, o.kind,
            CASE WHEN $2 = 'ko' THEN o.name ELSE COALESCE(
              (SELECT t.name FROM option_translations t WHERE t.option_id = o.id AND t.lang = $2),
              (SELECT t.name FROM option_translations t WHERE t.option_id = o.id AND t.lang = 'en'), o.name) END AS name
       FROM portfolio_options x JOIN options o ON o.id = x.option_id
      WHERE x.portfolio_id = ANY($1::bigint[]) ORDER BY x.portfolio_id, x.sort_order, o.id`, [portfolioIds, lang])
  for (const r of rows) out.get(Number(r.portfolio_id))![r.kind].push({ id: Number(r.id), name: r.name })
  return out
}

/** 내 선택지 이름의 번역: {언어: {선택지 id: 이름}} */
export async function optionNames(owner: number): Promise<Partial<Record<TrLang, Record<string, string>>>> {
  const { rows } = await pool.query<{ option_id: string; lang: TrLang; name: string }>(
    'SELECT t.option_id, t.lang, t.name FROM option_translations t JOIN options o ON o.id = t.option_id WHERE o.created_by = $1 AND NOT o.deleted', [owner])
  const out: Partial<Record<TrLang, Record<string, string>>> = {}
  for (const r of rows) (out[r.lang] ??= {})[r.option_id] = r.name
  return out
}

/** 한 언어의 선택지 이름을 저장한다. 빈 이름은 번역을 지운다. 내 선택지가 아닌 것은 건너뛴다 */
export async function saveOptionNames(owner: number, lang: TrLang, names: { id: number; name: string }[]) {
  await pool.query(
    `WITH v AS (SELECT v.id, v.name FROM unnest($3::bigint[], $4::text[]) AS v(id, name) JOIN options o ON o.id = v.id AND o.created_by = $1),
          gone AS (DELETE FROM option_translations t USING v WHERE t.option_id = v.id AND t.lang = $2 AND v.name = '')
     INSERT INTO option_translations (option_id, lang, name) SELECT id, $2, name FROM v WHERE name <> ''
     ON CONFLICT (option_id, lang) DO UPDATE SET name = excluded.name`, [owner, lang, names.map((n) => n.id), names.map((n) => n.name)])
}

/** 선택지를 추가한다. 같은 이름이 있으면 그것을, 지운 적이 있으면 되살려서 돌려준다 */
export async function addOption(db: Db, owner: number | null, kind: OptionKind, name: string): Promise<Option> {
  const find = async () => (await db.query<OptionRow>(
    'SELECT id, kind, name FROM options WHERE created_by IS NOT DISTINCT FROM $1 AND kind = $2 AND lower(name) = lower($3) AND NOT deleted', [owner, kind, name])).rows[0]
  let row = await find()
  row ??= (await db.query<OptionRow>(
    `UPDATE options SET deleted = false, deleted_at = NULL, deleted_by = NULL, name = $3, updated_by = $1, updated_at = now()
      WHERE id = (SELECT max(id) FROM options WHERE created_by IS NOT DISTINCT FROM $1 AND kind = $2 AND lower(name) = lower($3) AND deleted)
        AND NOT EXISTS (SELECT 1 FROM options WHERE created_by IS NOT DISTINCT FROM $1 AND kind = $2 AND lower(name) = lower($3) AND NOT deleted)
      RETURNING id, kind, name`, [owner, kind, name])).rows[0]
  row ??= (await db.query<OptionRow>(
    'INSERT INTO options (created_by, updated_by, kind, name) VALUES ($1, $1, $2, $3) ON CONFLICT DO NOTHING RETURNING id, kind, name', [owner, kind, name])).rows[0]
  row ??= await find() // 동시에 같은 이름을 추가한 경우
  return { id: Number(row!.id), name: row!.name }
}

/** 폼이 보낸 {category:[id], dev:[id], ...} 를 읽는다. 모양이 틀리면 null */
export function parsePicks(raw: string | undefined): { kind: OptionKind; id: number }[] | null {
  let v: unknown
  try { v = JSON.parse(raw || '{}') } catch { return null }
  if (!v || typeof v !== 'object') return null
  const out: { kind: OptionKind; id: number }[] = []
  for (const kind of OPTION_KINDS) {
    const ids = (v as Record<string, unknown>)[kind] ?? []
    if (!Array.isArray(ids) || ids.length > MAX_PICKS || new Set(ids).size !== ids.length) return null
    for (const id of ids) {
      if (!Number.isSafeInteger(id) || id <= 0) return null
      out.push({ kind, id })
    }
  }
  return out
}

/** 고를 수 있는 것만 골랐는지: 내 선택지이고, 지운 선택지는 이 포트폴리오가 이미 고른 것만 */
export async function canPick(owner: number, picks: { kind: OptionKind; id: number }[], portfolioId: string) {
  if (!picks.length) return true
  const { rows } = await pool.query<OptionRow>(
    `SELECT id, kind, name FROM options o WHERE id = ANY($1::bigint[]) AND created_by = $2
        AND (NOT deleted OR EXISTS (SELECT 1 FROM portfolio_options x WHERE x.option_id = o.id AND x.portfolio_id = $3))`,
    [picks.map((p) => p.id), owner, portfolioId || null])
  const kinds = new Map(rows.map((r) => [Number(r.id), r.kind]))
  return picks.every((p) => kinds.get(p.id) === p.kind)
}

export async function savePicks(db: Db, portfolioId: string, ids: number[]) {
  await db.query('DELETE FROM portfolio_options WHERE portfolio_id = $1', [portfolioId])
  await db.query('INSERT INTO portfolio_options (portfolio_id, option_id, sort_order) SELECT $1, t.id, t.n FROM unnest($2::bigint[]) WITH ORDINALITY AS t(id, n)', [portfolioId, ids])
}
