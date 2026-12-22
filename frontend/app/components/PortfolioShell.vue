<script setup lang="ts">
// 메인 화면은 세 열이다: 왼쪽 프로젝트 이름, 가운데 썸네일 띠, 오른쪽 지금 보는 프로젝트 설명.
// 갤러리 → 상세: 고르지 않은 카드는 구겨져 별똥별로 사이드바에 꽂히고, 그 뒤 고른 카드가 커지며 상세 화면이 된다 (utils/starfall.ts).
// 상세 → 메인: 상세가 사라지고 메인의 세 열(이름 / 썸네일 / 설명)이 떠오른다.
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import type { Project } from '~~/shared/types'

if (import.meta.client) setupMotion()

const route = useRoute()
const router = useRouter()
const { data } = await usePortfolio()
const projects = computed(() => data.value?.projects ?? [])
const profile = computed(() => data.value?.profile)

const routeSlug = computed(() => (route.path.startsWith('/projects/') ? String(route.params.slug ?? '') : ''))
// 화면에 보이는 상태. 전환 애니메이션 동안 route 보다 조금 늦게 바뀐다.
const view = ref<'gallery' | 'detail'>(routeSlug.value ? 'detail' : 'gallery')
const shownSlug = ref(routeSlug.value)
const current = computed<Project | null>(() => projects.value.find((p) => p.slug === shownSlug.value) ?? null)

const readmeClosed = computed(() => route.query.readme === 'closed')
const rememberClosed = ref(false)
onMounted(() => { rememberClosed.value = localStorage.getItem(README_KEY) === '1' })

const linkTo = (slug: string) => {
  const closed = view.value === 'detail' ? readmeClosed.value : rememberClosed.value
  return { path: `/projects/${slug}`, query: closed ? { readme: 'closed' } : {} }
}

function setReadme(closed: boolean) {
  if (closed === readmeClosed.value) return
  localStorage.setItem(README_KEY, closed ? '1' : '0')
  rememberClosed.value = closed
  router.replace({ query: { ...route.query, readme: closed ? 'closed' : undefined } })
}

// 메인 화면: 가운데 썸네일 띠를 스크롤하면 화면 가운데에 가장 가까운 프로젝트가 '지금 보는 프로젝트'가 된다.
const homeSlug = ref('')
const homeProject = computed<Project | null>(() => projects.value.find((p) => p.slug === homeSlug.value) ?? projects.value[0] ?? null)
const homeStack = (p: Project) => Object.values(p.stack ?? {}).flat().slice(0, 6)
const pad2 = (n: number) => String(n + 1).padStart(2, '0')
// 보기 방식: 리스트(이름 / 썸네일 / 설명 세 열) 또는 그리드(썸네일 카드 격자). 고른 방식은 브라우저에 기억한다.
const HOME_MODE_KEY = 'pf:home-mode'
const homeMode = ref<'list' | 'grid'>('list')
const homeEl = ref<HTMLElement>()
onMounted(() => { if (localStorage.getItem(HOME_MODE_KEY) === 'grid') homeMode.value = 'grid' })
let homeFlip: gsap.core.Timeline | null = null
async function setHomeMode(mode: 'list' | 'grid') {
  if (mode === homeMode.value) return
  localStorage.setItem(HOME_MODE_KEY, mode)
  const el = homeEl.value
  if (!el || reduced()) { homeMode.value = mode; await nextTick(); pickHome(); return }
  homeFlip?.progress(1)

  // 썸네일은 같은 요소라서, 지금 자리에서 새 자리로 미끄러지듯 옮겨 간다 (GSAP Flip).
  // 리스트에만 있는 이름·설명은 먼저 물러나고, 새 배치에만 있는 글자는 썸네일이 자리 잡을 즈음 떠오른다.
  const side = el.querySelectorAll('.pf-index ol, .pf-brief')
  if (mode === 'grid') await gsap.to(side, { opacity: 0, duration: 0.16, ease: 'quint' })
  const items = gsap.utils.toArray<HTMLElement>('.pf-reel__item', el)
  const state = Flip.getState(items, { props: 'opacity' })
  el.classList.add('is-flipping')
  homeMode.value = mode
  await nextTick()
  gsap.set(side, { clearProps: 'opacity' })
  if (mode === 'list') document.querySelector<HTMLElement>(`.pf-reel__item[data-slug="${homeSlug.value}"]`)?.scrollIntoView({ block: 'center' })
  else window.scrollTo(0, 0)
  pickHome()
  await nextTick()

  const tl = gsap.timeline({ onComplete: () => { el.classList.remove('is-flipping'); gsap.set(items, { clearProps: 'all' }); homeFlip = null } })
  homeFlip = tl
  tl.add(Flip.from(state, { duration: 0.65, ease: 'inout', stagger: 0.035, scale: true, props: 'opacity', zIndex: 2 }), 0)
  if (mode === 'grid') tl.fromTo(el.querySelectorAll('.pf-reel__cap'), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'out', stagger: 0.035, clearProps: 'opacity,transform' }, 0.4)
  else tl.fromTo(el.querySelectorAll('.pf-index ol, .pf-brief'), { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'out', clearProps: 'opacity' }, 0.35)
}

