import type { Profile, Project } from '~~/shared/types'

export const usePortfolio = () =>
  useFetch<{ profile: Profile; projects: Project[] }>('/api/projects', { key: 'projects', dedupe: 'defer' })

export const STACK_LABELS: Record<string, string> = {
  frontend: '프론트엔드', backend: '백엔드', infra: '인프라', etc: '기타', other: '기타', tools: '도구', mobile: '모바일', game: '게임',
}

export const README_KEY = 'pf:readme-closed'
