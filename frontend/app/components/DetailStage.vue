<script setup lang="ts">
// 상세 화면 무대: README와 화면 중 하나가 메인 창, 다른 하나는 GitHub 배지와 같은 모양의 배지가 된다.
// 배지(또는 왼쪽 목록의 토글)를 누르면 메인 창이 지니처럼 배지 자리로 빨려 들어가고, 배지였던 쪽이 거꾸로 흘러나와 메인이 된다.
// 배지는 왼쪽 점 핸들로 옮길 수 있고, GitHub 배지 자리는 침범할 수 없다.
import { gsap } from 'gsap'
import type { Project } from '~~/shared/types'

type Pane = 'readme' | 'site'
const props = defineProps<{ project: Project; main: Pane }>()
const emit = defineEmits<{ swap: [] }>()

const hasSite = computed(() => props.project.embed !== 'none')
const mainPane = computed<Pane>(() => (hasSite.value ? props.main : 'readme'))

// 화면에 그리는 상태. 전환 중에는 빨려 들어가는 창(leaving)도 메인 크기로 남아 있다.
const shownMain = ref<Pane>(mainPane.value)
const leaving = ref<Pane | null>(null)
const isMainLike = (p: Pane) => shownMain.value === p || leaving.value === p
const pillOf = computed<Pane | null>(() => (!hasSite.value ? null : shownMain.value === 'readme' ? 'site' : 'readme'))

const stage = ref<HTMLElement>()
const badge = ref<HTMLElement>()
const readmeEl = ref<HTMLElement>()
const siteEl = ref<HTMLElement>()
const paneEl = (p: Pane) => (p === 'readme' ? readmeEl.value : siteEl.value)

// ---------- 배지 자리 ----------
const POS_KEY = 'pf:pill-pos'
const GAP = 12
const PILL_W = 116 // GitHub 배지와 같은 폭
const PILL_H = 36
const stageSize = reactive({ w: 0, h: 0 })
const pos = reactive({ right: GAP, top: GAP }) // 우측 상단 기준
const placed = ref(false)

function badgeBox() {
  if (!badge.value || !stage.value) return null
  const s = stage.value.getBoundingClientRect()
  const b = badge.value.getBoundingClientRect()
  return { left: b.left - s.left - GAP, top: b.top - s.top - GAP, right: b.right - s.left + GAP, bottom: b.bottom - s.top + GAP }
}

/** 무대 안에 두고, GitHub 배지와 겹치면 덜 움직이는 쪽(아래 또는 왼쪽)으로 밀어낸다 */
function constrain(right: number, top: number) {
  const W = stageSize.w, H = stageSize.h
  let left = Math.min(Math.max(W - right - PILL_W, GAP), Math.max(GAP, W - PILL_W - GAP))
  top = Math.min(Math.max(top, GAP), Math.max(GAP, H - PILL_H - GAP))
  const bb = badgeBox()
  if (bb && left < bb.right && left + PILL_W > bb.left && top < bb.bottom && top + PILL_H > bb.top) {
    const down = bb.bottom - top
    const leftShift = left + PILL_W - bb.left
    if (down <= leftShift || bb.left - PILL_W < GAP) top = bb.bottom
    else left = bb.left - PILL_W
  }
  return { right: W - left - PILL_W, top }
}
const slotRect = () => {
  const l = stageSize.w - pos.right - PILL_W
  return { l, t: pos.top, r: l + PILL_W, b: pos.top + PILL_H, w: PILL_W, h: PILL_H }
}

function measure() {
  if (!stage.value) return
  const r = stage.value.getBoundingClientRect()
  stageSize.w = r.width
  stageSize.h = r.height
  Object.assign(pos, constrain(pos.right, pos.top))
}

