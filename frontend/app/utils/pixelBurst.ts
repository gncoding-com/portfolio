// 디지털 폭죽: 네모난 픽셀과 0, 1 이 격자에 맞춰 뚝뚝 끊기며 퍼지고, 깜빡이다가 사라진다. 캔버스 한 장에 그리고 다 끝나면 스스로 치운다.
const CELL = 4 // 격자 한 칸(px). 위치와 크기를 여기에 맞춰 픽셀처럼 보이게 한다
const GRAVITY = 260 // px/s²
const DRAG = 3.2 // 초당 속도가 줄어드는 정도

interface Bit { x: number, y: number, vx: number, vy: number, age: number, life: number, size: number, color: string, glyph: string }

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
const snap = (v: number) => Math.round(v / CELL) * CELL

export function createPixelBurst(colors: string[]) {
  const canvas = document.createElement('canvas')
  canvas.className = 'pf-burst'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth, h = window.innerHeight
  canvas.width = w * dpr; canvas.height = h * dpr
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

  let bits: Bit[] = []
  let raf = 0, last = 0, ended = false
  const add = (x: number, y: number, speed: number, angle: number, life: number) => {
    bits.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life,
      size: CELL * pick([1, 1, 2, 2, 3]), color: pick(colors), glyph: Math.random() < 0.22 ? pick(['0', '1']) : '',
    })
  }
  function frame(t: number) {
    raf = 0
    const dt = Math.min(0.05, (t - (last || t)) / 1000)
    last = t
    ctx!.clearRect(0, 0, w, h)
    ctx!.font = '700 14px ui-monospace, Menlo, Consolas, monospace'
    const slow = Math.exp(-DRAG * dt)
    for (const b of bits) {
      b.age += dt
      b.vx *= slow; b.vy = b.vy * slow + GRAVITY * dt
      b.x += b.vx * dt; b.y += b.vy * dt
      const k = b.age / b.life
      if (k > 0.55 && Math.floor(b.age * 24) % 2) continue // 사라지기 전에 깜빡인다
      ctx!.globalAlpha = k < 0.7 ? 1 : Math.max(0, (1 - k) / 0.3)
      ctx!.fillStyle = b.color
      if (b.glyph) ctx!.fillText(b.glyph, snap(b.x), snap(b.y))
      else { const s = k > 0.6 ? Math.max(CELL, b.size - CELL) : b.size; ctx!.fillRect(snap(b.x - s / 2), snap(b.y - s / 2), s, s) }
    }
    bits = bits.filter((b) => b.age < b.life)
    if (bits.length) raf = requestAnimationFrame(frame)
    else { last = 0; if (ended) canvas.remove() }
  }
  const run = () => { if (ctx && !raf) raf = requestAnimationFrame(frame) }

  return {
    /** 한 점에서 사방으로 터진다. 안쪽과 바깥쪽 두 겹 */
    burst(x: number, y: number, power = 1) {
      const n = Math.round(28 * power)
      for (const [ring, speed] of [[0, 560], [1, 330]] as const) {
        for (let i = 0; i < n; i++) add(x, y, speed * power * (0.75 + Math.random() * 0.5), ((i + ring / 2) / n) * Math.PI * 2 + Math.random() * 0.1, 0.6 + Math.random() * 0.5)
      }
      run()
    },
    /** 날아가는 길에 픽셀을 조금씩 흘린다 */
    trail(x: number, y: number) {
      add(x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 18, 40, Math.random() * Math.PI * 2, 0.35 + Math.random() * 0.25)
      run()
    },
    /** 더 터뜨릴 것이 없다. 남은 픽셀이 사라지면 치운다 */
    end() { ended = true; if (!raf) canvas.remove() },
  }
}
