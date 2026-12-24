<script lang="ts">
export interface PanelBox { left: number; top: number; width: number; height: number }
</script>

<script setup lang="ts">
// 화면 위에 떠 있는 댓글 창. 본문을 밀어내지 않고, 본문을 스크롤해도 그대로 있고 안에서 따로 스크롤한다. 상세 화면과 관리 화면의 목록에서 같이 쓴다.
// 처음에는 오른쪽 위에 화면 높이의 절반으로 뜬다. 머리의 손잡이로만 옮기고, 오른쪽 아래 모서리로 크기를 바꾼다. 정한 자리와 크기는 화면(place)마다 기억한다.
const props = defineProps<{ id: number; title: string; likes: boolean; place: 'detail' | 'admin' }>()
const emit = defineEmits<{ close: []; count: [n: number]; /** 창의 자리나 크기가 바뀔 때마다 */ box: [b: PanelBox] }>()
const t = useT()
const { lang } = useLang()
const uid = useId()
const count = ref<number | null>(null)
watch(() => props.id, () => { count.value = null })
function onCount(n: number) { count.value = n; emit('count', n) }

// ---------- 자리와 크기 ----------
const KEY = `pf:comments-box:${props.place}`
const EDGE = 8, MIN_W = 300, MIN_H = 280
const root = ref<HTMLElement>()
/** null 이면 CSS 의 기본 자리. 창을 줄여도 오른쪽에 붙어 있게 오른쪽에서 잰다 */
const box = ref<{ right: number; top: number; width: number; height: number } | null>(null)
const style = computed(() => box.value ? { right: `${box.value.right}px`, top: `${box.value.top}px`, width: `${box.value.width}px`, height: `${box.value.height}px` } : undefined)
// 열리는 움직임(transform)에 흔들리지 않게 offset 으로 잰다
const now = (): PanelBox => { const e = root.value!; return { left: e.offsetLeft, top: e.offsetTop, width: e.offsetWidth, height: e.offsetHeight } }
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))
/** 창이 화면 안에 다 들어오게 맞춘다 */
function put(b: PanelBox) {
  const W = document.documentElement.clientWidth, H = window.innerHeight
  const width = clamp(b.width, Math.min(MIN_W, W - EDGE * 2), W - EDGE * 2), height = clamp(b.height, Math.min(MIN_H, H - EDGE * 2), H - EDGE * 2)
  const left = clamp(b.left, EDGE, W - EDGE - width)
  box.value = { right: W - left - width, top: clamp(b.top, EDGE, H - EDGE - height), width, height }
}
const report = () => { if (root.value) emit('box', now()) }
watch(box, report, { flush: 'post' })
const store = () => { if (box.value) localStorage.setItem(KEY, JSON.stringify(box.value)) }

const grabbing = ref<'move' | 'size' | null>(null)
let grab: { pointer: number; x: number; y: number; from: PanelBox } | null = null
function shift(kind: 'move' | 'size', from: PanelBox, dx: number, dy: number) {
  if (kind === 'move') { put({ ...from, left: from.left + dx, top: from.top + dy }); return }
  // 왼쪽 위는 그대로 두고 화면 끝까지만 커진다
  const maxW = document.documentElement.clientWidth - EDGE - from.left, maxH = window.innerHeight - EDGE - from.top
  put({ ...from, width: clamp(from.width + dx, Math.min(MIN_W, maxW), maxW), height: clamp(from.height + dy, Math.min(MIN_H, maxH), maxH) })
}
function onDown(e: PointerEvent, kind: 'move' | 'size') {
  if (e.button !== 0) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  grab = { pointer: e.pointerId, x: e.clientX, y: e.clientY, from: now() }
  grabbing.value = kind
}
function onMove(e: PointerEvent) {
  if (grab?.pointer === e.pointerId && grabbing.value) shift(grabbing.value, grab.from, e.clientX - grab.x, e.clientY - grab.y)
}
function onUp(e: PointerEvent) {
  if (grab?.pointer !== e.pointerId) return
  grab = null
  grabbing.value = null
  store()
}
function onArrow(e: KeyboardEvent, kind: 'move' | 'size') {
  const step = e.shiftKey ? 48 : 16
  const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key]
  if (!d) return
  e.preventDefault()
  shift(kind, now(), d[0], d[1])
  store()
}
const onResize = () => {
  const b = box.value
  if (b) put({ left: document.documentElement.clientWidth - b.right - b.width, top: b.top, width: b.width, height: b.height })
  report()
}

