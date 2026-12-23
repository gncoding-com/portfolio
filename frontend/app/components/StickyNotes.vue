<script setup lang="ts">
// 관리 화면의 포스트잇 메모. 본문 좌우의 빈 공간에 떠 있고, 끌어서 옮기거나 오른쪽 아래 모서리로 크기를 바꾼다. 누르면 모달로 열린다.
// 화면을 내려도 자리에 붙어 있다. 좌우 공간이 좁은 화면에서는 본문을 가리지 않게 제목 아래에 나란히 놓는다.
import type { Note, NoteLayout } from '~~/shared/types'

const props = defineProps<{ projects: { id: number; title: string }[]; handleAuth: (e: unknown) => boolean }>()

const notes = ref<Note[]>([]) // 뒤에 있는 것일수록 위에 겹친다
const error = ref('')
const opened = ref<Note | 'new' | null>(null)
const projectTitle = (id: number | null) => props.projects.find((p) => p.id === id)?.title ?? ''
function fail(e: unknown) { if (!props.handleAuth(e)) error.value = errorList(e)[0] ?? '메모를 저장하지 못했어요' }
async function load() {
  try { notes.value = (await adminFetch<{ notes: Note[] }>('/api/admin/notes')).notes } catch (e) { fail(e) }
}

// ---------- 자리 ----------
const MAIN = 1040 // 본문 너비 (.ad-main)
const EDGE = 12 // 창 끝, 본문, 다른 메모와의 간격
const TOP = 76 // 새 메모를 붙이기 시작하는 높이 (머리말 아래)
const MIN = { w: 120, h: 96 }, MAX = { w: 600, h: 600 }
const win = reactive({ w: 0, h: 0 })
const side = computed(() => (win.w - MAIN) / 2) // 본문 한쪽의 빈 공간
const floating = computed(() => side.value >= MIN.w + EDGE * 2)
const measure = () => { win.w = document.documentElement.clientWidth; win.h = window.innerHeight }
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max))

/**
 * 저장된 자리를 지금 창 안의 자리로. 창이 작아서 밀린 것은 저장하지 않으므로 창을 키우면 원래 자리로 돌아간다.
 * 본문 옆 빈 공간에 붙인 메모는 창이 좁아져도 본문을 가리지 않게 폭을 빈 공간에 맞춘다
 */
function place(n: NoteLayout) {
  const beside = n.x >= MAIN / 2 || n.x + n.w <= -MAIN / 2
  const w = clamp(n.w, MIN.w, Math.min(MAX.w, beside ? Math.floor(side.value) - EDGE * 2 : win.w - EDGE * 2)), h = clamp(n.h, MIN.h, Math.min(MAX.h, win.h - EDGE * 2))
  // 왼쪽 메모는 본문 쪽(오른쪽) 모서리를 기준으로 좁힌다
  const x = beside && n.x < 0 ? n.x + n.w - w : n.x
  return { left: clamp(Math.round(win.w / 2) + x, EDGE, win.w - w - EDGE), top: clamp(n.y, EDGE, win.h - h - EDGE), w, h }
}
const styleOf = (n: Note) => {
  if (!floating.value) return undefined
  const p = place(n)
  return { left: `${p.left}px`, top: `${p.top}px`, width: `${p.w}px`, height: `${p.h}px` }
}
/** 새 메모의 자리: 오른쪽, 왼쪽 순서로 위에서부터 다른 메모와 겹치지 않는 첫 칸. 꽉 찼으면 조금씩 어긋나게 겹친다 */
function freeSpot(): NoteLayout {
  const w = floating.value ? clamp(Math.floor(side.value) - EDGE * 2, MIN.w, 200) : 200, h = 160
  const half = Math.round(win.w / 2)
  const taken = notes.value.map(place)
  const lefts = [Math.ceil(win.w / 2 + MAIN / 2) + EDGE, Math.floor(win.w / 2 - MAIN / 2) - EDGE - w]
  for (const left of lefts) {
    for (let top = TOP; top + h + EDGE <= win.h; top += 20) {
      if (!taken.some((t) => left < t.left + t.w + EDGE && left + w + EDGE > t.left && top < t.top + t.h + EDGE && top + h + EDGE > t.top)) return { x: left - half, y: top, w, h }
    }
  }
  return { x: lefts[0]! - half, y: TOP + (notes.value.length % 8) * 28, w, h }
}

