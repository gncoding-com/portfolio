import type { Ref } from 'vue'

/**
 * 세로 목록을 끌어서 순서를 바꾼다. 끄는 동안에는 items 만 바꾸고, 놓았을 때 순서가 달라졌으면 save 를 부른다.
 * 줄에는 data-id 를 붙인다. 순서가 바뀐 줄이 미끄러지는 움직임은 Vue 의 <TransitionGroup> (move 클래스) 이 맡는다.
 */
export function useRowDrag<T extends { id: number }>(o: { list: () => HTMLElement | null; items: Ref<T[]>; busy: () => boolean; save: () => void }) {
  const drag = reactive({ id: 0, active: false, settling: 0 })
  let start = { y: 0, pointer: 0, before: '', grab: 0 }
  let lastY = 0
  let skipClick = false
  const rowEls = () => [...(o.list()?.children ?? [])] as HTMLElement[]
  const rowOf = (id: number) => rowEls().find((el) => Number(el.dataset.id) === id)
  const shiftOf = (el: HTMLElement) => Number.parseFloat(el.style.translate.split(' ')[1] ?? '0') || 0
  const orderKey = () => o.items.value.map((p) => p.id).join(',')

  // 끄는 줄은 포인터를 따라다닌다. 줄의 원래 자리와 포인터 사이의 차이만큼 옮긴다.
  function follow() {
    const el = rowOf(drag.id), list = o.list()
    if (!el || !list) return
    const home = el.getBoundingClientRect().top - shiftOf(el)
    const box = list.getBoundingClientRect()
    const top = Math.min(Math.max(lastY - start.grab, box.top - 12), box.bottom - el.offsetHeight + 12)
    el.style.translate = `0 ${top - home}px`
  }
  function reorder(from: number, to: number) {
    const next = [...o.items.value]
    const [it] = next.splice(from, 1)
    next.splice(to, 0, it!)
    o.items.value = next
    return nextTick(() => { if (drag.id) follow() })
  }

  function onDown(e: PointerEvent, id: number) {
    const row = rowOf(id)
    if (e.button !== 0 || !row || o.busy() || o.items.value.length < 2) return
    drag.id = id; drag.active = false
    start = { y: e.clientY, pointer: e.pointerId, before: orderKey(), grab: e.clientY - row.getBoundingClientRect().top }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    scroller = findScroller()
    if (scroller) raf = requestAnimationFrame(autoScroll)
  }
  function onMove(e: PointerEvent) {
    if (e.pointerId !== start.pointer) return
    if (!drag.active) {
      if (Math.abs(e.clientY - start.y) < 5) return
      drag.active = true
    }
    e.preventDefault()
    lastY = e.clientY
    place()
  }
  /** 끄는 줄을 포인터에 맞추고, 다른 줄을 넘어갔으면 순서를 바꾼다 */
  function place() {
    follow()
    const rows = rowEls()
    const from = o.items.value.findIndex((p) => p.id === drag.id)
    const me = rows[from]
    if (from < 0 || !me) return
    // 끄는 줄의 가운데가 다른 줄의 가운데를 넘어가면 그 자리로 옮긴다.
    // 다른 줄은 미끄러지는 중일 수 있어서, 움직임이 끝난 자리(offsetTop)로 비교한다.
    const list = o.list()!
    const listTop = list.getBoundingClientRect().top - list.offsetTop
    const center = me.getBoundingClientRect().top + me.offsetHeight / 2
    let to = from
    for (let i = 0; i < rows.length; i++) {
      const mid = listTop + rows[i]!.offsetTop + rows[i]!.offsetHeight / 2
      if (i < from && center < mid) { to = i; break }
      if (i > from && center > mid) to = i
    }
    if (to !== from) reorder(from, to)
  }
  // 목록이 스크롤되는 상자 안에 있으면(댓글 창), 끄는 채로 위아래 끝에 대고 있을 때 저절로 넘긴다
  const EDGE = 36
  let scroller: HTMLElement | null = null
  let raf = 0
  function findScroller() {
    for (let el = o.list()?.parentElement ?? null; el && el !== document.body; el = el.parentElement) if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el
    return null
  }
  function autoScroll() {
    raf = requestAnimationFrame(autoScroll)
    if (!drag.active || !scroller) return
    const r = scroller.getBoundingClientRect()
    const over = lastY < r.top + EDGE ? lastY - r.top - EDGE : lastY > r.bottom - EDGE ? lastY - r.bottom + EDGE : 0
    if (!over) return
    const before = scroller.scrollTop
    scroller.scrollTop += Math.sign(over) * Math.min(Math.max(Math.abs(over) / 4, 1), 10)
    if (scroller.scrollTop !== before) place()
  }
  function stop() {
    cancelAnimationFrame(raf)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  function onUp(e: PointerEvent) {
    if (e.pointerId !== start.pointer) return
    stop()
    const changed = orderKey() !== start.before
    if (drag.active) {
      // 끈 직후의 클릭으로 링크가 열리지 않게 한다
      skipClick = true; setTimeout(() => { skipClick = false }, 0)
      // 놓으면 포인터 위치에서 제자리로 부드럽게 내려앉는다 (CSS transition, is-settling)
      const id = drag.id, el = rowOf(id)
      if (el && Math.abs(shiftOf(el)) > 0.5) {
        drag.settling = id
        requestAnimationFrame(() => { el.style.translate = '' })
        setTimeout(() => { if (drag.settling === id) drag.settling = 0 }, 320)
      } else if (el) el.style.translate = ''
    }
    drag.id = 0; drag.active = false
    if (changed) o.save()
  }
  /** 키보드: 위/아래 화살표로 옮긴다. 옮긴 뒤 focus(줄) 에 초점을 준다 */
  function onKey(e: KeyboardEvent, id: number, focus: (row: HTMLElement) => HTMLElement | null = (row) => row) {
    if (e.target !== e.currentTarget || o.busy()) return
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!d) return
    const from = o.items.value.findIndex((p) => p.id === id), to = from + d
    if (from < 0 || to < 0 || to >= o.items.value.length) return
    e.preventDefault()
    reorder(from, to).then(() => { const row = rowEls()[to]; if (row) focus(row)?.focus() })
    o.save()
  }
  const onClick = (e: MouseEvent) => { if (skipClick) { e.preventDefault(); e.stopPropagation() } }
  onBeforeUnmount(stop)
  return { drag, onDown, onKey, onClick }
}
