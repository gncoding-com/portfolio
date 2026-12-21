export type Status = '운영 중' | '개발 중' | '종료'
export type Embed = 'iframe' | 'video' | 'screenshot' | 'none'

export interface ProjectFrontmatter {
  slug?: string
  title?: string
  summary?: string
  period?: string
  status?: string
  role?: string
  order?: number
  sample?: boolean
  updated?: string
  stack?: Record<string, string[]>
  links?: Record<string, string>
  embed?: string
  video?: string
  screenshot?: string
}

export interface Project {
  slug: string
  title: string
  summary: string
  period: string
  status: Status
  role: string
  order: number | null
  sample: boolean
  updated: string
  stack: Record<string, string[]>
  links: { demo?: string; github?: string; video?: string; blog?: string; [k: string]: string | undefined }
  embed: Embed
  thumbnail: string
  screenshot: string | null
  video: string | null
  sections: {
    intro: string
    features: { title: string; html: string; image: { alt: string; src: string } | null }[]
    architecture: string
    challenges: { title: string; html: string }[]
    retro: string
    roadmap: { done: boolean; html: string }[]
  }
  hasMermaid: boolean
}

export interface Profile {
  name: string
  intro: string
  github: string
  email: string
}