let homeRaf = 0
function pickHome() {
  homeRaf = 0
  if (view.value !== 'gallery') return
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
// 왼쪽 이름을 누르면, 그 썸네일이 가운데로 온 뒤에 상세로 넘어간다 (전환이 화면 안에서 시작되도록)
function onIndexClick(e: MouseEvent, slug: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
  const el = document.querySelector<HTMLElement>(`.pf-reel__item[data-slug="${slug}"]`)
  if (!el || homeSlug.value === slug || reduced()) return
  e.preventDefault()
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  let went = false
  const go = () => { if (went) return; went = true; window.removeEventListener('scrollend', go); router.push(linkTo(slug)) }
  window.addEventListener('scrollend', go, { once: true })
  setTimeout(go, 700)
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
    const hero = clicked >= 0 && mainPane ? { ...flights[clicked]!, to: mainPane.getBoundingClientRect() } : null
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
    if (mainPane) { gsap.set(mainPane, { opacity: 0 }); tl.fromTo(mainPane, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'out', clearProps: 'opacity,transform' }, fx.heroStart + 0.3) }
    if (badges.length) { gsap.set(badges, { opacity: 0 }); tl.fromTo(badges, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.25, stagger: 0.05, ease: 'out', clearProps: 'opacity,transform' }, fx.end - 0.1) }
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
  tl.fromTo('.pf-intro', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.4, clearProps: 'opacity,transform' }, 0)
  tl.fromTo('.pf-reel', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, clearProps: 'opacity,transform' }, 0.05)
  tl.fromTo('.pf-index, .pf-brief', { opacity: 0 }, { opacity: 1, duration: 0.4, clearProps: 'opacity' }, 0.2)
}

