// 회귀 테스트의 공통 도구: 브라우저 열기, 짧은 간격 캡처, 확인 함수, 테스트 자료 만들기
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const OUT = process.env.E2E_OUT ?? join(ROOT, 'e2e/out')
export const LOCAL = { web: 'http://localhost:13000', api: 'http://localhost:14000', db: 'postgres://portfolio@localhost:15544/portfolio', redis: 16399, embed: 'http://localhost:13099' }
export const PASSWORD = 'e2e-test-pass' // 임시 DB 에만 있는 테스트 계정의 비밀번호
const load = (name) => {
  for (const from of [import.meta.url, join(ROOT, 'backend/package.json'), join(ROOT, 'frontend/package.json')]) {
    try { return createRequire(from)(name) } catch { /* 다음 곳에서 찾는다 */ }
  }
  return require(name)
}
export const sharp = load('sharp')
const { chromium } = load('playwright')
export const launch = (proxy) => chromium.launch({ args: ['--no-sandbox'], ...(proxy ? { proxy: { server: proxy } } : {}), ...(process.env.E2E_CHROME ? { channel: process.env.E2E_CHROME } : {}) })

export class Skip extends Error {}
export const skip = (why) => { throw new Skip(why) }
export function ok(v, what) { if (!v) throw new Error(what) }
export function eq(a, b, what) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${what}: ${x} 이어야 할 값이 아님 (기대 ${y})`) }
export const near = (a, b, tol, what) => ok(Math.abs(a - b) <= tol, `${what}: ${a} (기대 ${b} ± ${tol})`)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 참이 될 때까지 기다린다 */
export async function until(fn, what, ms = 6000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error(`${what} (${ms}ms 안에 되지 않음)`)
    await sleep(60)
  }
}

export const sql = (q) => execFileSync('psql', [LOCAL.db, '-Atc', q], { encoding: 'utf8' }).trim()
export const redisCli = (...a) => execFileSync('redis-cli', ['-p', String(LOCAL.redis), ...a], { encoding: 'utf8' }).trim()

/** 관리 API 를 부르는 작은 클라이언트. cookie 는 로그인하면 채워진다 */
export function client(base, ip = '10.0.0.1') {
  const c = { cookie: '', async call(method, path, body, headers = {}) {
    const form = body instanceof FormData
    const r = await fetch(base + path, { method, redirect: 'manual', body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      headers: { 'x-pf-admin': '1', 'x-forwarded-for': ip, ...(c.cookie ? { cookie: c.cookie } : {}), ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...headers } })
    const set = r.headers.getSetCookie().find((v) => v.startsWith('pf_session='))
    if (set) c.cookie = set.split(';')[0]
    const text = await r.text()
    let data = text
    try { data = JSON.parse(text) } catch { /* 글자 그대로 */ }
    return { status: r.status, data, headers: r.headers }
  } }
  for (const m of ['get', 'post', 'put', 'delete']) c[m] = (p, b, h) => c.call(m.toUpperCase(), p, b, h)
  return c
}
export async function must(p) { const r = await p; if (r.status >= 300) throw new Error(`요청 실패 ${r.status}: ${JSON.stringify(r.data)}`); return r.data }

export async function picture(text, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="${color}"/><text x="800" y="560" font-size="150" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${text}</text></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}
/** 포트폴리오 저장 폼. v.options 는 {category: [id], ...} */
export async function projectForm(v) {
  const f = new FormData()
  const { thumb, ...rest } = { sub_title: '', readme_type: 'md', site_url: '', repository_url: '', ...v }
  for (const [k, x] of Object.entries(rest)) if (x !== undefined) f.append(k, typeof x === 'object' ? JSON.stringify(x) : String(x))
  if (thumb) f.append('thumbnail', new Blob([thumb], { type: 'image/png' }), 'thumb.png')
  return f
}

/** 시나리오 하나가 쓰는 것들. 연 창은 끝나면 모두 닫힌다 */
export class Ctx {
  constructor(env, id) { Object.assign(this, env); this.id = id; this.shots = []; this.problems = []; this.open = []; this.n = 0 }

  /** 새 창. lang: 쿠키로 고른 언어 (null 이면 처음 온 사람), login: 세션 쿠키, dragTip: 배지 안내를 아직 확인하지 않은 사람 */
  async page({ lang = 'ko', w = 1440, h = 900, login, reduced = false, locale = 'ko-KR', ua, touch = false, storage, dragTip = false } = {}) {
    const cx = await this.browser.newContext({ viewport: { width: w, height: h }, locale, reducedMotion: reduced ? 'reduce' : 'no-preference', ...(ua ? { userAgent: ua } : {}), ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    this.open.push(cx)
    const cookies = []
    if (lang) cookies.push({ name: 'pf_lang', value: lang, url: this.origin })
    if (!dragTip) cookies.push({ name: 'pf_drag_tip', value: 'seen', url: this.origin })
    if (login) cookies.push({ name: 'pf_session', value: login.split('=')[1], url: this.origin })
    if (cookies.length) await cx.addCookies(cookies)
    if (storage) await cx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v) }, storage)
    // 운영에서는 읽기만 한다: 방문 알림 말고는 쓰는 요청을 모두 막는다
    if (this.prod) await cx.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) || /\/visits$/.test(new URL(r.request().url()).pathname) || new URL(r.request().url()).origin !== this.origin ? r.continue() : r.abort()))
    const p = await cx.newPage()
    p.setDefaultTimeout(8000)
    p.dialogs = []
    p.on('dialog', (d) => { p.dialogs.push(d.message()); (p.deny ? d.dismiss() : d.accept()).catch(() => {}) })
    p.on('pageerror', (e) => this.problems.push(`스크립트 오류: ${e.message.slice(0, 200)}`))
    p.on('console', (m) => { if (/hydration|mismatch/i.test(m.text())) this.problems.push(`화면 불일치: ${m.text().slice(0, 200)}`) })
    return p
  }
  /** 주소를 열고 화면이 살아날 때까지 기다린다 */
  async go(p, path = '', { wait = 500 } = {}) {
    await p.goto(path.startsWith('http') ? path : this.origin + (path.startsWith('/') ? path : `/${encodeURIComponent(this.user)}${path ? `/${path}` : ''}`), { waitUntil: 'load' })
    await p.waitForFunction(() => window.useNuxtApp?.().isHydrating === false || document.querySelector('#__nuxt')?.__vue_app__, null, { timeout: 15000 })
    await p.waitForTimeout(wait)
    return p
  }
  /** 관리 화면을 연다. tab: projects groups names comments site stats keys trash */
  async admin(p, tab = 'projects') { await this.go(p, tab === 'projects' ? '/admin' : `/admin?tab=${tab}`); await p.locator(`#ad-panel-${tab}`).waitFor(); await p.waitForTimeout(400); return p }
  /** 관리 화면의 탭을 눌러 옮긴다 */
  async tab(p, tab) { await p.locator(`#ad-tab-${tab}`).click(); await p.locator(`#ad-panel-${tab}`).waitFor() }

  async shot(p, name) {
    const file = `${this.id}-${++this.n}-${name.replace(/[^\p{L}\p{N}]+/gu, '_')}.jpg`
    mkdirSync(join(OUT, 'shots'), { recursive: true })
    await p.screenshot({ path: join(OUT, 'shots', file), type: 'jpeg', quality: 70 })
    this.shots.push({ file, name })
  }
  /**
   * 동작을 하는 동안 화면을 짧은 간격으로 찍어 한 장으로 모은다.
   * 크롬의 화면 중계(screencast)를 써서 화면이 바뀔 때마다 받고, every(ms) 간격으로 추린다.
   * poll: 중계에 잡히지 않는 느린 흐름은 스크린샷을 이어 찍는다
   * min: 서로 다른 장면이 이보다 적으면 움직이지 않은 것으로 보고 실패
   */
  async burst(p, name, action, { ms = 1500, every = 100, min = 4, max = 20, poll = false } = {}) {
    const cdp = await p.context().newCDPSession(p)
    const got = []
    cdp.on('Page.screencastFrame', (f) => { got.push({ t: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
    if (!poll) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 960, maxHeight: 720 })
    await sleep(120)
    const t0 = Date.now()
    const result = await action()
    if (poll) while (Date.now() - t0 < ms) { got.push({ t: Date.now(), data: (await p.screenshot({ type: 'jpeg', quality: 60 })).toString('base64') }); await sleep(every / 2) }
    await sleep(Math.max(0, ms - (Date.now() - t0)))
    if (!poll) await cdp.send('Page.stopScreencast').catch(() => {})
    await cdp.detach().catch(() => {})
    const picked = []
    for (const f of got) if (!picked.length || f.t - picked.at(-1).t >= every - 8) picked.push(f)
    const distinct = new Set(picked.map((f) => f.data)).size
    let frames = picked
    if (frames.length > max) frames = Array.from({ length: max }, (_, i) => picked[Math.round(i * (picked.length - 1) / (max - 1))])
    if (frames.length) {
      const first = await sharp(Buffer.from(frames[0].data, 'base64')).metadata()
      const w = first.width >= first.height ? 380 : 190, h = Math.round(w * first.height / first.width), cols = first.width >= first.height ? 4 : 8
      const tiles = await Promise.all(frames.map(async (f, i) => ({
        input: await sharp(Buffer.from(f.data, 'base64')).resize(w, h, { fit: 'fill' }).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><rect width="80" height="20" fill="#191f28"/><text x="6" y="15" font-size="13" font-family="monospace" fill="#fff">${Math.round(f.t - t0)}ms</text></svg>`), left: 0, top: 0 }]).png().toBuffer(),
        left: (i % cols) * (w + 6), top: Math.floor(i / cols) * (h + 6),
      })))
      const file = `${this.id}-${++this.n}-${name.replace(/[^\p{L}\p{N}]+/gu, '_')}.jpg`
      mkdirSync(join(OUT, 'shots'), { recursive: true })
      await sharp({ create: { width: Math.min(cols, tiles.length) * (w + 6), height: Math.ceil(tiles.length / cols) * (h + 6), channels: 3, background: '#8b95a1' } }).composite(tiles).jpeg({ quality: 72 }).toFile(join(OUT, 'shots', file))
      this.shots.push({ file, name, frames: frames.length })
    }
    if (distinct < min) throw new Error(`${name}: 움직임이 보이지 않음 (다른 장면 ${distinct}개)`)
    return result
  }
  /** 자료에서 조건에 맞는 프로젝트. 없으면 건너뛴다 (운영에는 그런 글이 없을 수 있다) */
  find(test, what) { return this.projects.find(test) ?? skip(`${what}이 없어서 건너뜀`) }
  async close() { await Promise.all(this.open.map((c) => c.close().catch(() => {}))) }
}

export const box = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 } })
export const css = (l, prop) => l.evaluate((e, k) => getComputedStyle(e)[k], prop)
export const overlap = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.6
export const noSideScroll = async (p, what) => { const v = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); ok(v[0] <= v[1] + 1, `${what}: 가로로 넘침 ${v[0]} > ${v[1]}`) }
/** 포인터 그림이 (x, y) 둘레에 칠해진 양 */
export const ink = (p, x, y, r = 30) => p.evaluate(([x, y, r]) => { const c = document.querySelector('.pf-cursor'); if (!c) return -1; const d = c.width / innerWidth, g = c.getContext('2d').getImageData((x - r) * d, (y - r) * d, 2 * r * d, 2 * r * d).data; let n = 0; for (let i = 3; i < g.length; i += 4) if (g[i] > 90) n++; return Math.round(n / d / d) }, [x, y, r])
/** 마우스를 옮기고 꼬리가 사라질 때까지 기다린 뒤 머리만 잰다 */
export async function headAt(p, x, y) { await p.mouse.move(x - 4, y, { steps: 3 }); await p.mouse.move(x, y); await p.waitForTimeout(1900); return ink(p, x, y) }
export async function dragTo(p, from, to, steps = 14) { await p.mouse.move(from.cx, from.cy); await p.mouse.down(); await p.mouse.move(from.cx + 8, from.cy + 4); await p.mouse.move(to.x, to.y, { steps }); await p.waitForTimeout(80); await p.mouse.up() }
