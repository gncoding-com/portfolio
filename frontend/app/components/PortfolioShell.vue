<script setup lang="ts">
// 메인 화면은 세 열이다: 왼쪽 프로젝트 이름, 가운데 썸네일 띠, 오른쪽 지금 보는 프로젝트 설명.
// 갤러리 → 상세: 고르지 않은 카드는 구겨져 별똥별로 사이드바에 꽂히고, 그 뒤 고른 카드가 커지며 상세 화면이 된다 (utils/starfall.ts).
// 상세 → 메인: 상세가 사라지고 메인의 세 열(이름 / 썸네일 / 설명)이 떠오른다.
import { gsap } from 'gsap'
import type { HomeView, Project } from '~~/shared/types'
import type { PanelBox } from './CommentsPanel.vue'

if (import.meta.client) setupMotion()

const props = defineProps<{ user: string }>() // 닉네임 (/<닉네임>). 사람이 바뀌면 app.vue 가 새로 그린다
const home = sitePath(props.user)
const route = useRoute()
const t = useT()
const { withLang, fixed } = useLang()
const homeTo = computed(() => ({ path: home, query: withLang() }))
const router = useRouter()
const { data } = await usePortfolio(props.user)
const projects = computed(() => data.value?.projects ?? [])
// 방문자 수: 화면이 열리면 한 번 알리고, 돌아온 숫자를 이메일 위에 보여 준다. 백엔드가 없는 정적 사이트에는 없다
// 인스타그램에 붙인 주소(/<닉네임>/insta)로 왔으면 함께 알린다. 주소는 곧 메인 주소로 바뀌므로 먼저 적어 둔다 (pages/[user]/index.vue)
const source = /\/insta\/?$/i.test(route.path) ? 'insta' : undefined
/** 앞 화면의 도메인. 경로와 검색어는 보내지 않고, 이 사이트 안에서 옮겨 온 것은 뺀다 */
function referrerHost() {
  const host = document.referrer.match(/^[a-z][\w+.-]*:\/\/([^/?#:]+)/i)?.[1]
  return host === window.location.hostname ? undefined : host
}
const visits = ref<{ today: number; total: number } | null>(null)
onMounted(async () => {
  if (!fixed && data.value) visits.value = await $fetch<{ today: number; total: number }>(`/api/users/${encodeURIComponent(props.user)}/visits`, { method: 'POST', query: { from: source, ref: referrerHost() } }).catch(() => null)
})
const profile = computed(() => data.value?.profile)
const reactions = provideReactions(props.user, () => data.value?.site.show)
const siteTitles = computed(() => data.value?.site)

const routeSlug = computed(() => String(route.params.slug ?? ''))
// 화면에 보이는 상태. 전환 애니메이션 동안 route 보다 조금 늦게 바뀐다.
const view = ref<'gallery' | 'detail'>(routeSlug.value ? 'detail' : 'gallery')
const shownSlug = ref(routeSlug.value)
const current = computed<Project | null>(() => projects.value.find((p) => p.slug === shownSlug.value) ?? null)

onMounted(() => watch(() => (view.value === 'detail' ? current.value?.id : undefined), (id) => { if (id) reactions?.viewed(id) }, { immediate: true }))

const readmeClosed = computed(() => route.query.readme === 'closed')
// 목록/그리드에서 상세로 들어갈 때는 항상 README로 연다. 상세 안에서 다른 프로젝트로 옮길 때만 지금 보던 쪽을 유지한다.
const linkTo = (slug: string) => {
  const closed = view.value === 'detail' && readmeClosed.value
  return { path: `${home}/${slug}`, query: withLang(closed ? { readme: 'closed' } : {}) }
}

function setReadme(closed: boolean) {
  if (closed === readmeClosed.value) return
  router.replace({ query: { ...route.query, readme: closed ? 'closed' : undefined } })
}

// 상세의 연관 프로젝트: 같은 그룹에 묶인 것 (지금 것 포함, 나열 순서 그대로). 나 말고 더 있을 때만 보여준다.
const related = computed<Project[]>(() => {
  const id = current.value?.group?.id
  const list = id ? projects.value.filter((p) => p.group?.id === id) : []
  return list.length > 1 ? list : []
})
// 연관 줄을 펼친 그룹. 같은 그룹 안에서 프로젝트를 옮기는 동안에는 펼친 채로 두고, 다른 그룹이나 메인으로 가면 닫는다
const relatedFor = ref(0)
const relatedOpen = computed({
  get: () => !!relatedFor.value && relatedFor.value === current.value?.group?.id,
  set: (open) => { relatedFor.value = open ? current.value?.group?.id ?? 0 : 0 },
})
// 상세 오른쪽의 댓글 창. 프로젝트를 옮겨도 열린 채로 새 글의 댓글을 보여 주고, 메인으로 가면 닫는다
const commentsOpen = ref(false)
const commentsBox = ref<PanelBox | null>(null)
watch(commentsOpen, () => { commentsBox.value = null })
watch(view, (v) => { if (v === 'gallery') commentsOpen.value = false })
watch([() => current.value?.group?.id, view], ([id, v]) => { if (v === 'gallery' || id !== relatedFor.value) relatedFor.value = 0 })

// 메인 화면: 가운데 썸네일 띠를 스크롤하면 화면 가운데에 가장 가까운 프로젝트가 '지금 보는 프로젝트'가 된다.
const homeSlug = ref('')
const homeProject = computed<Project | null>(() => projects.value.find((p) => p.slug === homeSlug.value) ?? projects.value[0] ?? null)
const homeStack = (p: Project) => Object.values(p.stack ?? {}).flat().slice(0, 6)
const pad2 = (n: number) => String(n + 1).padStart(2, '0')
// 보기 방식: 리스트(이름 / 썸네일 / 설명 세 열) 또는 그리드(썸네일 카드 격자).
// 처음에는 주인이 관리 화면에서 고른 기본값으로 연다. 서버에서 그릴 때부터 기본값이라 화면이 깜빡이지 않는다.
// 보는 사람이 고른 방식은 사이트마다 브라우저에 "그때의 기본값:고른 방식"(예: grid:list)으로 기억한다.
// 기본값을 같이 적어 두어, 주인이 기본값을 바꾸면 예전 선택은 버리고 모두 새 기본값으로 시작한다.
const HOME_MODE_KEY = `pf:home-mode:${props.user.toLowerCase()}`
const defaultMode = computed<HomeView>(() => siteTitles.value?.homeView ?? 'list')
const homeMode = ref<HomeView>(defaultMode.value)
const homeEl = ref<HTMLElement>()
onMounted(() => {
  const [base, picked] = (localStorage.getItem(HOME_MODE_KEY) ?? '').split(':')
  if (base === defaultMode.value && (picked === 'list' || picked === 'grid')) homeMode.value = picked
})
// 리스트 ↔ 그리드 전환.
// 바꾸기 전과 후의 화면 위치를 재서, 모든 요소가 '지금 있는 자리'에서 출발해 새 자리로 한 번에 이어져 움직인다.
// - 썸네일: 같은 요소가 위치와 크기를 바꾸며 이동
// - 제목: 왼쪽 목록의 이름이 썸네일 아래 제목으로 날아가 합쳐지고, 반대로는 떨어져 나와 목록으로 돌아간다 (복제본이 이동)
// - 오른쪽 설명: 서서히 사라지고 서서히 나타난다
// - 머리말과 토글: 스크롤 위치가 바뀌어도 튀지 않게 같이 미끄러진다
let homeFlip: gsap.core.Timeline | null = null
const homeFlipping = ref(false) // 전환 중에는 CSS 전환을 끈다 (클래스는 Vue가 다시 쓰므로 반응형 값으로 붙인다)
const SWITCH = 0.85
type Box = { x: number, y: number, w: number, h: number }
const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
function ghostOf(src: HTMLElement, layer: HTMLElement) {
  const r = src.getBoundingClientRect(), cs = getComputedStyle(src)
  const g = src.cloneNode(true) as HTMLElement
  Object.assign(g.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0',
    font: cs.font, letterSpacing: cs.letterSpacing, color: cs.color, textAlign: cs.textAlign, lineHeight: cs.lineHeight,
    whiteSpace: cs.whiteSpace, transformOrigin: '0 0', pointerEvents: 'none', opacity: cs.opacity,
  })
  layer.appendChild(g)
  return g
}
// 보기 토글과 사이트(또는 썸네일)/블로그 토글은 같은 TextToggle (글자와 아이콘만, 파란색이 한 번 흘러간다)
const VIEWS = computed(() => [{ value: 'list', label: t('list'), icon: 'list' }, { value: 'grid', label: t('grid'), icon: 'grid' }] as const)
// 사이트 주소가 있으면 사이트를, 없으면 썸네일을 보여 주므로 이름도 그에 맞춘다
const panesOf = (p: Project) => {
  const site = p.embed === 'iframe'
  return [{ value: 'site', label: t(site ? 'site' : 'thumbnail'), icon: site ? 'globe' : 'image' }, { value: 'readme', label: t('blog'), icon: 'doc' }] as const
}

async function setHomeMode(mode: HomeView) {
  if (mode === homeMode.value) return
  localStorage.setItem(HOME_MODE_KEY, `${defaultMode.value}:${mode}`)
  const el = homeEl.value
  if (!el || reduced() || matchMedia('(max-width: 899px)').matches) { homeMode.value = mode; await nextTick(); pickHome(); return }
  homeFlip?.progress(1)
  const q = <T extends HTMLElement>(sel: string) => Array.from(el.querySelectorAll<T>(sel))
  const titleSel = (m: 'list' | 'grid') => (m === 'list' ? '.pf-index__name' : '.pf-reel__cap strong')

  // 1) 바꾸기 전 위치
  const items = q('.pf-reel__item')
  const intro = shell.value?.querySelector<HTMLElement>('.pf-intro') ?? null
  const toggle = el.querySelector<HTMLElement>('.pf-view')
  const before = {
    items: items.map((it) => ({ box: boxOf(it), opacity: Number(getComputedStyle(it).opacity) })),
    intro: intro ? boxOf(intro) : null,
    toggle: toggle ? boxOf(toggle) : null,
  }
  const layer = document.createElement('div')
  layer.className = 'pf-switch-layer'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)
  // 제목 복제본 (지금 모양 그대로), 사라질 글자들의 복제본
  const titleGhosts = q(titleSel(homeMode.value)).map((t) => ghostOf(t, layer))
  const fading = (homeMode.value === 'list' ? q('.pf-brief__inner, .pf-index__no') : q('.pf-reel__cap span')).map((t) => ghostOf(t, layer))

  // 2) 배치 바꾸기 (CSS 전환은 끄고, 스크롤 위치를 맞춘다)
  homeFlipping.value = true
  homeMode.value = mode
  // 리스트로 돌아오면 항상 첫 프로젝트부터 본다
  if (mode === 'list' && projects.value[0]) homeSlug.value = projects.value[0].slug
  await nextTick()
  window.scrollTo(0, 0)
  if (mode !== 'list') pickHome()
  await nextTick()

  // 3) 바꾼 뒤 위치를 (아무것도 움직이기 전에) 한꺼번에 잰 다음, 각 요소를 '전 위치'에 놓고 출발시킨다
  const realTitles = q(titleSel(mode))
  const after = {
    items: items.map((it) => { const cs = getComputedStyle(it); return { box: boxOf(it), opacity: Number(cs.opacity), scale: new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform).a || 1 } }),
    titles: realTitles.map((t) => { const cs = getComputedStyle(t); return { box: boxOf(t), fontSize: parseFloat(cs.fontSize), color: cs.color } }),
    intro: intro ? boxOf(intro) : null,
    toggle: toggle ? boxOf(toggle) : null,
  }
  const ease = 'switch'
  const tl = gsap.timeline({
    defaults: { duration: SWITCH, ease },
    onComplete: () => {
      layer.remove()
      gsap.set([...items, ...q('.pf-index__name, .pf-reel__cap, .pf-reel__cap strong, .pf-reel__cap span, .pf-brief, .pf-index__no'), intro, toggle].filter(Boolean), { clearProps: 'all' })
      // 인라인 변형을 지운 직후에 CSS 전환을 다시 켜면 그 차이가 전환으로 재생되어 튄다. 두 프레임 뒤에 켠다.
      requestAnimationFrame(() => requestAnimationFrame(() => { homeFlipping.value = false }))
      homeFlip = null
    },
  })
  homeFlip = tl

  items.forEach((it, i) => {
    const b = before.items[i]!
    const { box: a, opacity: o1, scale: s1 } = after.items[i]! // s1: 최종 CSS 배율 (리스트의 비활성 썸네일은 0.7)
    // 변형이 없을 때의 배치 상자 (CSS 배율은 가운데 기준). 왼쪽 위를 기준점으로 삼아 직접 옮긴다.
    const w0 = a.w / s1, h0 = a.h / s1
    const x0 = a.x + a.w / 2 - w0 / 2, y0 = a.y + a.h / 2 - h0 / 2
    // 썸네일은 항목의 맨 위에 있으므로, 왼쪽 위와 폭을 맞추면 썸네일이 전 위치와 정확히 겹친다
    tl.fromTo(it,
      { transformOrigin: '0 0', x: b.box.x - x0, y: b.box.y - y0, scale: b.box.w / w0, opacity: b.opacity, zIndex: 2 },
      { x: a.x - x0, y: a.y - y0, scale: s1, opacity: o1 }, 0)
  })

  // 제목: 복제본이 새 제목 자리로 이동하며 글자 크기와 색이 바뀐다. 진짜 제목은 끝날 때 나타난다.
  gsap.set(realTitles, { opacity: 0 })
  titleGhosts.forEach((g, i) => {
    const target = realTitles[i]
    if (!target) { tl.to(g, { opacity: 0, duration: 0.3 }, 0); return }
    const from = boxOf(g), to = after.titles[i]!
    const k = to.fontSize / parseFloat(getComputedStyle(g).fontSize)
    g.style.width = 'max-content'
    tl.to(g, { x: to.box.x - from.x, y: to.box.y - from.y, scale: k, color: to.color, opacity: 1 }, 0)
    tl.set(target, { opacity: 1 }, SWITCH)
    tl.set(g, { opacity: 0 }, SWITCH)
  })
  // 사라지는 글자는 서서히, 새로 생기는 글자는 썸네일이 자리 잡을 즈음 서서히
  tl.to(fading, { opacity: 0, duration: 0.5, ease: 'none' }, 0)
  // 목록의 번호는 움직이지 않는다: 처음부터 첫 줄에만 보인다
  const appearing = mode === 'list' ? q('.pf-brief') : q('.pf-reel__cap span')
  tl.fromTo(appearing, { opacity: 0 }, { opacity: 1, duration: 0.55, ease: 'none' }, SWITCH * 0.45)

  // 머리말과 토글은 스크롤이 바뀐 만큼 미끄러진다
  if (intro && before.intro && after.intro) tl.fromTo(intro, { y: before.intro.y - after.intro.y }, { y: 0 }, 0)
  if (toggle && before.toggle && after.toggle) tl.fromTo(toggle, { x: before.toggle.x - after.toggle.x, y: before.toggle.y - after.toggle.y }, { x: 0, y: 0 }, 0)
}

