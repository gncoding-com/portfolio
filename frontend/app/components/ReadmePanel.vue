<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project; closed: boolean }>()
defineEmits<{ toggle: [] }>()

const LINK_LABELS: Record<string, { label: string; icon: 'external' | 'github' | 'play' | 'doc' }> = {
  demo: { label: '사이트', icon: 'external' },
  github: { label: 'GitHub', icon: 'github' },
  video: { label: '데모 영상', icon: 'play' },
  blog: { label: '블로그 글', icon: 'doc' },
}
const links = computed(() =>
  Object.entries(props.project.links)
    .filter(([, v]) => !!v)
    .map(([k, href]) => ({ key: k, href: href!, ...(LINK_LABELS[k] ?? { label: k, icon: 'external' as const }) })))
const stack = computed(() => Object.entries(props.project.stack).filter(([, v]) => v?.length))

const body = ref<HTMLElement>()
async function drawMermaid() {
  if (!props.project.hasMermaid || !body.value) return
  const nodes = body.value.querySelectorAll<HTMLElement>('pre.mermaid:not([data-processed])')
  if (!nodes.length) return
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: 'Pretendard Variable, Pretendard, sans-serif',
    themeVariables: { primaryColor: '#f4f2ee', primaryBorderColor: '#c9c3b8', primaryTextColor: '#1a1b1e', lineColor: '#8a857c', fontSize: '14px' },
  })
  await mermaid.run({ nodes: Array.from(nodes) })
}
onMounted(drawMermaid)
watch(() => props.project.slug, () => nextTick(drawMermaid))
</script>

<template>
  <section id="readme-panel" class="pf-readme" :class="{ 'is-closed': closed }" aria-labelledby="readme-title" :inert="closed || undefined">
    <div class="pf-readme__clip">
      <div ref="body" class="pf-readme__body">
        <button
          type="button" class="pf-readme__toggle" aria-controls="readme-panel" :aria-expanded="!closed"
          aria-label="README 접기" title="README 접기 (Esc)" @click="$emit('toggle')"
        >
          <Icon name="collapse" />
        </button>

        <header class="pf-rd-head">
          <h1 id="readme-title" tabindex="-1">{{ project.title }}</h1>
          <p class="pf-rd-head__summary">{{ project.summary }}</p>
          <dl class="pf-rd-head__meta">
            <div><dt>상태</dt><dd><span class="pf-status" :data-status="project.status">{{ project.status }}</span></dd></div>
            <div><dt>기간</dt><dd>{{ project.period }}</dd></div>
            <div><dt>역할</dt><dd>{{ project.role }}</dd></div>
          </dl>
          <p v-if="project.sample" class="pf-rd-head__sample">샘플 데이터예요. 실제 프로젝트로 바꿀 자리예요.</p>
        </header>

        <div class="pf-rd-row">
          <section class="pf-rd-stack" aria-label="기술 스택">
            <h2>기술 스택</h2>
            <dl>
              <div v-for="[k, items] in stack" :key="k">
                <dt>{{ STACK_LABELS[k] ?? k }}</dt>
                <dd><span v-for="s in items" :key="s" class="pf-chip">{{ s }}</span></dd>
              </div>
            </dl>
          </section>
          <section v-if="links.length" class="pf-rd-links" aria-label="링크">
            <h2>링크</h2>
            <ul>
              <li v-for="l in links" :key="l.key">
                <a :href="l.href" target="_blank" rel="noopener noreferrer" class="pf-btn"><Icon :name="l.icon" />{{ l.label }}</a>
              </li>
            </ul>
          </section>
        </div>

        <section class="pf-rd-sec">
          <h2>프로젝트 소개</h2>
          <div class="pf-prose" v-html="project.sections.intro" />
        </section>

        <section class="pf-rd-sec">
          <h2>주요 기능</h2>
          <ul class="pf-features">
            <li v-for="f in project.sections.features" :key="f.title">
              <strong>{{ f.title }}</strong>
              <span v-if="f.html" v-html="f.html" />
              <img v-if="f.image" :src="f.image.src" :alt="f.image.alt || f.title" loading="lazy">
            </li>
          </ul>
        </section>

        <section class="pf-rd-sec">
          <h2>아키텍처</h2>
          <div class="pf-prose pf-arch" v-html="project.sections.architecture" />
        </section>

        <section v-if="project.sections.challenges.length" class="pf-rd-sec">
          <h2>기술적 도전과 해결</h2>
          <details v-for="c in project.sections.challenges" :key="c.title" class="pf-challenge">
            <summary>{{ c.title }}</summary>
            <div class="pf-prose" v-html="c.html" />
          </details>
        </section>

        <section v-if="project.sections.retro" class="pf-rd-sec">
          <h2>회고</h2>
          <div class="pf-prose" v-html="project.sections.retro" />
        </section>

        <section v-if="project.sections.roadmap.length" class="pf-rd-sec">
          <h2>향후 계획</h2>
          <ul class="pf-roadmap">
            <li v-for="(r, i) in project.sections.roadmap" :key="i" :class="{ 'is-done': r.done }">
              <Icon :name="r.done ? 'check' : 'circle'" />
              <span class="sr-only">{{ r.done ? '완료' : '예정' }}</span>
              <span v-html="r.html" />
            </li>
          </ul>
        </section>
      </div>
    </div>
  </section>
</template>
