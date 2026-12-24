<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project }>()
const emit = defineEmits<{ /** 첨부파일을 눌렀다 */ files: [] }>()
const t = useT()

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
      <div class="pf-rd-counts">
        <PostCounts :id="project.id" />
        <button v-if="project.files?.length" type="button" class="pf-rd-files" aria-haspopup="dialog" @click="emit('files')"><Icon name="clip" />{{ t('files') }} {{ project.files.length }}</button>
      </div>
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
  </div>
</template>

<style>
.pf-rd-counts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 14px; }
.pf-rd-counts:empty { display: none; }
.pf-rd-counts .pf-counts { margin-top: 0; }
/* 숫자와 달리 누를 수 있으므로 파란 글자로 둔다 */
.pf-rd-files { position: relative; display: inline-flex; align-items: center; gap: 4px; margin: 0; padding: 0; border: 0; background: none; color: var(--blue-700); font: inherit; font-size: 0.8125rem; font-weight: 500; line-height: 18px; cursor: pointer; }
.pf-rd-files::before { content: ''; position: absolute; inset: -8px -6px; }
.pf-rd-files .icon { width: 14px; height: 14px; }
.pf-rd-files:hover { text-decoration: underline; text-underline-offset: 3px; }
.pf-rd-files:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; border-radius: 4px; }
</style>
