<script setup lang="ts">
// 상세 화면 무대: README와 화면 중 하나가 메인 창, 다른 하나는 GitHub 배지와 같은 모양의 배지가 된다.
// 배지(또는 왼쪽 목록의 토글)를 누르면 메인 창이 지니처럼 배지 자리로 빨려 들어가고, 배지였던 쪽이 거꾸로 흘러나와 메인이 된다.
// 배지(GitHub, README/화면, 작업일지, 연관)는 모두 배지 자체를 끌어서 옮길 수 있고, 서로 겹치지 않는다. 끌지 않고 누르면 원래 동작(링크 열기, 전환)을 한다.
// 작업일지 배지를 누르면 무대 위에 가로로 긴 카드 줄이 열리고, 카드를 누르면 그 일지가 메인 자리에 뜬다.
// 좋아요와 댓글은 배지 반쪽 크기의 아이콘 두 개가 한 칸에 나란히 서고, 함께 끌린다. 댓글을 누르면 댓글 창이 뜨고 (PortfolioShell), 창과 겹치는 배지는 창 밖으로 비켜난다.
// 연관 배지를 누르면 같은 그룹에 묶인 프로젝트가 (작업일지 줄 아래에) 가로로 나열되고, 누르면 그 프로젝트의 상세로 간다.
import { gsap } from 'gsap'
import type { RouteLocationRaw } from 'vue-router'
import type { Project } from '~~/shared/types'
import type { PanelBox } from './CommentsPanel.vue'

type Pane = 'readme' | 'site'
const props = defineProps<{
  project: Project
  main: Pane
  /** 같은 그룹의 프로젝트 (지금 프로젝트 포함, 나열 순서대로). 함께 볼 것이 없으면 빈 배열 */
  related: Project[]
  linkTo: (slug: string) => RouteLocationRaw
  /** 떠 있는 댓글 창의 자리 (화면 기준). 닫혀 있으면 null */
  avoid: PanelBox | null
}>()
const emit = defineEmits<{ swap: [] }>()
const t = useT()
// 프로젝트를 옮기면 이 컴포넌트는 새로 그려지므로, 연관 줄을 펼쳤는지는 부모가 들고 있는다
const relatedOpen = defineModel<boolean>('relatedOpen', { required: true })
const commentsOpen = defineModel<boolean>('commentsOpen', { required: true })
const reactions = useReactions() // 정적 사이트에는 없다
const canLike = computed(() => !!reactions?.show.value.likes)
const canComment = computed(() => !!reactions?.show.value.comments)

const hasSite = computed(() => props.project.embed !== 'none')
const isSite = computed(() => props.project.embed === 'iframe') // 화면 쪽이 사이트인지 썸네일인지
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

const files = computed(() => props.project.files ?? [])
const filesOpen = ref(false) // 첨부파일을 받을지 묻는 창

// ---------- 배지 자리 ----------
// 배지는 오른쪽 끝의 세로 줄에 서거나(docked), 끌어다 놓은 자리에 떠 있다(custom).
// 줄은 순서만 기억하고 언제나 맨 위부터 빈칸 없이 채운다. 좋아요와 댓글은 늘 줄의 맨 아래다.
type BadgeId = 'gh' | 'pill' | 'log' | 'rel' | 'file' | 'react'
type Spot = { right: number; top: number } // 무대의 오른쪽 위 기준
const BADGES: BadgeId[] = ['gh', 'pill', 'log', 'rel', 'file', 'react']
// 저장 키의 숫자는 배치 방식이 바뀔 때 올린다 (예전 방식으로 저장된 자리를 버리기 위해)
const posKey = (id: BadgeId) => `pf:${id}-pos:4`
const ORDER_KEY = 'pf:badge-order'
const GAP = 12
const PILL_W = 116 // 배지는 모두 같은 크기
const PILL_H = 40
const ROW = PILL_H + GAP
const stageSize = reactive({ w: 0, h: 0, x: 0, y: 0 })
/** 떠 있는 배지와 끄는 중인 배지의 자리 */
const pos = reactive(Object.fromEntries(BADGES.map((id) => [id, { right: GAP, top: GAP }])) as Record<BadgeId, Spot>)
const custom = reactive(Object.fromEntries(BADGES.map((id) => [id, false])) as Record<BadgeId, boolean>)
const order = ref<BadgeId[]>([...BADGES])
const setOrder = (list: BadgeId[]) => { order.value = [...list.filter((id) => id !== 'react'), 'react'] }
const placed = ref(false)
const logs = computed(() => props.project.logs ?? [])
const exists = (id: BadgeId) => ({ gh: !!props.project.links.github, pill: !!pillOf.value, log: logs.value.length > 0, rel: props.related.length > 0, file: files.value.length > 0, react: canLike.value || canComment.value })[id]

