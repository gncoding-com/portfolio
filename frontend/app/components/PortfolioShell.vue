<script setup lang="ts">
// 카드 갤러리와 좌측 목록은 같은 DOM이다. 레이아웃만 바꾸고 GSAP Flip으로 카드가 목록 자리로 날아가게 한다.
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { CustomEase } from 'gsap/CustomEase'
import type { Project } from '~~/shared/types'

if (import.meta.client) {
  gsap.registerPlugin(Flip, CustomEase)
  CustomEase.create('quint', 'M0,0 C0.22,1 0.36,1 1,1')
}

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

const shell = ref<HTMLElement>()
const listBg = ref<HTMLElement>()
const detailEl = ref<HTMLElement>()
let active: gsap.core.Timeline | null = null
const animating = ref(false)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function focusAfter(toDetail: boolean, prevSlug: string) {
  nextTick(() => {
    if (toDetail) {
      const el = readmeClosed.value ? document.querySelector<HTMLElement>('#viewport-title') : document.querySelector<HTMLElement>('#readme-title')
      el?.focus({ preventScroll: true })
    } else {
      document.querySelector<HTMLElement>(`[data-slug="${prevSlug}"] a`)?.focus({ preventScroll: true })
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

  if (!toDetail && detailEl.value) await gsap.to(detailEl.value, { opacity: 0, duration: 0.15, ease: 'quint' })

  const cards = gsap.utils.toArray<HTMLElement>('.pf-card', shell.value!)
  const thumbs = gsap.utils.toArray<HTMLElement>('.pf-card__thumb', shell.value!)
  const fromHeights = thumbs.map((t) => t.offsetHeight)
  const state = Flip.getState(cards)
  const clicked = projects.value.findIndex((p) => p.slug === (toDetail ? slug : prevSlug))

  view.value = toDetail ? 'detail' : 'gallery'
  if (toDetail) shownSlug.value = slug
  await nextTick()
  if (toDetail) window.scrollTo(0, 0)

  animating.value = true
  const tl = gsap.timeline({ defaults: { ease: 'quint' }, onComplete: () => { active = null; animating.value = false; focusAfter(toDetail, prevSlug) } })
  active = tl
  // 클릭한 카드가 먼저, 나머지는 30ms 간격 (최대 300ms)
  const delayOf = (i: number) => {
    if (i === clicked) return 0
    const rank = clicked < 0 || i < clicked ? i + 1 : i
    return Math.min(rank * 0.03, 0.3)
  }
  tl.add(Flip.from(state, { absolute: true, duration: 0.55, ease: 'quint', stagger: (i: number) => delayOf(i), zIndex: 2 }), 0)

  if (toDetail) {
    tl.fromTo(thumbs, { height: (i: number) => fromHeights[i]!, opacity: 1 }, { height: 0, opacity: 0, duration: 0.25, clearProps: 'height,opacity' }, 0)
    if (listBg.value) {
      // 데스크톱은 좌측 패널이 옆으로, 모바일은 상단 탭 바가 아래로 펼쳐진다
      const axis = matchMedia('(max-width: 767px)').matches ? 'scaleY' : 'scaleX'
      tl.fromTo(listBg.value, { [axis]: 0 }, { [axis]: 1, duration: 0.4, clearProps: 'transform' }, 0.1)
    }
    // 메인 창은 위로 20px 올라오며, 작은 카드는 조금 뒤에 나타난다
    const mainPane = shell.value!.querySelector('.pf-pane.is-main')
    const pip = shell.value!.querySelector('.pf-pane.is-pip')
    const badge = shell.value!.querySelector('.pf-stage__badge')
    if (mainPane) tl.fromTo(mainPane, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.35, clearProps: 'opacity,transform' }, 0.33)
    if (pip) tl.fromTo(pip, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.3, clearProps: 'opacity,transform' }, 0.5)
    if (badge) tl.fromTo(badge, { opacity: 0 }, { opacity: 1, duration: 0.3, clearProps: 'opacity' }, 0.45)
    tl.fromTo('.pf-nav__all', { opacity: 0 }, { opacity: 1, duration: 0.3, clearProps: 'opacity' }, 0.3)
  } else {
    const toHeights = thumbs.map((t) => t.offsetHeight)
    tl.fromTo(thumbs, { height: 0, opacity: 0 }, { height: (i: number) => toHeights[i]!, opacity: 1, duration: 0.45, clearProps: 'height,opacity' }, 0.05)
    tl.fromTo('.pf-intro', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.4, clearProps: 'opacity,transform' }, 0.2)
  }
}

watch(routeSlug, (slug) => {
  if (!import.meta.client) return
  const toDetail = !!slug && projects.value.some((p) => p.slug === slug)
  if (toDetail && view.value === 'detail') { shownSlug.value = slug; return } // 레이아웃 그대로, 내용만 크로스페이드
  if (!toDetail && view.value === 'gallery') return
  transition(toDetail, slug)
})

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || view.value !== 'detail') return
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable]')) return
  // README가 메인이면 사이트를 메인으로, 사이트가 메인이면(또는 사이트가 없으면) 갤러리로
  if (!readmeClosed.value && current.value?.embed !== 'none') setReadme(true)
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

    <nav class="pf-nav" aria-label="프로젝트">
      <NuxtLink v-if="view === 'detail'" to="/" class="pf-nav__all"><Icon name="grid" />전체 보기</NuxtLink>
      <p v-if="!projects.length" class="pf-empty">아직 등록된 프로젝트가 없어요.</p>
      <ul class="pf-cards">
        <li v-for="p in projects" :key="p.slug" class="pf-card" :class="{ 'is-current': view === 'detail' && p.slug === shownSlug }" :data-slug="p.slug" :data-flip-id="p.slug">
          <NuxtLink :to="linkTo(p.slug)" class="pf-card__link" :aria-current="view === 'detail' && p.slug === shownSlug ? 'page' : undefined">
            <span class="pf-card__thumb">
              <img :src="p.thumbnail" :alt="`${p.title} 화면`" loading="lazy" decoding="async" width="1600" height="1000">
            </span>
            <span class="pf-card__title">{{ p.title }}</span>
          </NuxtLink>
          <div v-if="view === 'detail' && p.slug === shownSlug && p.embed !== 'none'" class="pf-mode" role="group" :aria-label="`${p.title} 보기 전환`">
            <button type="button" :aria-pressed="readmeClosed" @click="setReadme(true)">{{ p.embed === 'iframe' ? '사이트' : p.embed === 'video' ? '영상' : '화면' }}</button>
            <button type="button" :aria-pressed="!readmeClosed" @click="setReadme(false)">README</button>
          </div>
        </li>
      </ul>
    </nav>

    <main v-if="view === 'detail' && current" ref="detailEl" class="pf-detail">
      <Transition name="pf-xfade" mode="out-in">
        <div :key="current.slug" class="pf-detail__inner">
          <DetailStage :project="current" :main="readmeClosed ? 'site' : 'readme'" @swap="setReadme(!readmeClosed)" />
        </div>
      </Transition>
    </main>
  </div>
</template>