let homeRaf = 0
function pickHome() {
  homeRaf = 0
  if (view.value !== 'gallery' || homeFlip) return // 전환 중에는 썸네일이 움직이고 있어 위치로 고를 수 없다
  const mid = window.innerHeight / 2
  let best = '', bestD = Infinity
  document.querySelectorAll<HTMLElement>('.pf-reel__item').forEach((el) => {
    const r = el.getBoundingClientRect()
    const d = Math.abs(r.top + r.height / 2 - mid)
    if (d < bestD) { bestD = d; best = el.dataset.slug ?? '' }
  })
  if (best) homeSlug.value = best
}
const onHomeScroll = () => { if (!homeRaf) homeRaf = requestAnimationFrame(pickHome) }
onMounted(() => {
  pickHome()
  window.addEventListener('scroll', onHomeScroll, { passive: true })
  window.addEventListener('resize', onHomeScroll)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onHomeScroll)
  window.removeEventListener('resize', onHomeScroll)
})
// 왼쪽 이름을 누르면 상세로 가지 않고, 그 프로젝트의 썸네일을 화면 가운데로 스크롤한다. 상세는 썸네일이나 '자세히 보기'로 들어간다.
function onIndexClick(slug: string) {
  document.querySelector<HTMLElement>(`.pf-reel__item[data-slug="${slug}"]`)?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' })
}

