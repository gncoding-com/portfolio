export type Embed = 'iframe' | 'video' | 'screenshot' | 'none'
export type ReadmeType = 'md' | 'html'
/** 화면 언어. 원문은 한국어(ko)이고 나머지는 번역이다 */
export type Lang = 'ko' | 'en' | 'de' | 'ja' | 'zh'
export type TrLang = Exclude<Lang, 'ko'>
/** 언어별 번역 글 (*_translations 표). 칸 이름은 원래 표의 컬럼과 같고, 빈 칸은 아직 번역하지 않은 것 */
export type Translations = Partial<Record<TrLang, Record<string, string>>>
/** 메인 화면의 보기 방식 */
export type HomeView = 'list' | 'grid'
export interface Skills { dev: string[]; design: string[]; infra: string[] }
/** 분류와 기술의 선택지 (options 표). 사용자마다 따로 가진다 */
export type OptionKind = 'category' | keyof Skills
export interface Option { id: number; name: string }
export type Options = Record<OptionKind, Option[]>

/** 화면에 내려오는 포트폴리오 한 건 (백엔드 src/types.ts 와 같다) */
export interface Project {
  id: number
  /** 주소에 쓰는 값 (/projects/<slug>). id 를 문자열로 쓴다 */
  slug: string
  title: string
  /** sub_title */
  summary: string
  /** 분류 (여러 개, 고른 순서) */
  categories: string[]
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
  /** html 에 자기 스타일(style 태그나 속성)이 있어 따로 그린다 (HtmlBody) */
  framed: boolean
  /** 스크립트가 있는 html. framed 이면서, 사이트와 완전히 떼어 놓은 iframe 안에서 스크립트를 돌린다 */
  scripted?: boolean
  /** 작업일지 (날짜순) */
  logs: ProjectLog[]
  /** 묶인 그룹. 없으면 null */
  group: ProjectGroup | null
  /** 첨부파일 (올린 순서). 예전 정적 스냅샷에는 없다 */
  files?: ProjectFile[]
}
/** 첨부파일 한 개. size 는 바이트, url 은 내려받는 주소 */
export interface ProjectFile { id: number; name: string; size: number; url: string }

/** 프로젝트 그룹 (portfolio_groups 표). summary 는 sub_title */
export interface ProjectGroup { id: number; title: string; summary: string }
/** 관리 화면의 그룹 한 건 */
export interface AdminGroup { id: number; title: string; sub_title: string; project_ids: number[]; translations: Translations }

/** 관리 화면의 서버 상태. 용량은 바이트, uptime 은 초 */
export interface SystemStatus {
  cpu: { percent: number; cores: number }
  memory: { used: number; total: number }
  disk: { used: number; total: number }
  uptime: number
}

/** 관리 화면의 포스트잇 메모 (notes 표) */
export type NoteColor = 'yellow' | 'orange' | 'pink' | 'purple' | 'blue' | 'green'
/** 자리와 크기 (px). x 는 화면 가운데에서 메모의 왼쪽 모서리까지의 거리 */
export interface NoteLayout { x: number; y: number; w: number; h: number }
export interface Note extends NoteLayout { id: number; title: string; content: string; project_id: number | null; color: NoteColor }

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
  /** html 에 자기 스타일(style 태그나 속성)이 있어 따로 그린다 (HtmlBody) */
  framed: boolean
  /** 스크립트가 있는 html. framed 이면서, 사이트와 완전히 떼어 놓은 iframe 안에서 스크립트를 돌린다 */
  scripted?: boolean
}

/** 연락처 (users.github, contact_email) */
export interface Profile {
  github: string
  /** 정적 스냅샷에는 없을 수 있다 */
  instagram?: string
  /** @ 없이 */
  instagramId?: string
  email: string
}

/** 메인 왼쪽 위 제목과 부제, 처음 열 때의 보기 방식 (users.site_title, site_sub_title, home_view). 예전 정적 스냅샷에는 homeView 와 show 가 없다 */
export interface SiteTitles { title: string; subTitle: string; homeView?: HomeView; show?: ReactionShow }

/** 한 사람의 사이트 (/<닉네임>). user 는 닉네임 */
export interface Site { user: string; site: SiteTitles; profile: Profile; projects: Project[] }

/** 첫 주소(/)의 목록 한 줄. user 는 닉네임(주소) */
export interface UserLink { user: string; email: string }

/** 관리 화면의 방문자. days 는 오늘부터 거꾸로, daily 는 그 순서의 수. referrers 는 유입처 도메인별(많은 순서, host 가 비면 알 수 없음), others 는 나머지를 더한 것 */
export interface VisitCount { total: number; daily: number[] }
export interface VisitStats { days: string[]; all: VisitCount; insta: VisitCount; referrers: (VisitCount & { host: string })[]; others: (VisitCount & { hosts: number }) | null }

/** 등록한 Claude API 키에서 화면에 보여 줄 것. 키 자체는 서버 밖으로 나오지 않는다 */
export interface ApiKeyInfo { hint: string; created_at: string }
/** 자동 번역의 진행 상태 (칸 수). rest 는 한 번에 하는 한도를 넘어 남은 칸. locked 는 지금 번역하고 있어 잠긴 것 ('종류:id') */
export interface TranslateJob { running: boolean; total: number; done: number; failed: number; rest: number; error: string; locked: string[] }
/** 자동 번역의 항목('종류:칸') 하나와 언어마다 비어 있는 칸 수 */
export interface TranslateCount { part: string; empty: Record<TrLang, number> }

/** 공개 화면에 보여 줄 것 (users.show_views, show_likes, show_comments) */
export interface ReactionShow { views: boolean; likes: boolean; comments: boolean }
/** 글 하나의 조회수, 좋아요, 댓글 수. liked 는 이 브라우저에서 눌렀는지 */
export interface PostCounts { views: number; likes: number; comments: number; liked: boolean }
/** 열쇠는 글 id */
export type Reactions = Record<string, PostCounts>
/** 댓글 한 건 (comments 표). owner 는 글 주인이 쓴 것, deleted 는 답글 때문에 자리만 남은 것, secret 은 비밀 댓글, locked 는 볼 수 없어 내용을 비워 보낸 것, pinned 는 주인이 위에 고정한 것, liked 는 지금 보는 사람이 좋아요를 눌렀는지 */
export interface PostComment { id: number; parent_id: number | null; author: string; owner: boolean; content: string; created_at: string; edited: boolean; deleted: boolean; secret: boolean; locked: boolean; pinned: boolean; likes: number; liked: boolean }
/** 관리 화면의 댓글. active 가 false 면 숨긴 것, fresh 는 아직 읽지 않은 것 */
export interface AdminComment extends PostComment { active: boolean; fresh: boolean; portfolio: { id: number; title: string } }
