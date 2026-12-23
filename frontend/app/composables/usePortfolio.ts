import type { Site } from '~~/shared/types'

/** 사이트는 사람마다 따로 연다. 그 사람의 메인 주소 (/<닉네임>) */
export const sitePath = (user: string) => `/${encodeURIComponent(user)}`

// 평소에는 백엔드에서 그 사람(user, 닉네임)의 것만 지금 언어로 받는다. 언어를 바꾸면 새로 받고, 받는 동안에는 지금 내용이 남아 있다. 없는 닉네임이면 data 가 비어 있다.
// 정적 사이트(NUXT_STATIC=1)는 구워 둔 snapshot/projects.json (한 사람 것)을 쓴다.
export const usePortfolio = (user: string) => {
  const { lang } = useLang()
  return useRuntimeConfig().public.staticSite
    ? useAsyncData<Site | null>(`projects:${user}`, () => import('~~/snapshot/projects.json').then((m) => {
        const site = m.default as unknown as Site
        return site.user.toLowerCase() === user.toLowerCase() ? site : null
      }), { dedupe: 'defer' })
    : useFetch<Site>(`/api/users/${encodeURIComponent(user)}/projects`, { key: `projects:${user}`, query: { lang }, dedupe: import.meta.server ? 'defer' : 'cancel' })
}

/** 사이트를 그릴 수 없을 때의 오류. 정말 없는 주소만 404 이고, 백엔드에 닿지 못했거나(배포로 다시 켜지는 중) 고장이면 503 이다. 검색 엔진이 주소가 없어진 것으로 알지 않게 나눈다 */
export const siteError = (failed: { statusCode?: number } | null | undefined, missing: string) =>
  failed && failed.statusCode !== 404
    ? createError({ statusCode: 503, statusMessage: '잠시 연결할 수 없어요', fatal: true })
    : createError({ statusCode: 404, statusMessage: missing, fatal: true })
