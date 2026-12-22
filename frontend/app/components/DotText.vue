<script setup lang="ts">
// 점으로 그린 글자. 마우스를 가까이 대면 커서 주변의 점들이 흩어졌다가 제자리로 돌아온다.
// 대장이 참고로 준 사이트 맨 아래 영역의 점 글자와 같은 느낌으로 직접 구현했다 (옆으로 흐르는 효과는 뺐다).
// 진짜 글자는 투명하게 남겨 자리와 접근성을 지키고, 그 위에 캔버스로 점을 그린다.
// 글자를 보이지 않는 캔버스에 그린 뒤 격자로 훑어, 글자가 있는 칸마다 점 하나를 둔다.
const props = defineProps<{ text: string }>()

const RADIUS = 40 // 커서가 점을 밀어내는 반경(px). 처음 값(80)의 절반
const FORCE = 45 // 밀어내는 힘. 반경에 맞춰 절반으로 줄여 흩어지는 범위도 절반이 된다
const PAD = 50 // 점이 글자 밖으로 흩어질 수 있는 여유(px)

const host = ref<HTMLElement>()
const label = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()

onMounted(() => {
  const el = host.value!, cv = canvas.value!
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')

  let w = 0, h = 0, r = 1, n = 0, color = '#191f28', small = false
  let homeX = new Float32Array(0), homeY = new Float32Array(0) // 제자리
  let offX = new Float32Array(0), offY = new Float32Array(0) // 제자리에서 벗어난 정도
  let velX = new Float32Array(0), velY = new Float32Array(0)
  let pull = new Float32Array(0), pullHit = new Float32Array(0), drag = new Float32Array(0)
  let raf = 0, near = false, moving = false, moveTimer = 0
  const mouse = { x: -9999, y: -9999 }

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const box = el.getBoundingClientRect()
    if (!box.width || !box.height) return
    w = box.width + PAD * 2; h = box.height + PAD * 2
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)

    const cs = getComputedStyle(el)
    const fontSize = parseFloat(cs.fontSize)
    color = cs.color // 글자색 그대로 (진짜 글자는 label 에서만 투명하게 한다)
    // 작은 글자(소개 문장)는 점을 아주 작고 촘촘하게 찍어 글자 획이 또렷하게 보이게 한다
    small = fontSize < 24
    const step = small ? 0.7 : Math.max(1.15, fontSize / 24)
    r = small ? step / 2 : step * (step < 2 ? 0.52 : 0.42)
    // 글자를 실제 글자와 같은 자리에 그려서 점 자리를 뽑는다 (2배로 그려 가장자리를 또렷하게)
    const S = 3
    const probe = document.createElement('canvas')
    probe.width = Math.ceil(box.width * S); probe.height = Math.ceil(box.height * S)
    const pc = probe.getContext('2d', { willReadFrequently: true })!
    pc.scale(S, S)
    pc.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`
    if ('letterSpacing' in pc) (pc as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing
    pc.textBaseline = 'alphabetic'; pc.fillStyle = '#000'
    // 낱말마다 실제 화면 위치를 얻어 그 자리에 그린다. 여러 줄로 접힌 문장도 줄바꿈이 그대로 맞는다.
    const m = pc.measureText(props.text)
    const asc = m.fontBoundingBoxAscent ?? fontSize * 0.8, desc = m.fontBoundingBoxDescent ?? fontSize * 0.2
    const node = label.value!.firstChild
    if (node && node.nodeType === Node.TEXT_NODE) {
      const range = document.createRange()
      const re = /\S+/g
      let hit: RegExpExecArray | null
      while ((hit = re.exec(props.text))) {
        range.setStart(node, hit.index); range.setEnd(node, hit.index + hit[0].length)
        const wr = range.getBoundingClientRect()
        pc.fillText(hit[0], wr.left - box.left, wr.top - box.top + (wr.height - (asc + desc)) / 2 + asc)
      }
    }
    const data = pc.getImageData(0, 0, probe.width, probe.height).data
    const cells: number[] = []
    for (let y = step / 2; y < box.height; y += step) {
      for (let x = step / 2; x < box.width; x += step) {
        const a = data[(Math.floor(y * S) * probe.width + Math.floor(x * S)) * 4 + 3]!
        if (a > (small ? 96 : step < 2 ? 70 : 110)) cells.push(x + PAD, y + PAD)
      }
    }
    n = cells.length / 2
    homeX = new Float32Array(n); homeY = new Float32Array(n)
    offX = new Float32Array(n); offY = new Float32Array(n)
    velX = new Float32Array(n); velY = new Float32Array(n)
    pull = new Float32Array(n); pullHit = new Float32Array(n); drag = new Float32Array(n)
    for (let k = 0; k < n; k++) {
      homeX[k] = cells[k * 2]!; homeY[k] = cells[k * 2 + 1]!
      pull[k] = 0.04 + Math.random() * 0.04 // 평소 제자리로 돌아오는 힘
      pullHit[k] = 0.2 + Math.random() * 0.2 // 밀린 뒤 돌아오는 힘
      drag[k] = 0.8 + Math.random() * 0.15 // 마찰
    }
    paint()
    el.classList.add('is-ready')
  }

  function paint() {
    ctx!.clearRect(0, 0, w, h)
    ctx!.fillStyle = color
    if (small) {
      // 아주 작은 점은 네모로 찍는다 (원보다 가장자리가 덜 번지고 그리는 것도 빠르다)
      const d = r * 2
      for (let k = 0; k < n; k++) ctx!.fillRect(homeX[k]! + offX[k]! - r, homeY[k]! + offY[k]! - r, d, d)
      return
    }
    ctx!.beginPath()
    for (let k = 0; k < n; k++) {
      const x = homeX[k]! + offX[k]!, y = homeY[k]! + offY[k]!
      ctx!.moveTo(x + r, y)
      ctx!.arc(x, y, r, 0, Math.PI * 2)
    }
    ctx!.fill()
  }

  function frame() {
    raf = 0
    const box = el.getBoundingClientRect()
    const mx = mouse.x - box.left + PAD, my = mouse.y - box.top + PAD
    const pushing = near && moving
    const R2 = RADIUS * RADIUS
    let settled = true
    for (let k = 0; k < n; k++) {
      if (pushing) {
        const dx = mx - (homeX[k]! + offX[k]!), dy = my - (homeY[k]! + offY[k]!), d2 = dx * dx + dy * dy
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
    paint()
    // 점이 모두 제자리로 돌아오면 그리기를 쉰다
    if (pushing || !settled) raf = requestAnimationFrame(frame)
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame) }

  function onMove(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || !fine.matches || reduce.matches) return
    mouse.x = e.clientX; mouse.y = e.clientY
    const box = el.getBoundingClientRect()
    near = e.clientX >= box.left - RADIUS && e.clientX <= box.right + RADIUS && e.clientY >= box.top - RADIUS && e.clientY <= box.bottom + RADIUS
    if (!near) return
    moving = true
    clearTimeout(moveTimer)
    moveTimer = window.setTimeout(() => { moving = false }, 100)
    wake()
  }

  const ro = new ResizeObserver(() => build())
  ro.observe(el)
  window.addEventListener('pointermove', onMove, { passive: true })
  document.fonts?.ready.then(() => build()) // 글꼴이 준비된 뒤에 점 자리를 다시 뽑는다
  build()
  const stopWatch = watch(() => props.text, () => nextTick(build))

  onBeforeUnmount(() => {
    cancelAnimationFrame(raf); clearTimeout(moveTimer)
    ro.disconnect(); stopWatch()
    window.removeEventListener('pointermove', onMove)
  })
})
</script>

<template>
  <span ref="host" class="pf-dottext">
    <span ref="label" class="pf-dottext__label">{{ text }}</span>
    <canvas ref="canvas" class="pf-dottext__canvas" aria-hidden="true" />
  </span>
</template>
