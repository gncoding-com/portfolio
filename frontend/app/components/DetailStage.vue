<script setup lang="ts">
// 상세 화면 무대: README와 사이트 중 하나가 메인, 다른 하나는 작은 카드(우측 상단)로 뜬다.
// 카드를 누르면 둘이 자리를 바꾸고, 카드는 핸들로 옮길 수 있다. GitHub 배지는 우측 상단 고정이고 카드가 침범할 수 없다.
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project; main: 'readme' | 'site' }>()
const emit = defineEmits<{ swap: [] }>()

const hasSite = computed(() => props.project.embed !== 'none')
// 사이트가 없으면 README만 메인으로 보여준다
const mainPane = computed(() => (hasSite.value ? props.main : 'readme'))
const pipPane = computed(() => (!hasSite.value ? null : mainPane.value === 'readme' ? 'site' : 'readme'))

const stage = ref<HTMLElement>()
const badge = ref<HTMLElement>()
const readmeEl = ref<HTMLElement>()
const siteEl = ref<HTMLElement>()

// ---------- 카드 크기와 위치 ----------
const POS_KEY = 'pf:pip-pos'
const GAP = 12
const stageSize = reactive({ w: 0, h: 0 })
const pipW = computed(() => (stageSize.w < 640 ? 168 : stageSize.w < 1024 ? 236 : 288))
const HANDLE_H = 32
const pipH = computed(() => Math.round(pipW.value * 10 / 16) + HANDLE_H)
// 우측 상단 기준 거리. 창 크기가 바뀌어도 오른쪽에 붙어 있게 한다.
const pos = reactive({ right: GAP, top: 0 })
const placed = ref(false)

function badgeBox() {
  if (!badge.value || !stage.value) return null
  const s = stage.value.getBoundingClientRect()
  const b = badge.value.getBoundingClientRect()
  return { left: b.left - s.left - GAP, top: b.top - s.top - GAP, right: b.right - s.left + GAP, bottom: b.bottom - s.top + GAP }
}

/** 무대 안에 두고, GitHub 배지와 겹치면 가장 덜 움직이는 쪽(아래 또는 왼쪽)으로 밀어낸다 */
function constrain(right: number, top: number) {
  const W = stageSize.w, H = stageSize.h, w = pipW.value, h = pipH.value
  let left = Math.min(Math.max(W - right - w, GAP), Math.max(GAP, W - w - GAP))
  top = Math.min(Math.max(top, GAP), Math.max(GAP, H - h - GAP))
  const bb = badgeBox()
  if (bb && left < bb.right && left + w > bb.left && top < bb.bottom && top + h > bb.top) {
    const down = bb.bottom - top
    const leftShift = left + w - bb.left
    if (down <= leftShift || bb.left - w < GAP) top = bb.bottom
    else left = bb.left - w
  }
  return { right: W - left - w, top }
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
  measure()
  let saved: { right: number; top: number } | null = null
  try { saved = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') } catch { /* 무시 */ }
  // 기본값: 데스크톱은 배지 바로 아래(constrain이 밀어냄), 모바일은 글을 가리지 않게 우측 하단
  const start = saved ?? { right: GAP, top: stageSize.w < 640 ? stageSize.h : 0 }
  Object.assign(pos, constrain(start.right, start.top))
  placed.value = true
  ro = new ResizeObserver(measure)
  if (stage.value) ro.observe(stage.value)
})
onBeforeUnmount(() => ro?.disconnect())

const pipStyle = computed(() => ({ width: `${pipW.value}px`, height: `${pipH.value}px`, right: `${pos.right}px`, top: `${pos.top}px` }))
// 사이트 카드 안의 실제 화면은 메인 크기 그대로 두고 줄여서 보여준다 (iframe을 다시 불러오지 않게)
const siteInnerStyle = computed(() => {
  if (pipPane.value !== 'site') return {}
  const s = pipW.value / Math.max(stageSize.w, 1)
  // 카드 비율(16:10)에 맞춰 메인 폭 그대로의 화면 윗부분을 줄여 보여준다
  return { width: `${stageSize.w}px`, height: `${Math.round(stageSize.w * 10 / 16)}px`, transform: `scale(${s})`, transformOrigin: '0 0' }
})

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

