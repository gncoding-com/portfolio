// 번역이 빠진 칸을 찾고(findMissing), 번역한 결과를 검사해 빈 칸에만 넣는다(fillMissing). 번역 자체는 하지 않는다.
// 명령으로는 translate.ts, 관리 화면의 자동 번역으로는 autotranslate.ts 가 쓴다.
// 본문은 문단 조각으로 나눠 한글이 있는 조각만 내보낸다. HTML 의 스타일과 태그는 여기서 그대로 이어 붙이므로 번역하면서 깨지지 않는다.
import { createHash } from 'node:crypto'
import { pool, transaction } from './db.ts'
import { MAX_BODY, TR_LANGS } from './translations.ts'
import type { ReadmeType, TrLang } from './types.ts'

// 종류별 원문 표와 번역 표. 칸 이름: 넣을 수 있는 길이(글자). 본문 칸은 바이트로 센다
interface Kind { from: string; to: string; key: string; owner: string; fields: Record<string, number>; body?: string }
const MY_PORTFOLIOS = 'portfolio_id IN (SELECT id FROM portfolios WHERE created_by = $1 AND NOT deleted)'
const KINDS: Record<string, Kind> = {
  site: { from: 'users', to: 'user_translations', key: 'user_id', owner: 'id = $1', fields: { site_title: 40, site_sub_title: 120 } },
  option: { from: 'options', to: 'option_translations', key: 'option_id', owner: 'created_by = $1', fields: { name: 40 } },
  group: { from: 'portfolio_groups', to: 'portfolio_group_translations', key: 'group_id', owner: 'created_by = $1', fields: { title: 60, sub_title: 200 } },
  portfolio: { from: 'portfolios', to: 'portfolio_translations', key: 'portfolio_id', owner: 'created_by = $1', fields: { title: 120, sub_title: 200, readme: MAX_BODY }, body: 'readme' },
  log: { from: 'processes', to: 'process_translations', key: 'process_id', owner: MY_PORTFOLIOS, fields: { title: 120, sub_title: 200, content: MAX_BODY }, body: 'content' },
}

/** 내보내는 한 칸. source 는 번역할 원문 조각이고, hash 로 번역하는 사이에 원문이 바뀌었는지 본다 */
export interface Item { id: string; hash: string; langs: TrLang[]; source: string[] }
/** attr: 조각마다 그림 설명 같은 속성 값인지. max: 넣을 수 있는 글자 수 (본문은 없음) */
export interface MissingItem extends Item { attr: boolean[]; max?: number }
/** 받는 파일: 칸마다 hash 와 언어별 번역 조각 (source 와 같은 개수, 같은 순서) */
export type Answers = Record<string, { hash: string } & Partial<Record<TrLang, string[]>>>

const HANGUL = /[가-힣]/
const hashOf = (v: string) => createHash('sha256').update(v).digest('hex').slice(0, 16)

