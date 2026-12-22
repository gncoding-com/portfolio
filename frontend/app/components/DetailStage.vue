<script setup lang="ts">
// 상세 화면 무대: README와 화면 중 하나가 메인 창, 다른 하나는 GitHub 배지와 같은 모양의 배지가 된다.
// 배지(또는 왼쪽 목록의 토글)를 누르면 메인 창이 지니처럼 배지 자리로 빨려 들어가고, 배지였던 쪽이 거꾸로 흘러나와 메인이 된다.
// 배지(GitHub, README/화면, 작업일지)는 모두 배지 자체를 끌어서 옮길 수 있고, 서로 겹치지 않는다. 끌지 않고 누르면 원래 동작(링크 열기, 전환)을 한다.
// 작업일지 배지를 누르면 무대 위에 가로로 긴 카드 줄이 열리고, 카드를 누르면 그 일지가 메인 자리에 뜬다.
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
const readmeEl = ref<HTMLElement>()
const siteEl = ref<HTMLElement>()
const paneEl = (p: Pane) => (p === 'readme' ? readmeEl.value : siteEl.value)

// ---------- 배지 자리 ----------
type BadgeId = 'gh' | 'pill' | 'log'
const BADGES: BadgeId[] = ['gh', 'pill', 'log']
// 저장 키의 숫자는 기본 배치가 바뀔 때 올린다 (예전 배치에서 저장된 자리를 버리기 위해)
const POS_KEY: Record<BadgeId, string> = { gh: 'pf:gh-pos:2', pill: 'pf:pill-pos:2', log: 'pf:log-pos:2' }
const GAP = 12
const PILL_W = 116 // 배지는 모두 같은 크기
const PILL_H = 40
const stageSize = reactive({ w: 0, h: 0 })
// 우측 상단 기준. 기본값: 오른쪽 끝에 세로 한 줄 (GitHub, README/화면, 작업일지 순서. 없는 배지의 칸은 비우지 않고 당긴다)
const pos = reactive<Record<BadgeId, { right: number; top: number }>>({
  gh: { right: GAP, top: GAP },
  pill: { right: GAP, top: GAP * 2 + PILL_H },
  log: { right: GAP, top: GAP * 3 + PILL_H * 2 },
})
// 끌어서 자리를 정한 배지. 나머지는 기본 줄에 선다
const custom = reactive<Record<BadgeId, boolean>>({ gh: false, pill: false, log: false })
const placed = ref(false)
const logs = computed(() => props.project.logs ?? [])
const exists = (id: BadgeId) => (id === 'gh' ? !!props.project.links.github : id === 'pill' ? !!pillOf.value : logs.value.length > 0)

/** 무대 안에 두고, 다른 배지와 겹치면 덜 움직이는 쪽(아래 또는 왼쪽)으로 밀어낸다 */
function constrain(id: BadgeId, right: number, top: number) {
  const W = stageSize.w, H = stageSize.h
  let left = Math.min(Math.max(W - right - PILL_W, GAP), Math.max(GAP, W - PILL_W - GAP))
  top = Math.min(Math.max(top, GAP), Math.max(GAP, H - PILL_H - GAP))
  // 다른 배지를 하나씩 피한다. 한 번 밀린 자리가 또 다른 배지와 겹칠 수 있어 두 번 돈다
  for (let pass = 0; pass < 2; pass++) {
    for (const o of BADGES) {
      if (o === id || !exists(o)) continue
      const ol = W - pos[o].right - PILL_W
      const bb = { left: ol - GAP, top: pos[o].top - GAP, right: ol + PILL_W + GAP, bottom: pos[o].top + PILL_H + GAP }
      const E = 0.5 // 소수점 폭 때문에 딱 붙어 있는 배지를 겹친 것으로 보지 않게
      if (left < bb.right - E && left + PILL_W > bb.left + E && top < bb.bottom - E && top + PILL_H > bb.top + E) {
        const down = bb.bottom - top
        const leftShift = left + PILL_W - bb.left
        const canDown = bb.bottom + PILL_H + GAP <= H
        const canLeft = bb.left - PILL_W >= GAP
        if (canDown && (down <= leftShift || !canLeft)) top = bb.bottom
        else if (canLeft) left = bb.left - PILL_W
        else top = Math.max(GAP, bb.top - PILL_H) // 아래도 왼쪽도 자리가 없으면 위로
      }
    }
  }
  return { right: W - left - PILL_W, top }
}
/** 자리를 정하지 않은 배지를 기본 줄에 차례로 세운다 */
function layoutDefaults() {
  let row = 0
  for (const id of BADGES) {
    if (!exists(id)) continue
    if (!custom[id]) Object.assign(pos[id], { right: GAP, top: GAP + row * (PILL_H + GAP) })
    row++
  }
}
const slotRect = () => {
  const l = stageSize.w - pos.pill.right - PILL_W
  return { l, t: pos.pill.top, r: l + PILL_W, b: pos.pill.top + PILL_H, w: PILL_W, h: PILL_H }
}

