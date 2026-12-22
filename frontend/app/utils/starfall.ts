// 갤러리 → 상세 전환.
// 1) 고르지 않은 카드는 종이처럼 구겨져 작은 공이 되고, 별똥별이 되어 사이드바 항목 자리로 날아가 꽂힌다.
// 2) 별똥별이 모두 도착하면, 고른 카드가 그 자리에서 커지며 상세 화면이 된다.
// 각 단계는 앞 단계가 끝나기 조금 전에 시작해 한 흐름으로 이어진다.
import { gsap } from 'gsap'

export const NEON = ['#45e6ff', '#c4ff55', '#ff5bd6', '#a78bfa', '#ffbd5b', '#69f0ae']
export const randomNeon = () => NEON[Math.floor(Math.random() * NEON.length)]!
export const randomExtra = () => 0.1 + Math.random() * 0.2

export interface Star {
  from: DOMRect // 카드
  to: DOMRect // 사이드바 항목
  color: string
  thumb: string
  item: HTMLElement // 도착하면 나타날 항목
  delay: number
  extra: number // 카드마다 다른 비행 시간
}
export interface Hero {
  from: DOMRect // 고른 카드
  to: DOMRect // 상세 메인 창
  thumb: string
  item: HTMLElement
}

const rand = (a: number, b: number) => a + Math.random() * (b - a)

// 둘레를 따라 16개 점. k 가 커질수록 점들이 가운데로 들쭉날쭉 오그라든다.
const RING: [number, number][] = [
  [0, 0], [25, 0], [50, 0], [75, 0], [100, 0], [100, 25], [100, 50], [100, 75],
  [100, 100], [75, 100], [50, 100], [25, 100], [0, 100], [0, 75], [0, 50], [0, 25],
]
function crumplePath(k: number, seed: number[]) {
  return `polygon(${RING.map(([x, y], i) => {
    const pull = k * (0.55 + seed[i]! * 0.45) // 점마다 다르게 당겨져 구겨진 윤곽이 된다
    const px = x + (50 - x) * pull * 0.62, py = y + (50 - y) * pull * 0.62
    return `${px.toFixed(1)}% ${py.toFixed(1)}%`
  }).join(', ')})`
}

export function addStarfall(tl: gsap.core.Timeline, stars: Star[], hero: Hero | null) {
  const layer = document.createElement('div')
  layer.className = 'pf-flight-layer'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)
  let last = 0

  // 고른 카드는 그 자리에 떠서 기다린다
  let heroEl: HTMLElement | null = null
  if (hero) {
    heroEl = document.createElement('div')
    heroEl.className = 'pf-flight-card pf-flight-hero'
    Object.assign(heroEl.style, { left: `${hero.from.left}px`, top: `${hero.from.top}px`, width: `${hero.from.width}px`, height: `${hero.from.height}px`, backgroundImage: `url("${hero.thumb}")` })
    layer.appendChild(heroEl)
    tl.fromTo(heroEl, { scale: 1 }, { scale: 1.04, duration: 0.3, ease: 'out' }, 0)
  }

  for (const s of stars) {
    const cx = s.from.left + s.from.width / 2, cy = s.from.top + s.from.height / 2
    const ex = s.to.left + 18, ey = s.to.top + s.to.height / 2
    const dist = Math.hypot(ex - cx, ey - cy)
    // 위로 솟았다 떨어지는 호
    const mx = (cx + ex) / 2, my = (cy + ey) / 2 - Math.min(150, dist * 0.28)

    const card = document.createElement('div')
    card.className = 'pf-flight-card'
    Object.assign(card.style, { left: `${s.from.left}px`, top: `${s.from.top}px`, width: `${s.from.width}px`, height: `${s.from.height}px`, backgroundImage: `url("${s.thumb}")` })
    const paper = document.createElement('div') // 구겨질수록 드러나는 종이 주름
    paper.className = 'pf-flight-paper'
    card.appendChild(paper)
    layer.appendChild(card)

    const star = document.createElement('div')
    star.className = 'pf-star'
    star.style.setProperty('--neon', s.color)
    layer.appendChild(star)

    const seed = RING.map(() => Math.random())
    const CRUMPLE = 0.34, FLY = 0.36 + s.extra * 0.5 // 고른 카드가 기다리는 시간을 줄이려고 구겨짐과 비행을 절반으로
    const t0 = 0.04 + s.delay
    const ball = Math.max(0.12, 46 / s.from.width) // 공 크기 약 46px
    const c = { k: 0 }
    // 구겨지기: 두 번 움켜쥐듯 (조금 → 꽉) 오그라들며 살짝 돈다
    tl.to(c, { k: 1, duration: CRUMPLE, ease: 'inout', onUpdate: () => { card.style.clipPath = crumplePath(c.k, seed) } }, t0)
    tl.to(card, { keyframes: [
      { scale: 0.72, rotate: rand(-10, 10), duration: CRUMPLE * 0.45, ease: 'out' },
      { scale: ball, rotate: rand(-40, 40), duration: CRUMPLE * 0.55, ease: 'inout' },
    ] }, t0)
    tl.to(paper, { opacity: 1, duration: CRUMPLE * 0.8, ease: 'none' }, t0 + CRUMPLE * 0.1)

    // 별똥별: 공이 빛으로 바뀌며 곧바로 날아간다 (구겨짐이 끝나기 전에 출발해 이어진다)
    const f0 = t0 + CRUMPLE - 0.08
    const p = { t: 0 }
    const place = () => {
      const u = p.t, v = 1 - u
      const x = v * v * cx + 2 * v * u * mx + u * u * ex
      const y = v * v * cy + 2 * v * u * my + u * u * ey
      const dx = 2 * v * (mx - cx) + 2 * u * (ex - mx), dy = 2 * v * (my - cy) + 2 * u * (ey - my)
      const tail = 0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.15)) // 가운데에서 가장 길고, 꽂힐 때 짧아진다
      star.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad) scale(${tail.toFixed(3)}, 1)`
    }
    tl.set(star, { opacity: 0 }, 0)
    tl.to(card, { opacity: 0, duration: 0.22, ease: 'none' }, f0)
    tl.to(star, { opacity: 1, duration: 0.2, ease: 'out' }, f0)
    tl.to(p, { t: 1, duration: FLY, ease: 'starfall', onStart: place, onUpdate: place }, f0)
    // 꽂히기: 별이 사그라들고 그 순간 항목이 나타난다
    const land = f0 + FLY
    tl.to(star, { opacity: 0, duration: 0.18, ease: 'out' }, land - 0.06)
    tl.fromTo(s.item, { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.3, ease: 'out', clearProps: 'opacity,transform' }, land - 0.04)
    last = Math.max(last, land)
  }

  // 별똥별이 다 도착한 뒤, 고른 카드가 커지며 상세 화면 자리를 채운다
  let end = last
  if (hero && heroEl) {
    const start = Math.max(0.3, last - 0.08)
    const GROW = 0.7
    tl.fromTo(hero.item, { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.3, ease: 'out', clearProps: 'opacity,transform' }, start)
    tl.to(heroEl, {
      left: hero.to.left, top: hero.to.top, width: hero.to.width, height: hero.to.height, scale: 1,
      duration: GROW, ease: 'inout',
    }, start)
    tl.to(heroEl, { opacity: 0, duration: GROW * 0.5, ease: 'none' }, start + GROW * 0.5)
    end = start + GROW
    return { last, heroStart: start, end, layer, done: () => layer.remove() }
  }
  return { last, heroStart: last, end, layer, done: () => layer.remove() }
}