/** 무대 안에 두고, 떠 있는 다른 배지와 겹치면 (줄에 선 배지는 스스로 비킨다) 덜 움직이는 쪽(아래 또는 왼쪽)으로 밀어낸다 */
function constrain(id: BadgeId, right: number, top: number) {
  const W = stageSize.w, H = stageSize.h
  let left = Math.min(Math.max(W - right - PILL_W, GAP), Math.max(GAP, W - PILL_W - GAP))
  top = Math.min(Math.max(top, GAP), Math.max(GAP, H - PILL_H - GAP))
  // 다른 배지를 하나씩 피한다. 한 번 밀린 자리가 또 다른 배지와 겹칠 수 있어 두 번 돈다
  for (let pass = 0; pass < 2; pass++) {
    for (const o of BADGES) {
      if (o === id || !exists(o) || !custom[o]) continue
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
/** 배지를 줄의 k번째 칸(보이는 것 기준)에 넣는다 */
function insertAt(id: BadgeId, k: number) {
  const rest = order.value.filter((b) => b !== id), next = rest.filter((b) => exists(b) && !custom[b])[k]
  rest.splice(next ? rest.indexOf(next) : rest.length, 0, id)
  setOrder(rest)
}
function dock(id: BadgeId) {
  custom[id] = false
  localStorage.removeItem(posKey(id))
  localStorage.setItem(ORDER_KEY, JSON.stringify(order.value))
}
/**
 * 놓은 자리에 들어갈 수 없으면(다른 배지나 일지 닫기 버튼과 겹치거나 간격보다 가까우면) 거기서 가장 가까운 빈자리를 돌려준다.
 * 가장 가까운 빈자리는 가로·세로 좌표가 각각 "놓은 그대로"이거나 "어떤 배지의 가장자리(간격 포함)나 무대 끝에 딱 붙은 값"인
 * 조합 중에 있으므로, 그 조합을 모두 확인해서 제일 가까운 것을 고른다.
 */
function nearestFree(id: BadgeId, right: number, top: number) {
  const W = stageSize.w, H = stageSize.h
  const maxL = Math.max(GAP, W - PILL_W - GAP), maxT = Math.max(GAP, H - PILL_H - GAP)
  const x0 = Math.min(Math.max(W - right - PILL_W, GAP), maxL), y0 = Math.min(Math.max(top, GAP), maxT)
  const spots = BADGES.filter((o) => o !== id && exists(o)).map((o) => rest.value[o])
  if (activeLog.value) spots.push(CLOSE_SLOT)
  const boxes = spots.map((q) => { const l = W - q.right - PILL_W; return { l: l - GAP, t: q.top - GAP, r: l + PILL_W + GAP, b: q.top + PILL_H + GAP } })
  const a = panel.value
  if (a) boxes.push({ l: a.l - GAP, t: a.t - GAP, r: a.r + GAP, b: a.b + GAP })
  const free = (x: number, y: number) => x >= GAP && x <= maxL && y >= GAP && y <= maxT && !boxes.some((o) => x < o.r - 0.5 && x + PILL_W > o.l + 0.5 && y < o.b - 0.5 && y + PILL_H > o.t + 0.5)
  if (free(x0, y0)) return { right: W - x0 - PILL_W, top: y0 }
  const xs = [x0, GAP, maxL, ...boxes.flatMap((o) => [o.l - PILL_W, o.r])]
  const ys = [y0, GAP, maxT, ...boxes.flatMap((o) => [o.t - PILL_H, o.b])]
  let best: { x: number; y: number; d: number } | null = null
  for (const x of xs) for (const y of ys) {
    if (!free(x, y)) continue
    const d = Math.hypot(x - x0, y - y0)
    if (!best || d < best.d) best = { x, y, d }
  }
  return best ? { right: W - best.x - PILL_W, top: best.y } : constrain(id, right, top)
}
const slotRect = () => {
  const { right, top } = rest.value.pill, l = stageSize.w - right - PILL_W
  return { l, t: top, r: l + PILL_W, b: top + PILL_H, w: PILL_W, h: PILL_H }
}

function measure() {
  if (!stage.value) return
  const r = stage.value.getBoundingClientRect()
  Object.assign(stageSize, { w: r.width, h: r.height, x: r.left, y: r.top })
  for (const id of BADGES) if (custom[id]) Object.assign(pos[id], constrain(id, pos[id].right, pos[id].top))
}

let ro: ResizeObserver | null = null
onMounted(() => {
  setupMotion()
  for (const id of BADGES) {
    try {
      const saved = JSON.parse(localStorage.getItem(posKey(id)) ?? 'null')
      if (saved && typeof saved.right === 'number' && typeof saved.top === 'number') { Object.assign(pos[id], { right: saved.right, top: saved.top }); custom[id] = true }
    } catch { /* 무시 */ }
  }
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ORDER_KEY) ?? 'null')
    if (Array.isArray(saved)) setOrder([...new Set([...saved.filter((b) => BADGES.includes(b)), ...BADGES])])
  } catch { /* 무시 */ }
  measure()
  placed.value = true
  ro = new ResizeObserver(measure)
  if (stage.value) ro.observe(stage.value)
})
onBeforeUnmount(() => { ro?.disconnect(); tl?.kill() })
watch(() => BADGES.map(exists).join(), measure, { flush: 'post' })
// 댓글 창이 열리거나 움직이면 무대의 자리도 다시 잰다 (둘 다 화면 기준이라 어긋나지 않게)
watch(() => props.avoid, measure, { flush: 'post' })

