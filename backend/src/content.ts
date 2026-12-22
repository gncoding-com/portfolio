// README 그리기(md / html)와 입력값 다듬기
import matter from 'gray-matter'
import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'
import type { ReadmeType, Skills } from './types.ts'

/** 분류. 값은 여기(코드)에서만 관리한다. key 는 영문 소문자와 _ 만 쓴다 */
export const CATEGORIES = [
  { key: 'software', label: '소프트웨어' },
  { key: 'design', label: '디자인' },
  { key: 'hardware', label: '하드웨어' },
] as const
export const categoryLabel = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key
export const isCategory = (key: string) => CATEGORIES.some((c) => c.key === key)

export const README_TYPES: ReadmeType[] = ['md', 'html']
export const SKILL_KEYS = ['dev', 'design', 'infra'] as const
export const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/.test(v)
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254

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

// html 로 넣은 README 는 스크립트, 이벤트 속성, iframe 같은 것을 걸러내고 보여준다
const clean = (html: string) => sanitizeHtml(html, {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'blockquote', 'pre', 'code', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sub', 'sup', 'kbd', 'span', 'div', 'a', 'img',
    'figure', 'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'details', 'summary',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    th: ['colspan', 'rowspan', 'scope'], td: ['colspan', 'rowspan'],
    pre: ['class'], code: ['class'],
  },
  allowedClasses: { pre: ['mermaid'], code: [/^language-[\w-]+$/] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  transformTags: {
    a: (tagName, attribs) => ({ tagName, attribs: /^https?:/.test(attribs.href ?? '') ? { ...attribs, target: '_blank', rel: 'noopener noreferrer' } : attribs }),
  },
})

export function renderReadme(readme: string, type: ReadmeType) {
  // md 의 할 일 목록(- [x] / - [ ])은 체크 표시로 바꿔 보여준다
  const html = type === 'html' ? clean(readme) : md.render(readme).replace(/<li>\[( |x|X)\]\s+/g, (_m, c: string) => `<li class="pf-task${c === ' ' ? '' : ' is-done'}">`)
  return { html, hasMermaid: html.includes('<pre class="mermaid">') }
}

/** 쉼표나 줄바꿈으로 적은 목록, 또는 배열을 깨끗한 문자열 배열로 */
const list = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[,\n]/)).map((s) => String(s).trim()).filter(Boolean))].map((s) => s.slice(0, 40)).slice(0, 40)

export function cleanSkills(v: unknown): Skills {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { dev: list(o.dev), design: list(o.design), infra: list(o.infra) }
}

/** 예전 양식(frontmatter + 정해진 섹션)의 README 를 새 컬럼 값으로 바꾼다. 샘플과 예전 데이터 옮기기에 쓴다 */
export function fromLegacyReadme(raw: string) {
  const doc = matter(raw)
  const fm = doc.data as Record<string, unknown>
  const stack = (fm.stack ?? {}) as Record<string, unknown>
  const links = (fm.links ?? {}) as Record<string, unknown>
  const skills: Skills = { dev: [], design: [], infra: [] }
  for (const [k, v] of Object.entries(stack)) skills[k === 'design' || k === 'infra' ? k : 'dev'].push(...list(v))
  return {
    title: String(fm.title ?? fm.slug ?? '제목 없음'),
    sub_title: String(fm.summary ?? ''),
    readme: doc.content.trim() + '\n',
    site_url: isUrl(links.demo) ? links.demo : '',
    repository_url: isUrl(links.github) ? links.github : '',
    skills: cleanSkills(skills),
    order: typeof fm.order === 'number' ? fm.order : null,
    updated: String(fm.updated ?? ''),
  }
}