// ---------- 끌어서 옮기기, 크기 바꾸기 ----------
const DRAG_START = 5 // 이만큼(px) 움직여야 끌기로 본다. 그보다 적으면 누른 것
let act: { id: number; mode: 'move' | 'size'; pointer: number; x: number; y: number; from: ReturnType<typeof place>; moved: boolean } | null = null
let skipClick = false
const acting = ref(0)
const find = (id: number) => notes.value.find((n) => n.id === id)
function toFront(id: number) {
  const i = notes.value.findIndex((n) => n.id === id)
  if (i >= 0 && i < notes.value.length - 1) notes.value.push(...notes.value.splice(i, 1))
}
function onDown(e: PointerEvent, n: Note, mode: 'move' | 'size') {
  skipClick = false
  if (e.button !== 0 || !floating.value) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  act = { id: n.id, mode, pointer: e.pointerId, x: e.clientX, y: e.clientY, from: place(n), moved: false }
}
function apply(n: Note, p: ReturnType<typeof place>) {
  Object.assign(n, { x: p.left - Math.round(win.w / 2), y: p.top, w: p.w, h: p.h })
}
function onMove(e: PointerEvent) {
  if (!act || e.pointerId !== act.pointer) return
  const dx = e.clientX - act.x, dy = e.clientY - act.y, n = find(act.id)
  if (!n || (!act.moved && Math.hypot(dx, dy) < DRAG_START)) return
  act.moved = true
  acting.value = act.id
  const f = act.from
  apply(n, act.mode === 'move'
    ? { ...f, left: clamp(Math.round(f.left + dx), EDGE, win.w - f.w - EDGE), top: clamp(Math.round(f.top + dy), EDGE, win.h - f.h - EDGE) }
    : { ...f, w: clamp(Math.round(f.w + dx), MIN.w, Math.min(MAX.w, win.w - f.left - EDGE)), h: clamp(Math.round(f.h + dy), MIN.h, Math.min(MAX.h, win.h - f.top - EDGE)) })
}
function onUp(e: PointerEvent) {
  if (!act || e.pointerId !== act.pointer) return
  const { id, moved } = act
  act = null; acting.value = 0
  if (!moved) return
  skipClick = true // 끌고 난 직후의 클릭으로 모달이 열리지 않게
  saveLayout(id)
}
async function saveLayout(id: number) {
  const n = find(id)
  if (!n) return
  error.value = ''
  toFront(id)
  try {
    await adminFetch(`/api/admin/notes/${id}/layout`, { method: 'PUT', body: { x: n.x, y: n.y, w: n.w, h: n.h } })
  } catch (e) { fail(e); load() }
}
// 키보드: 메모에 초점을 두고 화살표로 옮기고, Shift + 화살표로 크기를 바꾼다. 누르고 있는 동안에는 저장을 미룬다
const STEP = 16
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
let keyTimer: ReturnType<typeof setTimeout> | undefined
function onKey(e: KeyboardEvent, n: Note) {
  const d = ARROWS[e.key]
  if (!d || !floating.value) return
  e.preventDefault()
  const p = place(n)
  const next = e.shiftKey ? { ...n, w: p.w + d[0], h: p.h + d[1] } : { ...n, x: n.x + d[0], y: p.top + d[1] }
  apply(n, place(next))
  clearTimeout(keyTimer)
  keyTimer = setTimeout(() => saveLayout(n.id), 500)
}
function onClick(n: Note) {
  if (skipClick) { skipClick = false; return }
  opened.value = n
}

// ---------- 모달에서 저장, 삭제 ----------
function onSaved(n: Note) {
  const i = notes.value.findIndex((v) => v.id === n.id)
  if (i >= 0) notes.value.splice(i, 1)
  notes.value.push(n)
  opened.value = n
}
function onAdded(n: Note) { notes.value.push(n); opened.value = null }
function onRemoved(id: number) { notes.value = notes.value.filter((n) => n.id !== id); opened.value = null }

onMounted(() => { measure(); load(); window.addEventListener('resize', measure) })
onBeforeUnmount(() => { clearTimeout(keyTimer); window.removeEventListener('resize', measure) })
</script>

