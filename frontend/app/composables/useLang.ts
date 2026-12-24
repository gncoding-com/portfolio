import type { InjectionKey, Ref } from 'vue'
import type { Lang } from '~~/shared/types'

/** 고를 수 있는 언어. name 은 그 언어로 적은 이름 */
export const LANGS: { value: Lang; name: string }[] = [
  { value: 'ko', name: '한국어' }, { value: 'en', name: 'English' }, { value: 'de', name: 'Deutsch' }, { value: 'ja', name: '日本語' }, { value: 'zh', name: '中文' },
]
const asLang = (v: unknown): Lang | null => LANGS.find((l) => l.value === v)?.value ?? null
/** 관리 화면의 미리보기처럼 언어를 정해서 그릴 때 provide 한다 */
export const LANG_KEY: InjectionKey<Ref<Lang>> = Symbol('lang')

/** 브라우저가 보낸 언어 목록(ko-KR,en;q=0.9)에서 처음 맞는 언어. 맞는 것이 없으면 영어, 목록이 없으면 한국어(원문) */
function guess(list: string): Lang {
  const tags = list.split(',').map((t) => t.trim().slice(0, 2).toLowerCase()).filter(Boolean)
  return tags.map(asLang).find(Boolean) ?? (tags.length ? 'en' : 'ko')
}

/**
 * 공개 화면의 언어: 주소의 ?lang=, 전에 고른 언어(쿠키), 브라우저 언어 순서로 정한다.
 * 주소에 lang 이 있으면 안에서 옮겨 다니는 동안에도 붙여 둔다 (withLang). 정적 사이트는 스냅샷이 한국어뿐이라 늘 한국어다.
 */
export function useLang() {
  const forced = inject(LANG_KEY, null)
  const route = useRoute()
  const fixed = useRuntimeConfig().public.staticSite
  const picked = useCookie<string | null>('pf_lang', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
  // 서버가 정한 값을 브라우저가 그대로 이어받아 처음 그린 화면이 바뀌지 않게 한다
  const guessed = useState<Lang>('lang-guess', () => guess(import.meta.server ? useRequestHeaders(['accept-language'])['accept-language'] ?? '' : navigator.languages.join(',')))
  const lang = computed<Lang>(() => forced?.value ?? (fixed ? 'ko' : asLang(route.query.lang) ?? asLang(picked.value) ?? guessed.value))
  // 지금 보이는 언어를 그대로 골라도 고른 것으로 기억한다 (다음에 띠가 다시 나오지 않게)
  const setLang = (l: Lang) => {
    const same = l === lang.value
    picked.value = l
    if (same) return
    return navigateTo({ query: { ...route.query, lang: l }, hash: route.hash }, { replace: true })
  }
  const withLang = (query: Record<string, string> = {}) => (asLang(route.query.lang) ? { ...query, lang: lang.value } : query)
  return { lang, setLang, withLang, fixed }
}

/**
 * 맨 위 언어 띠와 국기 자리. 언어를 한 번도 고르지 않은 사람에게는 띠를, 고른 사람에게는 국기만 보여 준다.
 * seat: 국기 자리가 비었음(empty), 날아오는 국기를 기다림(waiting), 국기가 있음(taken)
 */
export function useLangBar() {
  const picked = useCookie<string | null>('pf_lang', { readonly: true })
  const shown = useState('lang-bar', () => !asLang(picked.value))
  const seat = useState<'empty' | 'waiting' | 'taken'>('lang-seat', () => (asLang(picked.value) ? 'taken' : 'empty'))
  const reopen = () => {
    shown.value = true
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }
  const close = () => { shown.value = false }
  return { shown, seat, reopen, close }
}

/** 고정 문구 */
export function useT() {
  const { lang } = useLang()
  return (key: MessageKey) => MESSAGES[lang.value][key]
}