const shell = ref<HTMLElement>()
const listBg = ref<HTMLElement>()
const detailEl = ref<HTMLElement>()
let active: gsap.core.Timeline | null = null
const animating = ref(false)
const reduced = prefersReducedMotion

function focusAfter(toDetail: boolean, prevSlug: string) {
  nextTick(() => {
    if (toDetail) {
      const el = readmeClosed.value ? document.querySelector<HTMLElement>('#viewport-title') : document.querySelector<HTMLElement>('#readme-title')
      el?.focus({ preventScroll: true })
    } else {
      document.querySelector<HTMLElement>(`.pf-reel__item[data-slug="${prevSlug}"]`)?.focus({ preventScroll: true })
    }
  })
}

async function transition(toDetail: boolean, slug: string) {
  const prevSlug = shownSlug.value
  if (active) { active.progress(1); active = null }

  if (reduced()) {
    // 동작 줄이기: 이동 없이 150ms 페이드만
    await gsap.to(shell.value!, { opacity: 0, duration: 0.075 })
    view.value = toDetail ? 'detail' : 'gallery'
    if (toDetail) shownSlug.value = slug
    await nextTick()
    window.scrollTo(0, 0)
    gsap.to(shell.value!, { opacity: 1, duration: 0.075 })
    focusAfter(toDetail, prevSlug)
    return
  }

  const cards = gsap.utils.toArray<HTMLElement>('.pf-reel__item', shell.value!)
  const clicked = projects.value.findIndex((p) => p.slug === (toDetail ? slug : prevSlug))

  if (toDetail) {
    const from = cards.map((c) => c.getBoundingClientRect())
    view.value = 'detail'
    shownSlug.value = slug
    await nextTick()
    window.scrollTo(0, 0)
    animating.value = true
    const tl = gsap.timeline({ defaults: { ease: 'quint' }, onComplete: () => { active = null; animating.value = false; focusAfter(true, prevSlug) } })
    active = tl
    const items = gsap.utils.toArray<HTMLElement>('.pf-card', shell.value!)
    gsap.set(items, { opacity: 0 })
    const mainPane = shell.value!.querySelector<HTMLElement>('.pf-pane.is-main')
    const badges = shell.value!.querySelectorAll('.pf-stage__badge, .pf-pill')
    const flights = items.map((item, i) => ({
      from: from[i]!, to: item.getBoundingClientRect(), item,
      color: randomNeon(), thumb: projects.value[i]?.thumbnail ?? '', delay: 0, extra: randomExtra(),
    }))
    // 고른 카드는 남아서 커지고, 나머지는 구겨져 별똥별로 날아간다 (70ms 간격으로 출발)
    const hero = clicked >= 0 && mainPane ? { ...flights[clicked]!, to: mainPane.getBoundingClientRect(), slide: !readmeClosed.value } : null
    const stars = flights.filter((_, i) => i !== clicked || !hero)
    stars.forEach((s, n) => { s.delay = Math.min(n * 0.07, 0.35) })
    const fx = addStarfall(tl, stars, hero)
    tl.eventCallback('onComplete', () => { fx.done(); active = null; animating.value = false; focusAfter(true, prevSlug) })
    if (listBg.value) {
      // 데스크톱은 좌측 패널이 옆으로, 모바일은 상단 탭 바가 아래로 펼쳐진다
      const axis = matchMedia('(max-width: 767px)').matches ? 'scaleY' : 'scaleX'
      tl.fromTo(listBg.value, { [axis]: 0 }, { [axis]: 1, duration: 0.5, clearProps: 'transform' }, 0.1)
    }
    tl.fromTo('.pf-nav__all', { opacity: 0 }, { opacity: 1, duration: 0.3, clearProps: 'opacity' }, 0.3)
    // 커지는 카드 아래에서 실제 상세 화면이 겹쳐 나타나고, 배지가 이어서 자리 잡는다
    if (mainPane) {
      gsap.set(mainPane, { opacity: 0 })
      // README가 메인이면: 화면이 오른쪽으로 밀려 나가는 동안 README가 왼쪽에서 살짝 따라 들어온다. 화면이 메인이면 그 자리에서 겹쳐 나타난다.
      if (fx.slide) {
        // 화면이 자리를 다 덮은 뒤에야 README를 켠다 (커지는 동안 뒤로 비치지 않게)
        tl.set(mainPane, { opacity: 1, x: -48 }, fx.reveal - 0.05)
        tl.to(mainPane, { x: 0, duration: 0.7, ease: 'inout', clearProps: 'opacity,transform' }, fx.reveal)
      }
      else tl.fromTo(mainPane, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.35, ease: 'out', clearProps: 'opacity,transform' }, fx.heroStart + 0.2)
    }
    if (badges.length) { gsap.set(badges, { opacity: 0 }); tl.fromTo(badges, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.25, stagger: 0.05, ease: 'out', clearProps: 'opacity,transform' }, fx.slide ? fx.heroEnd - 0.25 : fx.heroStart + 0.45) }
    return
  }

  // 상세 → 메인: 상세가 사라지고, 메인의 세 열이 차례로 떠오른다. 보던 프로젝트가 가운데에 온다.
  if (detailEl.value) await gsap.to(detailEl.value, { opacity: 0, duration: 0.18, ease: 'quint' })
  view.value = 'gallery'
  await nextTick()
  document.querySelector<HTMLElement>(`.pf-reel__item[data-slug="${prevSlug}"]`)?.scrollIntoView({ block: 'center' })
  pickHome()
  animating.value = true
  const tl = gsap.timeline({ defaults: { ease: 'quint' }, onComplete: () => { active = null; animating.value = false; focusAfter(false, prevSlug) } })
  active = tl
  tl.fromTo('.pf-intro, .pf-toplinks', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.4, clearProps: 'opacity,transform' }, 0)
  tl.fromTo('.pf-reel', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, clearProps: 'opacity,transform' }, 0.05)
  tl.fromTo('.pf-index, .pf-brief', { opacity: 0 }, { opacity: 1, duration: 0.4, clearProps: 'opacity' }, 0.2)
}