let opener: HTMLElement | null = null
let ro: ResizeObserver | null = null
function close() { emit('close'); opener?.focus({ preventScroll: true }) }
// Esc 는 이 창부터 닫는다. 글을 쓰는 중이거나 미리보기가 위에 떠 있으면 두지 않는다
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('[aria-modal="true"]')) return
  e.preventDefault(); e.stopImmediatePropagation()
  close()
}
onMounted(() => {
  opener = document.activeElement as HTMLElement | null
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (b && [b.right, b.top, b.width, b.height].every(Number.isFinite)) put({ left: document.documentElement.clientWidth - b.right - b.width, top: b.top, width: b.width, height: b.height })
  } catch { /* 무시 */ }
  ro = new ResizeObserver(report)
  ro.observe(root.value!)
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => { ro?.disconnect(); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey, true) })
</script>

<template>
  <aside ref="root" class="pf-cmspanel" :class="{ 'is-grabbed': grabbing }" :style="style" :aria-labelledby="`${uid}-title`">
    <header class="pf-cmspanel__head">
      <button type="button" class="pf-cmspanel__grip" :aria-label="t('movePanel')" :title="t('movePanel')" @pointerdown="onDown($event, 'move')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onArrow($event, 'move')"><Icon name="grip" /></button>
      <h2 :id="`${uid}-title`">{{ t('comments') }} <span>{{ count?.toLocaleString(lang) }}</span></h2>
      <p>{{ title }}</p>
      <button type="button" class="pf-rowclose" :aria-label="`${t('comments')}: ${t('close')}`" :title="t('close')" @click="close"><Icon name="close" /></button>
    </header>
    <PostComments :id="id" :key="id" :likes="likes" @count="onCount" />
    <button type="button" class="pf-cmspanel__size" :aria-label="t('resizePanel')" :title="t('resizePanel')" @pointerdown="onDown($event, 'size')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onArrow($event, 'size')" />
  </aside>
</template>

<style>
.pf-cmspanel { position: fixed; z-index: 20; top: calc(var(--bar-h) + 16px); right: 16px; display: flex; flex-direction: column; width: min(var(--cms-w), calc(100vw - 32px)); height: max(50dvh, min(360px, 100dvh - 32px)); border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-2); overflow: hidden; }
.pf-cmspanel.is-grabbed { user-select: none; -webkit-user-select: none; }
.pf-cmspanel__head { position: relative; user-select: none; -webkit-user-select: none; flex: none; display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 44px 0 8px; border-bottom: 1px solid var(--line); }
.pf-cmspanel__head h2 { flex: none; margin: 0; font-size: 1rem; font-weight: 700; letter-spacing: -0.01em; }
.pf-cmspanel__head h2 span { color: var(--ink-3); font-weight: 500; font-variant-numeric: tabular-nums; }
.pf-cmspanel__head p { min-width: 0; margin: 0; font-size: 0.8125rem; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pf-cmspanel__head .pf-rowclose { top: 10px; }
.pf-cmspanel__grip { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--ink-3); cursor: grab; touch-action: none; transition: color 0.2s var(--quint), background-color 0.2s var(--quint); }
.pf-cmspanel__grip:hover { background: var(--fill); color: var(--ink); }
.pf-cmspanel__grip:active { cursor: grabbing; }
.pf-cmspanel__grip .icon { width: 18px; height: 18px; }
/* 오른쪽 아래 모서리: 빗금 두 줄 */
.pf-cmspanel__size { position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 0 0 var(--r-lg) 0; background: none; color: var(--gray-400); cursor: nwse-resize; touch-action: none; transition: color 0.2s var(--quint); }
.pf-cmspanel__size::after { content: ''; position: absolute; right: 5px; bottom: 5px; width: 10px; height: 10px; background: linear-gradient(135deg, transparent 50%, currentColor 50% 60%, transparent 60% 78%, currentColor 78% 88%, transparent 88%); }
.pf-cmspanel__size:hover { color: var(--blue-500); }
.pf-cmspanel :is(.pf-cmspanel__grip, .pf-cmspanel__size):focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
@media (prefers-reduced-motion: no-preference) {
  .pf-cmspanel-enter-active, .pf-cmspanel-leave-active { transition: opacity 0.2s var(--quint), transform 0.28s var(--quint); }
  .pf-cmspanel-enter-from, .pf-cmspanel-leave-to { opacity: 0; transform: translateX(24px); }
}
</style>
