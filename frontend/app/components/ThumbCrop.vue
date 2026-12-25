<script setup lang="ts">
// 썸네일에서 보일 영역 고르기. 16:10 틀 안에서 그림을 끌어 옮기고, 아래 막대로 확대한다.
// crop 은 [x, y, 너비, 높이] 를 원본 그림에 대한 비율(0~1)로 적은 것. 없으면 가운데를 꽉 차게 보여 준다.
// 사람이 움직였을 때만 update:crop 을 낸다 (그대로 두면 서버가 가운데를 자른다).
const props = defineProps<{ src: string; crop?: number[] | null }>()
const emit = defineEmits<{ 'update:crop': [crop: number[]] }>()
const FRAME = 16 / 10, MAX_ZOOM = 4
const frame = ref<HTMLElement>()
const ready = ref(false), dragging = ref(false)
/** 확대하지 않았을 때 보이는 너비와 높이 (비율) */
const base = reactive({ w: 1, h: 1 })
const view = reactive({ x: 0, y: 0, zoom: 1 })
const w = computed(() => base.w / view.zoom), h = computed(() => base.h / view.zoom)
const fit = (n: number, max: number) => Math.min(Math.max(0, max), Math.max(0, n))

function onLoad(e: Event) {
  const img = e.target as HTMLImageElement, ratio = img.naturalWidth / img.naturalHeight
  if (!ratio) return
  base.w = ratio > FRAME ? FRAME / ratio : 1
  base.h = ratio > FRAME ? 1 : ratio / FRAME
  const c = props.crop
  if (c?.length === 4 && c[2]! > 0) {
    view.zoom = Math.min(MAX_ZOOM, Math.max(1, base.w / c[2]!))
    view.x = fit(c[0]!, 1 - w.value); view.y = fit(c[1]!, 1 - h.value)
  } else { view.zoom = 1; view.x = (1 - base.w) / 2; view.y = (1 - base.h) / 2 }
  ready.value = true
}
const report = () => emit('update:crop', [view.x, view.y, w.value, h.value].map((n) => Math.round(n * 1e5) / 1e5))
function moveBy(dx: number, dy: number) {
  view.x = fit(view.x + dx, 1 - w.value); view.y = fit(view.y + dy, 1 - h.value)
  report()
}
/** 보던 곳의 가운데를 그대로 두고 확대한다 */
function zoomTo(z: number) {
  const cx = view.x + w.value / 2, cy = view.y + h.value / 2
  view.zoom = Math.min(MAX_ZOOM, Math.max(1, z))
  view.x = fit(cx - w.value / 2, 1 - w.value); view.y = fit(cy - h.value / 2, 1 - h.value)
  report()
}

let last: { x: number; y: number } | null = null
function onDown(e: PointerEvent) {
  if (!ready.value || (e.pointerType === 'mouse' && e.button !== 0)) return
  last = { x: e.clientX, y: e.clientY }; dragging.value = true
  frame.value?.setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (!last || !frame.value) return
  const r = frame.value.getBoundingClientRect()
  // 그림은 틀보다 1/w 배 크게 그려져 있다. 끈 만큼 그림이 따라오게 한다
  moveBy(-(e.clientX - last.x) / r.width * w.value, -(e.clientY - last.y) / r.height * h.value)
  last = { x: e.clientX, y: e.clientY }
}
function onUp() { last = null; dragging.value = false }
function onKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 0.1 : 0.02
  const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const m = move[e.key]
  if (m) { e.preventDefault(); moveBy(m[0] * step * w.value, m[1] * step * h.value) }
  else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(view.zoom + 0.1) }
  else if (e.key === '-') { e.preventDefault(); zoomTo(view.zoom - 0.1) }
}
const style = computed(() => ({
  width: `${100 / w.value}%`, height: `${100 / h.value}%`,
  left: `${-view.x / w.value * 100}%`, top: `${-view.y / h.value * 100}%`,
}))
</script>

<template>
  <div class="ad-crop">
    <div
      ref="frame" class="ad-crop__frame" :class="{ 'is-drag': dragging }" tabindex="0" role="group"
      aria-label="썸네일에서 보일 영역. 끌거나 화살표 키로 옮기고, + 와 - 로 확대해요"
      @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onKey"
    >
      <img :src="src" alt="썸네일 미리보기" draggable="false" :style="style" :class="{ 'is-ready': ready }" @load="onLoad">
    </div>
    <label class="ad-crop__zoom">
      <span>확대</span>
      <input type="range" min="1" :max="MAX_ZOOM" step="0.01" :value="view.zoom" :disabled="!ready" @input="zoomTo(Number(($event.target as HTMLInputElement).value))">
      <output>{{ Math.round(view.zoom * 100) }}%</output>
    </label>
  </div>
</template>

<style scoped>
.ad-crop { display: grid; gap: 8px; }
.ad-crop__frame { position: relative; aspect-ratio: 16 / 10; overflow: hidden; border-radius: var(--r-md); background: var(--gray-100); cursor: grab; touch-action: none; user-select: none; }
.ad-crop__frame.is-drag { cursor: grabbing; }
.ad-crop__frame:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ad-crop__frame img { position: absolute; max-width: none; opacity: 0; pointer-events: none; }
.ad-crop__frame img.is-ready { opacity: 1; }
.ad-crop__zoom { display: flex; align-items: center; gap: 10px; color: var(--ink-2); font-size: 0.8125rem; }
.ad-crop__zoom input { flex: 1; min-width: 0; height: 20px; margin: 0; padding: 0; border: 0; background: none; accent-color: var(--blue-500); cursor: pointer; }
.ad-crop__zoom output { flex: none; width: 3.2em; text-align: right; font-variant-numeric: tabular-nums; }
</style>
