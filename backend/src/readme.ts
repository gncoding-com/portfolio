// README 공통 템플릿: frontmatter(헤더·기술 스택·링크) + 정해진 "##" 섹션
import matter from 'gray-matter'
import MarkdownIt from 'markdown-it'
import type { Project, ProjectFrontmatter } from './types.ts'

export const STATUSES = ['운영 중', '개발 중', '종료'] as const
export const EMBEDS = ['iframe', 'video', 'screenshot', 'none'] as const
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/
const SECTIONS = [
  { key: 'intro', titles: ['프로젝트 소개'], required: true },
  { key: 'features', titles: ['주요 기능'], required: true },
  { key: 'architecture', titles: ['아키텍처'], required: true },
  { key: 'challenges', titles: ['기술적 도전과 해결'], required: false },
  { key: 'retro', titles: ['회고', '회고·배운 점', '회고 · 배운 점'], required: false },
  { key: 'roadmap', titles: ['향후 계획'], required: false },
] as const

const md = new MarkdownIt({ html: false, linkify: true })
const baseLink = md.renderer.rules.link_open ?? ((t, i, o, _e, s) => s.renderToken(t, i, o))
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  const href = String(tokens[idx]!.attrGet('href') ?? '')
  if (/^https?:/.test(href)) {
    tokens[idx]!.attrSet('target', '_blank')
    tokens[idx]!.attrSet('rel', 'noopener noreferrer')
  }
  return baseLink(tokens, idx, opts, env, self)
}
const baseFence = md.renderer.rules.fence!
md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
  const t = tokens[idx]!
  if (t.info.trim() === 'mermaid') return `<pre class="mermaid">${md.utils.escapeHtml(t.content)}</pre>\n`
  return baseFence(tokens, idx, opts, env, self)
}

export const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/.test(v)

// README 안의 상대 경로 이미지(./architecture.png)를 /media/<slug>/ 로 바꾼다
const rewriteAssets = (body: string, slug: string) =>
  body.replace(/(!\[[^\]]*\]\()(?!https?:|\/)\.?\/?([^)\s]+)(\))/g, (_m, a, path, c) => `${a}/media/${slug}/${path}${c}`)

function splitSections(body: string) {
  const parts: Record<string, string[]> = {}
  let current: string | null = null
  for (const line of body.split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(line)
    if (h) { current = h[1]!; parts[current] = []; continue }
    if (current) parts[current]!.push(line)
  }
  return Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.join('\n').trim()]))
}

function parseFeatures(src: string) {
  const items: Project['sections']['features'] = []
  for (const line of src.split('\n')) {
    const m = /^[-*]\s+(?:\*\*(.+?)\*\*\s*[—–:-]?\s*(.*)|(.+?)\s*[:—]\s*(.*)|(.+))$/.exec(line)
    if (m) { items.push({ title: (m[1] ?? m[3] ?? m[5] ?? '').trim(), html: md.renderInline((m[2] ?? m[4] ?? '').trim()), image: null }); continue }
    const img = /^\s+!\[([^\]]*)\]\(([^)]+)\)/.exec(line)
    if (img && items.length) items[items.length - 1]!.image = { alt: img[1]!, src: img[2]! }
  }
  return items
}
const parseChallenges = (src: string) =>
  src.split(/^###\s+/m).map((s) => s.trim()).filter(Boolean).map((b) => {
    const [title, ...rest] = b.split('\n')
    return { title: title!.trim(), html: md.render(rest.join('\n').trim()) }
  })
const parseRoadmap = (src: string) =>
  src.split('\n').map((l) => /^[-*]\s+\[( |x|X)\]\s+(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ done: m[1]!.toLowerCase() === 'x', html: md.renderInline(m[2]!) }))

export function readFrontmatter(raw: string) {
  const doc = matter(raw)
  return { data: { ...doc.data } as ProjectFrontmatter & Record<string, unknown>, content: doc.content }
}
export const writeReadme = (content: string, data: Record<string, unknown>) => matter.stringify(content, data)

