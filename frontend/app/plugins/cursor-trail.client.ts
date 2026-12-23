// 별자리 커서: 기본 마우스 포인터 대신, 빛나는 머리 점과 그 뒤로 흩어지며 서로 이어지는 작은 점들을 캔버스에 그린다.
// 대장이 참고로 준 사이트의 포인터와 같은 느낌(빛나는 머리, 1.5초 남는 꼬리 점, 가까운 점끼리 연결선)으로 직접 구현했다. 색은 디자인 가이드의 파란색.
// 마우스가 있는 환경에서만 켜고, 동작 줄이기 설정에서는 끈다. 글자 입력 칸 위에서는 머리를 숨기고 기본 포인터(입력 커서)를 보여 준다.
import { FIELD, FRAME_POINTER, HOT, type FramePointer } from '~/utils/pointer'

const COLOR = [49, 130, 246] // #3182f6 (--blue-500)
const DOT = 3 // 점 기본 크기(px)
const PER_TICK = 6 // 한 번에 뿌리는 점 수
const LIFE = 1.5 // 점이 남는 시간(초)
const MAX_DOTS = 100
const TICK = 1 / 60 // 주사율과 무관하게 초당 60번 뿌린다
const IDLE_MS = 100 // 이 시간 동안 안 움직이면 뿌리기를 멈춘다
const FOLLOW = 0.6 // 커서 속도를 점이 물려받는 정도
const LINK = DOT * 5 // 이 거리 안의 점끼리 선으로 잇는다
const TAU = Math.PI * 2
const HOT_SCALE = 5.75 // 누를 수 있는 요소 위에서 포인터 지름을 이만큼 키운다 (활성화 표시). 처음 정한 2.3배의 2.5배
const HEAD = DOT * 3 // 평소 머리 반지름(px). 처음 크기의 2배
const RING = DOT * 1.5 * HOT_SCALE // 커진 원의 반지름(px). 머리 크기와 상관없이 지름 약 52px
const HOT_LINE = 1.5 // 커진 포인터의 테두리 두께(px). 커져도 굵어지지 않는다
const HOT_EASE = 0.09 // 커지고 줄어드는 데 걸리는 시간 상수(초)

interface Dot { x: number, y: number, vx: number, vy: number, size: number, age: number, alpha: number }

// 파란 띠 위에서는 파란 포인터가 묻히므로 흰색으로 그린다
const ON_BLUE = '.pf-langbar'
let onBlue = false
const rgba = (a: number) => `rgba(${(onBlue ? [255, 255, 255] : COLOR).join(', ')}, ${Math.max(0, Math.min(1, a))})`
// 처음엔 또렷하다가 뒤로 갈수록 빨리 사라지는 곡선 (ease-in-out 계열)
const fade = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t) }

