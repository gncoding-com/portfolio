<script setup lang="ts">
// 썸네일에서 보일 영역 고르기. 그림 전체를 보여 주고, 그 위의 16:10 네모를 옮기거나 모서리로 크기를 바꾼다.
// crop 은 [x, y, 너비, 높이] 를 원본 그림에 대한 비율(0~1)로 적은 것. 없으면 가운데에 가장 큰 네모를 둔다.
// 사람이 움직였을 때만 update:crop 을 낸다 (그대로 두면 서버가 가운데를 자른다).
const props = defineProps<{ src: string; crop?: number[] | null }>()
const emit = defineEmits<{ 'update:crop': [crop: number[]] }>()
type Corner = 'nw' | 'ne' | 'sw' | 'se'
const FRAME = 16 / 10, MIN = 0.15, CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se']
const pic = ref<HTMLElement>()
const ready = ref(false), grabbing = ref(false)
/** 그림의 가로세로 비 */
const ratio = ref(FRAME)
/** 네모가 가장 클 때의 너비 (비율) */
const maxW = computed(() => Math.min(1, FRAME / ratio.value))
/** 너비가 w 일 때 16:10 이 되는 높이 (비율) */
const hOf = (w: number) => w * ratio.value / FRAME
const box = reactive({ x: 0, y: 0, w: 1 })
const h = computed(() => hOf(box.w))
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, n))

function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  if (!img.naturalWidth || !img.naturalHeight) return
  ratio.value = img.naturalWidth / img.naturalHeight
  const c = props.crop
  if (c?.length === 4 && c[2]! > 0) {
    box.w = clamp(c[2]!, maxW.value * MIN, maxW.value)
    box.x = clamp(c[0]!, 0, 1 - box.w); box.y = clamp(c[1]!, 0, 1 - h.value)
  } else { box.w = maxW.value; box.x = (1 - box.w) / 2; box.y = (1 - h.value) / 2 }
  ready.value = true
}
const report = () => emit('update:crop', [box.x, box.y, box.w, h.value].map((n) => Math.round(n * 1e5) / 1e5))
function moveTo(x: number, y: number) { box.x = clamp(x, 0, 1 - box.w); box.y = clamp(y, 0, 1 - h.value); report() }
/** 맞은편 모서리(ax, ay)를 그대로 두고 너비를 w 로 바꾼다 */
function sizeFrom(c: Corner, ax: number, ay: number, w: number) {
  const roomX = c.includes('e') ? 1 - ax : ax, roomY = c.includes('s') ? 1 - ay : ay
  box.w = clamp(w, maxW.value * MIN, Math.min(maxW.value, roomX, roomY * FRAME / ratio.value))
  box.x = c.includes('e') ? ax : ax - box.w; box.y = c.includes('s') ? ay : ay - h.value
  report()
}
/** 가운데를 그대로 두고 크기를 바꾼다 (키보드) */
function sizeBy(d: number) {
  const cx = box.x + box.w / 2, cy = box.y + h.value / 2
  box.w = clamp(box.w + d * maxW.value, maxW.value * MIN, maxW.value)
  moveTo(cx - box.w / 2, cy - h.value / 2)
}