// ---------- 자리 바꾸기 (FLIP) ----------
let busy = false
watch(mainPane, async () => {
  if (!import.meta.client || !readmeEl.value || !siteEl.value) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // 바뀌기 전 상태는 watch 시점의 DOM이다
  busy = true
  const state = Flip.getState([readmeEl.value, siteEl.value])
  await nextTick()
  const inner = [readmeEl.value.querySelector('.pf-pane__content'), readmeEl.value.querySelector('.pf-pane__mini')].filter(Boolean)
  gsap.timeline({ onComplete: () => { busy = false } })
    .add(Flip.from(state, { duration: 0.5, ease: 'quint', scale: true, absolute: true, zIndex: 6 }), 0)
    .fromTo(inner, { opacity: 0 }, { opacity: 1, duration: 0.25, clearProps: 'opacity' }, 0.2)
}, { flush: 'pre' })

function swap() {
  if (busy) return
  emit('swap')
}
defineExpose({ readmeEl, siteEl })
</script>

<template>
  <div ref="stage" class="pf-stage" :class="{ 'is-dragging': dragging, 'is-placed': placed }">
    <a v-if="project.links.github" ref="badge" :href="project.links.github" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn--float pf-stage__badge">
      <Icon name="github" />GitHub
    </a>

    <!-- README 창 -->
    <section
      ref="readmeEl" class="pf-pane pf-pane--readme" data-flip-id="readme"
      :class="mainPane === 'readme' ? 'is-main' : 'is-pip'" :style="mainPane === 'readme' ? undefined : pipStyle"
      aria-labelledby="readme-title"
    >
      <template v-if="mainPane === 'readme'">
        <div class="pf-pane__content pf-readme"><ReadmePanel :project="project" /></div>
      </template>
      <template v-else>
        <div
          class="pf-pane__handle" role="button" tabindex="0" aria-label="README 카드 옮기기 (방향키)"
          @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onHandleKey"
        >
          <span class="pf-grip" aria-hidden="true" />README
        </div>
        <button type="button" class="pf-pane__mini" :aria-label="`README 크게 보기: ${project.title}`" @click="swap">
          <strong id="readme-title">{{ project.title }}</strong>
          <span>{{ project.summary }}</span>
          <small><Icon name="doc" />README 크게 보기</small>
        </button>
      </template>
    </section>

    <!-- 사이트 창 -->
    <section
      v-if="hasSite" ref="siteEl" class="pf-pane pf-pane--site" data-flip-id="site"
      :class="mainPane === 'site' ? 'is-main' : 'is-pip'" :style="mainPane === 'site' ? undefined : pipStyle"
    >
      <div
        v-if="mainPane !== 'site'" class="pf-pane__handle" role="button" tabindex="0" aria-label="사이트 카드 옮기기 (방향키)"
        @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onHandleKey"
      >
        <span class="pf-grip" aria-hidden="true" />{{ project.embed === 'iframe' ? '사이트' : project.embed === 'video' ? '영상' : '화면' }}
      </div>
      <div class="pf-pane__site">
        <div class="pf-pane__scaler" :style="siteInnerStyle">
          <ProjectViewport :project="project" :active="mainPane === 'site'" />
        </div>
        <button v-if="mainPane !== 'site'" type="button" class="pf-pane__cover" :aria-label="`${project.title} 사이트 크게 보기`" @click="swap" />
      </div>
      <a
        v-if="mainPane === 'site' && project.links.demo" :href="project.links.demo" target="_blank" rel="noopener noreferrer"
        class="pf-btn pf-btn--float pf-pane__open"
      ><Icon name="external" />새 탭에서 열기</a>
    </section>
  </div>
</template>
