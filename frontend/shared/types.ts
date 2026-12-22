export type Embed = 'iframe' | 'video' | 'screenshot' | 'none'
export type ReadmeType = 'md' | 'html'
export interface Skills { dev: string[]; design: string[]; infra: string[] }
export interface Category { key: string; label: string }

/** 화면에 내려오는 포트폴리오 한 건 (백엔드 src/types.ts 와 같다) */
export interface Project {
  id: number
  /** 주소에 쓰는 값 (/projects/<slug>). id 를 문자열로 쓴다 */
  slug: string
  title: string
  /** sub_title */
  summary: string
  category: string
  categoryLabel: string
  /** YYYY-MM */
  updated: string
  /** skills */
  stack: Skills
  links: { demo?: string; github?: string }
  embed: Embed
  thumbnail: string
  screenshot: string | null
  video: string | null
  /** README를 그린 HTML */
  html: string
  hasMermaid: boolean
  /** 작업일지 (날짜순) */
  logs: ProjectLog[]
}

/** 작업일지 한 건 (processes 표) */
export interface ProjectLog {
  id: number
  title: string
  /** sub_title */
  summary: string
  /** target_date, YYYY-MM-DD */
  date: string
  html: string
  hasMermaid: boolean
}

export interface Profile {
  name: string
  intro: string
  github: string
  email: string
}

/** 메인 왼쪽 위 제목과 부제 (users.site_title, site_sub_title) */
export interface SiteTitles { title: string; subTitle: string }

export interface Site { site: SiteTitles; profile: Profile; categories: Category[]; projects: Project[] }
