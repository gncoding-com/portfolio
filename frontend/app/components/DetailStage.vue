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
const siteLabel = computed(() => (props.project.embed === 'iframe' ? '사이트' : props.project.embed === 'video' ? '영상' : '화면'))
const pipPane = computed(() => (!hasSite.value ? null : mainPane.value === 'readme' ? 'site' : 'readme'))

const stage = ref<HTMLElement>()
const badge = ref<HTMLElement>()
const readmeEl = ref<HTMLElement>()
const siteEl = ref<HTMLElement>()

// ---------- 카드 크기와 위치 ----------
const POS_KEY = 'pf:pill-pos'
const GAP = 12
const stageSize = reactive({ w: 0, h: 0 })
// 작은 카드 = GitHub 배지와 같은 높이의 알약. 폭은 글자에 맞춰 잰다.
const PIP_H = 36
const pipW = ref(120)
const pipH = computed(() => PIP_H)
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

function measurePill() {
  const el = stage.value?.querySelector<HTMLElement>('.pf-pane.is-pip .pf-pill')
  if (el) pipW.value = Math.ceil(el.getBoundingClientRect().width)
}

function measure() {
  measurePill()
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
  measurePill()
  // 기본값: GitHub 배지 바로 왼쪽
  const bb = badgeBox()
  const start = saved ?? { right: bb ? stageSize.w - bb.left : GAP, top: GAP }
  Object.assign(pos, constrain(start.right, start.top))
  placed.value = true
  ro = new ResizeObserver(measure)
  if (stage.value) ro.observe(stage.value)
})
onBeforeUnmount(() => ro?.disconnect())

// 알약 상태에서도 안의 내용은 메인 크기를 유지한다 (줄어드는 동안 글이 다시 줄바꿈되지 않게)
const frozenStyle = computed(() => ({ width: `${stageSize.w}px`, height: `${stageSize.h}px` }))
const pipStyle = computed(() => ({ width: `${pipW.value}px`, height: `${pipH.value}px`, right: `${pos.right}px`, top: `${pos.top}px` }))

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
  measurePill()
  Object.assign(pos, constrain(pos.right, pos.top))
  await nextTick()
  const pill = stage.value!.querySelector('.pf-pane.is-pip .pf-pill')
  // 창 배경은 끊김 없이 크기만 바뀌고, 안의 내용만 짧게 겹쳐 바뀐다
  gsap.timeline({ defaults: { ease: 'quint' }, onComplete: () => { busy = false } })
    .add(Flip.from(state, { duration: 0.5, ease: 'quint', absolute: true, zIndex: 6, props: 'borderRadius,boxShadow' }), 0)
    .fromTo(pill, { opacity: 0 }, { opacity: 1, duration: 0.2, clearProps: 'opacity' }, 0.25)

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

    <!-- README 창: 메인이거나, 배지 크기의 알약 -->
    <section
      ref="readmeEl" class="pf-pane pf-pane--readme" data-flip-id="readme"
      :class="mainPane === 'readme' ? 'is-main' : 'is-pip'" :style="mainPane === 'readme' ? undefined : pipStyle"
      aria-labelledby="readme-title"
    >
      <!-- README 내용도 알약이 되는 동안 사라지지 않고 흐려지도록 늘 DOM에 둔다 -->
      <div class="pf-pane__content pf-readme" :style="mainPane === 'readme' ? undefined : frozenStyle" :inert="mainPane !== 'readme' || undefined">
        <ReadmePanel :project="project" />
      </div>
      <div v-if="mainPane !== 'readme'" class="pf-pill">
        <span
          class="pf-pill__grip" role="button" tabindex="0" aria-label="README 버튼 옮기기 (방향키)" title="끌어서 옮기기"
          @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onHandleKey"
        ><span class="pf-grip" aria-hidden="true" /></span>
        <button type="button" class="pf-pill__btn" @click="swap">
          <Icon name="doc" />README
          <span class="sr-only">{{ project.title }} 크게 보기</span>
        </button>
      </div>
    </section>

    <!-- 사이트 창: iframe은 한 번 불러온 뒤 알약이 되어도 DOM에 남겨 다시 불러오지 않는다 -->
    <section
      v-if="hasSite" ref="siteEl" class="pf-pane pf-pane--site" data-flip-id="site"
      :class="mainPane === 'site' ? 'is-main' : 'is-pip'" :style="mainPane === 'site' ? undefined : pipStyle"
    >
      <div class="pf-pane__site" :style="mainPane === 'site' ? undefined : frozenStyle" :aria-hidden="mainPane !== 'site'" :inert="mainPane !== 'site' || undefined">
        <ProjectViewport :project="project" :active="mainPane === 'site'" />
        <a
          v-if="project.links.demo" :href="project.links.demo" target="_blank" rel="noopener noreferrer"
          class="pf-btn pf-btn--float pf-pane__open"
        ><Icon name="external" />새 탭에서 열기</a>
      </div>
      <div v-if="mainPane !== 'site'" class="pf-pill">
        <span
          class="pf-pill__grip" role="button" tabindex="0" :aria-label="`${siteLabel} 버튼 옮기기 (방향키)`" title="끌어서 옮기기"
          @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onHandleKey"
        ><span class="pf-grip" aria-hidden="true" /></span>
        <button type="button" class="pf-pill__btn" @click="swap">
          <Icon :name="project.embed === 'video' ? 'play' : 'external'" />{{ siteLabel }}
          <span class="sr-only">크게 보기</span>
        </button>
      </div>
    </section>
  </div>
</template>