// ---------- 일지 닫기 버튼 자리 ----------
// 일지를 보는 동안 닫기 버튼이 맨 오른쪽 위 구석(기본 줄의 첫 칸)에 놓인다. 그 자리가 비어 있으면 아무것도 움직이지 않는다. 그 자리와 겹치는 배지는
// 아래로 내려 보이고(내려간 자리가 다른 배지와 겹치면 더 아래로), 일지를 닫으면 제자리로 돌아온다.
// pos(끌어서 정한 자리)는 그대로 두고 보이는 자리만 바꾼다.
const CLOSE_SLOT = { right: GAP, top: GAP }
const hits = (a: Spot, b: Spot, gap = 0) =>
  Math.abs(a.right - b.right) < PILL_W + gap - 0.5 && Math.abs(a.top - b.top) < PILL_H + gap - 0.5
const inStage = (q: Spot) => q.right >= GAP && q.right <= stageSize.w - PILL_W - GAP && q.top >= GAP && q.top <= stageSize.h - PILL_H - GAP
/** 댓글 창의 자리 (무대 기준) */
const panel = computed(() => {
  const a = props.avoid
  return a && stageSize.w ? { l: a.left - stageSize.x, t: a.top - stageSize.y, r: a.left + a.width - stageSize.x, b: a.top + a.height - stageSize.y } : null
})
const underPanel = (p: Spot) => {
  const a = panel.value, l = stageSize.w - p.right - PILL_W
  return !!a && l < a.r + GAP - 0.5 && l + PILL_W > a.l - GAP + 0.5 && p.top < a.b + GAP - 0.5 && p.top + PILL_H > a.t - GAP + 0.5
}
/** 댓글 창에 가려진 배지가 튕겨 나갈 자리: 같은 높이의 가까운 옆, 막혔으면 한 줄씩 위아래, 옆에 자리가 없으면 창의 위나 아래. 없으면 null */
function besidePanel(p: Spot, taken: Spot[]) {
  const a = panel.value!, W = stageSize.w
  const fits = (q: Spot) => inStage(q) && !underPanel(q) && !taken.some((o) => hits(q, o, GAP))
  const sides = [W - a.l + GAP, W - a.r - GAP - PILL_W].sort((x, y) => Math.abs(x - p.right) - Math.abs(y - p.right))
  for (let n = 0; n < 12; n++) for (const right of sides) for (const top of [p.top + n * ROW, p.top - n * ROW]) if (fits({ right, top })) return { right, top }
  for (let n = 0; n < 8; n++) for (const top of [a.b + GAP, a.t - GAP - PILL_H]) for (const d of [n, -n]) {
    const q = { right: p.right + d * (PILL_W + GAP), top }
    if (fits(q)) return q
  }
  return null
}
/** 끌지 않을 때의 제자리 (줄 세우기, 일지 닫기 버튼과 댓글 창에 밀린 것까지 반영). 끄는 중인 배지는 밀지 않는다 */
const rest = computed<Record<BadgeId, Spot>>(() => {
  const out = Object.fromEntries(BADGES.map((id) => [id, { ...pos[id] }])) as Record<BadgeId, Spot>
  const others = order.value.filter((b) => exists(b) && b !== dragging.value)
  const done: Spot[] = activeLog.value ? [CLOSE_SLOT] : []
  // 떠 있는 배지: 위에 있는 것부터 자리를 잡아야 밀려 내려온 배지가 아래 배지를 다시 밀 수 있다
  for (const id of activeLog.value ? others.filter((b) => custom[b]).sort((a, b) => pos[a].top - pos[b].top) : []) {
    const p = out[id]
    for (let guard = 0; guard < 6; guard++) {
      const o = done.find((d) => hits(p, d))
      if (!o) break
      p.top = o.top + ROW
    }
    done.push(p)
  }
  if (!activeLog.value) done.push(...others.filter((b) => custom[b]).map((b) => out[b]))
  // 줄: 맨 위부터 채운다. 끄는 배지가 줄 위에 있으면 들어갈 칸을 비워 둔다. 아래가 모자라면 왼쪽에 한 줄 더 세운다
  for (const id of order.value) {
    if (!exists(id) || !(id === dragging.value ? docking.value : !custom[id])) continue
    const p = { right: GAP, top: GAP }
    for (let guard = 0; guard < 30; guard++) {
      if (stageSize.h && p.top > GAP && p.top + PILL_H + GAP > stageSize.h) Object.assign(p, { right: p.right + PILL_W + GAP, top: GAP })
      const o = done.find((d) => hits(p, d, GAP))
      if (!o) break
      p.top = o.top + ROW
    }
    done.push(p)
    if (id !== dragging.value) out[id] = p
  }
  if (panel.value) for (const id of others.filter((b) => underPanel(out[b]))) {
    const taken = others.filter((b) => b !== id && !underPanel(out[b])).map((b) => out[b])
    if (activeLog.value) taken.push(CLOSE_SLOT)
    out[id] = besidePanel(out[id], taken) ?? out[id]
  }
  return out
})
// 끄는 동안 커서가 들어와서 잠깐 비켜난 배지의 자리
const dodge = reactive<Partial<Record<BadgeId, Spot>>>({})
// 비켜난 배지가 원래 있던 자리 (그 자리에 놓으면 끌던 배지가 들어갈 곳)
const dodgeHome: Partial<Record<BadgeId, Spot>> = {}
const shown = computed<Record<BadgeId, Spot>>(() => ({ ...rest.value, ...dodge }))
/** 배지 o 가 비켜날 자리: 왼쪽, 아래, 위, 오른쪽 순서로 무대 안에 있고 다른 배지와 겹치지 않는 첫 칸. 없으면 null */
function dodgeSpot(o: BadgeId, dragged: BadgeId) {
  const home = rest.value[o]
  const taken = BADGES.filter((b) => b !== o && b !== dragged && exists(b)).map((b) => shown.value[b])
  if (activeLog.value) taken.push(CLOSE_SLOT)
  const options = [
    { right: home.right + PILL_W + GAP, top: home.top },
    { right: home.right, top: home.top + PILL_H + GAP },
    { right: home.right, top: home.top - PILL_H - GAP },
    { right: home.right - PILL_W - GAP, top: home.top },
  ]
  const fits = (q: Spot) => inStage(q) && !underPanel(q) && !taken.some((t) => hits(q, t))
  return options.find(fits) ?? null
}
const styleOf = (id: BadgeId) => ({ right: `${shown.value[id].right}px`, top: `${shown.value[id].top}px` })
// 배지 상태에서도 안의 내용은 메인 크기로 둔다 (iframe을 다시 불러오지 않고, 다시 펼칠 때 줄바꿈이 튀지 않게)
const frozenStyle = computed(() => ({ width: `${stageSize.w}px`, height: `${stageSize.h}px` }))

