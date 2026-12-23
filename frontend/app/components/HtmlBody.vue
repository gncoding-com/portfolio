<script setup lang="ts">
// 프로젝트와 작업일지의 본문. 보통은 사이트의 글 모양으로 그린다.
// 자기 스타일(style 태그나 속성)을 가진 html(framed)은 iframe 안에 그려서, 글의 스타일이 사이트에 번지지 않고 글의 화면 폭 조건도 본문 폭에 맞게 한다.
// 보통은 sandbox 에 allow-scripts 가 없어 스크립트가 돌지 않고, allow-same-origin 으로 내용 높이를 밖에서 잰다.
// 스크립트가 있는 글(scripted)은 반대로 allow-scripts 만 주고 allow-same-origin 은 절대 함께 주지 않는다: 스크립트가 돌아도 이 사이트의 쿠키와 화면에 닿지 못한다.
// 이때는 밖에서 높이를 잴 수 없으므로 안에서 재서 알려 준다.
import { FIELD, FRAME_POINTER, HOT, type FramePointer } from '~/utils/pointer'

const props = defineProps<{ html: string; framed: boolean; scripted?: boolean; title: string }>()
const { lang } = useLang()
const t = useT()

// 글이 정하지 않은 것의 기본 모양. :where 라서 글의 스타일이 언제나 이긴다
const BASE = ':where(body){margin:0;font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.6;color:#191f28}:where(img){max-width:100%}'
// 줄바꿈을 \n 으로 맞춘다: 브라우저가 서버의 HTML 을 읽을 때 \r\n 을 \n 으로 바꾸므로, 그대로 두면 서버와 화면의 값이 달라진다
// 안에서 움직인 포인터를 알려서 별자리 커서가 이어지게 한다. 받는 쪽이 있을 때만(pfCursor) 기본 포인터를 숨긴다
const HIDE = `html,html *{cursor:none!important}html :is(${FIELD}){cursor:auto!important}`
const HOT_IN = `${HOT}, [onclick]`
const POINTER = `{let hidden=false;const at=e=>{if(e.pointerType!=="mouse"||!e.target.closest)return;const field=!!e.target.closest(${JSON.stringify(FIELD)});parent.postMessage({pfPointer:{x:e.clientX,y:e.clientY,at:performance.timeOrigin+e.timeStamp,field,hot:!field&&!!e.target.closest(${JSON.stringify(HOT_IN)})},hidden},"*")};for(const n of ["pointermove","pointerover"])addEventListener(n,at,{passive:true,capture:true});document.addEventListener("mouseout",e=>{if(!e.relatedTarget)parent.postMessage({pfPointer:null},"*")});addEventListener("message",e=>{if(e.source!==parent||!e.data||!e.data.pfCursor||hidden)return;hidden=true;const s=document.createElement("style");s.textContent=${JSON.stringify(HIDE)};document.head.append(s)})}`
// 내용의 높이가 바뀔 때마다 알린다. --pf-vh 는 바깥 화면 높이의 1%
const REPORT = `<script>(()=>{let last=0;const send=()=>{const b=document.body;if(!b)return;const s=getComputedStyle(b),h=Math.ceil(Math.max(b.scrollHeight,b.offsetHeight)+parseFloat(s.marginTop)+parseFloat(s.marginBottom));if(h!==last){last=h;parent.postMessage({pfHeight:h},"*")}};addEventListener("message",e=>{if(e.source!==parent)return;if(e.data&&e.data.pfVh)document.documentElement.style.setProperty("--pf-vh",e.data.pfVh+"px");last=0;send()});${POINTER};addEventListener("load",send,true);addEventListener("DOMContentLoaded",()=>{new ResizeObserver(send).observe(document.body);send()})})()<\/script>`
const srcdoc = computed(() => `<!DOCTYPE html><html lang="${lang.value}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--pf-vh:8px}${BASE}</style>${props.scripted ? REPORT : ''}</head><body>${props.html}</body></html>`.replaceAll('\r\n', '\n'))
const box = ref<HTMLElement>()
const frame = ref<HTMLIFrameElement>()

