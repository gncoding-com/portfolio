// 다국어. 원문(한국어)은 원래 표의 컬럼이고, 다른 언어는 *_translations 표에 언어마다 한 줄씩 있다.
import type pg from 'pg'
import { pool } from './db.ts'
import type { Lang, ReadmeType, TrLang, Translations } from './types.ts'

export const TR_LANGS: TrLang[] = ['en', 'de', 'ja', 'zh']
const LANG_NAMES: Record<TrLang, string> = { en: '영어', de: '독일어', ja: '일본어', zh: '중국어' }
/** 모르는 언어는 한국어로 본다 */
export const toLang = (v: unknown): Lang => (TR_LANGS.includes(v as TrLang) ? (v as TrLang) : 'ko')
/** 본문(README, 일지)의 한도. 언어마다 따로 센다. 글에 직접 넣은 그림(base64)까지 들어가야 한다 */
export const MAX_BODY = 5 * 1024 * 1024
type Db = Pick<pg.Pool, 'query'>

// 종류별 표. fields 가 번역하는 칸이고, body 는 본문 칸 (본문이 있으면 형식 readme_type 도 언어마다 가진다)
const KINDS = {
  portfolio: { table: 'portfolio_translations', key: 'portfolio_id', fields: ['title', 'sub_title', 'readme'], body: 'readme' },
  log: { table: 'process_translations', key: 'process_id', fields: ['title', 'sub_title', 'content'], body: 'content' },
  group: { table: 'portfolio_group_translations', key: 'group_id', fields: ['title', 'sub_title'], body: null },
  site: { table: 'user_translations', key: 'user_id', fields: ['site_title', 'site_sub_title'], body: null },
} as const
type Kind = keyof typeof KINDS
/** 칸마다 넣을 수 있는 길이. 본문은 바이트로 센다 */
export interface Limit { label: string; max: number }

/** 여러 건의 번역 (열쇠: 원래 표의 id) */
export async function loadTranslations(kind: Kind, ids: (string | number)[]): Promise<Map<number, Translations>> {
  const { table, key, fields, body } = KINDS[kind]
  const out = new Map<number, Translations>(ids.map((id) => [Number(id), {}]))
  if (!ids.length) return out
  const { rows } = await pool.query<Record<string, string>>(
    `SELECT ${[key, 'lang', ...fields, ...(body ? ['readme_type'] : [])].join(', ')} FROM ${table} WHERE ${key} = ANY($1::bigint[])`, [ids])
  for (const { [key]: id, lang, ...text } of rows) out.get(Number(id))![lang as TrLang] = text
  return out
}

/**
 * 폼이 보낸 {en: {title, ...}, de: ...} 를 읽는다. 빈 칸은 '' 로 둔다. 보내지 않았으면(undefined) null 이고, 저장해 둔 번역을 그대로 둔다.
 * 잘못된 것은 errors 에 담는다
 */
export function parseTranslations(kind: Kind, raw: unknown, limits: Record<string, Limit>, errors: string[]): Translations | null {
  if (raw === undefined) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { errors.push('번역을 읽을 수 없어요'); return null }
  const { fields, body } = KINDS[kind]
  const out: Translations = {}
  for (const lang of TR_LANGS) {
    const src = ((raw as Record<string, unknown>)[lang] ?? {}) as Record<string, unknown>
    const text: Record<string, string> = {}
    for (const f of fields) {
      const v = String(src[f] ?? ''), { label, max } = limits[f]!
      text[f] = f === body ? (v.trim() ? v : '') : v.trim()
      if (f === body ? Buffer.byteLength(v) > max : text[f]!.length > max) errors.push(`${LANG_NAMES[lang]} ${label}이(가) 너무 길어요 (${f === body ? `${max / 1024 / 1024}MB` : `${max}자`}까지)`)
    }
    if (!Object.values(text).some(Boolean)) continue
    if (body) {
      text.readme_type = String(src.readme_type ?? 'md')
      if (text.readme_type !== 'md' && text.readme_type !== 'html') errors.push(`${LANG_NAMES[lang]} 본문 형식은 md 또는 html 이어야 해요`)
    }
    out[lang] = text
  }
  return out
}

/** 한 건의 번역을 통째로 바꾼다. null 이면 그대로 둔다 */
export async function saveTranslations(db: Db, kind: Kind, id: string | number, tr: Translations | null) {
  if (!tr) return
  const { table, key } = KINDS[kind]
  await db.query(`DELETE FROM ${table} WHERE ${key} = $1`, [id])
  for (const [lang, text] of Object.entries(tr)) {
    const cols = Object.keys(text)
    await db.query(`INSERT INTO ${table} (${[key, 'lang', ...cols].join(', ')}) VALUES (${[key, 'lang', ...cols].map((_, i) => `$${i + 1}`).join(', ')})`, [id, lang, ...Object.values(text)])
  }
}

/** 고른 언어의 글로 바꾼 한 건. 칸마다 고른 언어, 영어, 한국어(원문) 순서로 처음 있는 것을 쓴다 */
export function localize<T extends object>(kind: Kind, row: T, tr: Translations | undefined, lang: Lang): T {
  if (lang === 'ko' || !tr) return row
  const { fields, body } = KINDS[kind]
  const out = { ...row } as Record<string, unknown>
  for (const f of fields) {
    const from = [tr[lang], tr.en].find((t) => t?.[f])
    if (!from) continue
    out[f] = from[f]
    if (f === body) out.readme_type = from.readme_type as ReadmeType
  }
  return out as T
}
