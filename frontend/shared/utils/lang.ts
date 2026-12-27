import type { Lang } from '../types'

const CODES: readonly Lang[] = ['ko', 'en', 'de', 'ja', 'zh']
export const asLang = (v: unknown): Lang | null => CODES.find((l) => l === v) ?? null

/** 브라우저가 보낸 언어 목록(ko-KR,en;q=0.9)에서 처음 맞는 언어. 맞는 것이 없으면 영어, 목록이 없으면 한국어(원문) */
export function guessLang(list: string): Lang {
  const tags = list.split(',').map((t) => t.trim().slice(0, 2).toLowerCase()).filter(Boolean)
  return tags.map(asLang).find(Boolean) ?? (tags.length ? 'en' : 'ko')
}
