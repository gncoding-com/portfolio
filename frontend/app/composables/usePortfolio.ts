import type { Site } from '~~/shared/types'

/** 사이트는 사람마다 따로 연다. 그 사람의 메인 주소 (/<닉네임>) */
export const sitePath = (user: string) => `/${encodeURIComponent(user)}`

// 평소에는 백엔드에서 그 사람(user, 닉네임)의 것만 받는다. 없는 닉네임이면 data 가 비어 있다.
// 정적 사이트(NUXT_STATIC=1)는 구워 둔 snapshot/projects.json (한 사람 것)을 쓴다.
export const usePortfolio = (user: string) =>
  useRuntimeConfig().public.staticSite
    ? useAsyncData<Site | null>(`projects:${user}`, () => import('~~/snapshot/projects.json').then((m) => {
        const site = m.default as unknown as Site
        return site.user.toLowerCase() === user.toLowerCase() ? site : null
      }), { dedupe: 'defer' })
    : useFetch<Site>(`/api/users/${encodeURIComponent(user)}/projects`, { key: `projects:${user}`, dedupe: 'defer' })

export const STACK_LABELS: Record<string, string> = { dev: '개발', design: '디자인', infra: '인프라' }