function measure() {
  if (!stage.value) return
  const r = stage.value.getBoundingClientRect()
  stageSize.w = r.width
  stageSize.h = r.height
  for (const id of BADGES) Object.assign(pos[id], constrain(id, pos[id].right, pos[id].top))
}

let ro: ResizeObserver | null = null
onMounted(() => {
  setupMotion()
  for (const id of BADGES) {
    try {
      const saved = JSON.parse(localStorage.getItem(POS_KEY[id]) ?? 'null')
      if (saved && typeof saved.right === 'number' && typeof saved.top === 'number') { Object.assign(pos[id], { right: saved.right, top: saved.top }); custom[id] = true }
    } catch { /* 무시 */ }
  }
  layoutDefaults()
  measure()
  placed.value = true
  ro = new ResizeObserver(measure)
  if (stage.value) ro.observe(stage.value)
})
onBeforeUnmount(() => { ro?.disconnect(); tl?.kill(); cancelAnimationFrame(dragRaf) })
// 프로젝트가 바뀌어 배지 구성이 달라지면 기본 줄을 다시 세운다
watch(() => BADGES.map(exists).join(), () => { layoutDefaults(); measure() }, { flush: 'post' })

// ---------- 일지 닫기 버튼 자리 ----------
// 일지를 보는 동안 닫기 버튼이 맨 오른쪽 위 구석(기본 줄의 첫 칸)에 놓인다. 그 자리가 비어 있으면 아무것도 움직이지 않는다. 그 자리와 겹치는 배지는
// 아래로 내려 보이고(내려간 자리가 다른 배지와 겹치면 더 아래로), 일지를 닫으면 제자리로 돌아온다.
// pos(끌어서 정한 자리)는 그대로 두고 보이는 자리만 바꾼다.
const CLOSE_SLOT = { right: GAP, top: GAP }
const hits = (a: { right: number; top: number }, b: { right: number; top: number }) =>
  Math.abs(a.right - b.right) < PILL_W - 0.5 && Math.abs(a.top - b.top) < PILL_H - 0.5
const shown = computed<Record<BadgeId, { right: number; top: number }>>(() => {
  const out = { gh: { ...pos.gh }, pill: { ...pos.pill }, log: { ...pos.log } }
  if (!activeLog.value) return out
  const done: { right: number; top: number }[] = [CLOSE_SLOT]
  // 위에 있는 배지부터 자리를 잡아야 밀려 내려온 배지가 아래 배지를 다시 밀 수 있다
  for (const id of BADGES.filter(exists).sort((a, b) => pos[a].top - pos[b].top)) {
    const p = out[id]
    for (let guard = 0; guard < 6; guard++) {
      const o = done.find((d) => hits(p, d))
      if (!o) break
      p.top = o.top + PILL_H + GAP
    }
    done.push(p)
  }
  return out
})
const styleOf = (id: BadgeId) => ({ right: `${shown.value[id].right}px`, top: `${shown.value[id].top}px` })
// 배지 상태에서도 안의 내용은 메인 크기로 둔다 (iframe을 다시 불러오지 않고, 다시 펼칠 때 줄바꿈이 튀지 않게)
const frozenStyle = computed(() => ({ width: `${stageSize.w}px`, height: `${stageSize.h}px` }))

// ---------- 배지 끌어서 옮기기 ----------
const DRAG_START = 5 // 이만큼(px) 움직여야 끌기로 본다. 그보다 적으면 그냥 누른 것
type Pt = { left: number; top: number }
type Box = { l: number; t: number; r: number; b: number }
type Route = { axis: 'x' | 'y'; dir: -1 | 1 }
let drag: { id: BadgeId; pointer: number; x: number; y: number; right: number; top: number; moved: boolean; target: Pt; route: Route | null; lag: boolean } | null = null
let dragRaf = 0