// ---------- 옮길 수 있다는 안내 ----------
// 처음 온 사람에게 배지 줄의 맨 아래 배지를 가리키는 말풍선을 띄운다. 확인을 누르거나 배지를 직접 끌어 보면 쿠키에 적어 두고 다시 띄우지 않는다.
const TIP_DELAY = 900 // 상세로 들어오는 움직임이 끝난 뒤에
const TIP_H = 100 // 말풍선이 들어갈 높이 (꼬리와 간격 포함)
const tipSeen = useCookie<string | null>('pf_drag_tip', { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
const tipReady = ref(false) // 서버가 그린 화면에는 없고, 띄울 때가 되면 켜진다
let tipTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => { if (!tipSeen.value) tipTimer = setTimeout(() => { tipReady.value = true }, TIP_DELAY) })
onBeforeUnmount(() => clearTimeout(tipTimer))
function closeTip() { clearTimeout(tipTimer); tipReady.value = false; tipSeen.value = 'seen' }
/** 말풍선의 자리. 아래에 자리가 없으면 배지의 왼쪽. 배지가 없거나 댓글 창이 떠 있으면 null */
const tipSpot = computed(() => {
  const all = BADGES.filter(exists)
  if (!tipReady.value || tipSeen.value || dragging.value || props.avoid || !all.length) return null
  const docked = all.filter((b) => !custom[b] && shown.value[b].right <= GAP + 0.5)
  const at = (docked.length ? docked : all).map((b) => shown.value[b]).reduce((a, b) => (b.top > a.top ? b : a))
  const side = at.top + PILL_H + TIP_H > stageSize.h
  // 왼쪽에 띄워 둔 배지를 가리킬 때도 말풍선이 무대 왼쪽으로 넘치지 않게 왼쪽 끝을 맞춘다
  const flip = !side && at.right > stageSize.w / 2
  const x = flip ? { left: `${stageSize.w - at.right - PILL_W}px` } : { right: `${side ? at.right + PILL_W + GAP : at.right}px` }
  return { side, flip, style: { ...x, top: `${side ? at.top + PILL_H : at.top + PILL_H + GAP}px` } }
})

// ---------- 배지 끌어서 옮기기 ----------
const DRAG_START = 5 // 이만큼(px) 움직여야 끌기로 본다. 그보다 적으면 그냥 누른 것
let drag: { id: BadgeId; pointer: number; x: number; y: number; right: number; top: number; moved: boolean } | null = null
let suppressClick = false
const dragging = ref<BadgeId | null>(null)
/** 끄는 배지가 오른쪽 줄 위에 있는지. 여기서 놓으면 줄에 들어간다 */
const docking = ref(false)
const save = (id: BadgeId) => { custom[id] = true; localStorage.setItem(posKey(id), JSON.stringify(pos[id])) }
function onDown(e: PointerEvent, id: BadgeId) {
  if (e.button !== 0) return
  suppressClick = false
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, right: shown.value[id].right, top: shown.value[id].top, moved: false }
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < DRAG_START) return
    drag.moved = true
    dragging.value = drag.id
    closeTip()
  }
  // 끄는 배지는 커서에 그대로 붙어 다닌다 (다른 배지 위로도 겹쳐서 지나간다)
  const W = stageSize.w, H = stageSize.h
  Object.assign(pos[drag.id], {
    right: Math.min(Math.max(drag.right - dx, GAP), Math.max(GAP, W - PILL_W - GAP)),
    top: Math.min(Math.max(drag.top + dy, GAP), Math.max(GAP, H - PILL_H - GAP)),
  })
  // 비켜 주는 판단은 커서 위치로 한다: 커서가 떠 있는 다른 배지의 제자리 안에 들어가면 그 배지가 옆 빈칸으로 비켜나고, 나오면 돌아온다
  const box = stage.value?.getBoundingClientRect()
  if (!box) return
  const cx = e.clientX - box.left, cy = e.clientY - box.top
  // 오른쪽 줄 위에 있으면 커서가 있는 칸에 끼어든다. 줄의 다른 배지들이 그 칸을 비워 준다
  docking.value = cx >= W - GAP - PILL_W
  if (docking.value) insertAt(drag.id, Math.max(0, Math.floor((cy - GAP / 2) / ROW) - (activeLog.value ? 1 : 0)))
  for (const o of BADGES) {
    if (o === drag.id || !exists(o) || !custom[o]) continue
    const home = rest.value[o], left = W - home.right - PILL_W
    const inside = cx >= left && cx <= left + PILL_W && cy >= home.top && cy <= home.top + PILL_H
    if (inside && !dodge[o]) {
      const spot = dodgeSpot(o, drag.id) // 비켜날 빈칸이 없으면 그대로 있는다
      if (spot) { dodge[o] = spot; dodgeHome[o] = { ...home } }
    } else if (!inside && dodge[o]) { delete dodge[o]; delete dodgeHome[o] }
  }
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return
  if (drag.moved) {
    suppressClick = true
    // 다른 배지가 비켜 준 자리에 놓았으면: 비켜난 배지는 비켜난 자리에 그대로 남고, 끌던 배지가 내준 자리에 들어간다
    for (const o of BADGES) {
      const spot = dodge[o], home = dodgeHome[o]
      if (!spot || !home) continue
      Object.assign(pos[o], spot)
      save(o)
      Object.assign(pos[drag.id], home)
      delete dodge[o]; delete dodgeHome[o]
    }
    // 비켜 주지 못한 자리(빈칸이 없었거나 걸쳐서 놓은 경우)면 끌던 배지가 가장 가까운 빈자리로 튕겨 간다
    if (docking.value) dock(drag.id)
    else {
      Object.assign(pos[drag.id], nearestFree(drag.id, pos[drag.id].right, pos[drag.id].top))
      save(drag.id)
    }
  }
  drag = null
  dragging.value = null
  docking.value = false
}
/** 끌고 난 직후의 클릭이 아닌지 */
function takeClick() { const ok = !suppressClick; suppressClick = false; return ok }
/** 끌고 난 직후의 클릭은 막는다 (링크가 열리거나 전환되지 않게) */
function onBadgeClick(e: MouseEvent, id: BadgeId) {
  if (!takeClick()) { e.preventDefault(); return }
  if (id === 'pill') swap()
  if (id === 'log') toggleLogs()
  if (id === 'rel') relatedOpen.value = !relatedOpen.value
  if (id === 'file') filesOpen.value = true
  if (id === 'react') commentsOpen.value = !commentsOpen.value
}
function onBadgeKey(e: KeyboardEvent, id: BadgeId) {
  const step = e.shiftKey ? 48 : 16
  const d: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const m = d[e.key]
  if (!m) return
  e.preventDefault()
  // 줄에 선 배지는 위아래로 한 칸씩 순서를 바꾸고, 왼쪽으로 옮기면 줄에서 나온다. 오른쪽 끝에 닿으면 다시 줄에 선다
  if (!custom[id] && !m[0]) {
    insertAt(id, Math.max(0, order.value.filter((b) => exists(b) && !custom[b]).indexOf(id) + Math.sign(m[1])))
    dock(id)
    return
  }
  const at = custom[id] ? pos[id] : rest.value[id]
  Object.assign(pos[id], constrain(id, at.right + m[0], at.top + m[1]))
  if (pos[id].right <= GAP + 0.5) { insertAt(id, Math.max(0, Math.round((pos[id].top - GAP) / ROW))); dock(id) } else save(id)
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
// 언어를 바꾸면 보고 있던 일지도 새 언어의 글로 바꾼다
watch(logs, () => { if (activeLog.value) shownLog.value = activeLog.value })
function toggleLogs() {
  logsOpen.value = !logsOpen.value
  if (!logsOpen.value) logId.value = 0
}
/** 줄의 닫기 버튼: 줄을 닫고, 키보드로 이어 쓸 수 있게 그 줄을 연 배지로 초점을 돌린다 */
function closeRow(id: 'log' | 'rel') {
  if (id === 'log') toggleLogs()
  else relatedOpen.value = false
  stage.value?.querySelector<HTMLElement>(id === 'log' ? '.pf-badge--log' : '.pf-badge--related')?.focus({ preventScroll: true })
}
/** 카드를 누르면 그 일지를 보여주고, 보고 있던 카드를 다시 누르면 닫는다 */
function pickLog(id: number) { logId.value = logId.value === id ? 0 : id }
watch(activeLog, (l) => { if (l?.hasMermaid) nextTick(() => drawMermaidIn(logPane.value)) }, { flush: 'post' })
// README ↔ 화면을 바꾸면 보던 일지는 닫는다
watch(mainPane, () => { logId.value = 0 })
// ---------- 연관 프로젝트 ----------
// 줄이 열리면 지금 프로젝트의 카드가 보이는 자리까지 넘겨 둔다
const relatedRow = ref<HTMLElement>()
watch(relatedRow, (row) => {
  const card = row?.querySelector<HTMLElement>('[aria-current]')
  if (row && card) row.scrollLeft = card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2
}, { flush: 'post' })

// 세로 휠로도 카드 줄을 가로로 넘길 수 있게
function onRowWheel(e: WheelEvent) {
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
    <nav v-if="logsOpen && logs.length" class="pf-logs" :aria-label="t('log')">
      <ul @wheel="onRowWheel">
        <li v-for="l in logs" :key="l.id">
          <button type="button" class="pf-logs__card" :class="{ 'is-active': l.id === logId }" :aria-pressed="l.id === logId" @click="pickLog(l.id)">
            <time :datetime="l.date">{{ logDate(l.date) }}</time>
            <strong>{{ l.title }}</strong>
            <span v-if="l.summary">{{ l.summary }}</span>
          </button>
        </li>
      </ul>
      <button type="button" class="pf-rowclose" :aria-label="`${t('log')}: ${t('close')}`" :title="t('close')" @click="closeRow('log')"><Icon name="close" /></button>
    </nav>
  </Transition>
  <!-- 연관 프로젝트 줄: 그리드의 카드를 작게 줄여 나열한다 -->
  <Transition name="pf-logs">
    <nav v-if="relatedOpen && related.length" class="pf-related" :aria-label="`${t('relatedProjects')}: ${project.group?.title}`">
      <p class="pf-related__head"><strong>{{ project.group?.title }}</strong><span v-if="project.group?.summary">{{ project.group.summary }}</span></p>
      <ul ref="relatedRow" @wheel="onRowWheel">
        <li v-for="p in related" :key="p.id">
          <NuxtLink :to="linkTo(p.slug)" class="pf-related__card" :aria-current="p.id === project.id ? 'page' : undefined" draggable="false">
            <span class="pf-related__thumb"><img :src="p.thumbnail" alt="" width="1600" height="1000" decoding="async" draggable="false"></span>
            <strong>{{ p.title }}</strong>
            <span class="pf-related__sub">{{ p.summary }}</span>
          </NuxtLink>
        </li>
      </ul>
      <button type="button" class="pf-rowclose" :aria-label="`${t('related')}: ${t('close')}`" :title="t('close')" @click="closeRow('rel')"><Icon name="close" /></button>
    </nav>
  </Transition>
  <div ref="stage" class="pf-stage" :class="{ 'is-dragging': !!dragging, 'is-placed': placed, 'is-swapping': !!leaving, 'is-avoiding': !!avoid }">
    <a
      v-if="project.links.github" :href="project.links.github" target="_blank" rel="noopener noreferrer" draggable="false"
      class="pf-badge pf-badge--github pf-stage__badge" :class="{ 'is-dragging': dragging === 'gh' }" :style="styleOf('gh')"
      :title="t('tipGithub')"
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
        <ReadmePanel :project="project" @files="filesOpen = true" />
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
        ><Icon name="external" />{{ t('openTab') }}</a>
      </div>
    </section>

    <!-- 메인이 아닌 쪽의 배지. GitHub 배지와 같은 모양, 색으로 구분 -->
    <button
      v-if="pillOf" type="button" class="pf-pill pf-badge" :class="[`pf-badge--${pillOf}`, { 'is-dragging': dragging === 'pill' }]" :style="styleOf('pill')"
      :title="t('tipPill')"
      @pointerdown="onDown($event, 'pill')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'pill')" @keydown="onBadgeKey($event, 'pill')"
    >
      <Icon :name="pillOf === 'readme' ? 'doc' : isSite ? 'globe' : 'image'" /><span>{{ t(pillOf === 'readme' ? 'blog' : isSite ? 'site' : 'thumbnail') }}</span>
      <span class="sr-only">{{ t('enlarge') }}</span>
    </button>

    <!-- 작업일지 배지: GitHub 배지 아래 -->
    <button
      v-if="logs.length" type="button" class="pf-stage__badge pf-badge pf-badge--log" :class="{ 'is-dragging': dragging === 'log', 'is-on': logsOpen }" :style="styleOf('log')"
      :aria-expanded="logsOpen" :title="t('tipLog')"
      @pointerdown="onDown($event, 'log')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'log')" @keydown="onBadgeKey($event, 'log')"
    >
      <Icon name="log" /><span>{{ t('log') }}</span>
    </button>

    <!-- 연관 배지: 작업일지 배지 아래 -->
    <button
      v-if="related.length" type="button" class="pf-stage__badge pf-badge pf-badge--related" :class="{ 'is-dragging': dragging === 'rel', 'is-on': relatedOpen }" :style="styleOf('rel')"
      :aria-expanded="relatedOpen" :title="t('tipRelated')"
      @pointerdown="onDown($event, 'rel')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'rel')" @keydown="onBadgeKey($event, 'rel')"
    >
      <Icon name="link" /><span>{{ t('related') }}</span>
    </button>

    <!-- 파일 배지: 누르면 받을지 묻는다 -->
    <button
      v-if="files.length" type="button" class="pf-stage__badge pf-badge pf-badge--file" :class="{ 'is-dragging': dragging === 'file' }" :style="styleOf('file')"
      aria-haspopup="dialog" :title="t('tipFiles')"
      @pointerdown="onDown($event, 'file')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
      @click="onBadgeClick($event, 'file')" @keydown="onBadgeKey($event, 'file')"
    >
      <Icon name="clip" /><span>{{ t('file') }}</span>
    </button>
    <FileDownload v-if="filesOpen" :files="files" @close="filesOpen = false" />

    <!-- 좋아요와 댓글: 배지 한 칸을 반씩 나눠 쓴다. 어느 쪽을 끌어도 둘이 함께 움직인다 -->
    <div v-if="canLike || canComment" class="pf-stage__badge pf-minis" :class="{ 'is-dragging': dragging === 'react' }" :style="styleOf('react')">
      <LikeButton
        v-if="canLike" :id="project.id" class="pf-badge pf-badge--like" :class="{ 'is-dragging': dragging === 'react' }" :allow="takeClick"
        @pointerdown="onDown($event, 'react')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onBadgeKey($event, 'react')"
      />
      <button
        v-if="canComment" type="button" class="pf-badge pf-badge--comments" :class="{ 'is-dragging': dragging === 'react', 'is-on': commentsOpen }"
        :aria-expanded="commentsOpen" :aria-label="`${t('comments')} ${reactions?.of(project.id)?.comments ?? ''}`.trim()" :title="t('comments')"
        @pointerdown="onDown($event, 'react')" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp"
        @click="onBadgeClick($event, 'react')" @keydown="onBadgeKey($event, 'react')"
      >
        <Icon name="comment" />
      </button>
    </div>

    <!-- 배지를 옮길 수 있다는 안내: 확인을 누를 때까지 -->
    <Transition name="pf-copied">
      <div v-if="tipSpot" class="pf-dragtip" :class="{ 'is-side': tipSpot.side, 'is-flip': tipSpot.flip }" :style="tipSpot.style" role="status">
        <span>{{ t('dragTip') }}</span>
        <button type="button" @click="closeTip">{{ t('gotIt') }}</button>
      </div>
    </Transition>

    <!-- 고른 작업일지: 메인 창 위에 겹쳐 뜬다 -->
    <!-- 일지 창: 열고 닫을 때는 바깥 Transition, 일지끼리 넘길 때는 안쪽 Transition 이 필름처럼 가로로 민다.
         창 자체는 계속 떠 있어서 넘기는 동안 아래의 README/화면이 비치지 않는다 -->
    <Transition name="pf-logpane">
      <section v-if="activeLog && shownLog" ref="logPane" class="pf-pane pf-pane--log is-main" aria-labelledby="log-title">
        <div class="pf-logfilm" :class="{ 'is-sliding': logSliding }">
          <Transition :name="`pf-logslide-${logDir}`" @before-enter="logSliding = true" @after-enter="logSliding = false" @enter-cancelled="logSliding = false">
            <div :key="shownLog.id" class="pf-logframe">
              <div class="pf-pane__body pf-readme">
                <LogPanel :log="shownLog" />
              </div>
            </div>
          </Transition>
        </div>
        <button type="button" class="pf-btn pf-btn--float pf-log-close" @click="logId = 0"><Icon name="close" />{{ t('closeLog') }}</button>
      </section>
    </Transition>
  </div>
  </div>
</template>