// 사이드바에서 다른 프로젝트를 고르면, 사이에 있는 프로젝트들을 필름 넘기듯 위아래로 스쳐 지나간다.
// 지금 화면과 새 화면은 실제 DOM을 복제해 띠에 붙이고, 사이 프로젝트는 썸네일과 제목으로 그린다.
let film: gsap.core.Timeline | null = null
function cloneFrame(src: HTMLElement) {
  const c = src.cloneNode(true) as HTMLElement
  c.querySelectorAll('iframe:not(.pf-htmlframe)').forEach((f) => { const d = document.createElement('div'); d.className = 'pf-film__iframe'; f.replaceWith(d) })
  c.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  // 스크롤 위치를 그대로 옮긴다
  const a = src.querySelectorAll<HTMLElement>('*'), b = c.querySelectorAll<HTMLElement>('*')
  const scrolls: [HTMLElement, number, number][] = []
  a.forEach((el, i) => { if ((el.scrollTop > 0 || el.scrollLeft > 0) && b[i]) scrolls.push([b[i]!, el.scrollLeft, el.scrollTop]) })
  return { el: c, restore: () => scrolls.forEach(([el, x, y]) => { el.scrollLeft = x; el.scrollTop = y }) }
}
function midFrame(p: Project) {
  const d = document.createElement('div')
  d.className = 'pf-film__card'
  const head = document.createElement('div')
  const h = document.createElement('h2'); h.textContent = p.title
  const sum = document.createElement('p'); sum.textContent = p.summary ?? ''
  head.append(h, sum)
  const img = document.createElement('img'); img.src = p.thumbnail; img.alt = ''
  d.append(head, img)
  return d
}
async function filmTo(slug: string) {
  const i0 = projects.value.findIndex((p) => p.slug === shownSlug.value)
  const i1 = projects.value.findIndex((p) => p.slug === slug)
  const host = detailEl.value
  const srcA = host?.querySelector<HTMLElement>('.pf-detail__inner')
  if (film) { film.progress(1); film = null }
  if (!host || !srcA || i0 < 0 || i1 < 0 || i0 === i1 || reduced()) { shownSlug.value = slug; return }

  const r = srcA.getBoundingClientRect()
  const A = cloneFrame(srcA)
  const GAP = 28
  const box = document.createElement('div')
  box.className = 'pf-film'
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
  box.style.setProperty('--film-gap', `${GAP}px`)
  const strip = document.createElement('div')
  strip.className = 'pf-film__strip'
  box.appendChild(strip)
  const frameOf = (el: HTMLElement) => {
    const fr = document.createElement('div')
    fr.className = 'pf-film__frame'
    fr.style.height = `${r.height}px`
    fr.appendChild(el)
    return fr
  }
  // 새 화면이 준비되는 동안 지금 화면의 복제본을 먼저 띄워 빈 화면이 보이지 않게 한다
  const frA = frameOf(A.el)
  strip.appendChild(frA)
  document.body.appendChild(box)
  A.restore()

  shownSlug.value = slug
  await nextTick()
  const srcB = host.querySelector<HTMLElement>('.pf-detail__inner')
  if (!srcB) { box.remove(); return }
  srcB.style.visibility = 'hidden'
  // 구성도(mermaid)가 그려진 뒤에 복제해야 띠에서 빈칸으로 보이지 않는다 (최대 300ms 기다림)
  for (let w = 0; w < 300 && srcB.querySelector('.mermaid:not([data-processed])'); w += 30) await new Promise((r) => setTimeout(r, 30))
  const B = cloneFrame(srcB)
  B.el.style.visibility = ''

  const dir = i1 > i0 ? 1 : -1
  const mids: Project[] = []
  for (let i = i0 + dir; i !== i1; i += dir) mids.push(projects.value[i]!)
  // 띠는 위에서 아래 순서: 내려가면 [지금, 사이..., 새], 올라가면 [새, 사이(가까운 순)..., 지금]
  const midFrames = mids.map((p) => frameOf(midFrame(p)))
  const frB = frameOf(B.el)
  if (dir > 0) strip.append(...midFrames, frB)
  else strip.prepend(frB, ...midFrames.reverse())
  B.restore()
  const frames = [frA, ...midFrames, frB]

  const step = r.height + GAP
  const span = (frames.length - 1) * step
  const fromY = dir > 0 ? 0 : -span, toY = dir > 0 ? -span : 0
  gsap.set(strip, { y: fromY })
  const done = () => { srcB.style.visibility = ''; box.remove(); film = null }
  film = gsap.timeline({ onComplete: done, onInterrupt: done })
  // 살짝 물러났다가(필름이 보이게), 사이 프로젝트 수만큼 길게 넘기고, 다시 제자리로
  film.to(box, { scale: 0.94, duration: 0.2, ease: 'out' }, 0)
  film.fromTo(strip, { y: fromY }, { y: toY, duration: 0.45 + 0.14 * mids.length, ease: 'inout' }, 0.08)
  film.to(box, { scale: 1, duration: 0.24, ease: 'out' }, '>-0.12')
}