export default defineNuxtPlugin(() => {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const canvas = document.createElement('canvas')
  canvas.className = 'pf-cursor'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) { canvas.remove(); return }

  const root = document.documentElement
  const router = useRouter()
  let enabled = false
  const sync = () => {
    enabled = true
    root.classList.toggle('has-pf-cursor', enabled)
    if (!enabled) { dots = []; ctx.clearRect(0, 0, w, h) }
  }

  let w = 1, h = 1
  let dots: Dot[] = []
  let x = 0, y = 0, prevX = 0, prevY = 0, vx = 0, vy = 0
  let seen = false, inside = false, lastMove = 0, budget = 0, raf = 0, lastT = 0
  let hot = false, field = false, scale = 1 // 누를 수 있는 요소 위인지, 글자 입력 칸 위인지, 지금 머리 배율
  let outsideAt = 0 // 바깥 화면에서 마지막으로 움직인 시각
  let inFrame = false // 마지막 자리가 본문 iframe 안에서 온 것인지
  const setHot = (el: Element | null) => {
    const f = !!el?.closest(FIELD)
    setState(f, !f && !!el?.closest(HOT), !!el?.closest(ON_BLUE))
  }
  const setState = (f: boolean, v: boolean, blue: boolean) => {
    if (v !== hot || f !== field || blue !== onBlue) { hot = v; field = f; onBlue = blue; wake() }
  }

  const wake = () => { if (!raf && enabled) { lastT = performance.now(); raf = requestAnimationFrame(frame) } }
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    w = window.innerWidth; h = window.innerHeight
    canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    wake()
  }

  function emit() {
    for (let i = 0; i < PER_TICK; i++) {
      const ang = (TAU * i) / PER_TICK + Math.random() * 0.2
      const off = DOT * 0.2 * Math.random()
      dots.push({
        x: x + Math.cos(ang) * off, y: y + Math.sin(ang) * off,
        vx: vx * FOLLOW * 0.1 + (Math.random() - 0.5) * 8,
        vy: vy * FOLLOW * 0.1 + (Math.random() - 0.5) * 8,
        size: DOT * (0.8 + Math.random() * 0.4), age: 0, alpha: 1,
      })
    }
    if (dots.length > MAX_DOTS) dots.splice(0, dots.length - MAX_DOTS)
  }

  function paint(dt: number, headX: number, headY: number) {
    const drag = Math.pow(0.96, dt * 60)
    for (const d of dots) {
      d.vx *= drag; d.vy *= drag
      d.x += d.vx * dt; d.y += d.vy * dt
      const k = d.age / LIFE
      d.alpha = 1 - fade(k)
      const r = Math.max(0.5, d.size * (1 - k * 0.2))
      const g = ctx!.createRadialGradient(d.x, d.y, 0, d.x, d.y, r)
      g.addColorStop(0, rgba(d.alpha)); g.addColorStop(0.7, rgba(d.alpha * 0.6)); g.addColorStop(1, rgba(0))
      ctx!.fillStyle = g
      ctx!.beginPath(); ctx!.arc(d.x, d.y, r, 0, TAU); ctx!.fill()
    }
    // 가까운 점끼리 잇는 선 (별자리)
    const n = Math.min(dots.length, 40)
    ctx!.lineWidth = 1
    for (let i = 0; i < n; i++) {
      const a = dots[i]!
      for (let j = i + 1; j < Math.min(i + 5, n); j++) {
        const b = dots[j]!
        const dist = Math.hypot(b.x - a.x, b.y - a.y)
        if (dist >= LINK) continue
        ctx!.strokeStyle = rgba((1 - dist / LINK) * a.alpha * b.alpha * 0.5)
        ctx!.beginPath(); ctx!.moveTo(a.x, a.y); ctx!.lineTo(b.x, b.y); ctx!.stroke()
      }
    }
    // 머리: 번지는 빛 + 흰 심지
    if (!inside || field) return
    const s = HEAD
    // 누를 수 있는 요소 위: 머리는 그대로 두고, 얇은 테두리의 원이 바깥으로 커진다 (안은 아주 옅게 비친다)
    if (scale > 1) {
      const k = (scale - 1) / (HOT_SCALE - 1)
      ctx!.beginPath(); ctx!.arc(headX, headY, s + (RING - s) * k, 0, TAU)
      ctx!.fillStyle = rgba(0.08 * k); ctx!.fill()
      ctx!.lineWidth = HOT_LINE; ctx!.strokeStyle = rgba(0.9 * k); ctx!.stroke()
    }
    const glow = ctx!.createRadialGradient(headX, headY, 0, headX, headY, s * 2.5)
    glow.addColorStop(0, rgba(0.4)); glow.addColorStop(1, rgba(0))
    ctx!.fillStyle = glow
    ctx!.beginPath(); ctx!.arc(headX, headY, s * 2.5, 0, TAU); ctx!.fill()
    const core = ctx!.createRadialGradient(headX, headY, 0, headX, headY, s)
    core.addColorStop(0, 'rgba(255, 255, 255, 0.9)'); core.addColorStop(0.3, rgba(1)); core.addColorStop(1, rgba(0.8))
    ctx!.fillStyle = core
    ctx!.beginPath(); ctx!.arc(headX, headY, s, 0, TAU); ctx!.fill()
  }

  function frame(t: number) {
    raf = 0
    if (!enabled) return
    const dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000))
    lastT = t
    ctx!.clearRect(0, 0, w, h)
    // 부드럽게 구한 커서 속도. 머리가 진행 방향으로 살짝 앞서 나간다.
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.05)
      vx += ((x - prevX) / dt - vx) * k
      vy += ((y - prevY) / dt - vy) * k
    }
    prevX = x; prevY = y
    const lead = (v: number) => Math.max(-14, Math.min(14, v * 0.012))
    const goal = hot && inside ? HOT_SCALE : 1
    scale += (goal - scale) * (1 - Math.exp(-dt / HOT_EASE))
    if (Math.abs(goal - scale) < 0.005) scale = goal

    const moving = inside && !field && t - lastMove < IDLE_MS
    budget += dt
    while (budget >= TICK) { budget -= TICK; if (seen && moving) emit() }
    for (const d of dots) d.age += dt
    dots = dots.filter((d) => d.age < LIFE)

    paint(dt, x + lead(vx), y + lead(vy))
    // 점이 다 사라지고 멈추면 그리기를 쉰다 (마지막 장면은 남는다)
    if (dots.length || moving || scale !== goal || Math.abs(vx) + Math.abs(vy) > 1) raf = requestAnimationFrame(frame)
  }

  const moveTo = (nx: number, ny: number) => {
    if (!seen) { seen = true; prevX = nx; prevY = ny }
    inside = true
    if (nx !== x || ny !== y) lastMove = performance.now()
    x = nx; y = ny
    wake()
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return
    inFrame = false
    outsideAt = performance.timeOrigin + e.timeStamp
    setHot(e.target as Element | null)
    moveTo(e.clientX, e.clientY)
  }, { passive: true })
  // 본문 iframe 안의 움직임은 이 창에 오지 않으므로 HtmlBody 가 대신 알려 준다
  window.addEventListener(FRAME_POINTER, (e) => {
    const p = (e as CustomEvent<FramePointer>).detail
    if (!p) { if (inFrame) leave(); return }
    if (p.at < outsideAt) return // 이미 밖으로 나온 뒤에 늦게 온 것
    inFrame = true
    setState(p.field, p.hot, false)
    moveTo(p.x, p.y)
  })
  // 마우스는 가만히 있는데 스크롤이나 화면 전환으로 아래 요소가 바뀐 경우
  const recheck = () => {
    if (!inside || !enabled) return
    const el = document.elementFromPoint(x, y)
    if (!el?.matches('.pf-htmlframe')) setHot(el)
  }
  window.addEventListener('scroll', recheck, { passive: true, capture: true })
  router.afterEach(() => setTimeout(recheck, 300))
  // 창 밖이나 프로젝트 iframe 안으로 나가면 머리를 숨긴다 (그 안에서는 원래 포인터가 보인다). 본문 iframe 이면 곧 안쪽 자리가 온다
  const leave = () => { inside = false; inFrame = false; hot = false; wake() }
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) leave() })
  document.addEventListener('pointerover', (e) => { if ((e.target as HTMLElement | null)?.tagName === 'IFRAME') leave() })
  // 본문 iframe 안을 눌러도 blur 가 오는데, 이때는 포인터가 그대로 있다
  window.addEventListener('blur', () => { if (!inFrame || !document.activeElement?.matches('.pf-htmlframe')) leave() })
  window.addEventListener('resize', resize)
  router.afterEach(sync)
  resize()
  sync()
})