<template>
  <button type="button" class="pf-btn" @click="opened = 'new'"><Icon name="plus" />메모 추가</button>
  <p v-if="error" class="nt-error" role="alert">{{ error }}</p>
  <ul v-if="notes.length && win.w" class="nt-list" :class="{ 'is-floating': floating }" aria-label="메모">
    <li v-for="n in notes" :key="n.id" class="nt" :class="[`nt--${n.color}`, { 'is-acting': acting === n.id }]" :style="styleOf(n)">
      <button
        type="button" class="nt__open" :aria-label="`메모: ${n.title || n.content.slice(0, 40)}`" :title="floating ? '누르면 열기, 끌면 옮기기' : undefined"
        @pointerdown="onDown($event, n, 'move')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @click="onClick(n)" @keydown="onKey($event, n)"
      >
        <strong v-if="n.title">{{ n.title }}</strong>
        <span v-if="n.content" class="nt__text">{{ n.content }}</span>
        <span v-if="projectTitle(n.project_id)" class="nt__project">{{ projectTitle(n.project_id) }}</span>
      </button>
      <span v-if="floating" class="nt__grip" title="끌어서 크기 바꾸기" aria-hidden="true" @pointerdown="onDown($event, n, 'size')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" />
    </li>
  </ul>
  <NoteModal
    v-if="opened" :key="opened === 'new' ? 'new' : opened.id" :note="opened === 'new' ? null : opened" :projects="projects" :spot="freeSpot" :handle-auth="handleAuth"
    @added="onAdded" @saved="onSaved" @removed="onRemoved" @close="opened = null"
  />
</template>

<style>
/* 포스트잇 색. 사이트의 흰색·회색·파란색 규칙에서 메모만 예외다 */
.nt--yellow { --note: #fff1a6; --note-edge: #f2dc74; }
.nt--orange { --note: #ffdfb8; --note-edge: #f5c68a; }
.nt--pink { --note: #ffd6e0; --note-edge: #f5b3c4; }
.nt--purple { --note: #e6dcfb; --note-edge: #cdbcf2; }
.nt--blue { --note: #d2e7ff; --note-edge: #a9cff9; }
.nt--green { --note: #d6f1cd; --note-edge: #b0dda2; }

.nt-error { flex-basis: 100%; margin: 4px 0 0; color: var(--red-500); font-size: 0.8125rem; font-weight: 500; }
.nt-list { flex-basis: 100%; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; list-style: none; margin: 16px 0 0; padding: 0; }
.nt { position: relative; height: 132px; background: linear-gradient(var(--note-edge) 0 8px, var(--note) 8px); border-radius: 2px 2px 14px 2px; box-shadow: var(--shadow-1); }
/* 떠 있을 때 목록은 자리를 차지하지 않고, 메모만 창에 붙는다 */
.nt-list.is-floating { display: contents; }
.nt-list.is-floating .nt { position: fixed; z-index: 15; transition: box-shadow 0.2s var(--quint); }
.nt-list.is-floating .nt.is-acting { box-shadow: var(--shadow-2); }
.nt__open { display: flex; flex-direction: column; gap: 4px; width: 100%; height: 100%; padding: 18px 12px 12px; border: 0; border-radius: inherit; background: none; color: var(--ink); font: inherit; font-size: 0.8125rem; line-height: 1.5; text-align: left; cursor: pointer; overflow: hidden; }
.is-floating .nt__open { touch-action: none; user-select: none; -webkit-user-select: none; }
.nt__open strong { flex: none; font-size: 0.875rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nt__text { flex: 1; min-height: 0; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
.nt__project { flex: none; margin-top: auto; padding-right: 12px; font-size: 0.75rem; font-weight: 600; color: var(--gray-700); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nt__open:focus-visible { outline: 2px solid var(--blue-500); outline-offset: 2px; }
/* 오른쪽 아래의 접힌 모서리가 크기 손잡이다 */
.nt__grip { position: absolute; right: 0; bottom: 0; width: 24px; height: 24px; cursor: nwse-resize; touch-action: none; }
.nt__grip::after { content: ''; position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; border-radius: 4px 0 14px 0; background: var(--note-edge); }
</style>