let from: { px: number; py: number; x: number; y: number; w: number; h: number; corner: Corner | null } | null = null
function onDown(e: PointerEvent, corner: Corner | null) {
  if (!ready.value || (e.pointerType === 'mouse' && e.button !== 0)) return
  e.stopPropagation(); e.preventDefault()
  from = { px: e.clientX, py: e.clientY, x: box.x, y: box.y, w: box.w, h: h.value, corner }
  grabbing.value = true
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); (e.currentTarget as HTMLElement).focus?.()
}
function onMove(e: PointerEvent) {
  if (!from || !pic.value) return
  const r = pic.value.getBoundingClientRect()
  const dx = (e.clientX - from.px) / r.width, dy = (e.clientY - from.py) / r.height
  const c = from.corner
  if (!c) { moveTo(from.x + dx, from.y + dy); return }
  // 가로와 세로 가운데 더 많이 끈 쪽을 따른다
  const byX = from.w + (c.includes('e') ? dx : -dx), byY = (from.h + (c.includes('s') ? dy : -dy)) * FRAME / ratio.value
  const w = Math.abs(byX - from.w) >= Math.abs(byY - from.w) ? byX : byY
  sizeFrom(c, c.includes('e') ? from.x : from.x + from.w, c.includes('s') ? from.y : from.y + from.h, w)
}
function onUp() { from = null; grabbing.value = false }
function onKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 0.1 : 0.02
  const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const m = move[e.key]
  if (m) { e.preventDefault(); moveTo(box.x + m[0] * step, box.y + m[1] * step) }
  else if (e.key === '+' || e.key === '=') { e.preventDefault(); sizeBy(step) }
  else if (e.key === '-') { e.preventDefault(); sizeBy(-step) }
}
const pct = (n: number) => `${Math.round(n * 1e5) / 1e3}%`
const style = computed(() => ({ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(h.value) }))
</script>

<template>
  <div class="ad-crop">
    <div ref="pic" class="ad-crop__pic" :class="{ 'is-ready': ready }">
      <img :src="src" alt="올린 그림 전체" draggable="false" @load="onLoad">
      <div
        v-if="ready" class="ad-crop__box" :class="{ 'is-drag': grabbing }" :style="style" tabindex="0" role="group"
        aria-label="썸네일에 보일 영역. 끌거나 화살표 키로 옮기고, 모서리를 끌거나 + 와 - 로 크기를 바꿔요"
        @pointerdown="onDown($event, null)" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onKey"
      >
        <i v-for="c in CORNERS" :key="c" class="ad-crop__handle" :class="`is-${c}`" @pointerdown="onDown($event, c)" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ad-crop { display: grid; place-items: center; padding: 12px; border-radius: var(--r-md); background: var(--gray-100); }
.ad-crop__pic { position: relative; overflow: hidden; max-width: 100%; line-height: 0; user-select: none; -webkit-user-select: none; opacity: 0; }
.ad-crop__pic.is-ready { opacity: 1; }
.ad-crop__pic img { display: block; max-width: 100%; max-height: 420px; pointer-events: none; }
/* 네모 밖은 어둡게 덮는다 */
.ad-crop__box { position: absolute; box-sizing: border-box; border: 2px solid var(--surface); box-shadow: 0 0 0 9999px rgb(15 23 42 / 0.55); cursor: move; touch-action: none; }
.ad-crop__box.is-drag { cursor: grabbing; }
.ad-crop__box:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
/* 모서리 손잡이는 네모 안쪽에 둔다 (그림 끝에 닿아도 잘리지 않게). 누르는 자리는 28px */
.ad-crop__handle { position: absolute; width: 28px; height: 28px; touch-action: none; }
.ad-crop__handle::after { content: ''; position: absolute; width: 12px; height: 12px; border: 2px solid var(--blue-500); border-radius: 3px; background: var(--surface); }
.ad-crop__handle.is-nw { left: 0; top: 0; cursor: nwse-resize; }
.ad-crop__handle.is-nw::after { left: 2px; top: 2px; }
.ad-crop__handle.is-se { right: 0; bottom: 0; cursor: nwse-resize; }
.ad-crop__handle.is-se::after { right: 2px; bottom: 2px; }
.ad-crop__handle.is-ne { right: 0; top: 0; cursor: nesw-resize; }
.ad-crop__handle.is-ne::after { right: 2px; top: 2px; }
.ad-crop__handle.is-sw { left: 0; bottom: 0; cursor: nesw-resize; }
.ad-crop__handle.is-sw::after { left: 2px; bottom: 2px; }
</style>
