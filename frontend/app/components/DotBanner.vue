<script setup lang="ts">
// 점으로 된 큰 글자 띠. 평소에는 천천히 옆으로 흐르고, 마우스를 올리면 멈추며 커서 주변의 점들이 흩어졌다가 제자리로 돌아온다.
// 대장이 참고로 준 사이트 맨 아래 영역과 같은 느낌으로 직접 구현했다.
// 글자를 보이지 않는 캔버스에 그린 뒤 격자로 훑어, 글자가 있는 칸마다 점 하나를 둔다.
const props = defineProps<{ text: string }>()

const RADIUS = 80 // 커서가 점을 밀어내는 반경(px)
const FORCE = 90 // 밀어내는 힘
const ROLL = 36 // 흐르는 속도(px/초)
const DOT_COLOR = 'rgba(236, 224, 250, 0.82)'

const host = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()

onMounted(() => {
  const el = host.value!, cv = canvas.value!
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')

  let w = 0, h = 0, r = 1, span = 1 // span: 글자 한 벌이 반복되는 전체 폭
  let n = 0
  let homeX = new Float32Array(0), homeY = new Float32Array(0) // 제자리 (흐름 적용 전)
  let offX = new Float32Array(0), offY = new Float32Array(0) // 제자리에서 벗어난 정도
  let velX = new Float32Array(0), velY = new Float32Array(0)
  let pull = new Float32Array(0), pullHit = new Float32Array(0), drag = new Float32Array(0)
  let roll = 0, raf = 0, last = 0
  let hover = false, moving = false, moveTimer = 0, visible = true
  const mouse = { x: -9999, y: -9999 }

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const box = el.getBoundingClientRect()
    w = box.width; h = box.height
    if (!w || !h) return
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)

    // 글자 한 벌을 그려서 점 자리를 뽑는다
    const step = Math.max(3, Math.round(h / 42))
    r = step * 0.34
    const fontSize = Math.round(h * 0.9)
    const font = `800 ${fontSize}px ${getComputedStyle(el).fontFamily}`
    const probe = document.createElement('canvas')
    const pc = probe.getContext('2d', { willReadFrequently: true })!
    pc.font = font
    const label = `${props.text}  `
    const tile = Math.ceil(pc.measureText(label).width / step) * step
    probe.width = tile; probe.height = h
    pc.font = font; pc.textBaseline = 'middle'; pc.fillStyle = '#000'
    pc.fillText(label, 0, h * 0.54)
    const data = pc.getImageData(0, 0, tile, h).data
    const cells: number[] = []
    for (let y = step / 2; y < h; y += step) {
      for (let x = step / 2; x < tile; x += step) {
        if (data[(Math.floor(y) * tile + Math.floor(x)) * 4 + 3]! > 110) cells.push(x, y)
      }
    }
    // 화면 폭을 채우고도 한 벌이 남도록 반복한다
    const copies = Math.ceil(w / tile) + 1
    span = copies * tile
    const per = cells.length / 2
    n = per * copies
    homeX = new Float32Array(n); homeY = new Float32Array(n)
    offX = new Float32Array(n); offY = new Float32Array(n)
    velX = new Float32Array(n); velY = new Float32Array(n)
    pull = new Float32Array(n); pullHit = new Float32Array(n); drag = new Float32Array(n)
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < per; i++) {
        const k = c * per + i
        homeX[k] = cells[i * 2]! + c * tile; homeY[k] = cells[i * 2 + 1]!
        pull[k] = 0.04 + Math.random() * 0.04 // 평소 제자리로 돌아오는 힘
        pullHit[k] = 0.2 + Math.random() * 0.2 // 밀린 뒤 돌아오는 힘
        drag[k] = 0.8 + Math.random() * 0.15 // 마찰
      }
    }
    paint()
  }

  // 흐름을 적용한 제자리 x (왼쪽 밖으로 나가면 오른쪽 끝으로 이어진다)
  const baseX = (k: number) => { let x = (homeX[k]! - roll) % span; if (x < -r * 2) x += span; return x }

  function paint() {
    ctx!.clearRect(0, 0, w, h)
    ctx!.fillStyle = DOT_COLOR
    ctx!.beginPath()
    for (let k = 0; k < n; k++) {
      const x = baseX(k) + offX[k]!, y = homeY[k]! + offY[k]!
      if (x < -r || x > w + r) continue
      ctx!.moveTo(x + r, y)
      ctx!.arc(x, y, r, 0, Math.PI * 2)
    }
    ctx!.fill()
  }

  function frame(t: number) {
    raf = 0
    const dt = Math.min(0.05, (t - last) / 1000)
    last = t
    const box = el.getBoundingClientRect()
    const mx = mouse.x - box.left, my = mouse.y - box.top
    const pushing = hover && moving
    const R2 = RADIUS * RADIUS
    let settled = true
    for (let k = 0; k < n; k++) {
      if (pushing) {
        const px = baseX(k) + offX[k]!, py = homeY[k]! + offY[k]!
        const dx = mx - px, dy = my - py, d2 = dx * dx + dy * dy
        if (d2 < R2) {
          const d = Math.sqrt(d2) || 1
          const f = (-(RADIUS - d) / RADIUS) * FORCE * (0.5 + Math.random())
          pull[k] = pullHit[k]!
          velX[k] = velX[k]! + (dx / d) * f + (Math.random() - 0.5)
          velY[k] = velY[k]! + (dy / d) * f + (Math.random() - 0.5)
        }
      }
      velX[k] = velX[k]! * drag[k]!; velY[k] = velY[k]! * drag[k]!
      offX[k] = offX[k]! + velX[k]! - offX[k]! * pull[k]!
      offY[k] = offY[k]! + velY[k]! - offY[k]! * pull[k]!
      if (settled && (Math.abs(offX[k]!) > 0.3 || Math.abs(offY[k]!) > 0.3)) settled = false
    }
    // 마우스가 올라와 있거나 점이 아직 흩어져 있으면 흐름을 멈춘다
    const rolling = !hover && settled && !reduce.matches
    if (rolling) roll = (roll + ROLL * dt) % span
    paint()
    if (visible && (rolling || !settled || hover)) raf = requestAnimationFrame(frame)
  }
  const wake = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame) } }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || !fine.matches || reduce.matches) return
    mouse.x = e.clientX; mouse.y = e.clientY
    const box = el.getBoundingClientRect()
    hover = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
    if (hover) {
      moving = true
      clearTimeout(moveTimer)
      moveTimer = window.setTimeout(() => { moving = false }, 100)
    }
    wake()
  }
  const onLeave = () => { hover = false; wake() }

  const io = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; if (visible) wake() })
  io.observe(el)
  const ro = new ResizeObserver(() => { build(); wake() })
  ro.observe(el)
  window.addEventListener('pointermove', onMove, { passive: true })
  document.addEventListener('mouseleave', onLeave)
  // 글꼴이 준비된 뒤에 점 자리를 다시 뽑는다
  document.fonts?.ready.then(() => { build(); wake() })
  build(); wake()
  const stopWatch = watch(() => props.text, () => { build(); wake() })

  onBeforeUnmount(() => {
    cancelAnimationFrame(raf); clearTimeout(moveTimer)
    io.disconnect(); ro.disconnect(); stopWatch()
    window.removeEventListener('pointermove', onMove)
    document.removeEventListener('mouseleave', onLeave)
  })
})
</script>

<template>
  <div ref="host" class="pf-dots" aria-hidden="true">
    <canvas ref="canvas" />
  </div>
</template>