let ro: ResizeObserver | null = null
onMounted(() => {
  setupMotion()
  measure()
  let saved: { right: number; top: number } | null = null
  try { saved = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') } catch { /* 무시 */ }
  const bb = badgeBox()
  // 기본값: GitHub 배지 바로 왼쪽
  Object.assign(pos, constrain(saved?.right ?? (bb ? stageSize.w - bb.left : GAP), saved?.top ?? GAP))
  placed.value = true
  ro = new ResizeObserver(measure)
  if (stage.value) ro.observe(stage.value)
})
onBeforeUnmount(() => { ro?.disconnect(); tl?.kill() })

const pillStyle = computed(() => ({ right: `${pos.right}px`, top: `${pos.top}px` }))
// 배지 상태에서도 안의 내용은 메인 크기로 둔다 (iframe을 다시 불러오지 않고, 다시 펼칠 때 줄바꿈이 튀지 않게)
const frozenStyle = computed(() => ({ width: `${stageSize.w}px`, height: `${stageSize.h}px` }))

// ---------- 핸들로 옮기기 ----------
let drag: { id: number; x: number; y: number; right: number; top: number } | null = null
const dragging = ref(false)
function onDown(e: PointerEvent) {
  if (e.button !== 0) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, right: pos.right, top: pos.top }
  dragging.value = true
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  Object.assign(pos, constrain(drag.right - (e.clientX - drag.x), drag.top + (e.clientY - drag.y)))
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  drag = null
  dragging.value = false
  localStorage.setItem(POS_KEY, JSON.stringify({ right: pos.right, top: pos.top }))
}
function onHandleKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 48 : 16
  const d: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const m = d[e.key]
  if (!m) return
  e.preventDefault()
  Object.assign(pos, constrain(pos.right + m[0], pos.top + m[1]))
  localStorage.setItem(POS_KEY, JSON.stringify({ right: pos.right, top: pos.top }))
}

// ---------- 지니 전환 ----------
// t=0 이면 메인 창 그대로, t=1 이면 배지 자리(T)에 완전히 들어간 상태.
// 위 모서리가 먼저 배지 쪽으로 모여 깔때기가 되고(목), 몸통이 뒤따라 빨려 들어간다.
type Rect = ReturnType<typeof slotRect>
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number) => x * x * (3 - 2 * x)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

