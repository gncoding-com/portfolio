<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project }>()
const t = useT()
const reactions = useReactions()

const links = computed(() => [
  props.project.links.demo && { key: 'demo', href: props.project.links.demo, label: t('site'), icon: 'external' as const },
  props.project.links.github && { key: 'github', href: props.project.links.github, label: 'GitHub', icon: 'github' as const },
].filter((l): l is { key: string; href: string; label: string; icon: 'external' | 'github' } => !!l))
const stack = computed(() => (Object.entries(props.project.stack) as [keyof Project['stack'], string[]][]).filter(([, v]) => v?.length))

const body = ref<HTMLElement>()
const drawMermaid = () => { if (props.project.hasMermaid) return drawMermaidIn(body.value) }
onMounted(drawMermaid)
watch(() => props.project.html, () => nextTick(drawMermaid))
</script>

<template>
  <div ref="body" class="pf-readme__body">
    <header class="pf-rd-head">
      <p v-if="project.categories.length" class="pf-rd-head__cat"><span v-for="c in project.categories" :key="c" class="pf-status">{{ c }}</span></p>
      <h1 id="readme-title" tabindex="-1">{{ project.title }}</h1>
      <p v-if="project.summary" class="pf-rd-head__summary">{{ project.summary }}</p>
      <PostCounts :id="project.id" />
    </header>

    <div v-if="stack.length || links.length" class="pf-rd-row">
      <section v-if="stack.length" class="pf-rd-stack" :aria-label="t('stack')">
        <h2>{{ t('stack') }}</h2>
        <dl>
          <div v-for="[k, items] in stack" :key="k">
            <dt>{{ t(k) }}</dt>
            <dd><span v-for="s in items" :key="s" class="pf-chip">{{ s }}</span></dd>
          </div>
        </dl>
      </section>
      <section v-if="links.length" class="pf-rd-links" :aria-label="t('links')">
        <h2>{{ t('links') }}</h2>
        <ul>
          <li v-for="l in links" :key="l.key">
            <a :href="l.href" target="_blank" rel="noopener noreferrer" class="pf-btn"><Icon :name="l.icon" />{{ l.label }}</a>
          </li>
        </ul>
      </section>
    </div>

    <HtmlBody :html="project.html" :framed="project.framed" :scripted="project.scripted" :title="project.title" />
    <!-- 관리 화면의 미리보기와 정적 사이트에는 없다 -->
    <PostReactions v-if="reactions" :id="project.id" />
  </div>
</template>