// 사이드바에서 다른 프로젝트를 고르면, 사이에 있는 프로젝트들을 필름 넘기듯 위아래로 스쳐 지나간다.
// 지금 화면과 새 화면은 실제 DOM을 복제해 띠에 붙이고, 사이 프로젝트는 썸네일과 제목으로 그린다.
let film: gsap.core.Timeline | null = null
function cloneFrame(src: HTMLElement) {
  const c = src.cloneNode(true) as HTMLElement
  c.querySelectorAll('iframe').forEach((f) => { const d = document.createElement('div'); d.className = 'pf-film__iframe'; f.replaceWith(d) })
  c.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  // 스크롤 위치를 그대로 옮긴다
  const a = src.querySelectorAll<HTMLElement>('*'), b = c.querySelectorAll<HTMLElement>('*')
  const scrolls: [HTMLElement, number][] = []
  a.forEach((el, i) => { if (el.scrollTop > 0 && b[i]) scrolls.push([b[i]!, el.scrollTop]) })
  return { el: c, restore: () => scrolls.forEach(([el, y]) => { el.scrollTop = y }) }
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
  else router.push('/')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div ref="shell" class="pf" :class="[view === 'detail' ? 'pf--detail' : 'pf--gallery', { 'is-animating': animating }]">
    <header v-if="view === 'gallery'" class="pf-intro">
      <div class="pf-intro__text">
        <h1 class="pf-intro__name">{{ profile?.name || '포트폴리오' }}</h1>
        <p v-if="profile?.intro" class="pf-intro__lead">{{ profile.intro }}</p>
      </div>
      <nav class="pf-intro__links" aria-label="연락처">
        <a v-if="profile?.github" :href="profile.github" target="_blank" rel="noopener noreferrer"><Icon name="github" />GitHub</a>
        <a v-if="profile?.email" :href="`mailto:${profile.email}`"><Icon name="mail" />{{ profile.email }}</a>
      </nav>
    </header>

    <div v-if="view === 'detail'" ref="listBg" class="pf-listbg" aria-hidden="true" />

    <p v-if="view === 'gallery' && !projects.length" class="pf-empty">아직 등록된 프로젝트가 없어요.</p>
    <section v-if="view === 'gallery' && projects.length" ref="homeEl" class="pf-home" :class="{ 'is-grid': homeMode === 'grid' }" aria-label="프로젝트">
      <nav class="pf-index" aria-label="프로젝트 이름">
        <div class="pf-view" role="group" aria-label="보기 방식" :class="{ 'is-grid': homeMode === 'grid' }">
          <span class="pf-view__thumb" aria-hidden="true" />
          <button type="button" :aria-pressed="homeMode === 'list'" @click="setHomeMode('list')"><Icon name="list" />리스트</button>
          <button type="button" :aria-pressed="homeMode === 'grid'" @click="setHomeMode('grid')"><Icon name="grid" />그리드</button>
        </div>
        <ol>
          <li v-for="(p, i) in projects" :key="p.slug" :class="{ 'is-active': p.slug === homeProject?.slug }">
            <NuxtLink :to="linkTo(p.slug)" class="pf-index__link" :aria-current="p.slug === homeProject?.slug ? 'true' : undefined" @click="onIndexClick($event, p.slug)">
              <span class="pf-index__name">{{ p.title }}</span><sup class="pf-index__no">{{ pad2(i) }}</sup>
            </NuxtLink>
          </li>
        </ol>
      </nav>

      <div class="pf-reel">
        <NuxtLink v-for="p in projects" :key="p.slug" :to="linkTo(p.slug)" class="pf-reel__item" :class="{ 'is-active': p.slug === homeProject?.slug }" :data-slug="p.slug" :aria-label="`${p.title} 자세히 보기`">
          <span class="pf-reel__thumb"><img :src="p.thumbnail" alt="" loading="lazy" decoding="async" width="1600" height="1000"></span>
          <span class="pf-reel__cap"><strong>{{ p.title }}</strong><span>{{ p.summary }}</span></span>
        </NuxtLink>
      </div>

      <aside class="pf-brief" aria-live="polite">
        <Transition name="pf-brief" mode="out-in">
          <div v-if="homeProject" :key="homeProject.slug" class="pf-brief__inner">
            <p class="pf-brief__lead">{{ homeProject.summary }}</p>
            <p class="pf-brief__meta">{{ [homeProject.status, homeProject.period, homeProject.role].filter(Boolean).join(' · ') }}</p>
            <ul v-if="homeStack(homeProject).length" class="pf-brief__stack">
              <li v-for="t in homeStack(homeProject)" :key="t">#{{ t }}</li>
            </ul>
            <NuxtLink :to="linkTo(homeProject.slug)" class="pf-brief__more">자세히 보기<Icon name="external" /></NuxtLink>
          </div>
        </Transition>
      </aside>
    </section>

    <nav v-if="view === 'detail'" class="pf-nav" aria-label="프로젝트">
      <NuxtLink to="/" class="pf-nav__all"><Icon name="grid" />전체 보기</NuxtLink>
      <ul class="pf-cards">
        <li v-for="p in projects" :key="p.slug" class="pf-card" :class="{ 'is-current': p.slug === shownSlug }" :data-slug="p.slug">
          <NuxtLink :to="linkTo(p.slug)" class="pf-card__link" :aria-current="p.slug === shownSlug ? 'page' : undefined">
            <span class="pf-card__title">{{ p.title }}</span>
          </NuxtLink>
          <div v-if="p.slug === shownSlug && p.embed !== 'none'" class="pf-mode" :class="{ 'is-site': readmeClosed }" role="group" :aria-label="`${p.title} 보기 전환`">
            <span class="pf-mode__thumb" aria-hidden="true" />
            <button type="button" :aria-pressed="readmeClosed" @click="setReadme(true)">화면</button>
            <button type="button" :aria-pressed="!readmeClosed" @click="setReadme(false)">README</button>
          </div>
        </li>
      </ul>
    </nav>

    <main v-if="view === 'detail' && current" ref="detailEl" class="pf-detail">
      <div :key="current.slug" class="pf-detail__inner">
        <DetailStage :project="current" :main="readmeClosed ? 'site' : 'readme'" @swap="setReadme(!readmeClosed)" />
      </div>
    </main>
  </div>
</template>
