export type Embed = 'iframe' | 'video' | 'screenshot' | 'none'
export type ReadmeType = 'md' | 'html'
export interface Skills { dev: string[]; design: string[]; infra: string[] }

/** 화면에 내려주는 포트폴리오 한 건 */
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
  /** README를 그린 HTML (md 는 변환, html 은 위험한 태그를 걸러냄) */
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