// ---------- 끄는 배지의 길 찾기 ----------
// 포인터가 다른 배지를 가로질러 가도 끄는 배지는 순간이동하지 않는다. 막히지 않은 길은 포인터를 바로 따라가고,
// 다른 배지에 막히면 가장자리를 따라 미끄러지거나 가까운 쪽으로 돌아서 간다 (돌아가는 동안은 프레임마다 조금씩만 움직인다).
const STEP = 3 // 한 번에 옮겨 보는 거리(px)
const DETOUR_PER_FRAME = 22 // 막혀서 돌아갈 때 한 프레임에 움직이는 거리(px)
const clampPt = (q: Pt): Pt => ({
  left: Math.min(Math.max(q.left, GAP), Math.max(GAP, stageSize.w - PILL_W - GAP)),
  top: Math.min(Math.max(q.top, GAP), Math.max(GAP, stageSize.h - PILL_H - GAP)),
})
/** 끄는 배지가 들어가면 안 되는 자리: 다른 배지(와 일지 닫기 버튼) 둘레에 간격만큼 여유를 둔 상자 */
function obstaclesFor(id: BadgeId): Box[] {
  const spots = BADGES.filter((o) => o !== id && exists(o)).map((o) => shown.value[o])
  if (activeLog.value) spots.push(CLOSE_SLOT)
  return spots.map((q) => { const l = stageSize.w - q.right - PILL_W; return { l: l - GAP, t: q.top - GAP, r: l + PILL_W + GAP, b: q.top + PILL_H + GAP } })
}
const blockerAt = (q: Pt, obs: Box[]) => obs.find((o) => q.left < o.r - 0.5 && q.left + PILL_W > o.l + 0.5 && q.top < o.b - 0.5 && q.top + PILL_H > o.t + 0.5)
/** cur 에서 target 쪽으로 한 프레임만큼 나아간 자리 */
function advance(cur: Pt, target: Pt, obs: Box[], st: { route: Route | null; lag: boolean }): Pt {
  let at = cur, budget = DETOUR_PER_FRAME
  // 돌아가느라 포인터에서 멀어졌으면, 길이 뚫려도 한 번에 뛰지 않고 남은 거리의 일부씩 따라잡는다
  let catchUp = Math.max(DETOUR_PER_FRAME, Math.hypot(target.left - cur.left, target.top - cur.top) * 0.28)
  const open = (left: number, top: number) => { const q = clampPt({ left, top }); return blockerAt(q, obs) || (q.left === at.left && q.top === at.top) ? null : q }
  for (let n = 0; n < 2000; n++) {
    const dx = target.left - at.left, dy = target.top - at.top, dist = Math.hypot(dx, dy)
    if (dist < 0.5) { st.lag = false; break }
    const s = Math.min(STEP, dist)
    const direct = open(at.left + (dx / dist) * s, at.top + (dy / dist) * s)
    if (direct) { // 막히지 않은 길: 포인터를 그대로 따라간다
      if (st.lag && (catchUp -= s) < 0) break
      at = direct; st.route = null; continue
    }
    if (budget <= 0) break
    budget -= STEP
    st.lag = true
    const stepX = Math.abs(dx) > 0.5 ? open(at.left + Math.sign(dx) * Math.min(STEP, Math.abs(dx)), at.top) : null
    const stepY = Math.abs(dy) > 0.5 ? open(at.left, at.top + Math.sign(dy) * Math.min(STEP, Math.abs(dy))) : null
    if (st.route) {
      // 돌아가는 중: 막혔던 방향이 뚫리면 그쪽으로, 아니면 돌아가는 방향으로 계속
      const forward = st.route.axis === 'y' ? stepX : stepY
      if (forward) { at = forward; continue }
      if (st.route.axis === 'y' ? Math.abs(dx) <= 0.5 : Math.abs(dy) <= 0.5) break // 갈 곳이 다른 배지 자리 안이면 그 옆에서 멈춘다
      const around = st.route.axis === 'y' ? open(at.left, at.top + st.route.dir * STEP) : open(at.left + st.route.dir * STEP, at.top)
      if (!around) break
      at = around
      continue
    }
    // 가장자리를 따라 미끄러질 수 있으면 미끄러진다 (더 많이 남은 방향 먼저)
    const slide = stepX && stepY ? (Math.abs(dx) >= Math.abs(dy) ? stepX : stepY) : stepX ?? stepY
    if (slide) { at = slide; continue }
    // 정면으로 막혔다: 막은 배지의 가까운 쪽 끝으로 돌아간다
    const alongX = Math.abs(dx) >= Math.abs(dy)
    const hit = blockerAt(clampPt(alongX ? { left: at.left + Math.sign(dx) * STEP, top: at.top } : { left: at.left, top: at.top + Math.sign(dy) * STEP }), obs)
    if (!hit) break
    if (alongX) {
      const up = hit.t - PILL_H, down = hit.b
      const upOk = up >= GAP, downOk = down <= stageSize.h - PILL_H - GAP
      if (!upOk && !downOk) break
      st.route = { axis: 'y', dir: upOk && (!downOk || at.top - up <= down - at.top) ? -1 : 1 }
    } else {
      const left = hit.l - PILL_W, right = hit.r
      const leftOk = left >= GAP, rightOk = right <= stageSize.w - PILL_W - GAP
      if (!leftOk && !rightOk) break
      st.route = { axis: 'x', dir: leftOk && (!rightOk || at.left - left <= right - at.left) ? -1 : 1 }
    }
  }
  return at
}
function dragTick() {
  dragRaf = 0
  if (!drag) return
  const cur: Pt = { left: stageSize.w - pos[drag.id].right - PILL_W, top: pos[drag.id].top }
  const next = advance(cur, drag.target, obstaclesFor(drag.id), drag)
  Object.assign(pos[drag.id], { right: stageSize.w - next.left - PILL_W, top: next.top })
  // 아직 돌아가는 중이면 다음 프레임에 이어서 간다
  const moved = Math.hypot(next.left - cur.left, next.top - cur.top) > 0.1
  if (moved && Math.hypot(drag.target.left - next.left, drag.target.top - next.top) > 0.5) dragRaf = requestAnimationFrame(dragTick)
}
let suppressClick = false
const dragging = ref<BadgeId | null>(null)
const save = (id: BadgeId) => { custom[id] = true; localStorage.setItem(POS_KEY[id], JSON.stringify(pos[id])) }
function onDown(e: PointerEvent, id: BadgeId) {
  if (e.button !== 0) return
  suppressClick = false
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, right: shown.value[id].right, top: shown.value[id].top, moved: false, target: { left: 0, top: 0 }, route: null, lag: false }
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < DRAG_START) return
    drag.moved = true
    dragging.value = drag.id
    // 일지 닫기 버튼에 밀려 내려와 있던 배지는 지금 보이는 자리에서 출발한다
    Object.assign(pos[drag.id], { right: drag.right, top: drag.top })
  }
  drag.target = clampPt({ left: stageSize.w - (drag.right - dx) - PILL_W, top: drag.top + dy })
  if (!dragRaf) dragRaf = requestAnimationFrame(dragTick)
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return
  cancelAnimationFrame(dragRaf); dragRaf = 0
  if (drag.moved) { suppressClick = true; save(drag.id) }
  drag = null
  dragging.value = null
}
/** 끌고 난 직후의 클릭은 막는다 (링크가 열리거나 전환되지 않게) */
function onBadgeClick(e: MouseEvent, id: BadgeId) {
  if (suppressClick) { suppressClick = false; e.preventDefault(); return }
  if (id === 'pill') swap()
  if (id === 'log') toggleLogs()
}
function onBadgeKey(e: KeyboardEvent, id: BadgeId) {
  const step = e.shiftKey ? 48 : 16
  const d: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const m = d[e.key]
  if (!m) return
  e.preventDefault()
  Object.assign(pos[id], constrain(id, pos[id].right + m[0], pos[id].top + m[1]))
  save(id)
}