export interface ParseContext {
  hasThumbnail: boolean
  /** 썸네일 캐시 무효화용 */
  version?: string
  assets?: string[]
}

/** README를 검증하고 화면용 데이터로 바꾼다. errors가 비어 있지 않으면 등록할 수 없다. */
export function parseReadme(raw: string, ctx: ParseContext): { errors: string[]; project: Project | null } {
  const errors: string[] = []
  let doc: ReturnType<typeof readFrontmatter>
  try { doc = readFrontmatter(raw) } catch (e) { return { errors: [`frontmatter를 읽을 수 없어요: ${(e as Error).message}`], project: null } }
  const fm = doc.data
  for (const k of ['slug', 'title', 'summary', 'period', 'status', 'role'] as const) if (!fm[k]) errors.push(`frontmatter "${k}"가 비었어요`)
  const slug = String(fm.slug ?? '')
  if (slug && !SLUG_RE.test(slug)) errors.push('slug는 영문 소문자, 숫자, 하이픈만 쓸 수 있어요')
  if (fm.status && !STATUSES.includes(fm.status as never)) errors.push(`status는 ${STATUSES.join(' / ')} 중 하나여야 해요`)
  const stack = (fm.stack ?? {}) as Record<string, string[]>
  if (!Object.values(stack).some((v) => Array.isArray(v) && v.length)) errors.push('stack이 비었어요')
  const links = (fm.links ?? {}) as Record<string, string>
  for (const [k, v] of Object.entries(links)) if (v && !isUrl(v)) errors.push(`links.${k}는 http(s) 주소여야 해요`)
  const embed = String(fm.embed ?? (links.demo ? 'iframe' : 'screenshot'))
  if (!EMBEDS.includes(embed as never)) errors.push(`embed는 ${EMBEDS.join(' / ')} 중 하나여야 해요`)
  if (embed === 'iframe' && !links.demo) errors.push('iframe으로 보여주려면 사이트 주소가 필요해요')
  if (embed === 'video' && !fm.video) errors.push('embed: video에는 video(영상 주소)가 필요해요')
  if (!ctx.hasThumbnail) errors.push('썸네일이 없어요')

  const sec = splitSections(rewriteAssets(doc.content, slug))
  const out: Record<string, string> = {}
  for (const s of SECTIONS) {
    const body = s.titles.map((t) => sec[t]).find(Boolean) ?? ''
    if (s.required && !body) errors.push(`"## ${s.titles[0]}" 섹션이 비었어요`)
    out[s.key] = body
  }
  if (errors.length) return { errors, project: null }

  const v = ctx.version ? `?v=${encodeURIComponent(ctx.version)}` : ''
  const asset = (f?: string | null) => (f ? (isUrl(f) ? f : `/media/${slug}/${f}`) : null)
  const thumbnail = `/media/${slug}/thumbnail${v}`
  const project: Project = {
    slug, title: String(fm.title), summary: String(fm.summary), period: String(fm.period),
    status: fm.status as Project['status'], role: String(fm.role),
    order: typeof fm.order === 'number' ? fm.order : null,
    sample: fm.sample === true,
    updated: String(fm.updated ?? ''),
    stack, links, embed: embed as Project['embed'],
    thumbnail,
    screenshot: fm.screenshot ? asset(fm.screenshot) : thumbnail,
    video: asset(fm.video),
    sections: {
      intro: md.render(out.intro!),
      features: parseFeatures(out.features!),
      architecture: md.render(out.architecture!),
      challenges: out.challenges ? parseChallenges(out.challenges) : [],
      retro: out.retro ? md.render(out.retro) : '',
      roadmap: out.roadmap ? parseRoadmap(out.roadmap) : [],
    },
    hasMermaid: /```mermaid/.test(out.architecture!),
  }
  return { errors, project }
}