/** 안쪽 스크롤이 생기지 않게 내용만큼 늘린다. 100vh 를 쓰는 글이 끝없이 커지지 않도록 높이를 0으로 두고 잰다 */
function fit() {
  const el = frame.value, root = el?.contentDocument?.documentElement
  if (!el || !root || !box.value) return
  box.value.style.minHeight = `${el.offsetHeight}px` // 재는 동안 바깥 스크롤 위치가 튀지 않게
  el.style.height = '0'
  const h = root.scrollHeight
  el.style.height = `${h}px`
  if (root.scrollHeight > h) el.style.height = `${root.scrollHeight}px`
  box.value.style.minHeight = ''
}
/** 스크립트가 있는 글이 알려 준 높이를 쓴다 */
const askHeight = () => frame.value?.contentWindow?.postMessage({ pfVh: window.innerHeight / 100 }, '*')
/** iframe 안의 자리를 바깥 화면의 자리로 바꿔 별자리 커서에 넘긴다. 커서가 꺼져 있으면 false */
function sendPointer(p: FramePointer) {
  if (!frame.value || !document.documentElement.classList.contains('has-pf-cursor')) return false
  const r = frame.value.getBoundingClientRect()
  window.dispatchEvent(new CustomEvent<FramePointer>(FRAME_POINTER, { detail: p && { ...p, x: r.left + p.x, y: r.top + p.y } }))
  return true
}
/** 스크립트가 없는 글은 안에서 알려 줄 수 없으므로 밖에서 직접 듣는다 */
let heard: Document | null = null
function listenPointer(doc: Document) {
  if (doc === heard) return
  heard = doc
  let hidden = false
  const at = (e: PointerEvent) => {
    const el = e.target as Element | null
    if (e.pointerType !== 'mouse' || !el?.closest) return
    const field = !!el.closest(FIELD)
    if (!sendPointer({ x: e.clientX, y: e.clientY, at: (doc.defaultView ?? window).performance.timeOrigin + e.timeStamp, field, hot: !field && !!el.closest(HOT_IN) }) || hidden) return
    hidden = true
    const s = doc.createElement('style')
    s.textContent = HIDE
    doc.head.append(s)
  }
  doc.addEventListener('pointermove', at, { passive: true })
  doc.addEventListener('pointerover', at, { passive: true })
  doc.addEventListener('mouseout', (e) => { if (!e.relatedTarget) sendPointer(null) })
}
function onMessage(e: MessageEvent) {
  if (props.scripted && frame.value && e.source === frame.value.contentWindow && e.data && 'pfPointer' in Object(e.data)) {
    const { pfPointer: p, hidden } = e.data as { pfPointer: FramePointer; hidden?: boolean }
    if (p && ![p.x, p.y, p.at].every(Number.isFinite)) return
    if (sendPointer(p) && p && !hidden) frame.value.contentWindow?.postMessage({ pfCursor: true }, '*')
    return
  }
  const h = Number((e.data as { pfHeight?: unknown } | null)?.pfHeight)
  if (!props.scripted || !frame.value || e.source !== frame.value.contentWindow || !(h > 0)) return
  frame.value.style.height = `${Math.min(h, 100_000)}px`
}
onMounted(() => { window.addEventListener('message', onMessage); if (props.scripted) askHeight() })
onBeforeUnmount(() => window.removeEventListener('message', onMessage))

function onLoad() {
  if (props.scripted) { askHeight(); return }
  const doc = frame.value?.contentDocument
  if (!doc) return
  listenPointer(doc)
  doc.documentElement.style.setProperty('--pf-vh', `${window.innerHeight / 100}px`)
  fit()
  // 늦게 뜨는 그림(loading=lazy)과 접었다 펴는 details 도 높이를 바꾼다
  doc.addEventListener('load', fit, true)
  doc.addEventListener('toggle', fit, true)
}

let width = 0
let ro: ResizeObserver | null = null
watch(box, (el) => {
  ro?.disconnect(); ro = null
  if (!el || props.scripted) return
  ro = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit() } })
  ro.observe(el)
  // 서버가 그려 준 iframe 은 여기까지 오기 전에 이미 다 떴을 수 있다
  if (frame.value?.contentDocument?.readyState === 'complete') onLoad()
}, { flush: 'post' })
onBeforeUnmount(() => ro?.disconnect())
</script>

<template>
  <div v-if="framed" ref="box" class="pf-rd-sec pf-rd-framed">
    <iframe :key="String(!!scripted)" ref="frame" class="pf-htmlframe" :srcdoc="srcdoc" :title="`${title} ${t('body')}`" :sandbox="`${scripted ? 'allow-scripts' : 'allow-same-origin'} allow-popups allow-popups-to-escape-sandbox`" @load="onLoad" />
  </div>
  <!-- 서버가 md 는 변환하고 html 은 위험한 태그를 걸러서 내려준다 -->
  <article v-else class="pf-rd-sec pf-prose pf-rd-body" v-html="html" />
</template>