// 문장 안에 섞여 나오는 태그. 어순이 바뀔 수 있으므로 떼지 않고 조각 안에 둔다
const INLINE = /^<\/?(?:a|b|strong|em|i|u|s|del|ins|mark|small|sub|sup|kbd|code|span|br)(?=[\s>/])/i
/** 본문 조각. to 가 있는 것만 번역한다: text 는 글, attr 은 그림 설명(alt) 같은 속성 값 */
interface Piece { v: string; to?: 'text' | 'attr' }
/** 본문을 조각으로 나눈다. 이어 붙이면 원문과 똑같다. 주석, 스타일, 스크립트, 블록 태그는 번역하지 않는다 */
function split(text: string, type: ReadmeType | null): Piece[] {
  const out: Piece[] = []
  if (type === 'html') {
    let inline = false
    for (const t of text.split(/(<!--[\s\S]*?-->|<(?:style|script)\b[\s\S]*?<\/(?:style|script)\s*>|<\/?[a-z][^>]*>)/gi)) {
      const isText = !/^<(?:!--|\/?[a-z])/i.test(t) || INLINE.test(t)
      if (isText && inline) out[out.length - 1]!.v += t
      else if (isText) out.push({ v: t, to: 'text' })
      else if (/^<(?:!--|style|script)/i.test(t)) out.push({ v: t })
      else t.split(/(?<=\s(?:alt|title|aria-label)=")([^"]*)(?=")/i).forEach((v, i) => out.push(i % 2 ? { v, to: 'attr' } : { v }))
      inline = isText
    }
  } else if (type === 'md') {
    // 빈 줄에서 나눈다. 코드 블록(``` 또는 ~~~) 안의 빈 줄에서는 나누지 않는다
    let block = '', fence = ''
    for (const line of text.split(/(?<=\n)/)) {
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (mark && !fence) fence = mark
      else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = ''
      block += line
      if (!fence && !line.trim()) { out.push({ v: block, to: 'text' }); block = '' }
    }
    out.push({ v: block, to: 'text' })
  } else out.push({ v: text, to: 'text' })
  return out.map((p) => (p.to && HANGUL.test(p.v) ? p : { v: p.v }))
}
/** 번역할 글만 떼어 낸다. 앞뒤 빈칸은 그대로 두고, 글 속에 든 그림 데이터(base64)는 data:#1 로 줄였다가 되돌린다 */
function toTranslate(v: string) {
  const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(v)!
  const data: string[] = []
  const source = body!.replace(/data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g, (d) => `data:#${data.push(d)}`)
  const restore = (t: string) => before + t.trim().replace(/data:#(\d+)/g, (m, n) => data[n - 1] ?? m) + after
  return { source, restore }
}
/** 번역해도 그대로여야 하는 것: 태그, 주소, 줄인 그림 데이터, 코드 블록 표시 */
const marks = (v: string) => (v.match(/<!--|<\/?[a-z][^>]*>|https?:\/\/[^\s)<>"'\]]+|data:#\d+|\/media\/img\/[0-9a-f]+|`{3,}|~{3,}/gi) ?? []).sort().join('\n')

/** 번역한 조각이 원문과 맞는지 본다. 틀리면 이유를 돌려준다 */
export function checkPiece(source: string, translated: string, attr: boolean): string | null {
  if (!translated.trim()) return '비어 있어요'
  if (marks(source) !== marks(translated)) return '태그나 주소가 원문과 달라요'
  return attr && /["<>]/.test(translated) ? '" < > 를 쓸 수 없어요' : null
}

type Row = Record<string, string> & { id: string }
export async function findOwner(name: string) {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM users WHERE lower(name) = lower($1) AND NOT deleted', [name])
  if (!rows[0]) throw new Error(`없는 닉네임이에요: ${name}`)
  return rows[0].id
}
const columns = (k: Kind) => [...Object.keys(k.fields), ...(k.body ? ['readme_type'] : [])]
/** 번역하는 항목 전부 ('종류:칸') */
export const PARTS = Object.entries(KINDS).flatMap(([kind, k]) => Object.keys(k.fields).map((f) => `${kind}:${f}`))
export const partOf = (i: Item) => i.id.replace(/:\d+:/, ':')

const typeOf = (k: Kind, field: string, row: Row) => (field === k.body ? row.readme_type as ReadmeType : null)

export async function findMissing(owner: number | string): Promise<MissingItem[]> {
  const items: MissingItem[] = []
  for (const [kind, k] of Object.entries(KINDS)) {
    const { rows } = await pool.query<Row>(`SELECT id, ${columns(k).join(', ')} FROM ${k.from} WHERE ${k.owner} AND NOT deleted ORDER BY id`, [owner])
    const { rows: done } = await pool.query<Record<string, string>>(`SELECT * FROM ${k.to} WHERE ${k.key} = ANY($1::bigint[])`, [rows.map((r) => r.id)])
    for (const row of rows) for (const field of Object.keys(k.fields)) {
      const text = row[field]!
      if (!HANGUL.test(text)) continue // Vue 같은 이름은 번역할 것이 없다
      const langs = TR_LANGS.filter((l) => !done.find((d) => d[k.key] === row.id && d.lang === l)?.[field]?.trim())
      if (!langs.length) continue
      const pieces = split(text, typeOf(k, field, row)).filter((p) => p.to)
      items.push({
        id: `${kind}:${row.id}:${field}`, hash: hashOf(text), langs, source: pieces.map((p) => toTranslate(p.v).source),
        attr: pieces.map((p) => p.to === 'attr'), max: field === k.body ? undefined : k.fields[field],
      })
    }
  }
  return items
}

/** 이미 번역해 둔 짧은 글(제목, 이름). 이름과 용어를 같은 말로 옮기는 데 쓴다 */
export async function glossary(owner: number, lang: TrLang) {
  const out: { ko: string; to: string }[] = []
  for (const k of Object.values(KINDS)) for (const f of Object.keys(k.fields)) {
    if (f === k.body) continue
    const { rows } = await pool.query<{ ko: string; to: string }>(
      `SELECT s.${f} AS ko, t.${f} AS to FROM (SELECT * FROM ${k.from} WHERE ${k.owner} AND NOT deleted) s JOIN ${k.to} t ON t.${k.key} = s.id AND t.lang = $2 WHERE btrim(t.${f}) <> '' ORDER BY s.id LIMIT 40`, [owner, lang])
    out.push(...rows.filter((r) => HANGUL.test(r.ko)))
  }
  return out
}

/** 번역을 검사해 빈 칸에만 넣는다. 하나라도 틀리면 아무것도 저장하지 않는다. owner 를 주면 그 사람의 글에만 넣는다 */
export async function fillMissing(answers: Answers, apply: boolean, owner?: number) {
  const errors: string[] = [], filled: string[] = [], skipped: string[] = []
  await transaction(async (db) => {
    for (const [id, answer] of Object.entries(answers)) {
      const [kind = '', rowId = '', field = ''] = id.split(':')
      const k = Object.hasOwn(KINDS, kind) ? KINDS[kind]! : null
      if (!k || !/^\d{1,15}$/.test(rowId) || !Object.hasOwn(k.fields, field)) { errors.push(`${id}: 모르는 칸`); continue }
      const row = (await db.query<Row>(`SELECT id, ${columns(k).join(', ')} FROM ${k.from} WHERE id = $2 AND NOT deleted AND ($1::bigint IS NULL OR ${k.owner}) FOR SHARE`, [owner ?? null, rowId])).rows[0]
      if (!row || hashOf(row[field]!) !== answer.hash) { errors.push(`${id}: 뽑은 뒤에 원문이 바뀌었거나 지워졌어요. 다시 뽑아 주세요`); continue }
      const type = typeOf(k, field, row)
      const parts = split(row[field]!, type), max = k.fields[field]!
      const targets = parts.flatMap((p, i) => (p.to ? [i] : []))
      for (const lang of TR_LANGS) {
        const list = answer[lang]
        if (!list) continue
        const at = `${id} ${lang}`
        if (!Array.isArray(list) || list.length !== targets.length || list.some((v) => typeof v !== 'string' || !v.trim())) { errors.push(`${at}: 조각이 ${targets.length}개여야 하고 비어 있으면 안 돼요`); continue }
        const out = parts.map((p) => p.v)
        targets.forEach((p, i) => {
          const { source, restore } = toTranslate(parts[p]!.v)
          const wrong = checkPiece(source, list[i]!, parts[p]!.to === 'attr')
          if (wrong) errors.push(`${at}: ${i + 1}번째 조각: ${wrong}`)
          out[p] = restore(list[i]!)
        })
        const text = out.join('')
        if (type ? Buffer.byteLength(text) > max : text.length > max) { errors.push(`${at}: 너무 길어요 (${text.length}, 최대 ${max})`); continue }
        const cols = type ? [field, 'readme_type'] : [field]
        const r = await db.query(
          `INSERT INTO ${k.to} AS t (${[k.key, 'lang', ...cols].join(', ')}) VALUES ($1, $2, $3${type ? ', $4' : ''})
           ON CONFLICT (${k.key}, lang) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')} WHERE btrim(t.${field}) = ''`, [rowId, lang, text, ...(type ? [type] : [])])
        ;(r.rowCount ? filled : skipped).push(at)
      }
    }
    if (errors.length || !apply) throw new Rollback()
  }).catch((e) => { if (!(e instanceof Rollback)) throw e })
  return { saved: apply && !errors.length, filled: filled.length, skipped, errors }
}
class Rollback extends Error {}
