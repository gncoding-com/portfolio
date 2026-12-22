import type { Profile, Project } from '~~/shared/types'

type Site = { profile: Profile; projects: Project[] }

// 평소에는 백엔드에서 받는다. 정적 사이트(NUXT_STATIC=1)는 구워 둔 snapshot/projects.json 을 쓴다.
export const usePortfolio = () =>
  useRuntimeConfig().public.staticSite
    ? useAsyncData<Site>('projects', () => import('~~/snapshot/projects.json').then((m) => m.default as unknown as Site), { dedupe: 'defer' })
    : useFetch<Site>('/api/projects', { key: 'projects', dedupe: 'defer' })

export const STACK_LABELS: Record<string, string> = {
  frontend: '프론트엔드', backend: '백엔드', infra: '인프라', etc: '기타', other: '기타', tools: '도구', mobile: '모바일', game: '게임',
}

