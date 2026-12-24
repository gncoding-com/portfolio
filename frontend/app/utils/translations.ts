// 관리 화면의 언어별 입력. 원문(한국어)은 폼의 값 그대로이고, 다른 언어는 tr 에 언어별로 담는다.
import type { Lang, ReadmeType, TrLang, Translations } from '~~/shared/types'

export const TR_LANGS: TrLang[] = ['en', 'de', 'ja', 'zh']
export type FillState = 'done' | 'part' | 'none'

/** 저장된 번역을 네 언어 모두 채운 입력용 값으로 만든다 (없는 칸은 빈 글자) */
export function editableTr<F extends string>(fields: readonly F[], saved: Translations = {}) {
  return Object.fromEntries(TR_LANGS.map((l) => [l, Object.fromEntries(fields.map((f) => [f, saved[l]?.[f] ?? '']))])) as Record<TrLang, Record<F, string>>
}
/** 본문이 있는 글용: 본문 형식도 언어마다 가진다. 아직 본문이 없으면 원문의 형식으로 시작한다 */
export function editableBodyTr<F extends string, B extends F>(fields: readonly F[], body: B, type: ReadmeType, saved: Translations = {}) {
  const tr = editableTr(fields, saved)
  return Object.fromEntries(TR_LANGS.map((l) => [l, { ...tr[l], readme_type: (tr[l][body] && saved[l]?.readme_type) || type }])) as Record<TrLang, Record<F, string> & { readme_type: ReadmeType }>
}

/** 열어 둔 폼의 빈 번역 칸만 새로 저장된 번역으로 채운다. 쓰던 글은 그대로 둔다 */
export function fillBlank<T extends Record<string, string>>(tr: Record<TrLang, T>, fresh: Record<TrLang, T>, body?: keyof T & string) {
  for (const l of TR_LANGS) for (const k of Object.keys(tr[l]) as (keyof T & string)[]) {
    if (k === 'readme_type' || String(tr[l][k]).trim() || !fresh[l][k]) continue
    tr[l][k] = fresh[l][k]
    if (k === body) Object.assign(tr[l], { readme_type: fresh[l].readme_type })
  }
}

/** 번역할 글인지. 한글이 없는 원문(Vue, Docker)은 모든 언어에서 그대로 쓴다 */
export const needsTranslation = (v: string) => /[가-힣]/.test(v)

/** 언어별로 얼마나 번역했는지: 번역할 칸을 모두 채웠으면 done */
export function fillStates<F extends string>(fields: readonly F[], base: Record<F, string>, tr: Record<TrLang, Record<F, string>>) {
  const has = (v: string) => !!v.trim()
  return Object.fromEntries(TR_LANGS.map((l) => {
    const need = fields.filter((f) => needsTranslation(base[f]))
    return [l, need.every((f) => has(tr[l][f])) && need.length ? 'done' : fields.some((f) => has(tr[l][f])) ? 'part' : 'none']
  })) as Record<TrLang, FillState>
}

/** 미리보기용: 공개 화면과 같은 순서(고른 언어, 영어, 한국어)로 고른 글. 본문을 주면 그 형식도 함께 고른다 */
export function pickText<T extends object>(base: T, tr: Record<TrLang, Partial<T>>, lang: Lang, fields: readonly (keyof T)[], body?: keyof T): T {
  if (lang === 'ko') return base
  const out = { ...base }
  for (const f of fields) {
    const from = [tr[lang], tr.en].find((v) => String(v[f] ?? '').trim())
    if (!from) continue
    out[f] = from[f] as T[typeof f]
    if (f === body) Object.assign(out, { readme_type: (from as { readme_type?: ReadmeType }).readme_type })
  }
  return out
}
