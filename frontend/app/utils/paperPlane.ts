// 갤러리 카드가 종이비행기로 접혀 사이드바 항목 자리로 날아가 꽂힌다.
// 대장이 준 목업(paper_plane_sidebar_mockup.html)의 비행 로직을 따른다:
// 카드 가운데에서 비행기가 나와, 거리에 비례해 위로 솟은 호를 그리며 목적지로 날아가고,
// 도착하면 작아지며 사라지고, 꽂히는 순간 그 자리의 항목이 바로 나타난다.
// 비행기는 회색, 비행운만 네온 색이다.
import { gsap } from 'gsap'

export const NEON = ['#45e6ff', '#c4ff55', '#ff5bd6', '#a78bfa', '#ffbd5b', '#69f0ae']

const PLANE_GRAY = '#9aa0a8'
const planeSvg = () => `<svg viewBox="0 0 100 70" aria-hidden="true">
  <path d="M5 33 L94 5 L66 64 L48 42 Z" fill="${PLANE_GRAY}" fill-opacity=".98" stroke="#1a1b1e" stroke-opacity=".55" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M5 33 L48 42 L94 5 L48 51 Z" fill="white" fill-opacity=".32"/>
  <path d="M48 42 L66 64 L57 39" fill="#07111d" fill-opacity=".18"/>
  <path d="M5 33 L48 42 L57 39" fill="none" stroke="#1a1b1e" stroke-opacity=".45" stroke-width="1.1"/>
</svg>`

export interface Flight {
  from: DOMRect // 카드
  to: DOMRect // 사이드바 항목
  color: string // 비행운 색 (네온 중 랜덤)
  thumb: string // 접히는 카드 모양에 쓸 썸네일
  item: HTMLElement // 도착하면 나타날 항목
  delay: number
  extra: number // 카드마다 다른 비행 시간 (0.1~0.3초 추가)
}

/** 비행 전체를 tl 에 붙인다. 끝나면 임시 요소를 지운다. 반환값: 마지막 도착 시각(초) */
export const randomExtra = () => 0.1 + Math.random() * 0.2
export const randomNeon = () => NEON[Math.floor(Math.random() * NEON.length)]!

export function addFlights(tl: gsap.core.Timeline, flights: Flight[], at = 0) {
  const layer = document.createElement('div')
  layer.className = 'pf-flight-layer'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)
  let last = 0

  for (const f of flights) {
    const sx = f.from.left + f.from.width * 0.5, sy = f.from.top + f.from.height * 0.48
    const ex = f.to.left + 22, ey = f.to.top + f.to.height / 2
    const dx = ex - sx, dy = ey - sy
    const dist = Math.hypot(dx, dy)
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI
    const midX = (sx + ex) / 2, midY = (sy + ey) / 2 - Math.min(130, dist * 0.22)

    // 1) 카드: 썸네일 조각이 가운데로 접혀 들어간다
    const card = document.createElement('div')
    card.className = 'pf-flight-card'
    Object.assign(card.style, { left: `${f.from.left}px`, top: `${f.from.top}px`, width: `${f.from.width}px`, height: `${f.from.height}px`, backgroundImage: `url("${f.thumb}")` })
    layer.appendChild(card)

    // 2) 비행기와 비행운
    const plane = document.createElement('div')
    plane.className = 'pf-flight-plane'
    plane.innerHTML = planeSvg()
    Object.assign(plane.style, { left: `${sx - 37}px`, top: `${sy - 27}px` })
    layer.appendChild(plane)
    const trail = document.createElement('div')
    trail.className = 'pf-flight-trail'
    Object.assign(trail.style, { left: `${sx}px`, top: `${sy}px`, width: `${dist}px`, background: `linear-gradient(90deg, transparent, ${f.color}, transparent)` })
    layer.appendChild(trail)

    const t0 = at + f.delay
    // 0.8배속: 기존 시간 / 0.8. 접히는 과정이 느껴지도록 접기는 조금 더 길게
    const FOLD = 0.45, FLY = 0.9 / 0.8 + f.extra, LAND = 0.15 / 0.8
    // 접기: 카드가 비행기 모양으로 오므라들며 사라진다
    tl.fromTo(card, { clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 50%)', opacity: 1, scale: 1 },
      { clipPath: 'polygon(0% 30%, 100% 50%, 100% 50%, 35% 85%, 40% 55%)', opacity: 0, scale: Math.min(0.9, 90 / f.from.width), rotate: angle * 0.15, duration: FOLD, ease: 'inout' }, t0)
    tl.fromTo(plane, { opacity: 0, scale: 0.5, rotate: -12 }, { opacity: 1, scale: 1.05, rotate: 0, duration: FOLD * 0.7, ease: 'out' }, t0 + FOLD * 0.4)
    // 비행: 호를 그리며 날아간다 (목업과 같은 키프레임과 이징)
    tl.to(plane, {
      keyframes: [
        { x: midX - sx, y: midY - sy, rotate: angle + 12, scale: 0.82, opacity: 1, duration: FLY * 0.58 },
        { x: dx, y: dy, rotate: angle + 28, scale: 0.18, opacity: 0.25, duration: FLY * 0.42 },
      ],
      ease: 'flight',
      easeEach: 'none',
    }, t0 + FOLD)
    tl.fromTo(trail, { opacity: 0, rotate: angle, scaleX: 0.1 }, {
      keyframes: [{ opacity: 0.75, scaleX: 1, duration: FLY * 0.35 * 0.94, ease: 'out' }, { opacity: 0, duration: FLY * 0.65 * 0.94 }],
    }, t0 + FOLD)
    // 꽂히기: 비행기는 점으로 사라지고, 항목이 왼쪽에서 튀어나오듯 자리 잡는다
    const landAt = t0 + FOLD + FLY
    tl.to(plane, { scale: 0.02, opacity: 0, duration: LAND, ease: 'out' }, landAt)
    tl.set(f.item, { clearProps: 'opacity,transform' }, landAt)
    last = Math.max(last, landAt + LAND)
  }
  tl.call(() => layer.remove(), [], last)
  return { last, cleanup: () => layer.remove() }
}
