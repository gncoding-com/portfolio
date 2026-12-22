<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project }>()

const links = computed(() => [
  props.project.links.demo && { key: 'demo', href: props.project.links.demo, label: '사이트', icon: 'external' as const },
  props.project.links.github && { key: 'github', href: props.project.links.github, label: 'GitHub', icon: 'github' as const },
].filter((l): l is { key: string; href: string; label: string; icon: 'external' | 'github' } => !!l))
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
    themeVariables: { primaryColor: '#ffffff', primaryBorderColor: '#d1d6db', primaryTextColor: '#191f28', lineColor: '#8b95a1', fontSize: '14px' },
  })
  await mermaid.run({ nodes: Array.from(nodes) })
}
onMounted(drawMermaid)
watch(() => props.project.slug, () => nextTick(drawMermaid))
</script>

<template>
  <div ref="body" class="pf-readme__body">
    <header class="pf-rd-head">
      <p class="pf-rd-head__cat"><span class="pf-status">{{ project.categoryLabel }}</span></p>
      <h1 id="readme-title" tabindex="-1">{{ project.title }}</h1>
      <p v-if="project.summary" class="pf-rd-head__summary">{{ project.summary }}</p>
    </header>

    <div v-if="stack.length || links.length" class="pf-rd-row">
      <section v-if="stack.length" class="pf-rd-stack" aria-label="기술">
        <h2>기술</h2>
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

    <!-- README 본문: 서버가 md 는 변환하고 html 은 위험한 태그를 걸러서 내려준다 -->
    <article class="pf-rd-sec pf-prose pf-rd-body" v-html="project.html" />
  </div>
</template>