watch(routeSlug, (slug) => {
  if (!import.meta.client) return
  const toDetail = !!slug && projects.value.some((p) => p.slug === slug)
  if (toDetail && view.value === 'detail') { filmTo(slug); return } // 레이아웃 그대로, 필름 넘기듯 이동
  if (!toDetail && view.value === 'gallery') return
  transition(toDetail, slug)
})

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || view.value !== 'detail') return
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable]')) return
  // README가 메인이면 사이트를 메인으로, 사이트가 메인이면(또는 사이트가 없으면) 갤러리로
  if (!readmeClosed.value && current.value?.embed !== 'none') { markInstant(); setReadme(true) }
  else router.push(homeTo.value)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div ref="shell" class="pf" :class="[view === 'detail' ? 'pf--detail' : 'pf--gallery', { 'is-animating': animating, 'has-insta': profile?.instagram }]">
    <header v-if="view === 'gallery'" class="pf-intro">
      <div class="pf-intro__text">
        <h1 class="pf-intro__name"><DotText :text="siteTitles?.title || t('portfolio')" /></h1>
        <p v-if="siteTitles?.subTitle" class="pf-intro__lead"><DotText :text="siteTitles.subTitle" /></p>
      </div>
      <LangFlag />
    </header>
    <!-- 연락처: 그리드에서는 GitHub 과 메일이 한 줄, 리스트로 바뀌면 GitHub 이 메일 아래로 미끄러져 내려간다. 그리드로 돌아갈 때는 다른 요소의 전환이 끝난 뒤(homeFlipping 해제)에 올라간다. 스크롤해도 리스트/그리드 토글과 같은 줄에 붙어 있다 (높이 0인 sticky 줄 안에 띄운다). 인스타그램이 있으면 방문자 수와 메일 사이에 한 줄이 들어가고, 메일과 토글이 같이 그만큼 내려간다 (--row-y) -->
    <div v-if="view === 'gallery'" class="pf-toplinks">
      <p v-if="!fixed" class="pf-visits" :class="{ 'is-ready': visits }">{{ t('visitors') }} <template v-if="visits">{{ t('today') }} - <b>{{ visits.today }}</b> / {{ t('total') }} - <b>{{ visits.total }}</b></template></p>
      <nav class="pf-intro__links" :class="{ 'is-pair': profile?.github && profile?.email, 'is-list': homeMode === 'list' || homeFlipping }" :aria-label="t('contact')">
        <a v-if="profile?.instagram" class="pf-intro__insta" :aria-label="profile.instagramId ? `Instagram @${profile.instagramId}` : undefined" :href="profile.instagram" target="_blank" rel="noopener noreferrer"><Icon name="instagram" />{{ profile.instagramId ? `@${profile.instagramId}` : 'Instagram' }}</a>
        <CopyText v-if="profile?.email" :text="profile.email" icon="mail" />
        <a v-if="profile?.github" class="pf-intro__github" :href="profile.github" target="_blank" rel="noopener noreferrer"><Icon name="github" />GitHub</a>
      </nav>
    </div>

    <div v-if="view === 'detail'" ref="listBg" class="pf-listbg" aria-hidden="true" />

    <p v-if="view === 'gallery' && !projects.length" class="pf-empty">{{ t('empty') }}</p>
    <section v-if="view === 'gallery' && projects.length" ref="homeEl" class="pf-home" :class="{ 'is-grid': homeMode === 'grid', 'is-flipping': homeFlipping }" :aria-label="t('projects')">
      <nav class="pf-index" :aria-label="t('projectNames')">
        <TextToggle :model-value="homeMode" :options="VIEWS" :label="t('viewMode')" @update:model-value="setHomeMode" />
        <ol>
          <li v-for="(p, i) in projects" :key="p.slug" :class="{ 'is-active': p.slug === homeProject?.slug }">
            <button type="button" class="pf-index__link" :aria-current="p.slug === homeProject?.slug ? 'true' : undefined" @click="onIndexClick(p.slug)">
              <span class="pf-index__name">{{ p.title }}</span><sup class="pf-index__no">{{ pad2(i) }}</sup>
            </button>
          </li>
        </ol>
      </nav>

      <div class="pf-reel">
        <NuxtLink v-for="p in projects" :key="p.slug" :to="linkTo(p.slug)" class="pf-reel__item" :class="{ 'is-active': p.slug === homeProject?.slug }" :data-slug="p.slug" :aria-label="`${p.title}${p.group ? `, ${p.group.title} ${t('group')}` : ''}, ${t('more')}`">
          <span class="pf-reel__thumb"><img :src="p.thumbnail" alt="" loading="lazy" decoding="async" width="1600" height="1000"><span v-if="p.group" class="pf-reel__group"><Icon name="link" /><b>{{ p.group.title }}</b></span><LikeButton v-if="reactions?.show.value.likes" :id="p.id" class="pf-reel__like" /></span>
          <span class="pf-reel__cap"><strong>{{ p.title }}</strong><span>{{ p.summary }}</span><PostCounts :id="p.id" /></span>
        </NuxtLink>
      </div>

      <aside class="pf-brief" aria-live="polite">
        <Transition name="pf-brief" mode="out-in">
          <div v-if="homeProject" :key="homeProject.slug" class="pf-brief__inner">
            <h2 class="pf-brief__title">{{ homeProject.title }}</h2>
            <p v-if="homeProject.summary" class="pf-brief__lead">{{ homeProject.summary }}</p>
            <p class="pf-brief__meta">{{ homeProject.categories.join(' · ') }}</p>
            <PostCounts :id="homeProject.id" />
            <ul v-if="homeStack(homeProject).length" class="pf-brief__stack">
              <li v-for="t in homeStack(homeProject)" :key="t">#{{ t }}</li>
            </ul>
            <NuxtLink :to="linkTo(homeProject.slug)" class="pf-brief__more">{{ t('more') }}<Icon name="external" /></NuxtLink>
          </div>
        </Transition>
      </aside>
    </section>

    <nav v-if="view === 'detail'" class="pf-nav" :aria-label="t('projects')">
      <div class="pf-nav__top">
        <NuxtLink :to="homeTo" class="pf-nav__all"><Icon name="grid" />{{ t('all') }}</NuxtLink>
        <LangFlag />
      </div>
      <ul class="pf-cards">
        <li v-for="p in projects" :key="p.slug" class="pf-card" :class="{ 'is-current': p.slug === shownSlug }" :data-slug="p.slug">
          <NuxtLink :to="linkTo(p.slug)" class="pf-card__link" :aria-current="p.slug === shownSlug ? 'page' : undefined">
            <span class="pf-card__title">{{ p.title }}</span>
          </NuxtLink>
          <TextToggle
            v-if="p.slug === shownSlug && p.embed !== 'none'" class="pf-mode" :model-value="readmeClosed ? 'site' : 'readme'" :options="panesOf(p)"
            :label="`${p.title} ${t('switchView')}`" @update:model-value="setReadme($event === 'site')"
          />
        </li>
      </ul>
    </nav>

    <main v-if="view === 'detail' && current" ref="detailEl" class="pf-detail">
      <div :key="current.slug" class="pf-detail__inner">
        <DetailStage :project="current" :main="readmeClosed ? 'site' : 'readme'" @swap="setReadme(!readmeClosed)" :related="related" :link-to="linkTo" v-model:related-open="relatedOpen" v-model:comments-open="commentsOpen" :avoid="commentsOpen ? commentsBox : null" />
      </div>
    </main>
    <Transition name="pf-cmspanel">
      <CommentsPanel
        v-if="commentsOpen && view === 'detail' && current && reactions" :id="current.id" :title="current.title" :likes="reactions.show.value.likes" place="detail" @box="commentsBox = $event"
        @close="commentsOpen = false" @count="reactions.setComments(current.id, $event)"
      />
    </Transition>
  </div>
</template>
