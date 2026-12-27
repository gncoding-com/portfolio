// README 그리기(md / html)와 입력값 다듬기
import matter from 'gray-matter'
import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'
import type { ReadmeType, Skills } from './types.ts'

export const README_TYPES: ReadmeType[] = ['md', 'html']
export const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/.test(v)
/** 닉네임은 사이트 주소(/<닉네임>)로 쓰므로, 주소에 못 쓰는 글자와 이미 쓰는 주소는 막는다 */
const RESERVED = ['admin', 'api', 'media', 'projects']
export const isName = (v: string) => v.length >= 1 && v.length <= 40 && !/[\/\\?#%\s]/.test(v) && !/^[._]/.test(v) && !RESERVED.includes(v.toLowerCase())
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

// html 로 넣은 README 는 스크립트, 이벤트 속성, iframe 같은 것을 걸러내고 보여준다.
// iframe 은 유튜브 재생 주소만 남기고, 속성은 적힌 것을 믿지 않고 여기서 정한 것만 쓴다
const YOUTUBE = /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})(?:\?[^#]*)?$/
const youtube = (src = '', title = '') => {
  const id = YOUTUBE.exec(src.trim())?.[1]
  // referrerpolicy 가 없으면 유튜브가 재생을 거절할 수 있다 (오류 153)
  return id ? { src: `https://www.youtube-nocookie.com/embed/${id}`, title: title || 'YouTube', loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin', allow: 'fullscreen; encrypted-media; picture-in-picture', allowfullscreen: 'true' } : null
}
const LINK_RELS = ['sponsored', 'nofollow', 'ugc'] // 글쓴이가 적은 것 중 남겨 두는 rel (제휴 링크 표시 등)
const CLEAN: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'blockquote', 'pre', 'code', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sub', 'sup', 'kbd', 'span', 'div', 'a', 'img',
    'figure', 'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'details', 'summary', 'iframe',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    th: ['colspan', 'rowspan', 'scope'], td: ['colspan', 'rowspan'],
    pre: ['class'], code: ['class'], ul: ['class'], li: ['class'],
    iframe: ['src', 'title', 'loading', 'referrerpolicy', 'allow', 'allowfullscreen'],
  },
  nonTextTags: ['script', 'style', 'textarea', 'option', 'title'],
  // 부품 목록: <ul class="parts"> 의 <li class="on"> 이 강조된다
  allowedClasses: { pre: ['mermaid'], code: [/^language-[\w-]+$/], ul: ['parts'], li: ['on'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  transformTags: {
    a: (tagName, attribs) => {
      if (!/^https?:/.test(attribs.href ?? '')) return { tagName, attribs }
      const kept = (attribs.rel ?? '').toLowerCase().split(/\s+/).filter((r) => LINK_RELS.includes(r))
      return { tagName, attribs: { ...attribs, target: '_blank', rel: ['noopener', 'noreferrer', ...kept].join(' ') } }
    },
    iframe: (tagName, attribs) => ({ tagName, attribs: youtube(attribs.src, attribs.title) ?? {} }),
  },
  exclusiveFilter: (f) => f.tag === 'iframe' && !f.attribs.src,
}
// 자기 스타일(<style> 태그나 style 속성)이 있는 html 은 스타일, class, id 까지 살린다. 그 스타일이 사이트에 번지지 않도록 화면에서는
// 스크립트를 막은 iframe 안에 따로 그린다 (frontend 의 HtmlBody). 그래서 여기서 style 태그를 허용해도 된다.
const { allowedClasses: _classes, ...BASE } = CLEAN
const CLEAN_STYLED: sanitizeHtml.IOptions = {
  ...BASE,
  allowVulnerableTags: true, // style 태그를 허용한다는 뜻 (script 는 allowedTags 에 없으므로 계속 걸러진다)
  // 스크립트를 막은 iframe 안에서는 유튜브도 돌지 않으므로 여기서는 iframe 을 모두 뺀다
  allowedTags: [...(CLEAN.allowedTags as string[]).filter((v) => v !== 'iframe'), 'style', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'picture'],
  allowedAttributes: { ...(CLEAN.allowedAttributes as Record<string, sanitizeHtml.AllowedAttribute[]>), '*': ['class', 'id', 'style'], style: ['media'] },
  // body 태그는 걸러지므로, body 에 적은 style 속성은 본문을 감싼 div 로 옮겨 살린다
  transformTags: { ...CLEAN.transformTags, body: (tagName, attribs) => (attribs.style ? { tagName: 'div', attribs: { style: attribs.style } } : { tagName, attribs }) },
}
/** 통째로 붙여 넣은 코드 블록이면 앞뒤의 ``` 줄을 뗀다 */
const unfence = (v: string) => /^\s*```(?:html)?[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/i.exec(v)?.[1] ?? v

// 걸러낸 결과에서 찾으므로 속성은 항상 style="..." 모양이고, 글자 속의 < 는 &lt; 로 바뀌어 있다
const HAS_STYLE = /<style[\s>]|<[a-z][^>]*\sstyle="/i

// 스크립트가 있는 html (버튼으로 그림을 바꾸는 글 등). 출처가 없는(allow-same-origin 이 없는) iframe 안에서만 그리므로 스크립트가 로그인 정보나
// 사이트 화면에 닿지 못한다. 그래서 태그와 속성을 살려 두고, 다른 페이지를 끼워 넣거나 옮겨 가게 하는 태그만 뺀다.
const HAS_SCRIPT = /<script[\s>]|<[a-z][^>]*\son[a-z]+\s*=/i
const DROPPED = ['iframe', 'frame', 'frameset', 'object', 'embed', 'base', 'meta', 'portal']
const SCRIPTED: sanitizeHtml.IOptions = {
  allowedTags: false, allowedAttributes: false, allowVulnerableTags: true,
  allowedSchemes: CLEAN.allowedSchemes, allowedSchemesByTag: CLEAN.allowedSchemesByTag, transformTags: { a: CLEAN.transformTags!.a! },
  exclusiveFilter: (f) => DROPPED.includes(f.tag),
}
// iframe 의 높이를 내용에 맞추므로, 화면 높이(vh)를 쓰는 스타일은 끝없이 커진다. 바깥 화면의 높이(--pf-vh, HtmlBody 가 넣는다)로 바꾼다
const fixVh = (html: string) => html.replace(/<style[\s>][\s\S]*?<\/style>|\sstyle="[^"]*"/gi, (css) => css.replace(/(\d*\.?\d+)[sdl]?vh\b/gi, 'calc(var(--pf-vh) * $1)'))

/** framed: 자기 스타일을 가진 html 이라 iframe 안에 따로 그려야 한다 */
export function renderReadme(readme: string, type: ReadmeType): { html: string; hasMermaid: boolean; framed: boolean; scripted?: boolean } {
  if (type === 'html') {
    const src = unfence(readme)
    if (HAS_SCRIPT.test(src)) return { html: fixVh(sanitizeHtml(src, SCRIPTED)), hasMermaid: false, framed: true, scripted: true }
    const styled = sanitizeHtml(src, CLEAN_STYLED)
    if (HAS_STYLE.test(styled)) return { html: fixVh(styled), hasMermaid: false, framed: true }
    const html = sanitizeHtml(src, CLEAN)
    return { html, hasMermaid: html.includes('<pre class="mermaid">'), framed: false }
  }
  // md 의 할 일 목록(- [x] / - [ ])은 체크 표시로 바꿔 보여준다
  const html = md.render(readme).replace(/<li>\[( |x|X)\]\s+/g, (_m, c: string) => `<li class="pf-task${c === ' ' ? '' : ' is-done'}">`)
  return { html, hasMermaid: html.includes('<pre class="mermaid">'), framed: false }
}

/** 쉼표나 줄바꿈으로 적은 목록, 또는 배열을 깨끗한 문자열 배열로 */
const list = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[,\n]/)).map((s) => String(s).trim()).filter(Boolean))].map((s) => s.slice(0, 40)).slice(0, 40)

function cleanSkills(v: unknown): Skills {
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