// ---------- 지니 전환 ----------
// t=0 이면 메인 창 그대로, t=1 이면 배지 자리(T)에 완전히 들어간 상태.
// 위 모서리가 먼저 배지 쪽으로 모여 깔때기가 되고(목), 몸통이 뒤따라 빨려 들어간다.
type Rect = ReturnType<typeof slotRect>
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number) => x * x * (3 - 2 * x)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

// 지니: 창의 왼쪽·오른쪽 옆선을 여러 점으로 나눠, 위쪽 점부터 차례로 배지 쪽으로 끌려가게 한다.
// 점마다 출발이 조금씩 늦어서 옆선이 매끄러운 깔때기 곡선이 되고, 아래쪽이 마지막에 빨려 들어간다.
const SAMPLES = 14
function genie(pane: HTMLElement, inner: HTMLElement | null, t: number, T: Rect) {
  const W = stageSize.w, H = stageSize.h
  const p = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`
  const prog = (s: number) => smooth(clamp01((t - s * 0.42) / 0.58)) // s=0 위쪽 먼저, s=1 아래쪽 나중
  const right: string[] = [], left: string[] = []
  for (let i = 0; i <= SAMPLES; i++) {
    const s = i / SAMPLES, k = prog(s)
    const y = lerp(s * H, T.t + s * T.h, k)
    right.push(p(lerp(W, T.r, k), y))
    left.unshift(p(lerp(0, T.l, k), y))
  }
  pane.style.clipPath = `polygon(${right.join(', ')}, ${left.join(', ')})`
  // 마지막에는 창 전체가 배지 속으로 녹아들어 네모난 모서리가 남지 않게 한다
  pane.style.opacity = String(1 - smooth(clamp01((t - 0.78) / 0.22)))
  if (inner) {
    // 내용은 창 가운데 높이의 진행도를 따라 한 덩어리로 줄어든다 (흐림 필터는 버벅임 때문에 쓰지 않는다)
    const k = prog(0.5)
    inner.style.transformOrigin = '0 0'
    inner.style.transform = `translate(${lerp(0, T.l, k)}px, ${lerp(0, T.t, k)}px) scale(${lerp(1, T.w / W, k)}, ${lerp(1, T.h / H, k)})`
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
  const a = { t: 0 }
  if (inInner) inInner.style.willChange = 'transform'
  if (outInner) outInner.style.willChange = 'transform'
  tl = gsap.timeline({
    onComplete: () => {
      clearGenie(outEl); clearGenie(inEl)
      if (inInner) inInner.style.willChange = ''
      if (outInner) outInner.style.willChange = ''
      leaving.value = null
      tl = null
    },
  })
  // 새 배지는 창이 거의 다 빨려 들어갈 때 그 자리에서 살짝 커지며 나타난다 (scale 0에서 시작하지 않는다)
  const pill = stage.value?.querySelector('.pf-pill')
  if (pill) {
    gsap.set(pill, { opacity: 0, scale: 0.9 })
    tl.to(pill, { opacity: 1, scale: 1, duration: 0.3, ease: 'out', clearProps: 'transform,opacity' }, 0.5)
  }
  tl.to(a, { t: 1, duration: 0.72, ease: 'genie', onUpdate: () => genie(outEl, outInner, a.t, T) }, 0)
  tl.fromTo(inEl, { opacity: 0, scale: 0.985 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'out', clearProps: 'opacity,transform' }, 0.16)
}

function swap() {
  if (tl) return
  emit('swap')
}

// ---------- 작업일지 ----------
const logsOpen = ref(false)
const logId = ref(0)
const activeLog = computed(() => logs.value.find((l) => l.id === logId.value) ?? null)
const logPane = ref<HTMLElement>()
// 닫히는 동안에도 내용이 남아 있도록 마지막으로 본 일지를 들고 있는다
const shownLog = shallowRef<(typeof logs.value)[number] | null>(null)
// 일지끼리 넘길 때의 방향: 뒤의 일지로 가면 새 일지가 오른쪽에서(next), 앞의 일지로 가면 왼쪽에서(prev) 들어온다
const logDir = ref<'next' | 'prev'>('next')
const logSliding = ref(false)
watch(logId, (id, old) => {
  const i = logs.value.findIndex((l) => l.id === id), o = logs.value.findIndex((l) => l.id === old)
  if (i >= 0 && o >= 0) logDir.value = i > o ? 'next' : 'prev'
  if (i >= 0) shownLog.value = logs.value[i]!
})
const logDate = (d: string) => d.replaceAll('-', '. ') + '.'
function toggleLogs() {
  logsOpen.value = !logsOpen.value
  if (!logsOpen.value) logId.value = 0
}
/** 카드를 누르면 그 일지를 보여주고, 보고 있던 카드를 다시 누르면 닫는다 */
function pickLog(id: number) { logId.value = logId.value === id ? 0 : id }
watch(activeLog, (l) => { if (l?.hasMermaid) nextTick(() => drawMermaidIn(logPane.value)) }, { flush: 'post' })
// README ↔ 화면을 바꾸면 보던 일지는 닫는다
watch(mainPane, () => { logId.value = 0 })
// 세로 휠로도 카드 줄을 가로로 넘길 수 있게
function onLogsWheel(e: WheelEvent) {
  const el = e.currentTarget as HTMLElement
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return
  e.preventDefault()
  el.scrollLeft += e.deltaY
}
</script>

<template>
  <div class="pf-stagewrap">
  <!-- 작업일지 카드 줄: 배지를 누르면 무대 위에 열린다 -->
  <Transition name="pf-logs">
    <nav v-if="logsOpen && logs.length" class="pf-logs" aria-label="작업일지">
      <ul @wheel="onLogsWheel">
        <li v-for="l in logs" :key="l.id">
          <button type="button" class="pf-logs__card" :class="{ 'is-active': l.id === logId }" :aria-pressed="l.id === logId" @click="pickLog(l.id)">
            <time :datetime="l.date">{{ logDate(l.date) }}</time>
            <strong>{{ l.title }}</strong>
            <span v-if="l.summary">{{ l.summary }}</span>
          </button>
        </li>
      </ul>
    </nav>
  </Transition>
  <div ref="stage" class="pf-stage" :class="{ 'is-dragging': !!dragging, 'is-placed': placed, 'is-swapping': !!leaving }">
    <a
      v-if="project.links.github" :href="project.links.github" target="_blank" rel="noopener noreferrer" draggable="false"
      class="pf-badge pf-badge--github pf-stage__badge" :class="{ 'is-dragging': dragging === 'gh' }" :style="styleOf('gh')"
      title="누르면 GitHub 열기, 끌면 옮기기"
      @pointerdown="onDown($event, 'gh')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'gh')" @keydown="onBadgeKey($event, 'gh')"
    >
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
    <button
      v-if="pillOf" type="button" class="pf-pill pf-badge" :class="[`pf-badge--${pillOf}`, { 'is-dragging': dragging === 'pill' }]" :style="styleOf('pill')"
      title="누르면 크게 보기, 끌면 옮기기"
      @pointerdown="onDown($event, 'pill')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'pill')" @keydown="onBadgeKey($event, 'pill')"
    >
      <Icon :name="pillOf === 'readme' ? 'doc' : 'play'" /><span>{{ pillOf === 'readme' ? 'README' : '화면' }}</span>
      <span class="sr-only">크게 보기</span>
    </button>

    <!-- 작업일지 배지: GitHub 배지 아래 -->
    <button
      v-if="logs.length" type="button" class="pf-stage__badge pf-badge pf-badge--log" :class="{ 'is-dragging': dragging === 'log', 'is-on': logsOpen }" :style="styleOf('log')"
      :aria-expanded="logsOpen" title="누르면 작업일지 열기, 끌면 옮기기"
      @pointerdown="onDown($event, 'log')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'log')" @keydown="onBadgeKey($event, 'log')"
    >
      <Icon name="log" /><span>작업일지</span>
    </button>

    <!-- 고른 작업일지: 메인 창 위에 겹쳐 뜬다 -->
    <!-- 일지 창: 열고 닫을 때는 바깥 Transition, 일지끼리 넘길 때는 안쪽 Transition 이 필름처럼 가로로 민다.
         창 자체는 계속 떠 있어서 넘기는 동안 아래의 README/화면이 비치지 않는다 -->
    <Transition name="pf-logpane">
      <section v-if="activeLog && shownLog" ref="logPane" class="pf-pane pf-pane--log is-main" aria-labelledby="log-title">
        <div class="pf-logfilm" :class="{ 'is-sliding': logSliding }">
          <Transition :name="`pf-logslide-${logDir}`" @before-enter="logSliding = true" @after-enter="logSliding = false" @enter-cancelled="logSliding = false">
            <div :key="shownLog.id" class="pf-logframe">
              <div class="pf-pane__body pf-readme">
                <div class="pf-readme__body">
                  <header class="pf-rd-head">
                    <!-- 날짜는 제목의 오른쪽 아래에 글자로만 둔다 -->
                    <div class="pf-log-title">
                      <h1 id="log-title">{{ shownLog.title }}</h1>
                      <time class="pf-log-title__date" :datetime="shownLog.date">{{ logDate(shownLog.date) }}</time>
                    </div>
                    <p v-if="shownLog.summary" class="pf-rd-head__summary">{{ shownLog.summary }}</p>
                  </header>
                  <article class="pf-rd-sec pf-prose pf-rd-body" v-html="shownLog.html" />
                </div>
              </div>
            </div>
          </Transition>
        </div>
        <button type="button" class="pf-btn pf-btn--float pf-log-close" @click="logId = 0"><Icon name="close" />일지 닫기</button>
      </section>
    </Transition>
  </div>
  </div>
</template>