function genie(pane: HTMLElement, inner: HTMLElement | null, t: number, T: Rect) {
  const W = stageSize.w, H = stageSize.h
  const neck = smooth(clamp01(t / 0.55))
  const body = smooth(clamp01((t - 0.28) / 0.72))
  const p = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`
  const TL = p(lerp(0, T.l, neck), lerp(0, T.t, neck))
  const TR = p(lerp(W, T.r, neck), lerp(0, T.t, neck))
  // 옆선의 가운데 점이 늦게 따라와 허리가 잘록한 곡선처럼 보이게 한다
  const RM = p(lerp(W, T.r, Math.max(body, neck * 0.3)), lerp(H * 0.42, T.b, body))
  const LM = p(lerp(0, T.l, Math.max(body, neck * 0.62)), lerp(H * 0.58, T.b, body))
  const BR = p(lerp(W, T.r, body), lerp(H, T.b, body))
  const BL = p(lerp(0, T.l, body), lerp(H, T.b, body))
  pane.style.clipPath = `polygon(${TL}, ${TR}, ${RM}, ${BR}, ${BL}, ${LM})`
  // 마지막에는 창 전체(배경 포함)가 배지 속으로 녹아들어 네모난 모서리가 남지 않게 한다
  pane.style.opacity = String(1 - smooth(clamp01((t - 0.72) / 0.24)))
  if (inner) {
    const sx = lerp(1, T.w / W, body), sy = lerp(1, T.h / H, body)
    inner.style.transformOrigin = '0 0'
    inner.style.transform = `translate(${lerp(0, T.l, body)}px, ${lerp(0, T.t, body)}px) scale(${sx}, ${sy})`
    inner.style.filter = body > 0.02 ? `blur(${(body * 3).toFixed(2)}px)` : ''
  }
}
function clearGenie(pane?: HTMLElement | null) {
  if (!pane) return
  pane.style.clipPath = ''
  pane.style.opacity = ''
  const inner = pane.querySelector<HTMLElement>('.pf-pane__body')
  if (inner) Object.assign(inner.style, { transform: '', transformOrigin: '', filter: '' })
}

let tl: gsap.core.Timeline | null = null
watch(mainPane, (next, prev) => {
  if (!import.meta.client) { shownMain.value = next; return }
  tl?.progress(1)
  const instant = !placed.value || prefersReducedMotion() || consumeInstant()
  if (instant || next === prev) { shownMain.value = next; return }
  leaving.value = prev
  shownMain.value = next
  nextTick(() => runSwap(prev, next))
})

function runSwap(out: Pane, inn: Pane) {
  const outEl = paneEl(out), inEl = paneEl(inn)
  if (!outEl || !inEl) { leaving.value = null; return }
  const T = slotRect()
  const outInner = outEl.querySelector<HTMLElement>('.pf-pane__body')
  const inInner = inEl.querySelector<HTMLElement>('.pf-pane__body')
  const a = { t: 0 }, b = { t: 1 }
  genie(inEl, inInner, 1, T)
  tl = gsap.timeline({
    onComplete: () => {
      clearGenie(outEl); clearGenie(inEl)
      leaving.value = null
      tl = null
    },
  })
  // 새 배지는 창이 거의 다 빨려 들어갈 때 그 자리에서 살짝 커지며 나타난다 (scale 0에서 시작하지 않는다)
  const pill = stage.value?.querySelector('.pf-pill')
  if (pill) {
    gsap.set(pill, { opacity: 0, scale: 0.9 })
    tl.to(pill, { opacity: 1, scale: 1, duration: 0.24, ease: 'out', clearProps: 'transform,opacity' }, 0.46)
  }
  tl.to(a, { t: 1, duration: 0.6, ease: 'inout', onUpdate: () => genie(outEl, outInner, a.t, T) }, 0)
  tl.to(b, { t: 0, duration: 0.6, ease: 'out', onUpdate: () => genie(inEl, inInner, b.t, T) }, 0.12)
}

function swap() {
  if (tl) return
  emit('swap')
}
</script>

<template>
  <div ref="stage" class="pf-stage" :class="{ 'is-dragging': dragging, 'is-placed': placed, 'is-swapping': !!leaving }">
    <a v-if="project.links.github" ref="badge" :href="project.links.github" target="_blank" rel="noopener noreferrer" class="pf-badge pf-badge--github pf-stage__badge">
      <Icon name="github" /><span>GitHub</span>
    </a>

    <!-- README 창 -->
    <section
      ref="readmeEl" class="pf-pane pf-pane--readme"
      :class="[isMainLike('readme') ? 'is-main' : 'is-pip', { 'is-leaving': leaving === 'readme' }]"
      aria-labelledby="readme-title"
    >
      <div class="pf-pane__body pf-readme" :style="isMainLike('readme') ? undefined : frozenStyle" :inert="!isMainLike('readme') || undefined">
        <ReadmePanel :project="project" />
      </div>
    </section>

    <!-- 화면 창: iframe은 배지가 되어도 DOM에 남겨 다시 불러오지 않는다 -->
    <section
      v-if="hasSite" ref="siteEl" class="pf-pane pf-pane--site"
      :class="[isMainLike('site') ? 'is-main' : 'is-pip', { 'is-leaving': leaving === 'site' }]"
    >
      <div class="pf-pane__body pf-pane__site" :style="isMainLike('site') ? undefined : frozenStyle" :inert="!isMainLike('site') || undefined">
        <ProjectViewport :project="project" :active="isMainLike('site')" />
        <a
          v-if="project.links.demo" :href="project.links.demo" target="_blank" rel="noopener noreferrer"
          class="pf-btn pf-btn--float pf-pane__open"
        ><Icon name="external" />새 탭에서 열기</a>
      </div>
    </section>

    <!-- 메인이 아닌 쪽의 배지. GitHub 배지와 같은 모양, 색으로 구분 -->
    <div v-if="pillOf" class="pf-pill pf-badge" :class="`pf-badge--${pillOf}`" :style="pillStyle">
      <span
        class="pf-pill__grip" role="button" tabindex="0" :aria-label="`${pillOf === 'readme' ? 'README' : '화면'} 배지 옮기기 (방향키)`" title="끌어서 옮기기"
        @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onHandleKey"
      ><span class="pf-grip" aria-hidden="true" /></span>
      <button type="button" class="pf-pill__btn" @click="swap">
        <Icon :name="pillOf === 'readme' ? 'doc' : 'play'" /><span>{{ pillOf === 'readme' ? 'README' : '화면' }}</span>
        <span class="sr-only">크게 보기</span>
      </button>
    </div>
  </div>
</template>
